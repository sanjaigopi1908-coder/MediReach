-- =============================================================================
-- MediReach — 0005: appointments
-- =============================================================================
-- The heart of the system, and the one table where a concurrency bug would be
-- visible to patients. Three independent mechanisms prevent double booking:
--
--   1. UNIQUE (doctor_id, starts_at) on availability_slots — one inventory row
--      per doctor per start time (migration 0004).
--   2. SELECT ... FOR UPDATE on that slot row inside book_appointment()
--      (migration 0006) — serialises two concurrent bookings of one slot.
--   3. The EXCLUDE constraint below — a GiST exclusion constraint that makes
--      two overlapping active appointments for one doctor structurally
--      impossible, whatever the application code does.
--
-- Mechanism 3 is the backstop: even a direct SQL INSERT by a developer cannot
-- create an overlap.
-- =============================================================================

create table if not exists public.appointments (
  id          uuid primary key default gen_random_uuid(),
  patient_id  uuid not null references public.patients (id) on delete cascade,
  doctor_id   uuid not null references public.doctors  (id) on delete cascade,
  slot_id     uuid references public.availability_slots (id) on delete set null,

  consultation_type public.consultation_type not null,
  status            public.appointment_status not null default 'pending',

  scheduled_start timestamptz not null,
  scheduled_end   timestamptz not null,

  reason_for_visit  text,
  doctor_note       text,
  cancellation_reason text,
  rejection_reason    text,
  cancelled_by      uuid references public.profiles (id) on delete set null,

  fee_amount     numeric(10,2) not null default 0,
  payment_status public.payment_status not null default 'unpaid',

  -- Rescheduling creates a NEW row and links back, preserving the audit trail
  -- rather than mutating history in place.
  rescheduled_from_id uuid references public.appointments (id) on delete set null,

  confirmed_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint appointments_window_ordered check (scheduled_start < scheduled_end),
  constraint appointments_fee_non_negative check (fee_amount >= 0),
  -- Patient and doctor cannot be the same person.
  constraint appointments_distinct_parties check (patient_id <> doctor_id),
  -- Terminal states must record why / when.
  constraint appointments_rejected_has_reason check (
    status <> 'rejected' or length(btrim(coalesce(rejection_reason, ''))) > 0
  ),
  constraint appointments_cancelled_has_audit check (
    status <> 'cancelled' or cancelled_at is not null
  ),
  constraint appointments_completed_has_timestamp check (
    status <> 'completed' or completed_at is not null
  ),
  constraint appointments_confirmed_has_timestamp check (
    status not in ('confirmed', 'completed') or confirmed_at is not null
  ),
  -- A reschedule must not point at itself.
  constraint appointments_no_self_reschedule check (
    rescheduled_from_id is null or rescheduled_from_id <> id
  )
);

-- -----------------------------------------------------------------------------
-- MECHANISM 3 — structural overlap prevention
-- -----------------------------------------------------------------------------
-- Reads as: "no two rows may share a doctor_id AND have overlapping
-- [scheduled_start, scheduled_end) ranges, among rows whose status still holds
-- the slot".
--
-- `[)` makes the range half-open, so an appointment ending at 10:30 and the
-- next starting at 10:30 do NOT conflict — matching intervalsOverlap() in
-- src/lib/algorithms/scheduling.ts exactly.
--
-- The WHERE clause is essential: cancelled, rejected, completed and no-show
-- appointments must release their time, or a patient could never rebook a slot
-- they had cancelled.
--
-- Requires btree_gist (enabled in 0001) for the `uuid WITH =` operand.
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'appointments_no_doctor_overlap'
  ) then
    alter table public.appointments
      add constraint appointments_no_doctor_overlap
      exclude using gist (
        doctor_id with =,
        tstzrange(scheduled_start, scheduled_end, '[)') with &&
      )
      where (status in ('pending', 'confirmed'));
  end if;
end
$$;

-- A patient should not be in two places at once either. Same structure, keyed
-- on patient_id.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'appointments_no_patient_overlap'
  ) then
    alter table public.appointments
      add constraint appointments_no_patient_overlap
      exclude using gist (
        patient_id with =,
        tstzrange(scheduled_start, scheduled_end, '[)') with &&
      )
      where (status in ('pending', 'confirmed'));
  end if;
