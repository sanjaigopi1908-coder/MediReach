-- =============================================================================
-- 0017 — urgent video consultations ("talk to a doctor now")
-- =============================================================================
-- WHAT THIS IS, AND WHAT IT DELIBERATELY IS NOT
--
-- This is not emergency care and must never be presented as it. A patient
-- having a heart attack or a stroke needs an ambulance, and any screen that
-- invites them to start a video call instead has done them harm. Every
-- surface that uses these functions puts "call 112" above them, unprompted.
--
-- What this covers is the large middle ground between "book next Tuesday"
-- and "call an ambulance": a high fever at midnight, a wound that may or may
-- not need stitches, a reaction to a new medicine, a worrying symptom at a
-- time when no clinic is open. Today those people either wait and get worse,
-- or go to an emergency department that did not need to see them. A doctor
-- on a video call can answer the only question they actually have, which is
-- usually "is this something I need to be seen for tonight?".
--
-- HOW IT WORKS
--
-- A verified doctor who offers video puts themselves on call for a fixed
-- number of minutes. A patient sees who is on call right now, nearest first,
-- and starts a consultation that begins immediately. No slot is involved:
-- availability_slots models published clinic hours, and this is explicitly
-- outside them, which is why appointments.slot_id is nullable.
--
-- The on-call window is a deadline, not a flag. A doctor who closes their
-- laptop without switching anything off stops being offered automatically,
-- so a patient in need is never sent to someone who is asleep. That is the
-- single most important property here and it is why there is no boolean.
-- =============================================================================

alter table public.doctors
  add column if not exists urgent_available_until timestamptz;

comment on column public.doctors.urgent_available_until is
  'On call for immediate video consultations until this moment. Null or past means not on call. A deadline rather than a flag, so forgetting to switch it off cannot leave a sleeping doctor listed as available.';

-- Partial index: the only query is "who is on call right now", and that is a
-- tiny slice of the table.
create index if not exists doctors_urgent_available_idx
  on public.doctors (urgent_available_until)
  where urgent_available_until is not null;

-- How long an urgent consultation is scheduled to run. Short on purpose: it
-- is a conversation, not a clinic appointment, and the doctor's calendar
-- should free up again quickly.
-- (Mirrored in src/config/constants.ts as URGENT_CONSULTATION_MINUTES.)

-- -----------------------------------------------------------------------------
-- set_urgent_availability() — a doctor goes on call, or stands down
-- -----------------------------------------------------------------------------
create or replace function public.set_urgent_availability(p_minutes integer)
returns timestamptz
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_doctor_id uuid := auth.uid();
  v_until     timestamptz;
  v_doctor    public.doctors;
begin
  if v_doctor_id is null then
    raise exception 'Sign in first.' using errcode = 'insufficient_privilege';
  end if;

  select d.*
    into v_doctor
    from public.doctors d
    join public.profiles p on p.id = d.id
   where d.id = v_doctor_id
     and p.account_status = 'active';

  if not found then
    raise exception 'Only an active doctor can go on call.'
      using errcode = 'insufficient_privilege';
  end if;

  -- An unverified doctor cannot take a booking, so they cannot take an
  -- urgent consultation either. Same rule, stated in the same place as
  -- respond_to_appointment states it.
  if v_doctor.verification_status <> 'verified' then
    raise exception 'Your account is still awaiting verification.'
      using errcode = 'insufficient_privilege';
  end if;

  if not v_doctor.offers_video then
    raise exception 'Turn on video consultations in your profile first.'
      using errcode = 'check_violation';
  end if;

  -- Zero or less stands down. Capped at eight hours so a mistyped number
  -- cannot leave someone on call for a week.
  if p_minutes is null or p_minutes <= 0 then
    v_until := null;
  else
    v_until := now() + make_interval(mins => least(p_minutes, 480));
  end if;

  update public.doctors
     set urgent_available_until = v_until
   where id = v_doctor_id;

  return v_until;
end;
$$;

comment on function public.set_urgent_availability is
  'A verified doctor puts themselves on call for immediate video consultations for N minutes, or stands down with 0.';

-- -----------------------------------------------------------------------------
-- urgent_care_doctors() — who can take a call right now
-- -----------------------------------------------------------------------------
-- SECURITY DEFINER for the same reason as search_doctors_nearby: it joins
-- profiles, which has no public read policy, and returns only the curated
-- columns below. Its own WHERE clause is the access rule.
-- -----------------------------------------------------------------------------
create or replace function public.urgent_care_doctors(
  p_latitude  double precision default null,
  p_longitude double precision default null,
  p_limit     integer default 12
)
returns table (
  doctor_id uuid,
  full_name text,
  avatar_url text,
  specialty_name text,
  qualifications text,
  experience_years integer,
  video_consultation_fee numeric,
  city text,
  rating_average numeric,
  rating_count integer,
  available_until timestamptz,
  distance_km double precision
)
language sql
stable
parallel safe
security definer
set search_path = public, extensions
as $$
  select
    d.id,
    p.full_name,
    p.avatar_url,
    s.name,
    d.qualifications,
    d.experience_years,
    coalesce(d.video_consultation_fee, d.consultation_fee),
    d.city,
    d.rating_average,
    d.rating_count,
    d.urgent_available_until,
    case
      when p_latitude is null or d.latitude is null then null
      else public.haversine_km(p_latitude, p_longitude, d.latitude, d.longitude)
    end
  from public.doctors d
  join public.profiles p on p.id = d.id
  left join public.specialties s on s.id = d.specialty_id
  where d.verification_status = 'verified'
    and p.account_status = 'active'
    and d.offers_video
    and d.is_accepting_patients
    and d.urgent_available_until > now()
  order by
    -- Nearest first where the location is known; unknown distance is never
    -- "nearest", so those fall to the end rather than to the top.
    case when p_latitude is null or d.latitude is null then null
         else public.haversine_km(p_latitude, p_longitude, d.latitude, d.longitude)
    end asc nulls last,
    d.rating_average desc nulls last,
    d.rating_count desc,
    p.full_name asc
  limit greatest(coalesce(p_limit, 12), 1);
