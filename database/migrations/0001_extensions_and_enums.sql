-- =============================================================================
-- MediReach — 0001: extensions, enumerated types and shared helpers
-- =============================================================================
-- Run order: 0001 -> 0002 -> ... -> 0011. Each file is idempotent where
-- PostgreSQL allows it, so re-running a migration on a partially applied
-- database is safe.
-- =============================================================================

-- gen_random_uuid() for UUID primary keys (PostgreSQL 13+ ships this in
-- pgcrypto; Supabase enables it by default).
create extension if not exists pgcrypto with schema extensions;

-- btree_gist lets a GiST exclusion constraint mix the equality operator on a
-- plain uuid column with the overlap operator on a tstzrange. This is what
-- makes double booking structurally impossible in 0005_appointments.sql.
create extension if not exists btree_gist with schema extensions;

-- Accent/case-insensitive search on doctor and hospital names.
create extension if not exists pg_trgm with schema extensions;

-- =============================================================================
-- Enumerated types
-- -----------------------------------------------------------------------------
-- Enums rather than CHECK constraints on text: they are compact, self
-- documenting, and adding a value later is a single ALTER TYPE. Every value
-- here has an exact counterpart in src/config/constants.ts.
-- =============================================================================

do $$
begin
  if not exists (select 1 from pg_type where typname = 'user_role') then
    create type public.user_role as enum ('patient', 'doctor', 'admin');
  end if;

  if not exists (select 1 from pg_type where typname = 'account_status') then
    create type public.account_status as enum ('active', 'suspended', 'deleted');
  end if;

  if not exists (select 1 from pg_type where typname = 'verification_status') then
    create type public.verification_status as enum ('pending', 'verified', 'rejected');
  end if;

  if not exists (select 1 from pg_type where typname = 'appointment_status') then
    create type public.appointment_status as enum (
      'pending', 'confirmed', 'completed', 'cancelled', 'rejected', 'no_show'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'consultation_type') then
    create type public.consultation_type as enum ('in_person', 'video');
  end if;

  -- An availability rule may serve one consultation type or both.
  if not exists (select 1 from pg_type where typname = 'availability_type') then
    create type public.availability_type as enum ('in_person', 'video', 'both');
  end if;

  if not exists (select 1 from pg_type where typname = 'hospital_type') then
    create type public.hospital_type as enum (
      'government', 'private', 'clinic', 'multispecialty'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'slot_status') then
    create type public.slot_status as enum ('open', 'booked', 'blocked');
  end if;

  if not exists (select 1 from pg_type where typname = 'payment_status') then
    create type public.payment_status as enum (
      'unpaid', 'simulated_paid', 'paid', 'refunded', 'failed'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'credential_type') then
    create type public.credential_type as enum (
      'degree', 'registration_certificate', 'identity_proof', 'other'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'notification_type') then
    create type public.notification_type as enum (
      'appointment_requested',
      'appointment_confirmed',
      'appointment_rejected',
      'appointment_cancelled',
      'appointment_rescheduled',
      'appointment_reminder',
      'consultation_starting',
      'availability_updated',
      'doctor_verified',
      'doctor_rejected',
      'new_message',
      'review_received'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'gender') then
    create type public.gender as enum ('male', 'female', 'other', 'prefer_not_to_say');
  end if;

  if not exists (select 1 from pg_type where typname = 'video_provider') then
    create type public.video_provider as enum ('demo', 'daily', 'agora');
  end if;
end
$$;

-- =============================================================================
-- Shared helper: keep updated_at honest
-- -----------------------------------------------------------------------------
-- Applied as a BEFORE UPDATE trigger on every table carrying updated_at, so the
-- column cannot be forged by a client supplying its own value.
-- =============================================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

comment on function public.set_updated_at is
  'BEFORE UPDATE trigger: forces updated_at to the server clock.';
