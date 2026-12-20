# MediReach database

PostgreSQL 15+ (Supabase). Apply the migrations in numeric order.

| File | Contents |
|---|---|
| `0001_extensions_and_enums.sql` | `pgcrypto`, `btree_gist`, `pg_trgm`; all enum types; `set_updated_at()` |
| `0002_profiles.sql` | `profiles`, `patients`, `emergency_contacts`, `notifications`, auth-bridge triggers |
| `0003_specialties_doctors.sql` | `specialties`, `doctors`, `doctor_credentials`, `hospitals`, `doctor_hospitals` |
| `0004_availability.sql` | `doctor_availability`, `availability_exceptions`, `availability_slots`, slot generator |
| `0005_appointments.sql` | `appointments`, overlap exclusion constraints, status state machine |
| `0006_booking_functions.sql` | `book_appointment()` and the rest of the appointment lifecycle |
| `0007_reviews_messaging_notifications.sql` | `reviews`, `conversations`, `messages`, `video_consultations` |
| `0008_rls_policies.sql` | **Row Level Security — the security boundary** |
| `0009_search_and_views.sql` | `haversine_km()`, nearby-search RPCs, `doctor_directory`, admin RPCs |
| `0010_storage.sql` | Storage buckets and object policies |

## Applying

With the Supabase CLI against a linked project:

```bash
supabase db push
```

Or paste each file, in order, into the Supabase dashboard SQL editor.

Then load reference data:

```bash
psql "$DATABASE_URL" -f database/seed/0001_reference_data.sql
```

`database/seed/0002_demo_hospitals.sql` contains **fictional** records for
development only. Do not load it in production.

## Verifying the SQL

The migrations are parsed against the real PostgreSQL grammar (libpg-query),
including every PL/pgSQL function body:

```bash
npm run db:check
```

This is a **syntax and PL/pgSQL structure check, not an execution test.** It
cannot catch a missing column or a policy that is logically wrong. Those are
covered by the integration tests in `tests/integration`, which require a live
database.

## How double booking is prevented

Three independent mechanisms, any one of which would be sufficient:

1. `UNIQUE (doctor_id, starts_at)` on `availability_slots` — one inventory row
   per doctor per start time.
2. `SELECT … FOR UPDATE` on that slot row inside `book_appointment()` — two
   concurrent transactions serialise; the second sees `status = 'booked'` and is
   rejected with a friendly message.
3. A GiST `EXCLUDE` constraint on `appointments` — two overlapping `pending` or
   `confirmed` appointments for one doctor are structurally impossible, even for
   a direct `INSERT` by a developer with database access.

Intervals are half-open `[start, end)` throughout, in both SQL and TypeScript,
so back-to-back appointments do not collide.
