import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The live Google Places lookup used by the emergency page.
 *
 * These tests exist because this is the one code path on the site that runs
 * while someone may be having a heart attack, and every branch in it is a
 * decision about what to show a person in that state. None of them calls
 * Google: fetch is stubbed, so the suite stays offline, free and
 * deterministic.
 */

const CHENNAI = { latitude: 13.0827, longitude: 80.2707 };

/** Minimal shape of a Places result, as the field mask asks for it. */
function place(over: Record<string, unknown> = {}) {
  return {
    id: 'place-1',
    displayName: { text: 'Apollo Hospital' },
    formattedAddress: '21, Greams Lane, Chennai',
    location: { latitude: 13.0634, longitude: 80.2594 },
    nationalPhoneNumber: '044 2829 3333',
    currentOpeningHours: { openNow: true },
    businessStatus: 'OPERATIONAL',
    ...over,
  };
}

function respondWith(places: unknown[]) {
  return vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ places }),
    text: async () => '',
  });
}

async function loadService(key: string | undefined) {
  vi.resetModules();
  vi.doMock('@/config/env.server', () => ({
    serverEnv: { GOOGLE_MAPS_SERVER_API_KEY: key },
  }));
  return import('@/services/places.service');
}

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('findLiveHospitalsNearby', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('TC-PLC-01 reports "not configured" without a server key, and calls nothing', async () => {
    const spy = vi.fn();
    globalThis.fetch = spy as unknown as typeof fetch;

    const { findLiveHospitalsNearby } = await loadService(undefined);
    const result = await findLiveHospitalsNearby(CHENNAI);

    expect(result).toEqual({ configured: false });
    // A lookup with no key would be a guaranteed 403 and a wasted second on
    // the one page where a second matters.
    expect(spy).not.toHaveBeenCalled();
  });

  it('TC-PLC-02 never asks Google for more fields than it renders', async () => {
    const spy = respondWith([place()]);
    globalThis.fetch = spy as unknown as typeof fetch;

    const { findLiveHospitalsNearby } = await loadService('test-key');
    await findLiveHospitalsNearby(CHENNAI);

    const [, init] = spy.mock.calls[0] as [string, RequestInit];
    const mask = (init.headers as Record<string, string>)['X-Goog-FieldMask'];
    // Places bills by field. Anything here that the card does not show is
    // money spent on nothing.
    expect(mask).toContain('places.currentOpeningHours.openNow');
    expect(mask).not.toContain('places.reviews');
    expect(mask).not.toContain('places.photos');
  });

  it('TC-PLC-03 does not let Next cache content Google forbids storing', async () => {
    const spy = respondWith([place()]);
    globalThis.fetch = spy as unknown as typeof fetch;

    const { findLiveHospitalsNearby } = await loadService('test-key');
    await findLiveHospitalsNearby(CHENNAI);

    const [, init] = spy.mock.calls[0] as [string, RequestInit];
    expect(init.cache).toBe('no-store');
  });

  it('TC-PLC-04 drops a permanently closed hospital', async () => {
    globalThis.fetch = respondWith([
      place({ id: 'open' }),
      place({ id: 'gone', businessStatus: 'CLOSED_PERMANENTLY' }),
    ]) as unknown as typeof fetch;

    const { findLiveHospitalsNearby } = await loadService('test-key');
    const result = await findLiveHospitalsNearby(CHENNAI);

    // Sending someone mid-emergency to a hospital that no longer exists is
    // the worst thing this page could do.
    expect(result).toMatchObject({ configured: true, ok: true });
    if (result.configured && result.ok) {
      expect(result.hospitals.map((h) => h.id)).toEqual(['open']);
    }
  });

  it('TC-PLC-05 drops a result with no usable coordinates rather than inventing a distance', async () => {
    globalThis.fetch = respondWith([
      place({ id: 'nowhere', location: undefined }),
      place({ id: 'nameless', displayName: undefined }),
      place({ id: 'fine' }),
    ]) as unknown as typeof fetch;

    const { findLiveHospitalsNearby } = await loadService('test-key');
    const result = await findLiveHospitalsNearby(CHENNAI);

    if (result.configured && result.ok) {
      expect(result.hospitals.map((h) => h.id)).toEqual(['fine']);
    }
  });

  it('TC-PLC-06 keeps "unknown" opening hours distinct from "closed"', async () => {
    globalThis.fetch = respondWith([
      place({ id: 'a', currentOpeningHours: undefined }),
      place({ id: 'b', currentOpeningHours: { openNow: false } }),
    ]) as unknown as typeof fetch;

    const { findLiveHospitalsNearby } = await loadService('test-key');
    const result = await findLiveHospitalsNearby(CHENNAI);

    if (result.configured && result.ok) {
      const byId = Object.fromEntries(result.hospitals.map((h) => [h.id, h.openNow]));
      // null and false must not collapse: "we don't know" shown as "closed"
      // would turn someone away from a hospital that is open.
      expect(byId.a).toBeNull();
      expect(byId.b).toBe(false);
    }
  });

  it('TC-PLC-07 returns nearest first', async () => {
    globalThis.fetch = respondWith([
      place({ id: 'far', location: { latitude: 13.2, longitude: 80.4 } }),
      place({ id: 'near', location: { latitude: 13.0835, longitude: 80.2712 } }),
    ]) as unknown as typeof fetch;

    const { findLiveHospitalsNearby } = await loadService('test-key');
    const result = await findLiveHospitalsNearby(CHENNAI);

    if (result.configured && result.ok) {
      expect(result.hospitals.map((h) => h.id)).toEqual(['near', 'far']);
      expect(result.hospitals[0].distanceKm).toBeLessThan(result.hospitals[1].distanceKm);
    }
  });

  it('TC-PLC-08 fails soft when Google refuses, and leaks no key', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      text: async () => 'API key not valid',
      json: async () => ({}),
    }) as unknown as typeof fetch;
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});

    const { findLiveHospitalsNearby } = await loadService('super-secret-key');
    const result = await findLiveHospitalsNearby(CHENNAI);

    expect(result).toEqual({
      configured: true,
      ok: false,
      error: 'Google refused the lookup.',
    });
    for (const call of logged.mock.calls) {
      expect(JSON.stringify(call)).not.toContain('super-secret-key');
    }
  });

  it('TC-PLC-09 fails soft when Google times out', async () => {
    const timeout = Object.assign(new Error('timed out'), { name: 'TimeoutError' });
    globalThis.fetch = vi.fn().mockRejectedValue(timeout) as unknown as typeof fetch;

    const { findLiveHospitalsNearby } = await loadService('test-key');
    const result = await findLiveHospitalsNearby(CHENNAI);

    // The caller falls back to the stored directory on this, rather than
    // showing an empty panel.
    expect(result).toEqual({
      configured: true,
      ok: false,
      error: 'Google did not answer in time.',
    });
  });

  it('TC-PLC-10 clamps the search radius to something Places will accept', async () => {
    const spy = respondWith([]);
    globalThis.fetch = spy as unknown as typeof fetch;

    const { findLiveHospitalsNearby } = await loadService('test-key');
    await findLiveHospitalsNearby(CHENNAI, 5000);

    const [, init] = spy.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(body.locationRestriction.circle.radius).toBe(50_000);
  });
});
