import 'server-only';

/**
 * Travel time and route lookups.
 *
 * TWO MODES, ONE RETURN TYPE
 *   With GOOGLE_MAPS_SERVER_API_KEY set, this asks the Google Routes API for a
 *   traffic-aware duration. Without it, it falls back to ALGORITHM 8's model.
 *   Both paths return a `TravelEstimate` whose `source` field says which one
 *   answered, so the UI can hedge an estimate and state a measurement.
 *
 *   The fallback is not a degraded placeholder. An app with no Maps billing
 *   set up still shows useful minutes rather than an empty panel, which is
 *   the same stance the rest of MediReach takes towards unconfigured
 *   providers — see hasVideoProvider and hasPaymentProvider.
 *
 * WHY THE SERVER KEY
 *   Routes API calls are billed per request and the traffic-aware tier costs
 *   more than the basic one. A browser key is readable by anyone who opens
 *   devtools, so a public key here is someone else's bill waiting to happen.
 *   GOOGLE_MAPS_SERVER_API_KEY is restricted by IP and never leaves the
 *   server; `import 'server-only'` makes that a build error rather than a
 *   code-review question.
 *
 * COST CONTROL
 *   Two deliberate limits:
 *     1. An in-process cache keyed on both endpoints rounded to ~100 m. A
 *        route between two fixed points does not change meaningfully inside
 *        the TTL, and hospital coordinates never move.
 *     2. `fieldMask` requests duration and distance only. Routes API bills by
 *        the fields returned, and the polyline is the expensive one we do not
 *        need for a minutes figure.
 */

import { serverEnv } from '@/config/env.server';
import { haversineDistanceKm } from '@/lib/algorithms/haversine';
import { estimateTravelTime, type TravelEstimate } from '@/lib/algorithms/travel-time';
import type { Coordinates } from '@/types/domain';

const ROUTES_ENDPOINT = 'https://routes.googleapis.com/directions/v2:computeRoutes';

/** Long enough to absorb a list render, short enough to track rush hour. */
const CACHE_TTL_MS = 5 * 60_000;

/** Routes API is slower than our fallback; never let it stall a page render. */
const REQUEST_TIMEOUT_MS = 3_000;

/** Bounded so a long session cannot grow it without limit. */
const MAX_CACHE_ENTRIES = 500;

export const hasRoutingProvider = Boolean(serverEnv.GOOGLE_MAPS_SERVER_API_KEY);

interface CacheEntry {
  readonly value: TravelEstimate;
  readonly expiresAt: number;
}

const cache = new Map<string, CacheEntry>();

/**
 * ~3 decimal places is about 110 m, below which a different route is
 * vanishingly unlikely. Coarsening the key is what makes the cache hit at all
 * for GPS positions, which jitter by metres between reads.
 */
function cacheKey(from: Coordinates, to: Coordinates): string {
  const r = (n: number) => n.toFixed(3);
  return `${r(from.latitude)},${r(from.longitude)}>${r(to.latitude)},${r(to.longitude)}`;
}

function readCache(key: string): TravelEstimate | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (hit.expiresAt < Date.now()) {
    cache.delete(key);
    return null;
  }
  return hit.value;
}

function writeCache(key: string, value: TravelEstimate): void {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    // Oldest insertion first: Map preserves insertion order.
    const oldest = cache.keys().next();
    if (!oldest.done) cache.delete(oldest.value);
  }
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

function fallback(from: Coordinates, to: Coordinates): TravelEstimate | null {
  return estimateTravelTime(haversineDistanceKm(from, to));
}

/** Routes API returns duration as a string of seconds, e.g. "412s". */
function parseDurationSeconds(duration: unknown): number | null {
  if (typeof duration !== 'string') return null;
  const match = /^(\d+(?:\.\d+)?)s$/.exec(duration.trim());
  if (!match) return null;
  const seconds = Number(match[1]);
  return Number.isFinite(seconds) ? seconds : null;
}

/**
 * Driving time between two points.
 *
 * Never throws and never returns a fabricated figure: on any failure it
 * degrades to the ALGORITHM 8 estimate, and returns null only when the
 * coordinates themselves are unusable.
 */
export async function getTravelEstimate(
  from: Coordinates,
  to: Coordinates,
): Promise<TravelEstimate | null> {
  const straightLine = haversineDistanceKm(from, to);
  if (!Number.isFinite(straightLine)) return null;

  if (!hasRoutingProvider) return fallback(from, to);

  const key = cacheKey(from, to);
  const cached = readCache(key);
  if (cached) return cached;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    const response = await fetch(ROUTES_ENDPOINT, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': serverEnv.GOOGLE_MAPS_SERVER_API_KEY as string,
        // Billed by what we ask for. Duration and distance only; no polyline.
        'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters',
      },
      body: JSON.stringify({
        origin: { location: { latLng: { latitude: from.latitude, longitude: from.longitude } } },
        destination: { location: { latLng: { latitude: to.latitude, longitude: to.longitude } } },
        travelMode: 'DRIVE',
        // The whole reason for calling: live traffic on the road network.
        routingPreference: 'TRAFFIC_AWARE',
        languageCode: 'en-IN',
        units: 'METRIC',
      }),
      cache: 'no-store',
    }).finally(() => clearTimeout(timer));

    if (!response.ok) return fallback(from, to);

    const payload: unknown = await response.json();
    const route = (payload as { routes?: Array<Record<string, unknown>> })?.routes?.[0];
    if (!route) return fallback(from, to);

    const seconds = parseDurationSeconds(route.duration);
    const metres = typeof route.distanceMeters === 'number' ? route.distanceMeters : null;
    if (seconds === null || metres === null) return fallback(from, to);

    const measured: TravelEstimate = {
      minutes: Math.max(1, Math.ceil(seconds / 60)),
      roadKm: Math.round((metres / 1000) * 10) / 10,
      source: 'routes_api',
      isEstimate: false,
    };

    writeCache(key, measured);
    return measured;
  } catch {
    // Timeout, network failure, malformed JSON — all mean the same thing to a
    // caller: use the model. A hospital list must not fail because Google did.
    return fallback(from, to);
  }
}

/**
 * Travel estimates for many destinations from one origin.
 *
 * Deliberately NOT the Routes API's computeRouteMatrix, which bills per
 * element and would make a list render expensive in proportion to its length.
 * Callers should narrow with ALGORITHM 1 first and ask only about the
 * shortlist they will actually show.
 */
export async function getTravelEstimates<T extends { latitude: number; longitude: number }>(
  from: Coordinates,
  destinations: readonly T[],
): Promise<Map<T, TravelEstimate | null>> {
  const results = await Promise.all(
    destinations.map(async (d) => [d, await getTravelEstimate(from, d)] as const),
  );
  return new Map(results);
}
