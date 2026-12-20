-- =============================================================================
-- MediReach — 0009: geospatial search, views and administrative operations
-- =============================================================================

-- -----------------------------------------------------------------------------
-- haversine_km() — ALGORITHM 1, in SQL
-- -----------------------------------------------------------------------------
-- IMMUTABLE and PARALLEL SAFE so the planner can inline it, cache the result
-- per row and use it inside a parallel sequential scan. Marking it STABLE (or
-- leaving it VOLATILE, the default) would silently disable all three.
--
-- Kept byte-for-byte equivalent to haversineDistanceKm() in
-- src/lib/algorithms/haversine.ts — including the 6371.0088 km mean radius —
-- so a distance never changes depending on where it was computed.
-- -----------------------------------------------------------------------------
create or replace function public.haversine_km(
  lat1 double precision,
  lon1 double precision,
  lat2 double precision,
  lon2 double precision
)
returns double precision
language sql
immutable
parallel safe
as $$
  select 2 * 6371.0088 * asin(
    sqrt(
      power(sin(radians(lat2 - lat1) / 2), 2)
      + cos(radians(lat1)) * cos(radians(lat2))
      * power(sin(radians(lon2 - lon1) / 2), 2)
    )
  );
$$;

comment on function public.haversine_km is
  'Great-circle distance in km (ALGORITHM 1). Mirrors src/lib/algorithms/haversine.ts.';

-- -----------------------------------------------------------------------------
-- search_doctors_nearby() — ALGORITHMS 2 + 7, server side
-- -----------------------------------------------------------------------------
-- The bounding-box predicate comes FIRST so PostgreSQL can use the partial
-- index doctors_location_idx as an index range scan; haversine_km() then runs
-- only on the survivors. Filtering by distance alone would force a sequential
-- scan over every doctor in the table.
--
-- A NULL origin disables both the box and the distance filter, returning
-- distance_km = NULL rather than a fabricated value.
-- -----------------------------------------------------------------------------
create or replace function public.search_doctors_nearby(
  p_latitude       double precision default null,
  p_longitude      double precision default null,
  p_radius_km      double precision default null,
  p_specialty_slug text default null,
  p_query          text default null,
  p_max_fee        numeric default null,
  p_min_rating     numeric default null,
  p_video_only     boolean default false,
  p_available_only boolean default false,
  p_sort_by        text default 'distance',
  p_limit          integer default 12,
  p_offset         integer default 0
)
returns table (
  doctor_id uuid,
  full_name text,
  avatar_url text,
  specialty_name text,
  specialty_slug text,
  qualifications text,
  experience_years integer,
  consultation_fee numeric,
  video_consultation_fee numeric,
  offers_video boolean,
  clinic_name text,
  city text,
  latitude double precision,
  longitude double precision,
  rating_average numeric,
  rating_count integer,
  is_accepting_patients boolean,
  distance_km double precision,
  total_count bigint
)
language sql
stable
parallel safe
set search_path = public, extensions
as $$
  with bounds as (
    select
      case when p_latitude is null then null
           else p_latitude - (p_radius_km / 111.045) end as min_lat,
      case when p_latitude is null then null
           else p_latitude + (p_radius_km / 111.045) end as max_lat,
      case when p_latitude is null then null
           else p_longitude - (p_radius_km / (111.045 * greatest(cos(radians(p_latitude)), 0.000001))) end as min_lon,
      case when p_latitude is null then null
           else p_longitude + (p_radius_km / (111.045 * greatest(cos(radians(p_latitude)), 0.000001))) end as max_lon
  ),
  candidates as (
    select
      d.id,
      p.full_name,
      p.avatar_url,
      s.name as specialty_name,
      s.slug as specialty_slug,
      d.qualifications,
      d.experience_years,
      d.consultation_fee,
      d.video_consultation_fee,
      d.offers_video,
      d.clinic_name,
      d.city,
      d.latitude,
      d.longitude,
      d.rating_average,
      d.rating_count,
      d.is_accepting_patients,
      case
        when p_latitude is null or d.latitude is null then null
        else public.haversine_km(p_latitude, p_longitude, d.latitude, d.longitude)
      end as distance_km
    from public.doctors d
    join public.profiles p on p.id = d.id
    left join public.specialties s on s.id = d.specialty_id
    cross join bounds b
    where d.verification_status = 'verified'
      and p.account_status = 'active'
      -- Bounding-box prefilter (index range scan).
      and (
        p_latitude is null
        or (d.latitude between b.min_lat and b.max_lat
            and d.longitude between b.min_lon and b.max_lon)
      )
      and (p_specialty_slug is null or s.slug = p_specialty_slug)
      and (p_max_fee is null or d.consultation_fee <= p_max_fee)
      -- A doctor with no reviews cannot satisfy a minimum-rating filter.
      and (p_min_rating is null or (d.rating_count > 0 and d.rating_average >= p_min_rating))
      and (not p_video_only or d.offers_video)
      and (not p_available_only or d.is_accepting_patients)
      and (
        p_query is null
        or btrim(p_query) = ''
        or (
          p.full_name        ilike '%' || btrim(p_query) || '%'
          or d.qualifications ilike '%' || btrim(p_query) || '%'
          or coalesce(d.clinic_name, '') ilike '%' || btrim(p_query) || '%'
          or coalesce(d.city, '')        ilike '%' || btrim(p_query) || '%'
          or coalesce(s.name, '')        ilike '%' || btrim(p_query) || '%'
        )
      )
  ),
  within_radius as (
    -- Exact Haversine check. A doctor with unknown coordinates is excluded from
    -- a radius search rather than shown with an invented distance.
    select * from candidates
     where p_latitude is null
        or p_radius_km is null
        or (distance_km is not null and distance_km <= p_radius_km)
  )
  select
    w.id,
    w.full_name,
    w.avatar_url,
    w.specialty_name,
    w.specialty_slug,
    w.qualifications,
    w.experience_years,
    w.consultation_fee,
    w.video_consultation_fee,
    w.offers_video,
    w.clinic_name,
    w.city,
    w.latitude,
    w.longitude,
    w.rating_average,
    w.rating_count,
    w.is_accepting_patients,
    w.distance_km,
    count(*) over () as total_count
  from within_radius w
  order by
    -- NULLS LAST on distance: unknown is never "nearest".
    case when p_sort_by = 'distance' then w.distance_km end asc nulls last,
    case when p_sort_by = 'rating' then w.rating_average end desc nulls last,
    case when p_sort_by = 'rating' then w.rating_count end desc,
    case when p_sort_by = 'fee_asc' then w.consultation_fee end asc,
    case when p_sort_by = 'fee_desc' then w.consultation_fee end desc,
    case when p_sort_by = 'experience' then w.experience_years end desc,
    w.full_name asc
  limit greatest(coalesce(p_limit, 12), 1)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

