-- =============================================================================
-- MediReach — 0004: availability rules, exceptions and materialised slots
-- =============================================================================
-- Three tables model "when can I see this doctor?":
--
--   doctor_availability    recurring weekly template  ("Mondays 09:00-12:00")
--   availability_exceptions one-off removals          ("on leave 12 March")
--   availability_slots     concrete bookable inventory ("2026-03-12 09:30")
--
-- The template is what the doctor maintains. The slot table is generated from
-- it on demand by ensure_slots_for_date() and is what a booking actually
-- reserves — giving us a row to lock, so two concurrent bookings cannot both
-- succeed. See ALGORITHM 5 in src/lib/algorithms/scheduling.ts for the
-- matching client-side generator.
-- =============================================================================

create table if not exists public.doctor_availability (
  id          uuid primary key default gen_random_uuid(),
  doctor_id   uuid not null references public.doctors (id) on delete cascade,

  -- 0 = Sunday … 6 = Saturday, matching PostgreSQL's extract(dow) and
  -- JavaScript's Date#getDay() so no conversion is ever needed.
  weekday     smallint not null,
  start_time  time not null,
  end_time    time not null,
  slot_duration_minutes smallint not null default 15,
  break_start_time time,
  break_end_time   time,
  consultation_type public.availability_type not null default 'both',
  is_active   boolean not null default true,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint doctor_availability_weekday_range check (weekday between 0 and 6),
  constraint doctor_availability_window_ordered check (start_time < end_time),
  constraint doctor_availability_slot_duration check (
    slot_duration_minutes between 5 and 240
  ),
  -- A break is optional, but if present both ends must be set, ordered, and
  -- contained within the working window.
  constraint doctor_availability_break_paired check (
    (break_start_time is null) = (break_end_time is null)
  ),
  constraint doctor_availability_break_ordered check (
    break_start_time is null or break_start_time < break_end_time
  ),
  constraint doctor_availability_break_within_window check (
    break_start_time is null
    or (break_start_time >= start_time and break_end_time <= end_time)
  ),
  -- The window must fit at least one whole slot.
  constraint doctor_availability_window_fits_slot check (
    extract(epoch from (end_time - start_time)) >= slot_duration_minutes * 60
  )
);

create index if not exists doctor_availability_doctor_idx
  on public.doctor_availability (doctor_id, weekday)
  where is_active;

drop trigger if exists doctor_availability_set_updated_at on public.doctor_availability;
create trigger doctor_availability_set_updated_at
  before update on public.doctor_availability
  for each row execute function public.set_updated_at();

-- =============================================================================
-- availability_exceptions — leave days and blocked periods
-- =============================================================================

create table if not exists public.availability_exceptions (
  id         uuid primary key default gen_random_uuid(),
  doctor_id  uuid not null references public.doctors (id) on delete cascade,
  exception_date date not null,
  reason     text,
  is_full_day boolean not null default true,
  start_time time,
  end_time   time,
  created_at timestamptz not null default now(),

  constraint availability_exceptions_partial_has_times check (
    is_full_day or (start_time is not null and end_time is not null and start_time < end_time)
  ),
  constraint availability_exceptions_fullday_has_no_times check (
    not is_full_day or (start_time is null and end_time is null)
  )
);

create index if not exists availability_exceptions_doctor_date_idx
  on public.availability_exceptions (doctor_id, exception_date);

-- =============================================================================
-- availability_slots — the concrete, lockable booking inventory
-- =============================================================================

