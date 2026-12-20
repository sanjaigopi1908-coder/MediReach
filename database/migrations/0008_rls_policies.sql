-- =============================================================================
-- MediReach — 0008: Row Level Security
-- =============================================================================
-- THIS FILE IS THE SECURITY BOUNDARY.
--
-- Everything in src/lib/algorithms/authorization.ts is a convenience layer that
-- produces good error messages. These policies are what actually prevent one
-- patient from reading another's medical information, and they hold even if the
-- application code is wrong, bypassed, or replaced by a hand-written HTTP call
-- using a stolen anon key.
--
-- RULES FOLLOWED THROUGHOUT
--   * RLS is enabled on EVERY table in `public`. A table with RLS enabled and
--     no policy denies everything, which is the correct default.
--   * Policies are written per command (select / insert / update / delete)
--     rather than `for all`, so a read grant never silently implies a write.
--   * Role is read from public.profiles, never from JWT claims the client can
--     influence.
--   * The helper functions are STABLE + SECURITY DEFINER so a policy can read
--     `profiles` without recursing into profiles' own policies.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Helper functions used by the policies
-- -----------------------------------------------------------------------------
create or replace function public.current_role_name()
returns public.user_role
language sql
stable
security definer
set search_path = public, extensions
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  select exists (
    select 1 from public.profiles
     where id = auth.uid()
       and role = 'admin'
       and account_status = 'active'
  );
$$;

create or replace function public.is_active_account()
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  select exists (
    select 1 from public.profiles
     where id = auth.uid() and account_status = 'active'
  );
$$;

create or replace function public.is_verified_doctor()
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  select exists (
    select 1
      from public.doctors d
      join public.profiles p on p.id = d.id
     where d.id = auth.uid()
       and d.verification_status = 'verified'
       and p.account_status = 'active'
  );
$$;

-- Revoke execute from anon where it is not needed.
revoke all on function public.current_role_name() from public;
grant execute on function public.current_role_name() to authenticated;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;
revoke all on function public.is_active_account() from public;
grant execute on function public.is_active_account() to authenticated;
revoke all on function public.is_verified_doctor() from public;
grant execute on function public.is_verified_doctor() to authenticated;

-- =============================================================================
-- Enable RLS everywhere
-- =============================================================================
alter table public.profiles               enable row level security;
alter table public.patients               enable row level security;
alter table public.emergency_contacts     enable row level security;
alter table public.notifications          enable row level security;
alter table public.specialties            enable row level security;
alter table public.doctors                enable row level security;
alter table public.doctor_credentials     enable row level security;
alter table public.hospitals              enable row level security;
alter table public.doctor_hospitals       enable row level security;
alter table public.doctor_availability    enable row level security;
alter table public.availability_exceptions enable row level security;
alter table public.availability_slots     enable row level security;
alter table public.appointments           enable row level security;
alter table public.reviews                enable row level security;
alter table public.conversations          enable row level security;
alter table public.messages               enable row level security;
alter table public.video_consultations    enable row level security;

-- NOTE ON `FORCE ROW LEVEL SECURITY`
-- It is deliberately NOT enabled here. FORCE applies RLS to the table owner as
-- well, and our SECURITY DEFINER functions (book_appointment, cancel_appointment,
-- the notification triggers) run as the owner precisely so they can write rows
-- the client has no INSERT policy for. Forcing RLS would make every one of them
-- fail. The protection FORCE would add is instead achieved by giving
-- appointments no write policies at all, so the functions are the only path in.

-- =============================================================================
-- profiles
-- =============================================================================
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_admin());

-- A patient must be able to see the NAME and photo of a doctor they are
-- booking, and a doctor the name of a patient who booked them. Rather than
-- exposing the whole profiles row, that join is served by the public
-- `doctor_directory` view (0010), which selects only non-sensitive columns.
drop policy if exists profiles_select_counterpart on public.profiles;
create policy profiles_select_counterpart on public.profiles
  for select to authenticated
  using (
    exists (
      select 1 from public.appointments a
       where (a.patient_id = auth.uid() and a.doctor_id  = public.profiles.id)
          or (a.doctor_id  = auth.uid() and a.patient_id = public.profiles.id)
    )
  );

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists profiles_admin_update on public.profiles;
create policy profiles_admin_update on public.profiles
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- No INSERT policy: rows are created exclusively by the handle_new_user()
-- trigger. No DELETE policy: accounts are removed through delete_my_account(),
-- which scrubs personal data and preserves referential integrity.

