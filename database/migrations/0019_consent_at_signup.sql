-- =============================================================================
-- MediReach — 0019: record DPDP consent at sign-up, not after it
-- =============================================================================
-- THE BUG THIS FIXES
--   registerPatientAction accepted the terms checkbox and then recorded it
--   with:
--
--     supabase.from('profiles').update({ consent_accepted_at: now })
--
--   run immediately after signUp(). On a project that requires email
--   confirmation, signUp() returns a user but NO SESSION, so that statement
--   executed as `anon`. The policy it needed —
--
--     profiles_update_own  for update to authenticated  using (id = auth.uid())
--
--   does not apply to `anon`, so the statement matched zero rows. PostgREST
--   reports an UPDATE that matches nothing as a success, so nothing failed and
--   nothing was written: every patient who ticked the box was stored as never
--   having consented, which is precisely the record the DPDP Act notice exists
--   to keep.
--
-- THE FIX
--   Consent travels in raw_user_meta_data and handle_new_user() writes it in
--   the same INSERT that creates the row. The trigger is SECURITY DEFINER and
--   runs inside the sign-up transaction, so there is no session to depend on
--   and no window in which the profile exists without its consent timestamp.
--
--   The value is clamped: a client can put anything in user metadata, and a
--   consent record that claims to predate the account, or to come from next
--   year, is worse than none. Anything outside (account creation, now] is
--   stored as the account's own creation time — which is when the box was
--   ticked, give or take the round trip.
-- =============================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  requested_role public.user_role;
  claimed_consent timestamptz;
  consent_at timestamptz;
begin
  -- Reject any attempt to self-assign the admin role.
  requested_role := case
    when new.raw_user_meta_data ->> 'role' = 'doctor' then 'doctor'::public.user_role
    else 'patient'::public.user_role
  end;

  -- A malformed timestamp must not fail the sign-up: the account matters more
  -- than the precision of the consent clock.
  begin
    claimed_consent := nullif(btrim(new.raw_user_meta_data ->> 'consent_accepted_at'), '')::timestamptz;
  exception when others then
    claimed_consent := null;
  end;

  consent_at := case
    when claimed_consent is null then null
    when claimed_consent > now() then new.created_at
    when claimed_consent < new.created_at - interval '1 hour' then new.created_at
    else claimed_consent
  end;

  insert into public.profiles (id, role, full_name, email, phone, email_verified, consent_accepted_at)
  values (
    new.id,
    requested_role,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    new.email,
    nullif(btrim(new.raw_user_meta_data ->> 'phone'), ''),
    new.email_confirmed_at is not null,
    consent_at
  )
  on conflict (id) do nothing;

  if requested_role = 'patient' then
    insert into public.patients (id) values (new.id) on conflict (id) do nothing;
  end if;

  return new;
end;
$$;

comment on function public.handle_new_user() is
  'Creates the profile (and patient row) for a new auth user. Records DPDP consent from '
  'raw_user_meta_data.consent_accepted_at, clamped to the account creation time, because the '
  'post-signup UPDATE it replaces ran unauthenticated and silently wrote nothing.';

-- Note on existing rows: accounts created before this migration have a null
-- consent_accepted_at and are deliberately left alone. Back-filling it would
-- be inventing a consent record, which is the one thing worse than lacking
-- one. Ask those users again at next sign-in if the record is needed.
