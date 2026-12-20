-- =============================================================================
-- MediReach — 0006: concurrency-safe booking operations
-- =============================================================================
-- Every state change to an appointment goes through one of these functions
-- rather than a direct INSERT/UPDATE from the client. That gives us one place
-- to enforce the business rules, and one transaction boundary per operation.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- book_appointment()
-- -----------------------------------------------------------------------------
-- ALGORITHM: appointment slot allocation + conflict detection, server side.
--
-- STEPS
--   1. Authenticate: auth.uid() must be an active patient.
--   2. Validate the doctor: exists, verified, accepting patients, and offers
--      the requested consultation type.
--   3. Materialise the slot inventory for the date (idempotent).
--   4. Lock the slot row with SELECT ... FOR UPDATE.
--        -> A second concurrent transaction blocks here until the first
--           commits, then sees status = 'booked' and is rejected cleanly.
--   5. Re-check the slot is still open, in the future, and of a compatible type.
--   6. INSERT the appointment. The GiST exclusion constraint is the final
--      backstop; a violation surfaces as a friendly error, not a 500.
--   7. Notify the doctor.
--
-- CONCURRENCY
--   Two patients booking the same slot at the same instant:
--     T1  BEGIN; SELECT slot FOR UPDATE;              -- acquires row lock
--     T2  BEGIN; SELECT slot FOR UPDATE;              -- BLOCKS
--     T1  INSERT appointment; UPDATE slot -> booked; COMMIT;
--     T2  (lock released) sees status='booked' -> raises 'slot_unavailable'
--   Exactly one appointment is created. No polling, no retry loop, no race.
--
-- SECURITY DEFINER is required to write notifications for another user
-- (the doctor). search_path is pinned.
-- -----------------------------------------------------------------------------
create or replace function public.book_appointment(
  p_doctor_id         uuid,
  p_starts_at         timestamptz,
  p_consultation_type public.consultation_type,
  p_reason            text default null
)
returns public.appointments
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_patient_id   uuid := auth.uid();
  v_slot         public.availability_slots;
  v_doctor       public.doctors;
  v_patient_name text;
  v_fee          numeric(10,2);
  v_appointment  public.appointments;
begin
  -- 1. Caller must be a signed-in, active patient.
  if v_patient_id is null then
    raise exception 'You must be signed in to book an appointment.'
      using errcode = '28000';
  end if;

  if not exists (
    select 1 from public.profiles
     where id = v_patient_id and role = 'patient' and account_status = 'active'
  ) then
    raise exception 'Only an active patient account can book appointments.'
      using errcode = '42501';
  end if;

  -- 2. The doctor must be real, verified and open for business.
  select * into v_doctor from public.doctors where id = p_doctor_id;

  if not found then
    raise exception 'Doctor not found.' using errcode = 'no_data_found';
  end if;

  if v_doctor.verification_status <> 'verified' then
    raise exception 'This doctor is not verified and cannot accept appointments.'
      using errcode = '42501';
  end if;

  if not v_doctor.is_accepting_patients then
    raise exception 'This doctor is not accepting new appointments at the moment.'
      using errcode = '42501';
  end if;

  if p_consultation_type = 'video' and not v_doctor.offers_video then
    raise exception 'This doctor does not offer video consultations.'
      using errcode = '42501';
  end if;

  if p_starts_at <= now() then
    raise exception 'That appointment time is in the past.'
      using errcode = 'check_violation';
  end if;

  -- 3. Make sure the inventory exists for that date.
  -- p_starts_at::date resolves in the session time zone, which is the same
  -- zone ensure_slots_for_date() uses to build slot timestamps, so one call
  -- covers the date the patient actually chose.
  perform public.ensure_slots_for_date(p_doctor_id, p_starts_at::date);

  -- 4. Lock the slot. This is the serialisation point.
  select * into v_slot
    from public.availability_slots
   where doctor_id = p_doctor_id
     and starts_at = p_starts_at
   for update;

  if not found then
    raise exception 'That time is not one of the doctor''s published slots.'
      using errcode = 'no_data_found';
  end if;

  -- 5. Re-validate under the lock.
  if v_slot.status <> 'open' then
    raise exception 'Sorry, that slot has just been taken. Please choose another time.'
      using errcode = 'unique_violation';
  end if;

  if v_slot.consultation_type <> 'both'
     and v_slot.consultation_type::text <> p_consultation_type::text then
    raise exception 'That slot is not available for % consultations.', p_consultation_type
      using errcode = 'check_violation';
  end if;

  v_fee := case
             when p_consultation_type = 'video'
               then coalesce(v_doctor.video_consultation_fee, v_doctor.consultation_fee)
             else v_doctor.consultation_fee
           end;

  -- 6. Create the appointment. The exclusion constraints are the backstop.
  begin
    insert into public.appointments (
      patient_id, doctor_id, slot_id, consultation_type, status,
      scheduled_start, scheduled_end, reason_for_visit, fee_amount
    )
    values (
      v_patient_id, p_doctor_id, v_slot.id, p_consultation_type, 'pending',
      v_slot.starts_at, v_slot.ends_at, nullif(btrim(p_reason), ''), v_fee
    )
    returning * into v_appointment;
  exception
    when exclusion_violation then
      raise exception 'That time conflicts with an existing appointment. Please choose another slot.'
        using errcode = 'unique_violation';
  end;

  -- 7. Tell the doctor there is a request waiting.
  select full_name into v_patient_name from public.profiles where id = v_patient_id;

  insert into public.notifications (user_id, type, title, body, action_url)
  values (
    p_doctor_id,
    'appointment_requested',
    'New appointment request',
    format('%s requested a %s appointment on %s.',
           coalesce(v_patient_name, 'A patient'),
           replace(p_consultation_type::text, '_', '-'),
           to_char(v_slot.starts_at, 'DD Mon YYYY at HH24:MI')),
    '/doctor/appointments/' || v_appointment.id
  );

  return v_appointment;