create table if not exists public.availability_slots (
  id         uuid primary key default gen_random_uuid(),
  doctor_id  uuid not null references public.doctors (id) on delete cascade,
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  consultation_type public.availability_type not null default 'both',
  status     public.slot_status not null default 'open',
  -- Set when status = 'booked'. The FK is added in 0005, after appointments
  -- exists, to avoid a circular dependency between the two migrations.
  appointment_id uuid,
  -- Which weekly rule produced this slot; lets us regenerate cleanly when a
  -- doctor edits their schedule.
  source_rule_id uuid references public.doctor_availability (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint availability_slots_ordered check (starts_at < ends_at),
  constraint availability_slots_booked_has_appointment check (
    status <> 'booked' or appointment_id is not null
  ),
  constraint availability_slots_open_has_no_appointment check (
    status <> 'open' or appointment_id is null
  )
);

-- THE double-booking guard at the inventory level: one slot per doctor per
-- start time, full stop. A concurrent INSERT of the same slot fails on this
-- unique index rather than creating a duplicate the booking code could hand to
-- two different patients.
create unique index if not exists availability_slots_doctor_start_key
  on public.availability_slots (doctor_id, starts_at);

create index if not exists availability_slots_lookup_idx
  on public.availability_slots (doctor_id, starts_at)
  where status = 'open';

-- There is deliberately NO index on (doctor_id, (starts_at::date)) here.
--
-- Two reasons, either sufficient:
--   1. `timestamptz::date` is STABLE, not IMMUTABLE — the calendar date a
--      given instant falls on depends on the session TimeZone. PostgreSQL
--      rejects it in an index expression outright ("functions in index
--      expression must be marked IMMUTABLE").
--   2. Even made immutable with `AT TIME ZONE 'UTC'`, nothing would use it.
--      Day-at-a-time lookups in availability.service.ts are a half-open
--      timestamptz range — `starts_at >= day_start AND starts_at < day_end` —
--      which availability_slots_doctor_start_key (doctor_id, starts_at)
--      already serves as a range scan. An index on a date expression cannot
--      serve a range predicate on the underlying column.
--
-- Pinning the cast to UTC would also be quietly wrong: the service computes
-- day boundaries in local time, so a UTC-truncated index would disagree with
-- the query it was supposed to accelerate.

drop trigger if exists availability_slots_set_updated_at on public.availability_slots;
create trigger availability_slots_set_updated_at
  before update on public.availability_slots
  for each row execute function public.set_updated_at();

comment on table public.availability_slots is
  'Materialised bookable inventory generated by ensure_slots_for_date(). Booking locks a row here with SELECT ... FOR UPDATE.';

-- =============================================================================
-- ensure_slots_for_date(doctor, date)
-- -----------------------------------------------------------------------------
-- Idempotently materialises the slots for one doctor on one date from their
-- weekly rules, skipping break windows and anything covered by an exception.
--
-- This is the SQL twin of ALGORITHM 5. It is called lazily when a patient opens
-- a doctor's booking calendar, so there is no cron job to keep running and no
-- unbounded table growth.
--
-- SECURITY DEFINER: a patient must be able to materialise slots for a doctor
-- they do not own. The function only ever INSERTs 'open' slots derived from the
-- doctor's own published rules, so it cannot be used to forge availability.
-- =============================================================================

create or replace function public.ensure_slots_for_date(
  p_doctor_id uuid,
  p_date      date
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  rule          record;
  v_start_min   integer;   -- rule window start, minutes since midnight
  v_end_min     integer;   -- rule window end
  v_break_start integer;
  v_break_end   integer;
  v_cursor      integer;   -- slot start, minutes since midnight
  v_slot_end    integer;
  v_slot_start_ts timestamptz;
  v_slot_end_ts   timestamptz;
  v_is_verified boolean;
begin
  -- Never materialise slots for an unverified or non-existent doctor.
  select verification_status = 'verified'
    into v_is_verified
    from public.doctors
   where id = p_doctor_id;

  if coalesce(v_is_verified, false) is false then
    return;
  end if;

  -- A full-day exception removes the date entirely.
  if exists (
    select 1 from public.availability_exceptions
     where doctor_id = p_doctor_id
       and exception_date = p_date
       and is_full_day
  ) then
    return;
  end if;

  for rule in
    select *
      from public.doctor_availability
     where doctor_id = p_doctor_id
       and is_active
       and weekday = extract(dow from p_date)::smallint
  loop
    -- Work in integer minutes rather than the `time` type. Adding an interval
    -- to a `time` WRAPS at midnight (23:30 + 1h = 00:30), which would make the
    -- loop condition true again and spin forever on a late-evening window.
    v_start_min   := extract(hour from rule.start_time)::int * 60
                     + extract(minute from rule.start_time)::int;
    v_end_min     := extract(hour from rule.end_time)::int * 60
                     + extract(minute from rule.end_time)::int;
    v_break_start := case when rule.break_start_time is null then null
                     else extract(hour from rule.break_start_time)::int * 60
                          + extract(minute from rule.break_start_time)::int end;
    v_break_end   := case when rule.break_end_time is null then null
                     else extract(hour from rule.break_end_time)::int * 60
                          + extract(minute from rule.break_end_time)::int end;

    v_cursor := v_start_min;

    while v_cursor + rule.slot_duration_minutes <= v_end_min loop
      v_slot_end := v_cursor + rule.slot_duration_minutes;

      -- Skip any slot overlapping the break window (half-open comparison).
      if v_break_start is null
         or not (v_cursor < v_break_end and v_slot_end > v_break_start)
      then
        -- Skip any slot overlapping a partial-day exception.
        if not exists (
          select 1
            from public.availability_exceptions e
           where e.doctor_id = p_doctor_id
             and e.exception_date = p_date
             and not e.is_full_day
             and v_cursor < (extract(hour from e.end_time)::int * 60
                             + extract(minute from e.end_time)::int)
             and v_slot_end > (extract(hour from e.start_time)::int * 60
                               + extract(minute from e.start_time)::int)
        ) then
          v_slot_start_ts := (p_date + make_interval(mins => v_cursor))
                             at time zone current_setting('TimeZone');
          v_slot_end_ts   := (p_date + make_interval(mins => v_slot_end))
                             at time zone current_setting('TimeZone');

          insert into public.availability_slots
            (doctor_id, starts_at, ends_at, consultation_type, status, source_rule_id)
          values
            (p_doctor_id, v_slot_start_ts, v_slot_end_ts, rule.consultation_type, 'open', rule.id)
          on conflict (doctor_id, starts_at) do nothing;
        end if;
      end if;

      v_cursor := v_cursor + rule.slot_duration_minutes;
    end loop;
  end loop;
end;
$$;

comment on function public.ensure_slots_for_date is
  'Idempotently materialises one doctor-day of bookable slots from their weekly rules. SQL twin of ALGORITHM 5.';

-- Convenience wrapper: materialise a whole date range (the booking calendar).
create or replace function public.ensure_slots_for_range(
  p_doctor_id uuid,
  p_from      date,
  p_to        date
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  d date;
begin
  -- Bound the work so a crafted request cannot ask for ten years of slots.
  if p_to - p_from > 92 then
    raise exception 'ensure_slots_for_range: range may not exceed 92 days';
  end if;

  d := p_from;
  while d <= p_to loop
    perform public.ensure_slots_for_date(p_doctor_id, d);
    d := d + 1;
  end loop;
end;
$$;
