import { describe, expect, it } from 'vitest';
import {
  boundingBox,
  distanceKmOrNull,
  haversineDistanceKm,
  isValidCoordinates,
  isWithinRadius,
  roundDistance,
  toRadians,
} from '@/lib/algorithms/haversine';

/**
 * TC-ALG-01 .. TC-ALG-12  —  Haversine distance (ALGORITHM 1)
 *
 * Reference distances were computed independently from published coordinates
 * and cross-checked against the great-circle formula; tolerances reflect the
 * spherical-Earth approximation (~0.3% worst case versus the WGS-84 ellipsoid).
 */

// Well-known reference points (decimal degrees).
const DELHI = { latitude: 28.6139, longitude: 77.209 };
const MUMBAI = { latitude: 19.076, longitude: 72.8777 };
const CHENNAI = { latitude: 13.0827, longitude: 80.2707 };
const BENGALURU = { latitude: 12.9716, longitude: 77.5946 };

describe('toRadians', () => {
  it('converts the cardinal angles', () => {
    expect(toRadians(0)).toBe(0);
    expect(toRadians(180)).toBeCloseTo(Math.PI, 12);
    expect(toRadians(-90)).toBeCloseTo(-Math.PI / 2, 12);
  });
});

describe('haversineDistanceKm', () => {
  it('TC-ALG-01: returns 0 for identical points', () => {
    expect(haversineDistanceKm(DELHI, DELHI)).toBe(0);
  });

  it('TC-ALG-02: Delhi to Mumbai is about 1153 km', () => {
    // Published great-circle distance: ~1153 km
    expect(haversineDistanceKm(DELHI, MUMBAI)).toBeCloseTo(1153, -1);
  });

  it('TC-ALG-03: Chennai to Bengaluru is about 290 km', () => {
    expect(haversineDistanceKm(CHENNAI, BENGALURU)).toBeCloseTo(290, -1);
  });

  it('TC-ALG-04: is symmetric', () => {
    const ab = haversineDistanceKm(DELHI, CHENNAI);
    const ba = haversineDistanceKm(CHENNAI, DELHI);
    expect(ab).toBeCloseTo(ba, 10);
  });

  it('TC-ALG-05: satisfies the triangle inequality', () => {
    const direct = haversineDistanceKm(DELHI, CHENNAI);
    const viaMumbai =
      haversineDistanceKm(DELHI, MUMBAI) + haversineDistanceKm(MUMBAI, CHENNAI);
    expect(direct).toBeLessThanOrEqual(viaMumbai);
  });

  it('TC-ALG-06: stays accurate at clinic scale (a few hundred metres)', () => {
    // 0.001 degrees of latitude ~ 111.045 m
    const a = { latitude: 12.9716, longitude: 77.5946 };
    const b = { latitude: 12.9726, longitude: 77.5946 };
    expect(haversineDistanceKm(a, b)).toBeCloseTo(0.1111, 3);
  });

  it('TC-ALG-07: handles longitude convergence away from the equator', () => {
    // One degree of longitude is shorter at 28.6 N than at the equator.
    const atDelhi = haversineDistanceKm(DELHI, { ...DELHI, longitude: DELHI.longitude + 1 });
    const atEquator = haversineDistanceKm(
      { latitude: 0, longitude: 77.209 },
      { latitude: 0, longitude: 78.209 },
    );
    expect(atDelhi).toBeLessThan(atEquator);
    expect(atDelhi).toBeCloseTo(97.7, 0);
    expect(atEquator).toBeCloseTo(111.2, 0);
  });

  it('TC-ALG-08: computes an antipodal pair as roughly half the circumference', () => {
    const north = { latitude: 10, longitude: 20 };
    const antipode = { latitude: -10, longitude: -160 };
    expect(haversineDistanceKm(north, antipode)).toBeCloseTo(20015, -2);
  });

  it('TC-ALG-09: rejects invalid coordinates rather than inventing a distance', () => {
    expect(() => haversineDistanceKm({ latitude: 91, longitude: 0 }, DELHI)).toThrow(RangeError);
    expect(() => haversineDistanceKm({ latitude: 0, longitude: 181 }, DELHI)).toThrow(RangeError);
    expect(() => haversineDistanceKm({ latitude: NaN, longitude: 0 }, DELHI)).toThrow(RangeError);
  });
});

