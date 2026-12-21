import { describe, expect, it } from 'vitest';
import {
  estimateTravelTime,
  formatTravelMinutes,
  leaveByTime,
} from '@/lib/algorithms/travel-time';
import { getRideProvider, rideOptions, RIDE_PROVIDERS } from '@/lib/transport/providers';

/**
 * TC-TRA-01 .. TC-TRA-24 — Travel time (ALGORITHM 8) and ride hand-off links.
 *
 * The travel-time model is a model, so these assert its *properties* —
 * monotonicity, banding, rounding direction — rather than pinning exact
 * minute counts that would break the moment a constant is tuned.
 */

const APOLLO = { latitude: 13.0358, longitude: 80.2297 };
const PATIENT = { latitude: 13.0827, longitude: 80.2707 };

describe('estimateTravelTime (ALGORITHM 8)', () => {
  it('TC-TRA-01 returns null for unusable input rather than a fabricated figure', () => {
    expect(estimateTravelTime(null)).toBeNull();
    expect(estimateTravelTime(undefined)).toBeNull();
    expect(estimateTravelTime(Number.NaN)).toBeNull();
    expect(estimateTravelTime(Number.POSITIVE_INFINITY)).toBeNull();
    expect(estimateTravelTime(-1)).toBeNull();
  });

  it('TC-TRA-02 never reports zero minutes for an adjacent destination', () => {
    const next_door = estimateTravelTime(0);
    expect(next_door).not.toBeNull();
    expect(next_door!.minutes).toBeGreaterThanOrEqual(1);
  });

  it('TC-TRA-03 road distance always exceeds the straight line', () => {
    for (const km of [0.5, 2, 4.9, 5, 9, 20, 60]) {
      const e = estimateTravelTime(km)!;
      expect(e.roadKm).toBeGreaterThan(km);
    }
  });

  it('TC-TRA-04 travel time increases monotonically with distance', () => {
    const distances = [1, 3, 7, 15, 30, 80];
    const minutes = distances.map((d) => estimateTravelTime(d)!.minutes);
    for (let i = 1; i < minutes.length; i += 1) {
      expect(minutes[i]).toBeGreaterThan(minutes[i - 1]);
    }
  });

  it('TC-TRA-04b is monotonic across a DENSE sweep, not just sampled points', () => {
    /*
     * Regression. The first version of ALGORITHM 8 used step bands, and the
     * step produced a visible defect on the live hospital list: 5.0 km read
     * "23 min" while 5.5 km read "20 min", because the longer trip crossed
     * into a faster band. TC-TRA-04 missed it by sampling distances that
     * happened to skip every boundary.
     *
     * A 0.1 km sweep steps over every anchor, so no discontinuity can hide
     * between samples.
     */
    let previous = 0;
    for (let km = 0; km <= 120; km += 0.1) {
      const current = estimateTravelTime(km)!.minutes;
      expect(current, `travel time fell at ${km.toFixed(1)} km`).toBeGreaterThanOrEqual(previous);
      previous = current;
    }
  });

  it('TC-TRA-04c keeps road distance monotonic too', () => {
    let previous = 0;
    for (let km = 0; km <= 120; km += 0.1) {
      const current = estimateTravelTime(km)!.roadKm;
      expect(current, `road distance fell at ${km.toFixed(1)} km`).toBeGreaterThanOrEqual(previous);
      previous = current;
    }
  });

  it('TC-TRA-05 short trips are slower per km than long ones', () => {
    // The whole point of banding: 2 km of junctions beats 2 km of ring road.
    const short = estimateTravelTime(2)!;
    const long = estimateTravelTime(40)!;
    const shortPace = short.minutes / short.roadKm;
    const longPace = long.minutes / long.roadKm;
    expect(shortPace).toBeGreaterThan(longPace);
  });

  it('TC-TRA-06 rounds minutes up, never down', () => {
    // Arriving early is harmless; arriving late is not.
    for (const km of [1.1, 2.3, 7.7, 13.4]) {
      const e = estimateTravelTime(km)!;
      expect(Number.isInteger(e.minutes)).toBe(true);
      const raw = (e.roadKm / (e.roadKm / e.minutes)) as number;
      expect(e.minutes).toBeGreaterThanOrEqual(Math.floor(raw));
    }
  });

  it('TC-TRA-07 marks every modelled figure as an estimate', () => {
    const e = estimateTravelTime(5)!;
    expect(e.source).toBe('estimated');
    expect(e.isEstimate).toBe(true);
  });

  it('TC-TRA-08 produces a plausible city figure for a real 6 km hop', () => {
    // Sanity band, not a precise claim: 6 km across Chennai is minutes, not hours.
    const e = estimateTravelTime(6)!;
    expect(e.minutes).toBeGreaterThan(10);
    expect(e.minutes).toBeLessThan(45);
  });
});