end
$$;

-- Close the circular reference deferred from 0004.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'availability_slots_appointment_fk'
  ) then
    alter table public.availability_slots
      add constraint availability_slots_appointment_fk
      foreign key (appointment_id) references public.appointments (id) on delete set null;
  end if;
end
$$;

-- -----------------------------------------------------------------------------
-- Indexes
-- -----------------------------------------------------------------------------
create index if not exists appointments_patient_idx
  on public.appointments (patient_id, scheduled_start desc);
create index if not exists appointments_doctor_idx
  on public.appointments (doctor_id, scheduled_start desc);
create index if not exists appointments_status_idx
  on public.appointments (status);
-- Doctor dashboard: "today's appointments", "pending requests".
create index if not exists appointments_doctor_active_idx
  on public.appointments (doctor_id, scheduled_start)
  where status in ('pending', 'confirmed');
-- Reminder sweeper: upcoming confirmed appointments.
create index if not exists appointments_upcoming_idx
  on public.appointments (scheduled_start)
  where status = 'confirmed';

drop trigger if exists appointments_set_updated_at on public.appointments;
create trigger appointments_set_updated_at
  before update on public.appointments
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Status transition guard
-- -----------------------------------------------------------------------------
-- An appointment is a state machine. Without this trigger a completed
-- appointment could be flipped back to pending, which would corrupt both the
-- review eligibility rule and the reporting figures.
--
--   pending   -> confirmed | rejected | cancelled
--   confirmed -> completed | cancelled | no_show
--   completed -> (terminal)
--   cancelled -> (terminal)
--   rejected  -> (terminal)
--   no_show   -> (terminal)
-- -----------------------------------------------------------------------------
create or replace function public.guard_appointment_status()
returns trigger
language plpgsql
as $$
begin
  if old.status = new.status then
    return new;
  end if;

  if not (
    (old.status = 'pending'   and new.status in ('confirmed', 'rejected', 'cancelled'))
    or (old.status = 'confirmed' and new.status in ('completed', 'cancelled', 'no_show'))
  ) then
    raise exception
      'Invalid appointment status transition: % -> %', old.status, new.status
      using errcode = 'check_violation';
  end if;

  -- Stamp the audit columns the CHECK constraints require.
  if new.status = 'confirmed' and new.confirmed_at is null then
    new.confirmed_at := now();
  end if;
  if new.status = 'completed' and new.completed_at is null then
    new.completed_at := now();
  end if;
  if new.status in ('cancelled', 'rejected') and new.cancelled_at is null then
    new.cancelled_at := now();
  end if;

  return new;
end;
$$;

drop trigger if exists appointments_guard_status on public.appointments;
create trigger appointments_guard_status
  before update of status on public.appointments
  for each row execute function public.guard_appointment_status();

-- -----------------------------------------------------------------------------
-- Release the slot when an appointment stops holding it
-- -----------------------------------------------------------------------------
create or replace function public.sync_slot_with_appointment()
returns trigger
language plpgsql
as $$
begin
  if new.slot_id is null then
    return new;
  end if;

  if new.status in ('pending', 'confirmed') then
    update public.availability_slots
       set status = 'booked', appointment_id = new.id
     where id = new.slot_id;

  elsif new.status in ('cancelled', 'rejected') then
    -- The appointment never happened: return the time to the inventory so the
    -- patient (or someone else) can book it again.
    update public.availability_slots
       set status = 'open', appointment_id = null
     where id = new.slot_id;

  else
    -- completed / no_show: the time was consumed. The slot stays 'booked' so a
    -- past consultation is never offered for rebooking, and the link to the
    -- appointment is preserved for the audit trail.
    update public.availability_slots
       set status = 'booked', appointment_id = new.id
     where id = new.slot_id;
  end if;

  return new;
end;
$$;

drop trigger if exists appointments_sync_slot on public.appointments;
create trigger appointments_sync_slot
  after insert or update of status on public.appointments
  for each row execute function public.sync_slot_with_appointment();
