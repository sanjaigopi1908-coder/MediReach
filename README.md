# MediReach

**Healthcare, Just a Reach Away** — a full-stack healthcare web application for
discovering verified doctors, booking appointments, consulting by video and
finding nearby hospitals.

Built as an academic Software Engineering project.

---

## Status

| Check | Command | Result |
|---|---|---|
| TypeScript | `npm run typecheck` | clean |
| ESLint | `npm run lint` | clean |
| Unit tests | `npm run test` | 118 passing |
| SQL grammar (PostgreSQL 18, incl. PL/pgSQL bodies) | `npm run db:check` | 362 statements parse |
| `.select()` columns vs. schema | `npm run db:columns` | 166 references match |
| Production build | `npm run build` | green |
| Integration tests | `npm run test:integration` | **20 passing** against a live database |

Run everything except the build and integration tests with `npm run verify`.

### What executing the integration suite changed

The suite had never run: no Docker daemon and no `psql` client were available
where this was built, so row-level security, the triggers and the exclusion
constraint were *parse-verified and reasoned about, but not executed*. It has
now been run against a hosted Supabase project — see
[`SETUP-HOSTED.md`](SETUP-HOSTED.md) — and it found six defects that parsing
and reasoning had both missed. Every one was a silent failure; not one raised
an error a user or a log would have surfaced.

| # | Defect | Fixed in |
|---|---|---|
| 1 | `starts_at::date` in an index expression — `timestamptz::date` is STABLE, so the migration simply would not apply | `0004` |
| 2 | No table privileges for `anon`/`authenticated`/`service_role`: the schema assumed it would be applied as `supabase_admin`, but every direct connection is `postgres`, whose default ACL grants no DML. Every API call returned `42501` | `0011` |
| 3 | `guard_profile_self_update` refused the authentication service's own `email_verified` sync, so **every sign-up failed** with `Database error creating new user` | `0012` |
| 4 | **No administrator could ever exist.** Self-registration as admin is deliberately impossible, and every promotion path — including the one this README documented — was refused by the same guard. Verification, moderation and statistics were unreachable | `0013` |
| 5 | `refresh_doctor_rating` ran as the caller, so `rating_average` and `rating_count` could never update | `0013` |
| 6 | **The public doctor directory returned nothing to anyone.** `doctor_directory` and `search_doctors_nearby` both join `profiles`, which has no public read policy. Product discovery — the core of the application — was silently unavailable | `0014` |

Defects 3 to 6 share one root cause: a guard or policy written as though every
writer is a browser session, so each legitimate server-side writer was treated
as a user escalating their own privileges. `0013` states the rule those guards
should have followed and applies it in one place.

Fixing 6 deliberately did **not** add a public read policy to `profiles`: that
would publish every verified doctor's e-mail and phone number. The curated
view is the access boundary instead. See the file for the reasoning.

Three further silent failures lived in the tooling rather than the schema —
a specialty slug that matched nothing, an `UPDATE` of a row that is never
created by the trigger, and an `ON CONFLICT` naming a constraint that does not
exist — each reported as success because no caller checked the error. The
seed script and the integration fixtures now check every one.

---

## Stack

| Layer | Technology |
|---|---|
| Presentation | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Lucide |
| Application | Next.js Server Actions and Route Handlers, Zod validation |
| Data | Supabase — PostgreSQL, Auth, Storage, Realtime, row-level security |
| Location | Browser Geolocation API, Haversine great-circle distance |
| Video | WebRTC (`getUserMedia`); a signalling provider is pluggable |
| Hosting | Vercel (application), Supabase Cloud (database) |

Three-tier client–server architecture. The database is the authority on access
control, not the application.

---

## Getting started

```bash
git clone <your-repo-url>
cd MediReach
npm install
cp .env.example .env.local      # then fill it in — see below
npm run dev
```

Open <http://localhost:3000>.

### Environment variables

| Variable | Where it is used | Secret? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | browser + server | no |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | browser + server | no — RLS-bound |
| `SUPABASE_SERVICE_ROLE_KEY` | server only | **yes — bypasses RLS entirely** |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | browser | no, but restrict it by HTTP referrer |
| `NEXT_PUBLIC_SITE_URL` | auth redirects | no |

**The service-role key must never carry a `NEXT_PUBLIC_` prefix.** Anything so
prefixed is inlined into the JavaScript bundle and served to every visitor.
`src/config/env.server.ts` imports `server-only` so a client component that
reaches for it fails at build time rather than leaking it.

`SKIP_ENV_VALIDATION=1` lets `next build` run without real credentials. It only
moves the failure from build time to run time; never set it in production.

### Database setup

**No Docker?** Use a hosted Supabase project —
[`SETUP-HOSTED.md`](SETUP-HOSTED.md) walks through it end to end. Once you have
the project's four values, setup is one command:

```bash
npm run setup:hosted    # writes .env.local, applies migrations + seed, creates demo accounts
```

Otherwise:

```bash
# Local, with Docker:
npx supabase start
npx supabase db reset           # applies database/migrations, then database/seed

# Or against a hosted project: run each file in database/migrations in
# numeric order in the SQL editor, then the files in database/seed.
```

Then, optionally, create clearly-labelled demonstration accounts:

