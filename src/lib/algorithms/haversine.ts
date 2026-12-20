/**
 * ============================================================================
 * ALGORITHM 1 — Haversine great-circle distance
 * ============================================================================
 *
 * PURPOSE
 *   Compute the shortest distance over the Earth's surface between two
 *   latitude/longitude pairs, so MediReach can rank doctors and hospitals by
 *   how far they actually are from the patient.
 *
 * WHY HAVERSINE
 *   Treating latitude/longitude as a flat plane (Pythagoras) is wrong at
 *   country scale: one degree of longitude is ~111 km at the equator but only
 *   ~96 km at Delhi's latitude. Haversine models the Earth as a sphere and is
 *   numerically stable for the small distances we care about (2–50 km), unlike
 *   the spherical law of cosines which loses precision at short range.
 *
 * INPUT   a: { latitude, longitude }, b: { latitude, longitude }  (degrees)
 * OUTPUT  Distance in kilometres (non-negative float)
 *
 * MATHEMATICAL FORMULA
 *   Δφ = φ₂ − φ₁              (difference of latitudes, in radians)
 *   Δλ = λ₂ − λ₁              (difference of longitudes, in radians)
 *   a  = sin²(Δφ/2) + cos φ₁ · cos φ₂ · sin²(Δλ/2)
 *   c  = 2 · atan2(√a, √(1−a))
 *   d  = R · c                 where R = 6371.0088 km (Earth's mean radius)
 *
 * PSEUDOCODE
 *   FUNCTION haversine(lat1, lon1, lat2, lon2):
 *       φ1 ← toRadians(lat1);  φ2 ← toRadians(lat2)
 *       Δφ ← toRadians(lat2 − lat1)
 *       Δλ ← toRadians(lon2 − lon1)
 *       a  ← sin(Δφ/2)² + cos(φ1) × cos(φ2) × sin(Δλ/2)²
 *       c  ← 2 × atan2(sqrt(a), sqrt(1 − a))
 *       RETURN EARTH_RADIUS_KM × c
 *
 * COMPLEXITY  O(1) time, O(1) space.
 *
 * See documentation/algorithms/01-haversine.md for the flowchart and the
 * worked numerical example.
 */

import { EARTH_RADIUS_KM } from '@/config/constants';
import type { Coordinates } from '@/types/domain';

const DEG_TO_RAD = Math.PI / 180;

/** Convert degrees to radians. */
export function toRadians(degrees: number): number {
  return degrees * DEG_TO_RAD;
}

/**
 * Validate a coordinate pair. Returns false for NaN, out-of-range values and
 * the (0, 0) "null island" sentinel that broken geocoders emit — MediReach
 * must never present a fabricated distance, so invalid input is rejected
 * rather than silently coerced.
 */
export function isValidCoordinates(c: Coordinates | null | undefined): c is Coordinates {
  if (!c) return false;
  const { latitude, longitude } = c;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return false;
  if (latitude < -90 || latitude > 90) return false;
  if (longitude < -180 || longitude > 180) return false;
  if (latitude === 0 && longitude === 0) return false;
  return true;
}

/**
 * Great-circle distance between two points, in kilometres.
 *
 * @throws {RangeError} if either coordinate is invalid. Callers that may hold
 *   incomplete records should use {@link distanceKmOrNull} instead.
 */
export function haversineDistanceKm(a: Coordinates, b: Coordinates): number {
  if (!isValidCoordinates(a) || !isValidCoordinates(b)) {
    throw new RangeError('haversineDistanceKm: invalid coordinates');
  }

  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);
  const dLat = toRadians(b.latitude - a.latitude);
  const dLon = toRadians(b.longitude - a.longitude);

  const sinHalfDLat = Math.sin(dLat / 2);
  const sinHalfDLon = Math.sin(dLon / 2);

  const h =
    sinHalfDLat * sinHalfDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinHalfDLon * sinHalfDLon;

  // atan2 form stays accurate for very small h, where asin(sqrt(h)) would not.
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));

  return EARTH_RADIUS_KM * c;
}

