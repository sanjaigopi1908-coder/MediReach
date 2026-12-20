# Algorithms 2, 3 & 7 — Nearby Search & Result Sorting

**Implementation:** `src/lib/algorithms/nearby.ts`  
**Unit tests:** `tests/unit/search.test.ts`

## Algorithm 2 — Nearby Doctor Search (`searchDoctors`)

1. **Verification Gate:** Rejects any candidate where `verificationStatus !== 'verified'`. Unverified or rejected doctors are never discoverable or bookable.
2. **Distance Annotation:** Computes Haversine distance (`roundDistance(km)` to 2 decimal places) from `filters.origin` when valid; otherwise sets `distanceKm = null`.
3. **Radius Filtering:** When both `origin` and `radiusKm` are present, excludes doctors with `distanceKm === null` or `distanceKm > radiusKm` (never guesses missing coordinates).
4. **Predicate Filtering:**
   - `specialtySlug`: exact match on specialty slug.
   - `query`: multi-term whitespace-split **AND** search across `fullName`, `specialtyName`, `qualifications`, `clinicName`, and `city`.
   - `maxFee`: `consultationFee <= maxFee`.
   - `minRating`: requires `ratingCount > 0 && ratingAverage >= minRating`.
   - `videoOnly`: requires `offersVideo === true`.
   - `availableOnly`: requires `isAcceptingPatients === true`.
5. **Ranking:** Delegates to Algorithm 7 (`sortDoctors`), defaulting to `'distance'` when `origin` is provided or `'rating'` otherwise.

## Algorithm 3 — Nearby Hospital Search (`searchHospitals`)

Mirrors Algorithm 2 with healthcare-specific safety rules:
- Hospitals enforce `NOT NULL` coordinates in the database schema (`0003_specialties_doctors.sql`).
- `emergencyOnly` filters strictly on `emergencyVerified === true` (which requires both `hasEmergency` and a recorded `emergencyVerifiedSource` in SQL), **never** on the unverified `hasEmergency` claim.
- Sorts by `distanceKm` ascending (unknown origin/missing distances last), then alphabetically by `name`.

## Algorithm 7 — Search-Result Sorting (`doctorComparator` / `sortDoctors`)

Uses a `nullsLast` helper so records missing a coordinate never float to the top of distance-sorted results. Returning `null` (undecided) when both values are missing ensures tie-breakers still run deterministically.

| `sortBy` | Primary Key | Tie-Breaker 1 | Tie-Breaker 2 |
|---|---|---|---|
| `distance` | `distanceKm` asc (nulls last) | `ratingAverage` desc, `ratingCount` desc | `fullName` asc |
| `rating` | `ratingAverage` desc, `ratingCount` desc | `fullName` asc | — |
| `fee_asc` | `consultationFee` asc | `ratingAverage` desc, `ratingCount` desc | `fullName` asc |
| `fee_desc` | `consultationFee` desc | `ratingAverage` desc, `ratingCount` desc | `fullName` asc |
| `experience` | `experienceYears` desc | `ratingAverage` desc, `ratingCount` desc | `fullName` asc |

## Complexity

- **Filtering:** $O(n)$ over database-narrowed candidates.
- **Sorting:** $O(n \log n)$ via `Array.prototype.sort` on a shallow copy (non-mutating).