```bash
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run seed:demo
```

The script refuses a non-localhost URL unless you pass `--confirm-remote`.
Every account it creates is fictional and labelled `[DEMO]`.

---

## Project layout

```
database/
  migrations/      0001…0010, applied in numeric order
  seed/            reference data (specialties) and [DEMO] hospitals
src/
  app/
    (public)/      landing, doctors, hospitals, specialties, about, legal, emergency
    (auth)/        login, registration, password reset
    (patient)/     patient dashboard, appointments, profile, settings
    (doctor)/      doctor dashboard, requests, calendar, availability, reviews
    (admin)/       verification, patients, hospitals, specialties, monitoring, moderation
    (app)/         messaging, notifications, video consultations
    book/          the booking wizard
  components/
    ui/            design-system primitives
    domain/        booking, availability, verification, moderation …
    layout/        public navbar/footer, dashboard shell
  lib/
    algorithms/    the eight documented algorithms
    supabase/      browser, server, admin and middleware clients
    validation/    Zod schemas shared by forms, actions and the database
  services/        data access (*.service.ts) and mutations (*.actions.ts)
scripts/           SQL and column verification, demo seeding
tests/
  unit/            118 executed tests
  integration/     written, never executed — requires a live database
```

---

## Architecture notes

### Authorization is three layers deep, and only one of them counts

1. **PostgreSQL row-level security and `SECURITY DEFINER` functions.** This is
   the authority. `is_admin()` reads the role from `profiles`, not from a JWT
   claim the client could edit.
2. **Server Actions** re-validate input and return readable errors.
3. **The UI** decides what to render.

Delete layers 2 and 3 and the system is still secure. Delete layer 1 and it is
not. That is why no privileged operation is a table write guarded by an `if`.

### Double booking is prevented three independent ways

1. `UNIQUE(doctor_id, starts_at)` on the slot inventory.
2. `SELECT … FOR UPDATE` inside `book_appointment()`, which serialises
   concurrent attempts on the same slot.
3. A GiST `EXCLUDE` constraint rejecting overlapping active appointments for
   one doctor.

Intervals are **half-open** — `[start, end)` — consistently in SQL
(`tstzrange(..., '[)')`) and TypeScript, so an appointment ending at 10:30 and
one starting at 10:30 do not collide. TC-BOOK-23 asserts exactly this.

### Appointments have no RLS write policy

Every mutation goes through an RPC. There is no path for a client to insert or
update an appointment row directly; TC-INT-RLS-03 asserts the insert is refused
with `42501`.

---

## Deployment

### Supabase

1. Create a project; note the URL, anon key and service-role key.
2. Run `database/migrations/*.sql` in numeric order, then `database/seed/*.sql`.
3. Create two Storage buckets: `avatars` (public) and `doctor-credentials`
   (**private**). `0010_storage.sql` creates the object policies.
4. Under Authentication → URL Configuration set the site URL and add
   `https://<your-domain>/auth/callback` as a redirect URL.

### Vercel

1. Import the repository.
2. Add the environment variables from the table above. Set
   `SUPABASE_SERVICE_ROLE_KEY` as a **server-side** variable only.
3. Deploy. The build command is the default `next build`.

### After deploying

- Register a doctor account and confirm it is **not** publicly listed until an
  administrator approves it.
- Promote one account to administrator by setting `role = 'admin'` on its
  `profiles` row; self-service administrator registration is deliberately
  impossible.
- Confirm the emergency filter on `/hospitals` returns nothing until a hospital
  has `emergency_verified = true` with a recorded source.

### Troubleshooting

| Symptom | Cause |
|---|---|
| Every query returns `[]` | RLS is on and the request is unauthenticated, or the user genuinely has no rows. Check the browser is sending the session cookie. |
| `Property 'x' does not exist on type 'never'` | A row shape was declared with `interface`. supabase-js needs `type` aliases — an interface has no implicit index signature. |
| Build fails on `searchParams` | Cache Components refuses a route that reads `searchParams` outside `<Suspense>`. Move the `await` into a suspended child. |
| A signed-in dashboard fails to prerender | Expected. Those layouts set `export const instant = false`. |
| `42501` from an admin action | The account's `profiles.role` is not `admin`. The database checks the table, not the session. |

---

## Safety commitments

These are properties of the code, not aspirations:

- **No invented clinical data.** Demonstration hospitals carry `[DEMO]` and
  `is_demo_record = true`; demonstration doctors say in their own bio that they
  are fictional.
- **No unverified emergency claims.** `emergency_verified` cannot be set
  without naming the source it was checked against — enforced by a Zod refine
  *and* a CHECK constraint. The emergency filter matches verified records only,
  so with demo data alone it correctly returns nothing and says so.
- **No fabricated distances.** A doctor without coordinates is excluded from
  distance search and their profile says so, rather than showing a plausible
  number.
- **No medical advice.** MediReach makes no diagnosis. Text that could be read
  as triage is a routing safeguard to emergency services, never an assessment.
- **112 is always one tap away** — in the navbar, the footer, the booking
  review step, every appointment page and the consultation room.
- **No unexecuted test is reported as passing.** The integration suite skips
  when no database is configured.
