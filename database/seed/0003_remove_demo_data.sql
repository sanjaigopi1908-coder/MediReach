-- =============================================================================
-- 0003 — remove every demo record, leaving only real data
--
-- Run this when the app goes from demonstration to real use. It is the exact
-- inverse of 0002_demo_hospitals.sql and scripts/seed-demo-accounts.mjs.
--
-- READ THIS BEFORE RUNNING IT -----------------------------------------------
--
--   1. IT DELETES EVERY DOCTOR. All six doctors on this deployment are demo
--      records; there are no real ones yet. After this runs, /doctors is
--      empty, nobody can be booked, and no video consultation can be started,
--      until real doctors register and an administrator verifies them. That
--      is the honest state of a new directory, not a fault.
--
--   2. IT DELETES THE ONLY ADMINISTRATOR, admin@demo.medireach.test.
--      ADMIN_BOOTSTRAP_EMAILS is not set on this deployment, so there is no
--      other way back into /admin — the screen that verifies doctors and
--      confirms emergency departments. Make yourself an admin FIRST:
--
--        a. Register at /register with your own email.
--        b. Run, with your email:
--             update public.profiles set role = 'admin'
--              where email = 'you@example.com';
--        c. Sign in at /admin and check it works.
--        d. Only then run step 3 below.
--
--   3. Deleting the accounts themselves is NOT done by this file. Rows in
--      auth.users are not writable from here; they go through the Supabase
--      dashboard (Authentication → Users → filter "demo.medireach.test" →
--      select → Delete) or the admin API. profiles cascades from auth.users,
--      and doctors and patients cascade from profiles, so removing the nine
--      accounts removes everything account-side with them.
--
-- THIS CANNOT BE UNDONE. There is no soft delete and no recycle bin.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Step 0 — look before you leap. Run this SELECT on its own first.
-- -----------------------------------------------------------------------------
-- select 'hospital' as kind, name, id::text from public.hospitals where is_demo_record
-- union all
-- select 'account',  p.email, p.id::text from public.profiles p
--  where p.email like '%@demo.medireach.test'
-- order by kind, name;

-- -----------------------------------------------------------------------------
-- Step 1 — demo hospitals.
--
-- Keyed on is_demo_record, the column that exists for exactly this, and not
-- on the '[DEMO]' name prefix: a real hospital could be renamed to contain
-- that string, and the flag cannot be typed into by accident.
-- -----------------------------------------------------------------------------
delete from public.hospitals where is_demo_record;

-- -----------------------------------------------------------------------------
-- Step 2 — anything still pointing at a demo account.
--
-- Normally redundant, because deleting the accounts cascades. It is here for
-- the case where someone deletes the hospitals and doctors but leaves the
-- auth users in place, which would otherwise strand appointments and reviews
-- referring to nobody.
-- -----------------------------------------------------------------------------
delete from public.appointments a
 where exists (
   select 1 from public.profiles p
    where p.id in (a.patient_id, a.doctor_id)
      and p.email like '%@demo.medireach.test'
 );

delete from public.reviews r
 where exists (
   select 1 from public.profiles p
    where p.id in (r.patient_id, r.doctor_id)
      and p.email like '%@demo.medireach.test'
 );

-- -----------------------------------------------------------------------------
-- Step 3 — confirm. Every count below must be 0 except real_hospitals.
-- -----------------------------------------------------------------------------
select
  (select count(*) from public.hospitals where is_demo_record)              as demo_hospitals,
  (select count(*) from public.profiles
     where email like '%@demo.medireach.test')                              as demo_accounts,
  (select count(*) from public.doctors)                                     as doctors_remaining,
  (select count(*) from public.hospitals where is_active)                   as real_hospitals,
  (select count(*) from public.profiles where role = 'admin')               as admins_remaining;
