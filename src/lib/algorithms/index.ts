/**
 * The eight documented MediReach algorithms.
 * Each is pure, side-effect free and covered by tests in tests/unit.
 *
 *   1. Haversine distance ............ haversine.ts
 *   2. Nearby doctor search .......... nearby.ts
 *   3. Nearby hospital search ........ nearby.ts
 *   4. Availability checking ......... scheduling.ts
 *   5. Slot allocation ............... scheduling.ts
 *   6. Conflict detection ............ scheduling.ts
 *   7. Search-result sorting ......... nearby.ts
 *   8. Role-based authorization ...... authorization.ts
 */
export * from './haversine';
export * from './nearby';
export * from './scheduling';
export * from './authorization';
