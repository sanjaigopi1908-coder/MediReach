# Integration tests

These tests run against a **real PostgreSQL database** with the MediReach
migrations applied. They are the only way to verify the things unit tests
cannot: row-level security policies, triggers, the GiST exclusion constraint,
and the concurrency behaviour of `book_appointment()`.

## Status in this repository

**They have been executed: 20 passing.** They were run against a hosted
Supabase project, since no Docker daemon or `psql` client is available here —
[`SETUP-HOSTED.md`](../../SETUP-HOSTED.md) has the procedure.

Running them was worth it. The suite found six schema defects that parsing and
careful reading had both missed, including one that made every sign-up fail,
one that made an administrator account impossible to create, and one that left
the public doctor directory empty for every visitor. The README's status
section lists all six. Each was a silent failure.

Two of the suite's own tests were also passing vacuously and are now real:

- **TC-INT-RLS-05** asserted that a doctor cannot verify themselves, but the
  fixture never created a `doctors` row — `handle_new_user()` creates one for
  a patient, not a doctor, because `registerDoctor` does that in the
  application. The UPDATE therefore matched zero rows, which PostgREST reports
  as success, so the test passed without exercising the guard at all.
- **TC-INT-AUTH-03/05** created an "administrator" by passing
  `role: 'admin'` in user metadata, which `handle_new_user()` deliberately
  ignores — self-assignment of the administrator role must be impossible. The
  fixture was a patient, and the RPCs refused it correctly. `createUser` now
  promotes through the service client, as the seed script does.

A test that cannot fail is worse than a missing one, because it is believed.

What was verified without a database, and still is:

| Check | Command | Result |
|---|---|---|
| SQL syntax + PL/pgSQL bodies, via the real PostgreSQL 18 grammar | `npm run db:check` | 362 statements parse |
| Every column named in a `.select()` exists | `npm run db:columns` | 166 references match |
| Pure algorithm behaviour | `npm run test` | 118 tests pass |

## Running them

```bash
# 1. Start a local Supabase stack (needs Docker)
npx supabase start

# 2. Apply migrations and reference data
npx supabase db reset

# 3. Point the tests at it
export TEST_SUPABASE_URL="http://127.0.0.1:54321"
export TEST_SUPABASE_ANON_KEY="<anon key printed by supabase start>"
export TEST_SUPABASE_SERVICE_ROLE_KEY="<service_role key printed by supabase start>"

# 4. Run
npm run test:integration
```

Without those three variables the suite **skips** rather than fails. A skipped
test is honest; a test that passes because it never ran is not.

## What each file covers

- `rls.test.ts` — that a patient cannot read another patient's appointments,
  that a doctor sees only their own, and that `appointments` rejects a direct
  insert (there is no RLS insert policy; all writes go through RPCs).
- `booking.test.ts` — that two concurrent bookings of the same slot produce
  exactly one appointment, that the exclusion constraint rejects overlaps, and
  that the status state machine refuses invalid transitions.
- `authorization.test.ts` — that `verify_doctor`, `set_account_status` and
  `moderate_review` raise `42501` for a non-administrator, and that a doctor
  cannot set their own `verification_status`.