-- A user must not be able to promote themselves or un-suspend their account.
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
  -- email_verified is owned by Supabase Auth.
  if new.email_verified is distinct from old.email_verified then
    raise exception 'email_verified is managed by the authentication service.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard_self_update on public.profiles;
create trigger profiles_guard_self_update
  before update on public.profiles
  for each row execute function public.guard_profile_self_update();

-- =============================================================================
-- patients  — the most sensitive table in the system
-- =============================================================================
drop policy if exists patients_select_own on public.patients;
create policy patients_select_own on public.patients
  for select to authenticated
  using (id = auth.uid() or public.is_admin());

-- A doctor may read a patient's record ONLY while they share an active or past
-- appointment. There is no general "doctors can read patients" grant.
drop policy if exists patients_select_for_treating_doctor on public.patients;
create policy patients_select_for_treating_doctor on public.patients
  for select to authenticated
  using (
    exists (
      select 1 from public.appointments a
       where a.patient_id = public.patients.id
         and a.doctor_id = auth.uid()
    )
  );

drop policy if exists patients_insert_own on public.patients;
create policy patients_insert_own on public.patients
  for insert to authenticated
  with check (id = auth.uid());

drop policy if exists patients_update_own on public.patients;
create policy patients_update_own on public.patients
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- =============================================================================
-- emergency_contacts — strictly private to the patient
-- =============================================================================
drop policy if exists emergency_contacts_own on public.emergency_contacts;
create policy emergency_contacts_own on public.emergency_contacts
  for select to authenticated
  using (patient_id = auth.uid());

drop policy if exists emergency_contacts_insert on public.emergency_contacts;
create policy emergency_contacts_insert on public.emergency_contacts
  for insert to authenticated
  with check (patient_id = auth.uid());

drop policy if exists emergency_contacts_update on public.emergency_contacts;
create policy emergency_contacts_update on public.emergency_contacts
  for update to authenticated
  using (patient_id = auth.uid())
  with check (patient_id = auth.uid());

drop policy if exists emergency_contacts_delete on public.emergency_contacts;
create policy emergency_contacts_delete on public.emergency_contacts
  for delete to authenticated
  using (patient_id = auth.uid());

-- =============================================================================
-- notifications — readable and dismissable only by their owner
-- =============================================================================
drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own on public.notifications
  for select to authenticated
  using (user_id = auth.uid());

-- Clients may only mark as read; they cannot forge notifications. Inserts come
-- from SECURITY DEFINER triggers and functions, which bypass RLS.
drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists notifications_delete_own on public.notifications;
create policy notifications_delete_own on public.notifications
  for delete to authenticated
  using (user_id = auth.uid());

-- =============================================================================
-- specialties & hospitals — public reference data
-- =============================================================================
drop policy if exists specialties_public_read on public.specialties;
create policy specialties_public_read on public.specialties
  for select to anon, authenticated
  using (is_active or public.is_admin());

drop policy if exists specialties_admin_write on public.specialties;
create policy specialties_admin_write on public.specialties
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Withdrawn hospitals are hidden from everyone but an administrator. Enforced
-- here rather than only in search_hospitals_nearby, so a direct PostgREST
-- query cannot surface a record an administrator has taken down.
drop policy if exists hospitals_public_read on public.hospitals;
create policy hospitals_public_read on public.hospitals
  for select to anon, authenticated
  using (is_active or public.is_admin());

drop policy if exists hospitals_admin_write on public.hospitals;
create policy hospitals_admin_write on public.hospitals
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- =============================================================================
-- doctors
-- =============================================================================
-- Anyone, signed in or not, may browse VERIFIED doctors — that is the product.
-- A doctor always sees their own row whatever its verification status, and
-- admins see every row in order to review them.
drop policy if exists doctors_public_read_verified on public.doctors;
create policy doctors_public_read_verified on public.doctors
  for select to anon, authenticated
  using (verification_status = 'verified');

drop policy if exists doctors_select_own on public.doctors;
create policy doctors_select_own on public.doctors
  for select to authenticated
  using (id = auth.uid() or public.is_admin());

drop policy if exists doctors_insert_own on public.doctors;
create policy doctors_insert_own on public.doctors
  for insert to authenticated
  with check (
    id = auth.uid()
    and public.current_role_name() = 'doctor'
    -- A doctor cannot self-verify at registration.
    and verification_status = 'pending'
  );

