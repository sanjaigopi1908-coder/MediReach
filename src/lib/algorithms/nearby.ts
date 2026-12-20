/**
 * ============================================================================
 * ALGORITHMS 2, 3, 7 — Nearby doctor search, nearby hospital search,
 *                      search-result sorting
 * ============================================================================
 *
 * The database does the coarse work (bounding-box index scan + the cheap
 * column filters); these functions do the exact distance computation, the
 * remaining predicate filtering and the ordering. Keeping them pure means the
 * ranking rules are unit-testable and identical wherever they run.
 */

import {
  distanceKmOrNull,
  isValidCoordinates,
  roundDistance,
} from './haversine';
import type {
  Coordinates,
  DoctorListing,
  DoctorSearchFilters,
  Hospital,
  HospitalSearchFilters,
} from '@/types/domain';

/* -------------------------------------------------------------------------- */
/* ALGORITHM 7 — Search-result sorting                                        */
/* -------------------------------------------------------------------------- */

/**
 * ALGORITHM 7 — Comparator factory for doctor results.
 *
 * PURPOSE  Order results by the patient's chosen criterion, with a stable,
 *          sensible tie-break so equal-scoring doctors do not shuffle between
 *          renders.
 *
 * KEY RULE: records with an unknown value sort LAST, never first. A doctor
 * whose coordinates we do not have must not appear above a doctor who is
 * genuinely 300 m away just because `null` happens to compare as small.
 *
 * ORDERING
 *   distance    ascending  distanceKm, then rating desc, then name
 *   rating      descending ratingAverage, then ratingCount desc, then name
 *               (a 5.0 from one review does not outrank a 4.8 from two hundred,
 *                because ratingCount breaks the tie)
 *   fee_asc     ascending  consultationFee, then rating desc
 *   fee_desc    descending consultationFee, then rating desc
 *   experience  descending experienceYears, then rating desc
 *
 * COMPLEXITY  O(n log n) via Array#sort.
 */
export type DoctorSortKey = NonNullable<DoctorSearchFilters['sortBy']>;

const isMissing = (v: number | null | undefined): boolean =>
  v === null || v === undefined || Number.isNaN(v);

/**
 * Push null/undefined to the end regardless of sort direction.
 *
 * Returns `null` to mean "undecided - keep applying tie-breaks", which covers
 * BOTH "both values present" and "both values missing". Returning 0 for the
 * both-missing case would short-circuit the comparator and leave equally
 * unlocated records in arbitrary input order.
 */
function nullsLast(a: number | null | undefined, b: number | null | undefined): number | null {
  const aMissing = isMissing(a);
  const bMissing = isMissing(b);
  if (aMissing && bMissing) return null; // undecided - fall through to tie-breaks
  if (aMissing) return 1;
  if (bMissing) return -1;
  return null; // both present - caller compares them
}

const byName = (a: DoctorListing, b: DoctorListing) => a.fullName.localeCompare(b.fullName);

const byRatingDesc = (a: DoctorListing, b: DoctorListing) =>
  b.ratingAverage - a.ratingAverage || b.ratingCount - a.ratingCount;

export function doctorComparator(sortBy: DoctorSortKey) {
  return (a: DoctorListing, b: DoctorListing): number => {
    switch (sortBy) {
      case 'distance': {
        const n = nullsLast(a.distanceKm, b.distanceKm);
        if (n !== null) return n;
        // Both missing: there is no distance to compare, so tie-break only.
        if (isMissing(a.distanceKm) || isMissing(b.distanceKm)) {
          return byRatingDesc(a, b) || byName(a, b);
        }
        return a.distanceKm! - b.distanceKm! || byRatingDesc(a, b) || byName(a, b);
      }
      case 'rating':
        return byRatingDesc(a, b) || byName(a, b);
      case 'fee_asc':
        return a.consultationFee - b.consultationFee || byRatingDesc(a, b) || byName(a, b);
      case 'fee_desc':
        return b.consultationFee - a.consultationFee || byRatingDesc(a, b) || byName(a, b);
      case 'experience':
        return b.experienceYears - a.experienceYears || byRatingDesc(a, b) || byName(a, b);
      default:
        return byName(a, b);
    }
  };
}