comment on function public.search_doctors_nearby is
  'ALGORITHM 2 + 7: bounding-box prefilter, exact Haversine, predicate filters and ranking.';

-- -----------------------------------------------------------------------------
-- search_hospitals_nearby() — ALGORITHM 3
-- -----------------------------------------------------------------------------
create or replace function public.search_hospitals_nearby(
  p_latitude       double precision default null,
  p_longitude      double precision default null,
  p_radius_km      double precision default null,
  p_query          text default null,
  p_types          public.hospital_type[] default null,
  p_emergency_only boolean default false,
  p_limit          integer default 50
)
returns table (
  id uuid,
  name text,
  type public.hospital_type,
  address_line text,
  city text,
  state text,
  pincode text,
  phone text,
  latitude double precision,
  longitude double precision,
  has_emergency boolean,
  emergency_verified boolean,
  emergency_verified_source text,
  operating_hours text,
  facilities text[],
  rating_average numeric,
  is_demo_record boolean,
  distance_km double precision
)
language sql
stable
parallel safe
set search_path = public, extensions
as $$
  with bounds as (
    select
      case when p_latitude is null then null else p_latitude  - (p_radius_km / 111.045) end as min_lat,
      case when p_latitude is null then null else p_latitude  + (p_radius_km / 111.045) end as max_lat,
      case when p_latitude is null then null
           else p_longitude - (p_radius_km / (111.045 * greatest(cos(radians(p_latitude)), 0.000001))) end as min_lon,
      case when p_latitude is null then null
           else p_longitude + (p_radius_km / (111.045 * greatest(cos(radians(p_latitude)), 0.000001))) end as max_lon
  )
  select
    h.id, h.name, h.type, h.address_line, h.city, h.state, h.pincode, h.phone,
    h.latitude, h.longitude,
    h.has_emergency, h.emergency_verified, h.emergency_verified_source,
    h.operating_hours, h.facilities, h.rating_average, h.is_demo_record,
    case when p_latitude is null then null
         else public.haversine_km(p_latitude, p_longitude, h.latitude, h.longitude)
    end as distance_km
  from public.hospitals h
  cross join bounds b
  where (
      p_latitude is null
      or (h.latitude between b.min_lat and b.max_lat
          and h.longitude between b.min_lon and b.max_lon)
    )
    and (p_types is null or h.type = any (p_types))
    -- Emergency filter keys off VERIFIED services, never the bare claim.
    and h.is_active
    and (not p_emergency_only or h.emergency_verified)
    and (
      p_query is null or btrim(p_query) = ''
      or h.name ilike '%' || btrim(p_query) || '%'
      or h.address_line ilike '%' || btrim(p_query) || '%'
      or h.city ilike '%' || btrim(p_query) || '%'
    )
    and (
      p_latitude is null or p_radius_km is null
      or public.haversine_km(p_latitude, p_longitude, h.latitude, h.longitude) <= p_radius_km
    )
  order by
    case when p_latitude is null then null
         else public.haversine_km(p_latitude, p_longitude, h.latitude, h.longitude)
    end asc nulls last,
    h.name asc
  limit greatest(coalesce(p_limit, 50), 1);