$$;

comment on function public.urgent_care_doctors is
  'Verified video-capable doctors on call for an immediate consultation, nearest first.';

-- -----------------------------------------------------------------------------
-- start_urgent_consultation() — begin a video consultation now
-- -----------------------------------------------------------------------------
create or replace function public.start_urgent_consultation(
  p_doctor_id uuid,
  p_reason    text default null
)
returns public.appointments
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_patient_id   uuid := auth.uid();
  v_doctor       public.doctors;
  v_appointment  public.appointments;
  v_patient_name text;
  v_minutes      constant integer := 15;
begin
  if v_patient_id is null then
    raise exception 'Sign in first.' using errcode = 'insufficient_privilege';
  end if;

  -- Patients only, and only active ones. A doctor cannot consult themselves,
  -- which the appointments_distinct_parties constraint also refuses.
  if not exists (
    select 1 from public.profiles
     where id = v_patient_id and role = 'patient' and account_status = 'active'
  ) then
    raise exception 'Only an active patient account can start a consultation.'
      using errcode = 'insufficient_privilege';
  end if;

  -- Lock the doctor row: two patients hitting "start" at the same instant
  -- must not both be told they have a doctor.
  select d.*
    into v_doctor
    from public.doctors d
    join public.profiles p on p.id = d.id
   where d.id = p_doctor_id
     and p.account_status = 'active'
   for update of d;

  if not found then
    raise exception 'That doctor is not available.' using errcode = 'no_data_found';
  end if;

  if v_doctor.verification_status <> 'verified' then
    raise exception 'That doctor is not available.' using errcode = 'no_data_found';
  end if;

  if not v_doctor.offers_video or not v_doctor.is_accepting_patients then
    raise exception 'That doctor is not taking video consultations.'
      using errcode = 'check_violation';
  end if;

  -- Re-checked under the lock: the window may have closed while the page the
  -- patient is looking at was on screen.
  if v_doctor.urgent_available_until is null
     or v_doctor.urgent_available_until <= now() then
    raise exception 'That doctor has just gone off call. Please choose another.'
      using errcode = 'unique_violation';
  end if;

  /*
   * No slot. availability_slots is the doctor's published clinic inventory,
   * and this is by definition outside it, so slot_id stays null and the
   * appointment carries its own window. Confirmed immediately: the doctor
   * declared themselves available, so there is nothing left to accept, and
   * making a patient wait for a second confirmation would defeat the point.
   */
  begin
    insert into public.appointments (
      patient_id, doctor_id, slot_id, consultation_type, status,
      scheduled_start, scheduled_end, reason_for_visit, fee_amount, confirmed_at
    )
    values (
      v_patient_id, p_doctor_id, null, 'video', 'confirmed',
      now(), now() + make_interval(mins => v_minutes),
      nullif(btrim(p_reason), ''),
      coalesce(v_doctor.video_consultation_fee, v_doctor.consultation_fee),
      now()
    )
    returning * into v_appointment;
  exception
    when exclusion_violation then
      -- The GiST constraints are the real serialisation point: either the
      -- doctor is already in a consultation, or this patient is.
      raise exception 'That doctor has just started another consultation. Please choose another.'
        using errcode = 'unique_violation';
  end;

  -- The room. guard_video_consultation allows this only for a video
  -- appointment, which this is.
  insert into public.video_consultations (appointment_id)
  values (v_appointment.id)
  on conflict (appointment_id) do nothing;

  select full_name into v_patient_name from public.profiles where id = v_patient_id;

  insert into public.notifications (user_id, type, title, body, action_url)
  values (
    p_doctor_id,
    'consultation_starting',
    'Urgent consultation waiting',
    format('%s has started an urgent video consultation and is waiting for you.',
           coalesce(v_patient_name, 'A patient')),
    '/consultation/' || v_appointment.id
  );

  return v_appointment;
end;
$$;

comment on function public.start_urgent_consultation is
  'Creates an immediate, confirmed video appointment with a doctor who is on call, plus its room, and tells the doctor. Not for emergencies: see the header of migration 0017.';

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
-- The directory is readable by signed-out visitors, exactly like the main
-- doctor search, so someone can see that help exists before creating an
-- account. Starting one requires a patient session.
grant execute on function public.urgent_care_doctors(double precision, double precision, integer)
  to anon, authenticated;
grant execute on function public.set_urgent_availability(integer) to authenticated;
grant execute on function public.start_urgent_consultation(uuid, text) to authenticated;

notify pgrst, 'reload schema';