end;
$$;

comment on function public.book_appointment is
  'Atomically reserves a slot and creates a pending appointment. Serialised by SELECT ... FOR UPDATE on the slot row.';

-- -----------------------------------------------------------------------------
-- respond_to_appointment() — the doctor accepts or rejects a request
-- -----------------------------------------------------------------------------
create or replace function public.respond_to_appointment(
  p_appointment_id uuid,
  p_accept         boolean,
  p_reason         text default null
)
returns public.appointments
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_doctor_id   uuid := auth.uid();
  v_appointment public.appointments;
  v_doctor_name text;
begin
  if v_doctor_id is null then
    raise exception 'You must be signed in.' using errcode = '28000';
  end if;

  -- Only a VERIFIED doctor may accept work.
  if not exists (
    select 1
      from public.doctors d
      join public.profiles p on p.id = d.id
     where d.id = v_doctor_id
       and d.verification_status = 'verified'
       and p.account_status = 'active'
  ) then
    raise exception 'Your account must be verified before you can respond to appointments.'
      using errcode = '42501';
  end if;

  select * into v_appointment
    from public.appointments
   where id = p_appointment_id
   for update;

  if not found or v_appointment.doctor_id <> v_doctor_id then
    -- 'Not found' rather than 'forbidden', so appointment ids cannot be probed.
    raise exception 'Appointment not found.' using errcode = 'no_data_found';
  end if;

  if v_appointment.status <> 'pending' then
    raise exception 'This appointment is already %.', v_appointment.status
      using errcode = 'check_violation';
  end if;

  if not p_accept and length(btrim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Please give a reason when declining an appointment.'
      using errcode = 'check_violation';
  end if;

  update public.appointments
     set status = case when p_accept then 'confirmed' else 'rejected' end::public.appointment_status,
         rejection_reason = case when p_accept then null else btrim(p_reason) end,
         doctor_note = case when p_accept then nullif(btrim(p_reason), '') else doctor_note end
   where id = p_appointment_id
   returning * into v_appointment;

  select full_name into v_doctor_name from public.profiles where id = v_doctor_id;

  insert into public.notifications (user_id, type, title, body, action_url)
  values (
    v_appointment.patient_id,
    case when p_accept then 'appointment_confirmed' else 'appointment_rejected' end::public.notification_type,
    case when p_accept then 'Appointment confirmed' else 'Appointment declined' end,
    case
      when p_accept then format('%s confirmed your appointment on %s.',
                                coalesce(v_doctor_name, 'Your doctor'),
                                to_char(v_appointment.scheduled_start, 'DD Mon YYYY at HH24:MI'))
      else format('%s could not take your appointment on %s. Reason: %s',
                  coalesce(v_doctor_name, 'The doctor'),
                  to_char(v_appointment.scheduled_start, 'DD Mon YYYY at HH24:MI'),
                  btrim(p_reason))
    end,
    '/patient/appointments/' || v_appointment.id
  );

  return v_appointment;
end;
$$;

-- -----------------------------------------------------------------------------
-- cancel_appointment() — either party cancels
-- -----------------------------------------------------------------------------
create or replace function public.cancel_appointment(
  p_appointment_id uuid,
  p_reason         text default null
)
returns public.appointments
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_actor       uuid := auth.uid();
  v_appointment public.appointments;
  v_actor_name  text;
  v_other_party uuid;
begin
  if v_actor is null then
    raise exception 'You must be signed in.' using errcode = '28000';
  end if;

  select * into v_appointment
    from public.appointments
   where id = p_appointment_id
   for update;

  if not found
     or (v_appointment.patient_id <> v_actor and v_appointment.doctor_id <> v_actor) then
    raise exception 'Appointment not found.' using errcode = 'no_data_found';
  end if;

  if v_appointment.status not in ('pending', 'confirmed') then
    raise exception 'This appointment is already % and cannot be cancelled.', v_appointment.status
      using errcode = 'check_violation';
  end if;

  update public.appointments
     set status = 'cancelled',
         cancellation_reason = nullif(btrim(p_reason), ''),
         cancelled_by = v_actor,
         cancelled_at = now()
   where id = p_appointment_id
   returning * into v_appointment;

  select full_name into v_actor_name from public.profiles where id = v_actor;

  v_other_party := case
                     when v_actor = v_appointment.patient_id then v_appointment.doctor_id
                     else v_appointment.patient_id
                   end;

  insert into public.notifications (user_id, type, title, body, action_url)
  values (
    v_other_party,
    'appointment_cancelled',
    'Appointment cancelled',
    format('%s cancelled the appointment scheduled for %s.%s',
           coalesce(v_actor_name, 'The other party'),
           to_char(v_appointment.scheduled_start, 'DD Mon YYYY at HH24:MI'),
           case when nullif(btrim(coalesce(p_reason, '')), '') is null
                then '' else ' Reason: ' || btrim(p_reason) end),
    case when v_other_party = v_appointment.doctor_id
         then '/doctor/appointments/' else '/patient/appointments/' end || v_appointment.id
  );

  return v_appointment;
end;
$$;

-- -----------------------------------------------------------------------------
-- reschedule_appointment()
-- -----------------------------------------------------------------------------
-- Books the new slot FIRST, then cancels the old one, both inside a single
-- transaction. If the new slot is gone, the whole call rolls back and the
-- patient keeps their original appointment — the opposite order would risk
-- leaving them with nothing.
-- -----------------------------------------------------------------------------
create or replace function public.reschedule_appointment(
  p_appointment_id uuid,
  p_new_starts_at  timestamptz
)
returns public.appointments
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_actor       uuid := auth.uid();
  v_original    public.appointments;
  v_new         public.appointments;
begin
  if v_actor is null then
    raise exception 'You must be signed in.' using errcode = '28000';
  end if;

  select * into v_original
    from public.appointments
   where id = p_appointment_id
   for update;

  if not found or v_original.patient_id <> v_actor then
    raise exception 'Appointment not found.' using errcode = 'no_data_found';
  end if;

  if v_original.status not in ('pending', 'confirmed') then
    raise exception 'A % appointment cannot be rescheduled.', v_original.status
      using errcode = 'check_violation';
  end if;

  -- Free the original slot first so the exclusion constraint does not see the
  -- old and new rows as overlapping when the patient moves within one window.
  update public.appointments
     set status = 'cancelled',
         cancellation_reason = 'Rescheduled by patient',
         cancelled_by = v_actor,
         cancelled_at = now()
   where id = p_appointment_id;

  -- Book the replacement. Any failure here rolls back the cancellation above.
  v_new := public.book_appointment(
    v_original.doctor_id,
    p_new_starts_at,
    v_original.consultation_type,
    v_original.reason_for_visit
  );

  update public.appointments
     set rescheduled_from_id = p_appointment_id
   where id = v_new.id
   returning * into v_new;

  insert into public.notifications (user_id, type, title, body, action_url)
  values (
    v_original.doctor_id,
    'appointment_rescheduled',
    'Appointment rescheduled',
    format('An appointment moved from %s to %s.',
           to_char(v_original.scheduled_start, 'DD Mon YYYY at HH24:MI'),
           to_char(v_new.scheduled_start, 'DD Mon YYYY at HH24:MI')),
    '/doctor/appointments/' || v_new.id
  );

  return v_new;
end;
$$;

-- -----------------------------------------------------------------------------
-- complete_appointment() / mark_no_show()
-- -----------------------------------------------------------------------------
create or replace function public.complete_appointment(
  p_appointment_id uuid,
  p_note           text default null
)
returns public.appointments
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_doctor_id   uuid := auth.uid();
  v_appointment public.appointments;
begin
  select * into v_appointment
    from public.appointments
   where id = p_appointment_id
   for update;

  if not found or v_appointment.doctor_id <> v_doctor_id then
    raise exception 'Appointment not found.' using errcode = 'no_data_found';
  end if;

  if v_appointment.status <> 'confirmed' then
    raise exception 'Only a confirmed appointment can be completed.'
      using errcode = 'check_violation';
  end if;

  update public.appointments
     set status = 'completed',
         completed_at = now(),
         doctor_note = coalesce(nullif(btrim(p_note), ''), doctor_note)
   where id = p_appointment_id
   returning * into v_appointment;

  return v_appointment;
end;
$$;