export function sortDoctors(doctors: DoctorListing[], sortBy: DoctorSortKey): DoctorListing[] {
  return [...doctors].sort(doctorComparator(sortBy));
}

/* -------------------------------------------------------------------------- */
/* ALGORITHM 2 — Nearby doctor search                                         */
/* -------------------------------------------------------------------------- */

/**
 * ALGORITHM 2 — Filter and rank doctors for a patient's search.
 *
 * PURPOSE   Produce the final result list from candidate rows.
 * INPUT     candidates (rows already narrowed by the database), filters
 * OUTPUT    DoctorListing[] annotated with distanceKm and ordered
 *
 * STEP-BY-STEP
 *   1. Drop any doctor who is not `verified` — unverified doctors are never
 *      bookable and must not appear in search results.
 *   2. Annotate each candidate with its Haversine distance from the origin
 *      (null when either side lacks coordinates).
 *   3. Apply the radius filter, but ONLY to doctors whose distance is known.
 *      A doctor with no coordinates is excluded from a radius search entirely
 *      rather than being shown with an invented distance.
 *   4. Apply the remaining predicates: text query, specialty, max fee,
 *      minimum rating, video-only, accepting-patients.
 *   5. Sort with ALGORITHM 7.
 *
 * PSEUDOCODE
 *   FUNCTION searchDoctors(candidates, filters):
 *       results ← []
 *       FOR EACH d IN candidates:
 *           IF d.verificationStatus ≠ 'verified' THEN CONTINUE
 *           d.distanceKm ← haversine(filters.origin, d.coordinates)   // or NULL
 *           IF filters.origin AND filters.radiusKm:
 *               IF d.distanceKm IS NULL OR d.distanceKm > radiusKm THEN CONTINUE
 *           IF NOT matchesPredicates(d, filters) THEN CONTINUE
 *           APPEND d TO results
 *       RETURN sort(results, filters.sortBy)
 *
 * COMPLEXITY  O(n) filtering + O(n log n) sorting.
 */
export function annotateDistance<T extends { latitude: number | null; longitude: number | null }>(
  rows: T[],
  origin: Coordinates | null | undefined,
): (T & { distanceKm: number | null })[] {
  const validOrigin = isValidCoordinates(origin) ? origin : null;

  return rows.map((row) => {
    const point =
      row.latitude !== null && row.longitude !== null
        ? { latitude: row.latitude, longitude: row.longitude }
        : null;

    const raw = validOrigin ? distanceKmOrNull(validOrigin, point) : null;
    return { ...row, distanceKm: raw === null ? null : roundDistance(raw) };
  });
}

function matchesTextQuery(doctor: DoctorListing, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const haystack = [
    doctor.fullName,
    doctor.specialtyName ?? '',
    doctor.qualifications,
    doctor.clinicName ?? '',
    doctor.city ?? '',
  ]
    .join(' ')
    .toLowerCase();
  // Every whitespace-separated term must appear (AND semantics), so
  // "cardio delhi" does not match a Delhi dermatologist.
  return needle.split(/\s+/).every((term) => haystack.includes(term));
}

