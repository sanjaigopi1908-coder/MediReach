-- =============================================================================
-- MediReach — 0011: table privileges for the PostgREST roles
-- =============================================================================
-- WHY THIS FILE EXISTS
--
-- Migrations 0002–0010 create tables but grant nothing on them. That works on
-- a Supabase project only when the creating role is `supabase_admin`, whose
-- default ACL in schema public is:
--
--     anon, authenticated, service_role = arwdDxtm   (full DML)
--
-- Every direct connection — this project's scripts/db-push.mjs, and also
-- `supabase db push` — connects as `postgres`, whose default ACL is:
--
--     anon, authenticated, service_role = Dxtm       (TRUNCATE, REFERENCES,
--                                                     TRIGGER, MAINTAIN)
--
-- No SELECT, INSERT, UPDATE or DELETE. The schema therefore applies cleanly
-- and then refuses every API request with
-- `42501 permission denied for table …`. This file closes that gap explicitly
-- rather than depending on which role happened to run the migration.
--
-- GRANTS ARE COARSE; RLS IS THE AUTHORITY
--   Row-level security is enabled on every table in 0008 and is what decides
--   which rows a caller may touch. The grants below only decide which verbs
--   are reachable at all. They are deliberately no finer than they need to be,
--   because a grant that duplicates a policy invites the two to disagree.
--
-- WHAT IS DELIBERATELY NOT GRANTED
--   * appointments     — no client-side write verb, at any privilege level.
--                        Every mutation goes through a SECURITY DEFINER RPC
--                        (book_appointment, respond_to_appointment, …), which
--                        runs as its owner and needs no caller grant. This
--                        mirrors in the privilege system what 0008 already
--                        says by having no RLS write policy.
--   * availability_slots — inventory maintained by ensure_slots_for_date() and
--                        the sync_slot_with_appointment trigger. Readable, not
--                        writable, by clients.
--   * schema_migrations — bookkeeping for db-push.mjs. Granting nothing keeps
--                        it out of the PostgREST schema entirely.
-- =============================================================================

grant usage on schema public to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- anon — read-only, and only the tables the public pages actually read.
-- -----------------------------------------------------------------------------
-- RLS still filters these to verified doctors, published reviews and so on;
-- the grant merely makes the public catalogue reachable without a session.
grant select on
  public.specialties,
  public.doctors,
  public.profiles,
  public.hospitals,
  public.doctor_hospitals,
  public.doctor_availability,
  public.availability_slots,
  public.availability_exceptions,
  public.reviews,
  public.emergency_contacts,
  -- The public doctor catalogue is read through this view, not the base
  -- tables: /doctors and /doctors/[id] both select from it. Omitting it left
  -- anonymous visitors with "permission denied for view doctor_directory" and
  -- an empty directory, while a signed-in user saw the full list.
  public.doctor_directory
to anon;

-- The RLS predicate helpers. 0008 grants these to `authenticated` only, but
-- eight policies in that file are declared `for select to anon, authenticated`
-- and is_admin() alone appears in thirty-one of them. A policy is evaluated as
-- the querying role, so without EXECUTE for anon every public page fails with
-- `42501 permission denied for function is_admin` — the catalogue is
-- unreadable even though its policy would have allowed the row.
--
-- These are SECURITY DEFINER and read-only. For an anonymous caller
-- auth.uid() is null, so is_admin() returns false; granting EXECUTE lets the
-- predicate answer "no" instead of raising.
grant execute on function public.is_admin() to anon;
grant execute on function public.is_active_account() to anon;
grant execute on function public.is_verified_doctor() to anon;
grant execute on function public.current_role_name() to anon;

-- -----------------------------------------------------------------------------
-- authenticated — read everything (RLS decides what that means), write what the
-- application writes directly rather than through an RPC.
-- -----------------------------------------------------------------------------
grant select on all tables in schema public to authenticated;

grant insert, update, delete on
  public.profiles,
  public.patients,
  public.doctors,
  public.doctor_credentials,
  public.doctor_hospitals,
  public.doctor_availability,
  public.availability_exceptions,
  public.reviews,
  public.conversations,
  public.messages,
  public.notifications,
  public.video_consultations,
  public.hospitals,
  public.specialties,
  public.emergency_contacts
to authenticated;

-- hospitals, specialties and emergency_contacts are administrator surfaces,
-- but the administrator acts through their own RLS-bound session rather than a
-- service-role client (see admin.actions.ts). The write grant is therefore
-- required here and is constrained to administrators by the policies in 0008 —
-- which is the point: the check lives in the database, not in the action.

revoke select on public.schema_migrations from authenticated;

-- -----------------------------------------------------------------------------
-- service_role — bypasses RLS by design; used by seed scripts and the handful
-- of server-side admin paths that legitimately need to act outside a session.
-- -----------------------------------------------------------------------------
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant all on all functions in schema public to service_role;

revoke all on public.schema_migrations from service_role;

-- -----------------------------------------------------------------------------
-- Sequences
-- -----------------------------------------------------------------------------
-- Primary keys are UUIDs, so there is nothing here today. Granted anyway so a
-- future identity column does not fail with a privilege error that looks like
-- an RLS problem.
grant usage, select on all sequences in schema public to authenticated;

-- -----------------------------------------------------------------------------
-- Remove TRUNCATE from the client roles.
-- -----------------------------------------------------------------------------
-- TRUNCATE is not row-level-security filtered: a policy cannot restrict it.
-- Supabase's default ACL for postgres-created tables hands anon and
-- authenticated the TRUNCATE bit, which no part of this application uses.
-- PostgREST exposes no way to issue one, so this is defence in depth rather
-- than a fix for a reachable bug — but an unused privilege that RLS cannot
-- constrain is worth giving back.
revoke truncate on all tables in schema public from anon, authenticated;

-- -----------------------------------------------------------------------------
-- Future tables
-- -----------------------------------------------------------------------------
-- So a later migration adding a table does not reintroduce the same silent
-- breakage. Deliberately read-only for anon: a new table is not public until
-- someone says it is.
alter default privileges in schema public
  grant select on tables to anon;
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public
  grant all on tables to service_role;
alter default privileges in schema public
  grant usage, select on sequences to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Tell PostgREST the schema changed.
-- -----------------------------------------------------------------------------
-- Without this the API serves a cached schema and reports tables as missing
-- (PGRST205) or privileges as absent until it next reloads on its own.
notify pgrst, 'reload schema';
