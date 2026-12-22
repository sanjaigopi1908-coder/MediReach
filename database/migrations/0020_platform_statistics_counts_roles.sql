-- =============================================================================
-- MediReach — 0020: count patients by role, not by table
-- =============================================================================
-- THE BUG THIS FIXES
--   The administrator dashboard reported four patients on a project with two.
--   `total_patients` counted rows in public.patients, and handle_new_user()
--   creates one of those for every account that does not declare itself a
--   doctor — which includes the account that is later promoted to
--   administrator. The admin was being counted as a patient, and listed as one
--   on /admin/patients beside a Suspend button pointing at their own account.
--
--   profiles.role is the authoritative column — 0002 says so in a comment on
--   the column itself — so these counts now ask it.
--
--   Soft-deleted accounts are excluded too. delete_my_account() scrubs the
--   personal fields and sets deleted_at, keeping the row only so appointment
--   history stays referentially intact. Counting those as current patients
--   overstates the register with people who have asked to be erased.
--
-- `suspended_accounts` deliberately still counts every role: an administrator
-- reading it wants to know how many accounts are locked, not how many
-- patients are.
-- =============================================================================

create or replace function public.platform_statistics()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_stats jsonb;
begin
  if not public.is_admin() then
    raise exception 'Only an administrator can view platform statistics.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'total_patients',  (
      select count(*) from public.profiles
       where role = 'patient' and deleted_at is null
    ),
    'total_doctors',   (select count(*) from public.doctors),
    'verified_doctors',(select count(*) from public.doctors where verification_status = 'verified'),
    'pending_doctors', (select count(*) from public.doctors where verification_status = 'pending'),
    'total_hospitals', (select count(*) from public.hospitals),
    'total_specialties',(select count(*) from public.specialties where is_active),
    'total_appointments', (select count(*) from public.appointments),
    'appointments_by_status', (
      select coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
        from (select status, count(*) as n from public.appointments group by status) t
    ),
    'appointments_last_30_days', (
      select count(*) from public.appointments where created_at >= now() - interval '30 days'
    ),
    'total_reviews',   (select count(*) from public.reviews),
    'hidden_reviews',  (select count(*) from public.reviews where is_hidden),
    'suspended_accounts', (select count(*) from public.profiles where account_status = 'suspended')
  ) into v_stats;

  return v_stats;
end;
$$;

comment on function public.platform_statistics() is
  'Administrator dashboard figures. Patient counts come from profiles.role, the authoritative '
  'column, not from the patients table, which also holds a row for every promoted administrator.';