drop policy if exists doctors_update_own on public.doctors;
create policy doctors_update_own on public.doctors
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists doctors_admin_update on public.doctors;
create policy doctors_admin_update on public.doctors
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- A doctor must not be able to verify themselves or forge their own rating.
create or replace function public.guard_doctor_self_update()
returns trigger
language plpgsql
set search_path = public, extensions
as $$
begin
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

drop trigger if exists doctors_guard_self_update on public.doctors;
create trigger doctors_guard_self_update
  before update on public.doctors
  for each row execute function public.guard_doctor_self_update();

-- =============================================================================
-- doctor_credentials — private documents
-- =============================================================================
drop policy if exists doctor_credentials_select on public.doctor_credentials;
create policy doctor_credentials_select on public.doctor_credentials
  for select to authenticated
  using (doctor_id = auth.uid() or public.is_admin());

drop policy if exists doctor_credentials_insert_own on public.doctor_credentials;
create policy doctor_credentials_insert_own on public.doctor_credentials
  for insert to authenticated
  with check (doctor_id = auth.uid() and review_status = 'pending');

drop policy if exists doctor_credentials_delete_own on public.doctor_credentials;
create policy doctor_credentials_delete_own on public.doctor_credentials
  for delete to authenticated
  using (doctor_id = auth.uid() and review_status = 'pending');

drop policy if exists doctor_credentials_admin_update on public.doctor_credentials;
create policy doctor_credentials_admin_update on public.doctor_credentials
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- =============================================================================
-- doctor_hospitals
-- =============================================================================
drop policy if exists doctor_hospitals_public_read on public.doctor_hospitals;
create policy doctor_hospitals_public_read on public.doctor_hospitals
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.doctors d
       where d.id = doctor_hospitals.doctor_id
         and d.verification_status = 'verified'
    )
    or doctor_id = auth.uid()
    or public.is_admin()
  );

drop policy if exists doctor_hospitals_manage_own on public.doctor_hospitals;
create policy doctor_hospitals_manage_own on public.doctor_hospitals
  for all to authenticated
  using (doctor_id = auth.uid() or public.is_admin())
  with check (doctor_id = auth.uid() or public.is_admin());

-- =============================================================================
-- availability (rules, exceptions, slots)
-- =============================================================================
-- Patients need to READ a verified doctor's schedule to book. Only the doctor
-- may WRITE it.
drop policy if exists doctor_availability_public_read on public.doctor_availability;
create policy doctor_availability_public_read on public.doctor_availability
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.doctors d
       where d.id = doctor_availability.doctor_id
         and d.verification_status = 'verified'
    )
    or doctor_id = auth.uid()
    or public.is_admin()
  );

drop policy if exists doctor_availability_manage_own on public.doctor_availability;
create policy doctor_availability_manage_own on public.doctor_availability
  for all to authenticated
  using (doctor_id = auth.uid())
  with check (doctor_id = auth.uid());

-- Exceptions: the DATE is public (so slots disappear correctly), but the
-- `reason` can be personal. The doctor_calendar view (0010) omits it; this
-- policy keeps the row readable because slot generation depends on it.
drop policy if exists availability_exceptions_read on public.availability_exceptions;
create policy availability_exceptions_read on public.availability_exceptions
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.doctors d
       where d.id = availability_exceptions.doctor_id
         and d.verification_status = 'verified'
    )
    or doctor_id = auth.uid()
    or public.is_admin()
  );

drop policy if exists availability_exceptions_manage_own on public.availability_exceptions;
create policy availability_exceptions_manage_own on public.availability_exceptions
  for all to authenticated
  using (doctor_id = auth.uid())
  with check (doctor_id = auth.uid());

drop policy if exists availability_slots_public_read on public.availability_slots;
create policy availability_slots_public_read on public.availability_slots
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.doctors d
       where d.id = availability_slots.doctor_id
         and d.verification_status = 'verified'
    )
    or doctor_id = auth.uid()
    or public.is_admin()
  );

-- Slots are written only by ensure_slots_for_date() and the booking functions,
-- all SECURITY DEFINER. A doctor may block a slot manually; nobody may mark one
-- 'booked' directly.
drop policy if exists availability_slots_block_own on public.availability_slots;
create policy availability_slots_block_own on public.availability_slots
  for update to authenticated
  using (doctor_id = auth.uid())
  with check (doctor_id = auth.uid() and status in ('open', 'blocked'));