export function searchDoctors(
  candidates: DoctorListing[],
  filters: DoctorSearchFilters = {},
): DoctorListing[] {
  const origin = isValidCoordinates(filters.origin) ? filters.origin : null;
  const radiusKm = filters.radiusKm;

  const withDistance: DoctorListing[] = candidates.map((d) => {
    const point =
      d.latitude !== null && d.longitude !== null
        ? { latitude: d.latitude, longitude: d.longitude }
        : null;
    const raw = origin ? distanceKmOrNull(origin, point) : null;
    return { ...d, distanceKm: raw === null ? null : roundDistance(raw) };
  });

  const filtered = withDistance.filter((d) => {
    // 1. Only verified doctors are discoverable.
    if (d.verificationStatus !== 'verified') return false;

    // 2. Radius: unknown distance is excluded, never guessed.
    if (origin && radiusKm !== undefined) {
      const dist = d.distanceKm ?? null;
      if (dist === null || dist > radiusKm) return false;
    }

    // 3. Remaining predicates.
    if (filters.specialtySlug && d.specialtySlug !== filters.specialtySlug) return false;
    if (filters.query && !matchesTextQuery(d, filters.query)) return false;
    if (filters.maxFee !== undefined && d.consultationFee > filters.maxFee) return false;
    if (filters.minRating !== undefined) {
      // A doctor with no reviews cannot satisfy a minimum-rating filter.
      if (d.ratingCount === 0 || d.ratingAverage < filters.minRating) return false;
    }
    if (filters.videoOnly && !d.offersVideo) return false;
    if (filters.availableOnly && !d.isAcceptingPatients) return false;

    return true;
  });

  return sortDoctors(filtered, filters.sortBy ?? (origin ? 'distance' : 'rating'));
}

/* -------------------------------------------------------------------------- */
/* ALGORITHM 3 — Nearby hospital search                                       */
/* -------------------------------------------------------------------------- */

/**
 * ALGORITHM 3 — Filter and rank hospitals.
 *
 * Mirrors ALGORITHM 2, with two healthcare-specific rules:
 *
 *   - Hospitals always have coordinates (NOT NULL in the schema), so a null
 *     distance here means the ORIGIN is missing, not the hospital.
 *   - `emergencyOnly` matches on `emergencyVerified`, NOT on `hasEmergency`.
 *     An unverified emergency claim must never route a patient in crisis to a
 *     facility that may not have an emergency department.
 *
 * Results are ordered by distance when an origin is known, otherwise by name.
 */
export function searchHospitals(
  candidates: Hospital[],
  filters: HospitalSearchFilters = {},
): Hospital[] {
  const origin = isValidCoordinates(filters.origin) ? filters.origin : null;

  const withDistance = candidates.map((h) => {
    const raw = origin
      ? distanceKmOrNull(origin, { latitude: h.latitude, longitude: h.longitude })
      : null;
    return { ...h, distanceKm: raw === null ? null : roundDistance(raw) };
  });

  const filtered = withDistance.filter((h) => {
    if (origin && filters.radiusKm !== undefined) {
      if (h.distanceKm === null || h.distanceKm > filters.radiusKm) return false;
    }
    if (filters.types && filters.types.length > 0 && !filters.types.includes(h.type)) return false;

    // Emergency filter keys off VERIFIED emergency services only.
    if (filters.emergencyOnly && !h.emergencyVerified) return false;

    if (filters.query) {
      const needle = filters.query.trim().toLowerCase();
      const haystack = `${h.name} ${h.addressLine} ${h.city} ${h.state}`.toLowerCase();
      if (!needle.split(/\s+/).every((t) => haystack.includes(t))) return false;
    }
    return true;
  });

  return filtered.sort((a, b) => {
    const n = nullsLast(a.distanceKm, b.distanceKm);
    if (n !== null) return n;
    if (!isMissing(a.distanceKm) && !isMissing(b.distanceKm) && a.distanceKm !== b.distanceKm) {
      return a.distanceKm! - b.distanceKm!;
    }
    // Equal distance, or no origin supplied at all: order by name.
    return a.name.localeCompare(b.name);
  });
}

/** Page an already-filtered, already-sorted list. */
export function paginate<T>(items: T[], page: number, pageSize: number) {
  const safePage = Math.max(1, Math.floor(page));
  const start = (safePage - 1) * pageSize;
  const slice = items.slice(start, start + pageSize);
  return {
    items: slice,
    total: items.length,
    page: safePage,
    pageSize,
    hasMore: start + pageSize < items.length,
  };
}
