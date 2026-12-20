# Integration tests

These tests run against a **real PostgreSQL database** with the MediReach
migrations applied. They are the only way to verify the things unit tests
cannot: row-level security policies, triggers, the GiST exclusion constraint,
and the concurrency behaviour of `book_appointment()`.

## Status in this repository

**They have not been executed.** No Docker daemon or `psql` client was
available on the machine this project was built on, so no database could be
started. The suite below is written and will run, but every claim it makes is
currently *unverified*.

This is recorded here rather than quietly omitted, because "the tests exist"
and "the tests passed" are different statements and only the first is true.

What *has* been verified without a database:

| Check | Command | Result |
|---|---|---|
| SQL syntax + PL/pgSQL bodies, via the real PostgreSQL 18 grammar | `npm run db:check` | 329 statements parse |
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