describe('isValidCoordinates', () => {
  it('TC-ALG-10: rejects null island, nulls and out-of-range values', () => {
    expect(isValidCoordinates(DELHI)).toBe(true);
    expect(isValidCoordinates({ latitude: 0, longitude: 0 })).toBe(false);
    expect(isValidCoordinates(null)).toBe(false);
    expect(isValidCoordinates(undefined)).toBe(false);
    expect(isValidCoordinates({ latitude: -90, longitude: 180 })).toBe(true);
    expect(isValidCoordinates({ latitude: -90.1, longitude: 0 })).toBe(false);
  });
});

describe('distanceKmOrNull', () => {
  it('TC-ALG-11: returns null instead of a fabricated distance', () => {
    expect(distanceKmOrNull(DELHI, null)).toBeNull();
    expect(distanceKmOrNull(null, DELHI)).toBeNull();
    expect(distanceKmOrNull(DELHI, { latitude: 0, longitude: 0 })).toBeNull();
    expect(distanceKmOrNull(DELHI, MUMBAI)).toBeGreaterThan(1000);
  });
});

describe('boundingBox', () => {
  it('TC-ALG-12: contains every point inside the radius (no false negatives)', () => {
    const radiusKm = 10;
    const box = boundingBox(BENGALURU, radiusKm);

    // Sample points on the circle's compass rose; all must fall inside the box.
    const deltaLat = radiusKm / 111.045;
    const deltaLon = radiusKm / (111.045 * Math.cos(toRadians(BENGALURU.latitude)));
    const samples = [
      { latitude: BENGALURU.latitude + deltaLat * 0.99, longitude: BENGALURU.longitude },
      { latitude: BENGALURU.latitude - deltaLat * 0.99, longitude: BENGALURU.longitude },
      { latitude: BENGALURU.latitude, longitude: BENGALURU.longitude + deltaLon * 0.99 },
      { latitude: BENGALURU.latitude, longitude: BENGALURU.longitude - deltaLon * 0.99 },
    ];

    for (const p of samples) {
      expect(isWithinRadius(BENGALURU, p, radiusKm)).toBe(true);
      expect(p.latitude).toBeGreaterThanOrEqual(box.minLatitude);
      expect(p.latitude).toBeLessThanOrEqual(box.maxLatitude);
      expect(p.longitude).toBeGreaterThanOrEqual(box.minLongitude);
      expect(p.longitude).toBeLessThanOrEqual(box.maxLongitude);
    }
  });

  it('widens the longitude span as latitude increases', () => {
    const atEquator = boundingBox({ latitude: 0, longitude: 10 }, 10);
    const atHighLatitude = boundingBox({ latitude: 60, longitude: 10 }, 10);
    const spanEq = atEquator.maxLongitude - atEquator.minLongitude;
    const spanHigh = atHighLatitude.maxLongitude - atHighLatitude.minLongitude;
    expect(spanHigh).toBeGreaterThan(spanEq * 1.9);
  });

  it('degrades to all longitudes near the poles instead of returning Infinity', () => {
    const box = boundingBox({ latitude: 89.9999999, longitude: 0 }, 50);
    expect(box.minLongitude).toBe(-180);
    expect(box.maxLongitude).toBe(180);
    expect(Number.isFinite(box.maxLatitude)).toBe(true);
    expect(box.maxLatitude).toBeLessThanOrEqual(90);
  });

  it('flags a box that crosses the antimeridian', () => {
    const box = boundingBox({ latitude: 0, longitude: 179.95 }, 25);
    expect(box.crossesAntimeridian).toBe(true);
  });

  it('rejects a non-positive radius', () => {
    expect(() => boundingBox(DELHI, 0)).toThrow(RangeError);
    expect(() => boundingBox(DELHI, -5)).toThrow(RangeError);
  });
});

describe('roundDistance', () => {
  it('avoids false precision', () => {
    expect(roundDistance(1.23456)).toBe(1.23);
    expect(roundDistance(0.005)).toBe(0.01);
  });
});
