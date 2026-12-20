-- =============================================================================
-- MediReach — 0012: let the authentication service sync email_verified
-- =============================================================================
-- THE BUG
--
-- 0002 installs `handle_user_email_confirmed()` on auth.users, whose entire
-- job is to mirror a confirmed e-mail into profiles:
--
--     update public.profiles set email_verified = true where id = new.id;
--
-- 0008 installs `guard_profile_self_update()` BEFORE UPDATE on profiles, which
-- refuses exactly that change:
--
--     if new.email_verified is distinct from old.email_verified then
--       raise exception 'email_verified is managed by the authentication
--                        service.' using errcode = '42501';
--
-- The guard's own comment says email_verified belongs to Supabase Auth, and
-- then it blocks Supabase Auth. `is_admin()` does not rescue the case: GoTrue
-- runs with no JWT, so it returns false.
--
-- IMPACT
--   Every sign-up where the e-mail is confirmed fails. GoTrue reports only
--   `500 Database error creating new user`, because the exception surfaces
--   inside its transaction. It is not environment-specific and not a
--   privilege problem — it reproduces wherever both triggers are installed.
--
--   This is precisely the class of defect the integration suite was written
--   to catch and could not, having never been executed against a database.
--
-- THE FIX
--   Mark the authentication-sync path with a transaction-local setting that
--   only `handle_user_email_confirmed()` sets, and let the guard stand aside
--   for it. The user-facing prohibition is unchanged: a client session can
--   still never alter its own email_verified, because a client cannot set
--   this flag — it is written inside a SECURITY DEFINER function that does
--   nothing else.
--
--   `set_config(..., true)` is transaction-local, so the exemption cannot
--   outlive the statement that needed it or leak into another session.
-- =============================================================================

create or replace function public.handle_user_email_confirmed()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if new.email_confirmed_at is not null and old.email_confirmed_at is null then
    -- Opens the narrow exemption in guard_profile_self_update() below.
    -- Transaction-local: it is gone at commit.
    perform set_config('medireach.auth_email_sync', 'on', true);

    update public.profiles
       set email_verified = true
     where id = new.id;

    perform set_config('medireach.auth_email_sync', 'off', true);
  end if;
  return new;
end;
$$;

create or replace function public.guard_profile_self_update()
returns trigger
language plpgsql
set search_path = public, extensions
as $$
begin
  if public.is_admin() then
    return new;
  end if;

  if new.role is distinct from old.role then
    raise exception 'You cannot change your own role.' using errcode = '42501';
  end if;

  if new.account_status is distinct from old.account_status then
    raise exception 'You cannot change your own account status.' using errcode = '42501';
  end if;

  -- email_verified is owned by Supabase Auth, and this is how Supabase Auth
  -- is let through: handle_user_email_confirmed() sets the flag immediately
  -- around its own UPDATE and clears it again. No client session can set it —
  -- it is written only inside a SECURITY DEFINER function that does nothing
  -- else — so a user still cannot mark their own address verified.
  if new.email_verified is distinct from old.email_verified
     and coalesce(current_setting('medireach.auth_email_sync', true), 'off') <> 'on' then
    raise exception 'email_verified is managed by the authentication service.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

-- Recreate the trigger: 0002 creates it, but a database that hit the bug may
-- have had it removed while diagnosing.
drop trigger if exists on_auth_user_email_confirmed on auth.users;
create trigger on_auth_user_email_confirmed
  after update of email_confirmed_at on auth.users
  for each row execute function public.handle_user_email_confirmed();

comment on function public.handle_user_email_confirmed() is
  'Mirrors auth.users.email_confirmed_at into profiles.email_verified. Holds '
  'the only key to the guard_profile_self_update exemption for that column.';