/**
 * Distance in km, or null when either point lacks usable coordinates.
 * The UI renders "Distance unavailable" for null rather than inventing a value.
 */
export function distanceKmOrNull(
  a: Coordinates | null | undefined,
  b: Coordinates | null | undefined,
): number | null {
  if (!isValidCoordinates(a) || !isValidCoordinates(b)) return null;
  return haversineDistanceKm(a, b);
}

/** Round a distance to the precision the UI displays, avoiding false accuracy. */
export function roundDistance(km: number): number {
  return Math.round(km * 100) / 100;
}

/**
 * ============================================================================
 * Bounding-box prefilter
 * ============================================================================
 *
 * PURPOSE
 *   Haversine cannot use a B-tree index, so filtering a whole table by it
 *   forces a sequential scan. We first narrow candidates to a latitude/
 *   longitude rectangle that certainly contains the radius — an index range
 *   scan — then apply exact Haversine to the survivors.
 *
 *   The box is a superset of the circle, so this never drops a valid result
 *   (no false negatives); it only removes rows that cannot possibly qualify.
 *
 * FORMULA
 *   Δlat = radiusKm / 111.045
 *   Δlon = radiusKm / (111.045 · cos(latitude))     ← longitude degrees
 *                                                     shrink towards the poles
 *
 * @returns inclusive bounds, clamped to valid latitude/longitude ranges.
 */
export interface BoundingBox {
  minLatitude: number;
  maxLatitude: number;
  minLongitude: number;
  maxLongitude: number;
  /** True when the box spans the ±180° antimeridian and needs an OR predicate. */
  crossesAntimeridian: boolean;
}

/** Kilometres per degree of latitude (mean). */
const KM_PER_DEGREE_LAT = 111.045;

export function boundingBox(origin: Coordinates, radiusKm: number): BoundingBox {
  if (!isValidCoordinates(origin)) {
    throw new RangeError('boundingBox: invalid origin');
  }
  if (!Number.isFinite(radiusKm) || radiusKm <= 0) {
    throw new RangeError('boundingBox: radiusKm must be a positive number');
  }

  const deltaLat = radiusKm / KM_PER_DEGREE_LAT;

  // cos() approaches 0 at the poles, which would explode deltaLon; clamp so the
  // box degrades to "all longitudes" instead of producing Infinity.
  const cosLat = Math.cos(toRadians(origin.latitude));
  const deltaLon =
    Math.abs(cosLat) < 1e-6 ? 180 : radiusKm / (KM_PER_DEGREE_LAT * Math.abs(cosLat));

  const minLatitude = Math.max(-90, origin.latitude - deltaLat);
  const maxLatitude = Math.min(90, origin.latitude + deltaLat);

  const rawMinLon = origin.longitude - deltaLon;
  const rawMaxLon = origin.longitude + deltaLon;

  if (deltaLon >= 180) {
    return {
      minLatitude,
      maxLatitude,
      minLongitude: -180,
      maxLongitude: 180,
      crossesAntimeridian: false,
    };
  }

  const crossesAntimeridian = rawMinLon < -180 || rawMaxLon > 180;

  return {
    minLatitude,
    maxLatitude,
    // Wrap into [-180, 180]; the caller handles the split when crossing.
    minLongitude: rawMinLon < -180 ? rawMinLon + 360 : rawMinLon,
    maxLongitude: rawMaxLon > 180 ? rawMaxLon - 360 : rawMaxLon,
    crossesAntimeridian,
  };
}

/** True when `point` lies within `radiusKm` of `origin`. */
export function isWithinRadius(
  origin: Coordinates,
  point: Coordinates,
  radiusKm: number,
): boolean {
  const d = distanceKmOrNull(origin, point);
  return d !== null && d <= radiusKm;
}
