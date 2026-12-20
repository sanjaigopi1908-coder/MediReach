-- =============================================================================
-- MediReach — 0013: scope the self-edit guards to client sessions
-- =============================================================================
-- THE SHARED DEFECT
--
-- 0008's guard triggers open with `if public.is_admin() then return new; end if`
-- and otherwise raise. `is_admin()` reads the role of `auth.uid()`, which comes
-- from the request's JWT. Any writer without a JWT is therefore treated as a
-- user attempting to escalate their own privileges — including every
-- legitimate server-side writer. Three consequences, all of them silent or
-- misleading:
--
--   1. NO ADMINISTRATOR CAN EVER EXIST.
--      Self-registration as an administrator is deliberately impossible
--      (handle_new_user maps every requested role but 'doctor' to 'patient').
--      The documented bootstrap — "set role = 'admin' on its profiles row" —
--      is refused by guard_profile_self_update with "You cannot change your
--      own role", even when run as `postgres` in the SQL editor, because
--      auth.uid() is null there too. With no first administrator, doctor
--      verification, review moderation and platform statistics are all
--      permanently unreachable. scripts/seed-demo-accounts.mjs did not notice
--      because it never checked the error from its promotion UPDATE.
--
--   2. RATINGS NEVER UPDATE.
--      refresh_doctor_rating() (0007) is SECURITY INVOKER and updates
--      public.doctors. A patient inserting a review matches neither
--      doctors_update_own nor doctors_admin_update, so RLS reduces the UPDATE
--      to zero rows; were RLS to allow it, guard_doctor_self_update would
--      raise "Ratings are derived from patient reviews." Either way
--      rating_average and rating_count stay at zero forever.
--
--   3. THE AUTHENTICATION SERVICE WAS LOCKED OUT (fixed narrowly in 0012).
--      Same mechanism: GoTrue carries no JWT.
--
-- THE PRINCIPLE
--
-- These guards exist to stop a signed-in user editing fields that are not
-- theirs to edit. That is a statement about client sessions, so let them apply
-- to client sessions. PostgREST connects as `anon` or `authenticated`, and no
-- other role is reachable from a browser. Every other current_user is a
-- server-side path — a direct administrative connection, the service-role key,
-- or a SECURITY DEFINER routine running as its owner — and those are governed
-- by who holds the credential and by each routine's own checks, not by a
-- trigger guessing from a JWT.
--
-- Note current_user, not session_user: inside a SECURITY DEFINER function
-- current_user is the function's owner, which is exactly the distinction
-- wanted. auth.uid() is unsuitable here because it survives into SECURITY
-- DEFINER routines — it reports who made the request, not what is writing.
--
-- WHAT IS STILL FORBIDDEN
--   A browser session remains unable to change its own role, account status or
--   email_verified, and a doctor remains unable to verify themselves or edit
--   their own ratings. Those paths run as `authenticated`, so every check
--   below still applies to them. TC-INT-RLS-04 and TC-INT-RLS-05 assert it.
-- =============================================================================

create or replace function public.guard_profile_self_update()
returns trigger
language plpgsql
set search_path = public, extensions
as $$
begin
  -- Server-side writer: not a client session, so not a self-update.
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;

  if public.is_admin() then
    return new;
  end if;

  if new.role is distinct from old.role then
    raise exception 'You cannot change your own role.' using errcode = '42501';
  end if;

  if new.account_status is distinct from old.account_status then
    raise exception 'You cannot change your own account status.' using errcode = '42501';
  end if;

  if new.email_verified is distinct from old.email_verified then
    raise exception 'email_verified is managed by the authentication service.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create or replace function public.guard_doctor_self_update()
returns trigger
language plpgsql
set search_path = public, extensions
as $$
begin
  -- Server-side writer: the verify_doctor / moderate_review RPCs and
  -- refresh_doctor_rating all arrive here, each having made its own checks.
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;

  if public.is_admin() then
    return new;
  end if;

  if new.verification_status is distinct from old.verification_status
     or new.verified_at is distinct from old.verified_at
     or new.verified_by is distinct from old.verified_by
     or new.rejection_reason is distinct from old.rejection_reason then
    raise exception 'Verification status is set by an administrator.'
      using errcode = '42501';
  end if;

  if new.rating_average is distinct from old.rating_average
     or new.rating_count is distinct from old.rating_count then
    raise exception 'Ratings are derived from patient reviews.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Make the rating maintainer able to maintain ratings.
-- -----------------------------------------------------------------------------
-- SECURITY DEFINER so it runs as its owner: it then bypasses the RLS policies
-- on doctors (a reviewing patient is not the doctor and not an administrator)
-- and satisfies the client-session test in guard_doctor_self_update above.
-- This function writes only derived aggregates over public.reviews, so running
-- it as the owner grants no capability the caller could misuse: the figures it
-- writes are a pure function of rows that already exist.
create or replace function public.refresh_doctor_rating()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_doctor_id uuid := coalesce(new.doctor_id, old.doctor_id);
begin
  update public.doctors d
     set rating_average = coalesce(agg.avg_rating, 0),
         rating_count   = coalesce(agg.n, 0)
    from (
      select round(avg(rating)::numeric, 2) as avg_rating, count(*) as n
        from public.reviews
       where doctor_id = v_doctor_id
         and not is_hidden
    ) agg
   where d.id = v_doctor_id;

  return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- 0012's narrow exemption is now redundant.
-- -----------------------------------------------------------------------------
-- handle_user_email_confirmed() is a SECURITY DEFINER routine, so current_user
-- is its owner and the guard above already stands aside. The transaction-local
-- flag it used to set is no longer read by anything; setting a value nothing
-- consults is worse than not setting it, so it goes.
create or replace function public.handle_user_email_confirmed()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if new.email_confirmed_at is not null and old.email_confirmed_at is null then
    update public.profiles
       set email_verified = true
     where id = new.id;
  end if;
  return new;
end;
$$;

comment on function public.guard_profile_self_update() is
  'Stops a signed-in user editing role, account_status or email_verified on '
  'their own profile. Applies to client sessions (anon, authenticated) only; '
  'server-side writers are governed by credential holding, not by this guard.';

comment on function public.refresh_doctor_rating() is
  'Recomputes doctors.rating_average and rating_count from visible reviews. '
  'SECURITY DEFINER: the reviewing patient can write neither column directly.';