$$;

-- -----------------------------------------------------------------------------
-- doctor_directory — the public, safe projection of a doctor
-- -----------------------------------------------------------------------------
-- security_invoker = on makes the view respect the querying user's RLS instead
-- of the view owner's. Without it, a view silently becomes a privilege
-- escalation path around every policy in 0008.
-- -----------------------------------------------------------------------------
create or replace view public.doctor_directory
with (security_invoker = on) as
  select
    d.id as doctor_id,
    p.full_name,
    p.avatar_url,
    s.name as specialty_name,
    s.slug as specialty_slug,
    d.qualifications,
    d.experience_years,
    d.consultation_fee,
    d.video_consultation_fee,
    d.offers_video,
    d.bio,
    d.languages,
    d.clinic_name,
    d.clinic_address,
    d.city,
    d.state,
    d.latitude,
    d.longitude,
    d.rating_average,
    d.rating_count,
    d.is_accepting_patients,
    d.verification_status,
    -- Registration number is shown as a verified/unverified badge, never the
    -- number itself, which is personal data of the practitioner.
    (d.verification_status = 'verified') as is_verified
  from public.doctors d
  join public.profiles p on p.id = d.id
  left join public.specialties s on s.id = d.specialty_id
  where d.verification_status = 'verified'
    and p.account_status = 'active';

comment on view public.doctor_directory is
  'Public doctor projection. security_invoker = on, so RLS still applies to the caller.';

-- -----------------------------------------------------------------------------
-- Administrative operations
-- -----------------------------------------------------------------------------
-- verify_doctor() — approve or reject a doctor's registration.
-- The admin check happens INSIDE the function, because SECURITY DEFINER
-- bypasses RLS: without it, any authenticated user could call this RPC.
-- -----------------------------------------------------------------------------
create or replace function public.verify_doctor(
  p_doctor_id uuid,
  p_approve   boolean,
  p_reason    text default null
)
returns public.doctors
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_admin_id uuid := auth.uid();
  v_doctor   public.doctors;
begin
  if not public.is_admin() then
    raise exception 'Only an administrator can verify doctors.' using errcode = '42501';
  end if;

  if not p_approve and length(btrim(coalesce(p_reason, ''))) = 0 then
    raise exception 'A rejection must include a reason.' using errcode = 'check_violation';
  end if;

  update public.doctors
     set verification_status = case when p_approve then 'verified' else 'rejected' end::public.verification_status,
         verified_at = now(),
         verified_by = v_admin_id,
         rejection_reason = case when p_approve then null else btrim(p_reason) end
   where id = p_doctor_id
   returning * into v_doctor;

  if not found then
    raise exception 'Doctor not found.' using errcode = 'no_data_found';
  end if;

  -- Mark the submitted credential documents reviewed in the same transaction.
  update public.doctor_credentials
     set review_status = case when p_approve then 'verified' else 'rejected' end::public.verification_status,
         reviewed_by = v_admin_id,
         reviewed_at = now(),
         review_note = case when p_approve then null else btrim(p_reason) end
   where doctor_id = p_doctor_id
     and review_status = 'pending';

  insert into public.notifications (user_id, type, title, body, action_url)
  values (
    p_doctor_id,
    case when p_approve then 'doctor_verified' else 'doctor_rejected' end::public.notification_type,
    case when p_approve then 'Your account has been verified'
         else 'Your verification was not approved' end,
    case when p_approve
      then 'Patients can now find and book you on MediReach.'
      else 'Reason: ' || btrim(p_reason) || ' You can update your details and submit again.'
    end,
    '/doctor/profile'
  );

  return v_doctor;