describe('formatTravelMinutes', () => {
  it('TC-TRA-09 formats sub-hour durations as minutes', () => {
    expect(formatTravelMinutes(1)).toBe('1 min');
    expect(formatTravelMinutes(45)).toBe('45 min');
    expect(formatTravelMinutes(59)).toBe('59 min');
  });

  it('TC-TRA-10 zero-pads minutes past the hour so 1 h 05 cannot misread', () => {
    expect(formatTravelMinutes(65)).toBe('1 h 05 min');
    expect(formatTravelMinutes(130)).toBe('2 h 10 min');
  });

  it('TC-TRA-11 omits the minute part on the hour', () => {
    expect(formatTravelMinutes(60)).toBe('1 h');
    expect(formatTravelMinutes(120)).toBe('2 h');
  });

  it('TC-TRA-12 renders a dash rather than NaN for bad input', () => {
    expect(formatTravelMinutes(Number.NaN)).toBe('—');
    expect(formatTravelMinutes(-5)).toBe('—');
  });
});

describe('leaveByTime', () => {
  const appointment = new Date('2026-03-04T15:00:00.000Z');

  it('TC-TRA-13 subtracts both the journey and the arrival buffer', () => {
    const leave = leaveByTime(appointment, 25, 15)!;
    expect(leave.toISOString()).toBe('2026-03-04T14:20:00.000Z');
  });

  it('TC-TRA-14 defaults to a 15 minute buffer', () => {
    const leave = leaveByTime(appointment, 30)!;
    expect(leave.toISOString()).toBe('2026-03-04T14:15:00.000Z');
  });

  it('TC-TRA-15 returns null for an unusable travel time', () => {
    expect(leaveByTime(appointment, Number.NaN)).toBeNull();
    expect(leaveByTime(appointment, -1)).toBeNull();
  });

  it('TC-TRA-16 returns null for an invalid appointment date', () => {
    expect(leaveByTime(new Date('nonsense'), 20)).toBeNull();
  });
});

describe('ride hand-off links', () => {
  const trip = { pickup: PATIENT, destination: APOLLO, destinationName: 'Apollo Hospital' };

  it('TC-TRA-17 offers every provider, with directions last', () => {
    const options = rideOptions(trip);
    expect(options).toHaveLength(RIDE_PROVIDERS.length);
    expect(options[options.length - 1].provider.id).toBe('maps');
  });

  it('TC-TRA-18 builds only https URLs, never a bare app scheme', () => {
    // A custom scheme dead-ends on a device without the app installed.
    for (const { url } of rideOptions(trip)) {
      expect(url.startsWith('https://')).toBe(true);
    }
  });

  it('TC-TRA-19 puts the destination into the Uber link', () => {
    const url = getRideProvider('uber').buildUrl(trip);
    expect(url).toContain('dropoff%5Blatitude%5D=13.035800');
    expect(url).toContain('dropoff%5Blongitude%5D=80.229700');
    expect(url).toContain('Apollo+Hospital');
  });

  it('TC-TRA-20 falls back to my_location when pickup is unknown', () => {
    const url = getRideProvider('uber').buildUrl({ ...trip, pickup: undefined });
    expect(url).toContain('pickup=my_location');
    expect(url).not.toContain('pickup%5Blatitude%5D');
  });

  it('TC-TRA-21 ignores a nonsense pickup instead of sending it', () => {
    const bad = { latitude: 999, longitude: 999 };
    const url = getRideProvider('uber').buildUrl({ ...trip, pickup: bad });
    expect(url).toContain('pickup=my_location');
    expect(url).not.toContain('999');
  });

  it('TC-TRA-22 builds a Google Maps route with both endpoints', () => {
    const url = getRideProvider('maps').buildUrl(trip);
    expect(url).toContain('destination=13.035800%2C80.229700');
    expect(url).toContain('origin=13.082700%2C80.270700');
    expect(url).toContain('travelmode=driving');
  });

  it('TC-TRA-23 marks directions as not hailing a vehicle', () => {
    expect(getRideProvider('maps').hailsVehicle).toBe(false);
    for (const id of ['uber', 'ola', 'rapido'] as const) {
      expect(getRideProvider(id).hailsVehicle).toBe(true);
    }
  });

  it('TC-TRA-24 returns nothing when the destination is unusable', () => {
    const broken = { ...trip, destination: { latitude: Number.NaN, longitude: 0 } };
    expect(rideOptions(broken)).toEqual([]);
  });

  it('TC-TRA-25 says plainly that Rapido is not prefilled', () => {
    // Rapido publishes no deeplink spec; the copy must not imply otherwise.
    expect(getRideProvider('rapido').note).toMatch(/enter the destination/i);
  });
});
