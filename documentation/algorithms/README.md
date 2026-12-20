# MediReach Algorithms

All eight documented algorithms live as pure, side-effect-free TypeScript functions under `src/lib/algorithms/` and are covered by 118 unit tests in `tests/unit/`. Database counterparts (for coarse spatial prefiltering, slot materialization, concurrency locking, and Row Level Security) reside in `database/migrations/`.

| # | Algorithm | Source Module | Documentation |
|---|---|---|---|
| 1 | Haversine great-circle distance & bounding-box prefilter | `src/lib/algorithms/haversine.ts` | [01-haversine.md](01-haversine.md) |
| 2 | Nearby doctor search | `src/lib/algorithms/nearby.ts` | [02-nearby-search.md](02-nearby-search.md) |
| 3 | Nearby hospital search | `src/lib/algorithms/nearby.ts` | [02-nearby-search.md](02-nearby-search.md) |
| 4 | Doctor availability checking | `src/lib/algorithms/scheduling.ts` | [03-scheduling-and-booking.md](03-scheduling-and-booking.md) |
| 5 | Appointment slot allocation | `src/lib/algorithms/scheduling.ts` | [03-scheduling-and-booking.md](03-scheduling-and-booking.md) |
| 6 | Appointment conflict detection | `src/lib/algorithms/scheduling.ts` | [03-scheduling-and-booking.md](03-scheduling-and-booking.md) |
| 7 | Search-result sorting | `src/lib/algorithms/nearby.ts` | [02-nearby-search.md](02-nearby-search.md) |
| 8 | Three-layer role-based authorization | `src/lib/algorithms/authorization.ts` | [04-authorization.md](04-authorization.md) |