end;
$$;

-- set_account_status() — suspend or reinstate an account.
create or replace function public.set_account_status(
  p_user_id uuid,
  p_status  public.account_status
)
returns public.profiles
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_profile public.profiles;
begin
  if not public.is_admin() then
    raise exception 'Only an administrator can change account status.' using errcode = '42501';
  end if;

  if p_user_id = auth.uid() then
    raise exception 'You cannot change your own account status.' using errcode = '42501';
  end if;

  update public.profiles
     set account_status = p_status
   where id = p_user_id
   returning * into v_profile;

  if not found then
    raise exception 'Account not found.' using errcode = 'no_data_found';
  end if;

  return v_profile;
end;
$$;

-- moderate_review() — hide or restore a review.
create or replace function public.moderate_review(
  p_review_id uuid,
  p_hide      boolean,
  p_note      text default null
)
returns public.reviews
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_review public.reviews;
begin
  if not public.is_admin() then
    raise exception 'Only an administrator can moderate reviews.' using errcode = '42501';
  end if;

  if p_hide and length(btrim(coalesce(p_note, ''))) = 0 then
    raise exception 'Hiding a review requires a moderation note.' using errcode = 'check_violation';
  end if;

  update public.reviews
     set is_hidden = p_hide,
         moderation_note = case when p_hide then btrim(p_note) else null end,
         moderated_by = auth.uid(),
         moderated_at = now()
   where id = p_review_id
   returning * into v_review;

  if not found then
    raise exception 'Review not found.' using errcode = 'no_data_found';
  end if;

  return v_review;
end;
$$;

-- platform_statistics() — figures for the administrator dashboard.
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
    'total_patients',  (select count(*) from public.patients),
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

-- -----------------------------------------------------------------------------
-- delete_my_account() — DPDP Act erasure
-- -----------------------------------------------------------------------------
-- Appointment and review rows are retained (medical/transaction records), but
-- every direct identifier is scrubbed and the account is locked. This balances
-- the right to erasure against the obligation not to destroy clinical history.
-- -----------------------------------------------------------------------------
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'You must be signed in.' using errcode = '28000';
  end if;

  -- Cancel anything still outstanding so the other party is not left waiting.
  update public.appointments
     set status = 'cancelled',
         cancellation_reason = 'Account closed by user',
         cancelled_by = v_user_id,
         cancelled_at = now()
   where (patient_id = v_user_id or doctor_id = v_user_id)
     and status in ('pending', 'confirmed');

  delete from public.emergency_contacts where patient_id = v_user_id;
  delete from public.notifications      where user_id = v_user_id;

  update public.patients
     set date_of_birth = null, gender = null, blood_group = null,
         address_line = null, city = null, state = null, pincode = null,
         latitude = null, longitude = null,
         emergency_contact_name = null, emergency_contact_phone = null
   where id = v_user_id;

  update public.profiles
     set full_name = 'Deleted user',
         email = 'deleted+' || v_user_id::text || '@medireach.invalid',
         phone = null,
         avatar_url = null,
         account_status = 'deleted',
         deleted_at = now()
   where id = v_user_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- ensure_conversation() — safe upsert of a patient/doctor thread
-- -----------------------------------------------------------------------------
create or replace function public.ensure_conversation(p_doctor_id uuid)
returns public.conversations
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_patient_id uuid := auth.uid();
  v_conversation public.conversations;
begin
  if v_patient_id is null then
    raise exception 'You must be signed in.' using errcode = '28000';
  end if;

  -- Messaging is only available off the back of a real appointment.
  if not exists (
    select 1 from public.appointments
     where patient_id = v_patient_id and doctor_id = p_doctor_id
  ) then
    raise exception 'You can message a doctor once you have an appointment with them.'
      using errcode = '42501';
  end if;

  insert into public.conversations (patient_id, doctor_id)
  values (v_patient_id, p_doctor_id)
  on conflict (patient_id, doctor_id) do update
    set updated_at = now()
  returning * into v_conversation;

  return v_conversation;
end;
$$;