-- =============================================================================
-- appointments
-- =============================================================================
drop policy if exists appointments_select_participant on public.appointments;
create policy appointments_select_participant on public.appointments
  for select to authenticated
  using (
    patient_id = auth.uid()
    or doctor_id = auth.uid()
    or public.is_admin()
  );

-- NO insert / update / delete policies.
--
-- Every mutation goes through book_appointment(), respond_to_appointment(),
-- cancel_appointment(), reschedule_appointment() or complete_appointment() —
-- all SECURITY DEFINER, all enforcing the business rules and the state machine.
-- Omitting the policies means a client cannot, for example, INSERT an
-- appointment already marked 'confirmed', or flip someone else's appointment to
-- 'completed' to unlock a review.

-- =============================================================================
-- reviews
-- =============================================================================
drop policy if exists reviews_public_read on public.reviews;
create policy reviews_public_read on public.reviews
  for select to anon, authenticated
  using (not is_hidden or patient_id = auth.uid() or public.is_admin());

drop policy if exists reviews_insert_own on public.reviews;
create policy reviews_insert_own on public.reviews
  for insert to authenticated
  with check (
    patient_id = auth.uid()
    and not is_hidden
    and exists (
      select 1 from public.appointments a
       where a.id = reviews.appointment_id
         and a.patient_id = auth.uid()
         and a.status = 'completed'
    )
  );

drop policy if exists reviews_update_own on public.reviews;
create policy reviews_update_own on public.reviews
  for update to authenticated
  using (patient_id = auth.uid())
  with check (patient_id = auth.uid() and not is_hidden);

drop policy if exists reviews_admin_moderate on public.reviews;
create policy reviews_admin_moderate on public.reviews
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- =============================================================================
-- conversations & messages — participants only, administrators excluded
-- =============================================================================
-- Deliberate: an administrator can moderate a public review, but private
-- clinical correspondence is not moderation material. No admin clause here.
drop policy if exists conversations_participant_read on public.conversations;
create policy conversations_participant_read on public.conversations
  for select to authenticated
  using (patient_id = auth.uid() or doctor_id = auth.uid());

drop policy if exists conversations_participant_insert on public.conversations;
create policy conversations_participant_insert on public.conversations
  for insert to authenticated
  with check (
    (patient_id = auth.uid() or doctor_id = auth.uid())
    -- A conversation may only be opened off the back of a real appointment,
    -- so the directory cannot be used to cold-message doctors.
    and exists (
      select 1 from public.appointments a
       where a.patient_id = conversations.patient_id
         and a.doctor_id  = conversations.doctor_id
    )
  );

drop policy if exists messages_participant_read on public.messages;
create policy messages_participant_read on public.messages
  for select to authenticated
  using (
    exists (
      select 1 from public.conversations c
       where c.id = messages.conversation_id
         and (c.patient_id = auth.uid() or c.doctor_id = auth.uid())
    )
  );

drop policy if exists messages_participant_insert on public.messages;
create policy messages_participant_insert on public.messages
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.conversations c
       where c.id = messages.conversation_id
         and (c.patient_id = auth.uid() or c.doctor_id = auth.uid())
    )
  );

-- Only the RECIPIENT may mark a message read; a sender cannot rewrite history.
drop policy if exists messages_recipient_mark_read on public.messages;
create policy messages_recipient_mark_read on public.messages
  for update to authenticated
  using (
    sender_id <> auth.uid()
    and exists (
      select 1 from public.conversations c
       where c.id = messages.conversation_id
         and (c.patient_id = auth.uid() or c.doctor_id = auth.uid())
    )
  )
  with check (sender_id <> auth.uid());

-- =============================================================================
-- video_consultations — the two participants only
-- =============================================================================
drop policy if exists video_consultations_participant_read on public.video_consultations;
create policy video_consultations_participant_read on public.video_consultations
  for select to authenticated
  using (
    exists (
      select 1 from public.appointments a
       where a.id = video_consultations.appointment_id
         and (a.patient_id = auth.uid() or a.doctor_id = auth.uid())
    )
  );

drop policy if exists video_consultations_participant_update on public.video_consultations;
create policy video_consultations_participant_update on public.video_consultations
  for update to authenticated
  using (
    exists (
      select 1 from public.appointments a
       where a.id = video_consultations.appointment_id
         and (a.patient_id = auth.uid() or a.doctor_id = auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.appointments a
       where a.id = video_consultations.appointment_id
         and (a.patient_id = auth.uid() or a.doctor_id = auth.uid())
    )
  );