-- -----------------------------------------------------------------------------
-- get_consultation_room() — issue/fetch a private video room
-- -----------------------------------------------------------------------------
-- The room name is random, not derived from the appointment id, so it cannot be
-- guessed. Access is re-checked here on every call, mirroring
-- canJoinConsultation() in src/lib/algorithms/authorization.ts.
-- -----------------------------------------------------------------------------
create or replace function public.get_consultation_room(p_appointment_id uuid)
returns public.video_consultations
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_actor uuid := auth.uid();
  v_appointment public.appointments;
  v_room public.video_consultations;
begin
  if v_actor is null then
    raise exception 'You must be signed in.' using errcode = '28000';
  end if;

  select * into v_appointment from public.appointments where id = p_appointment_id;

  -- Participants only. Administrators are deliberately excluded from live
  -- consultation rooms.
  if not found
     or (v_appointment.patient_id <> v_actor and v_appointment.doctor_id <> v_actor) then
    raise exception 'Appointment not found.' using errcode = 'no_data_found';
  end if;

  if v_appointment.consultation_type <> 'video' then
    raise exception 'This appointment is an in-person visit.' using errcode = 'check_violation';
  end if;

  if v_appointment.status <> 'confirmed' then
    raise exception 'This consultation is % and cannot be joined.', v_appointment.status
      using errcode = 'check_violation';
  end if;

  -- The join window: opens 10 minutes early, closes 30 minutes after the end.
  if now() < v_appointment.scheduled_start - interval '10 minutes' then
    raise exception 'The consultation room opens 10 minutes before your appointment.'
      using errcode = 'check_violation';
  end if;

  if now() > v_appointment.scheduled_end + interval '30 minutes' then
    raise exception 'This consultation has ended.' using errcode = 'check_violation';
  end if;

  insert into public.video_consultations (appointment_id)
  values (p_appointment_id)
  on conflict (appointment_id) do update set updated_at = now()
  returning * into v_room;

  -- Record who joined, for the consultation log.
  if v_actor = v_appointment.patient_id then
    update public.video_consultations
       set patient_joined_at = coalesce(patient_joined_at, now()),
           started_at = coalesce(started_at, now())
     where id = v_room.id returning * into v_room;
  else
    update public.video_consultations
       set doctor_joined_at = coalesce(doctor_joined_at, now()),
           started_at = coalesce(started_at, now())
     where id = v_room.id returning * into v_room;
  end if;

  return v_room;
end;
$$;

-- -----------------------------------------------------------------------------
-- Function privileges
-- -----------------------------------------------------------------------------
-- SECURITY DEFINER functions must not be callable by `anon`. Public search is
-- the only exception, and those two are STABLE and read-only.
revoke all on function public.book_appointment(uuid, timestamptz, public.consultation_type, text) from public, anon;
grant execute on function public.book_appointment(uuid, timestamptz, public.consultation_type, text) to authenticated;

revoke all on function public.respond_to_appointment(uuid, boolean, text) from public, anon;
grant execute on function public.respond_to_appointment(uuid, boolean, text) to authenticated;

revoke all on function public.cancel_appointment(uuid, text) from public, anon;
grant execute on function public.cancel_appointment(uuid, text) to authenticated;

revoke all on function public.reschedule_appointment(uuid, timestamptz) from public, anon;
grant execute on function public.reschedule_appointment(uuid, timestamptz) to authenticated;

revoke all on function public.complete_appointment(uuid, text) from public, anon;
grant execute on function public.complete_appointment(uuid, text) to authenticated;

revoke all on function public.verify_doctor(uuid, boolean, text) from public, anon;
grant execute on function public.verify_doctor(uuid, boolean, text) to authenticated;

revoke all on function public.set_account_status(uuid, public.account_status) from public, anon;
grant execute on function public.set_account_status(uuid, public.account_status) to authenticated;

revoke all on function public.moderate_review(uuid, boolean, text) from public, anon;
grant execute on function public.moderate_review(uuid, boolean, text) to authenticated;

revoke all on function public.platform_statistics() from public, anon;
grant execute on function public.platform_statistics() to authenticated;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

revoke all on function public.ensure_conversation(uuid) from public, anon;
grant execute on function public.ensure_conversation(uuid) to authenticated;

revoke all on function public.get_consultation_room(uuid) from public, anon;
grant execute on function public.get_consultation_room(uuid) to authenticated;

-- Slot materialisation and search are safe for anonymous visitors: they only
-- expose a verified doctor's published availability.
grant execute on function public.ensure_slots_for_date(uuid, date) to anon, authenticated;
grant execute on function public.ensure_slots_for_range(uuid, date, date) to anon, authenticated;
grant execute on function public.haversine_km(double precision, double precision, double precision, double precision) to anon, authenticated;
