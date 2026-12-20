-- =============================================================================
-- MediReach — 0002: profiles, patients and the auth bridge
-- =============================================================================
-- `profiles` is the application's view of an account. It is keyed by the same
-- UUID as auth.users, giving a 1:1 bridge between Supabase Auth and our data.
--
-- NORMALISATION NOTE (3NF)
--   Attributes common to every account (name, e-mail, phone, avatar, role,
--   status) live in `profiles`. Role-specific attributes live in `patients` and
--   `doctors`, each keyed by the same id. This avoids a wide table full of
--   columns that are NULL for one role — every non-key attribute depends on the
--   whole key and nothing but the key.
-- =============================================================================

create table if not exists public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  role          public.user_role       not null default 'patient',
  full_name     text                   not null,
  email         text                   not null,
  phone         text,
  avatar_url    text,
  account_status public.account_status not null default 'active',
  email_verified boolean               not null default false,
  -- DPDP Act: record when the user accepted the privacy notice and terms.
  consent_accepted_at timestamptz,
  -- Soft-delete marker; the row is retained only to keep appointment history
  -- referentially intact, with personal fields scrubbed by delete_my_account().
  deleted_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  constraint profiles_full_name_not_blank check (length(btrim(full_name)) > 0),
  -- Indian mobile numbers in E.164, or blank. Kept permissive enough for
  -- landlines with STD codes.
  constraint profiles_phone_format check (
    phone is null or phone ~ '^\+?[0-9]{8,15}$'
  )
);

-- Case-insensitive uniqueness via a functional index, so no citext extension
-- (and no search_path assumption) is required.
create unique index if not exists profiles_email_lower_key on public.profiles (lower(email));
create index if not exists profiles_role_idx on public.profiles (role);
create index if not exists profiles_account_status_idx on public.profiles (account_status);

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

comment on table public.profiles is
  'One row per account, keyed by auth.users.id. Holds attributes shared by all roles.';
comment on column public.profiles.role is
  'Authoritative role. Never read from client input - all authorization derives from this column.';

-- =============================================================================
-- patients
-- =============================================================================

create table if not exists public.patients (
  id            uuid primary key references public.profiles (id) on delete cascade,
  date_of_birth date,
  gender        public.gender,
  blood_group   text,
  address_line  text,
  city          text,
  state         text,
  pincode       text,
  latitude      double precision,
  longitude     double precision,
  emergency_contact_name  text,
  emergency_contact_phone text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  constraint patients_latitude_range  check (latitude  is null or (latitude  between -90  and 90)),
  constraint patients_longitude_range check (longitude is null or (longitude between -180 and 180)),
  -- Coordinates are meaningful only as a pair.
  constraint patients_coords_paired check (
    (latitude is null) = (longitude is null)
  ),
  constraint patients_dob_past check (date_of_birth is null or date_of_birth <= current_date),
  constraint patients_pincode_format check (pincode is null or pincode ~ '^[1-9][0-9]{5}$'),
  constraint patients_blood_group_valid check (
    blood_group is null or blood_group in ('A+','A-','B+','B-','AB+','AB-','O+','O-')
  )
);

create index if not exists patients_city_idx on public.patients (city);
create index if not exists patients_location_idx on public.patients (latitude, longitude)
  where latitude is not null;

drop trigger if exists patients_set_updated_at on public.patients;
create trigger patients_set_updated_at
  before update on public.patients
  for each row execute function public.set_updated_at();

-- =============================================================================
-- emergency_contacts
-- -----------------------------------------------------------------------------
-- A patient may store several contacts; `patients.emergency_contact_*` holds
-- only the primary one for fast display. Separating the list keeps the design
-- in 3NF (a repeating group would otherwise force contact_2_name, contact_3_...).
-- =============================================================================

create table if not exists public.emergency_contacts (
  id           uuid primary key default gen_random_uuid(),
  patient_id   uuid not null references public.patients (id) on delete cascade,
  name         text not null,
  relationship text,
  phone        text not null,
  is_primary   boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),

  constraint emergency_contacts_name_not_blank check (length(btrim(name)) > 0),
  constraint emergency_contacts_phone_format check (phone ~ '^\+?[0-9]{8,15}$')
);

create index if not exists emergency_contacts_patient_idx
  on public.emergency_contacts (patient_id);

-- At most one primary contact per patient.
create unique index if not exists emergency_contacts_one_primary
  on public.emergency_contacts (patient_id)
  where is_primary;

drop trigger if exists emergency_contacts_set_updated_at on public.emergency_contacts;
create trigger emergency_contacts_set_updated_at
  before update on public.emergency_contacts
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- notifications
-- -----------------------------------------------------------------------------
-- Defined here, immediately after profiles, because it is its only dependency
-- and because both the booking functions (0006) and the review/message
-- triggers (0007) write to it.
-- -----------------------------------------------------------------------------
create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  type       public.notification_type not null,
  title      text not null,
  body       text not null,
  action_url text,
  read_at    timestamptz,
  created_at timestamptz not null default now(),

  constraint notifications_title_not_blank check (length(btrim(title)) > 0),
  -- Only relative in-app paths; blocks an injected external link.
  constraint notifications_action_url_relative check (
    action_url is null or action_url ~ '^/[A-Za-z0-9/_-]*$'
  )
);

create index if not exists notifications_user_idx
  on public.notifications (user_id, created_at desc);
create index if not exists notifications_unread_idx
  on public.notifications (user_id)
  where read_at is null;


-- =============================================================================
-- Auth bridge: create the profile (and patient row) when a user signs up
-- -----------------------------------------------------------------------------
-- SECURITY DEFINER because it writes to public.profiles while running in the
-- auth trigger's context. search_path is pinned to defeat search-path attacks.
--
-- The role comes from raw_user_meta_data, which the client CAN set at sign-up.
-- That is acceptable only because 'admin' is rejected here: an account can
-- self-declare as patient or doctor, never as administrator. Doctor accounts
-- additionally start unverified and cannot act until an admin approves them.
-- =============================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  requested_role public.user_role;
begin
  -- Reject any attempt to self-assign the admin role.
  requested_role := case
    when new.raw_user_meta_data ->> 'role' = 'doctor' then 'doctor'::public.user_role
    else 'patient'::public.user_role
  end;

  insert into public.profiles (id, role, full_name, email, phone, email_verified)
  values (
    new.id,
    requested_role,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    new.email,
    nullif(btrim(new.raw_user_meta_data ->> 'phone'), ''),
    new.email_confirmed_at is not null
  )
  on conflict (id) do nothing;

  if requested_role = 'patient' then
    insert into public.patients (id) values (new.id) on conflict (id) do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep email_verified in step with Supabase Auth.
create or replace function public.handle_user_email_confirmed()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if new.email_confirmed_at is not null and old.email_confirmed_at is null then
    update public.profiles
       set email_verified = true
     where id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_confirmed on auth.users;
create trigger on_auth_user_email_confirmed
  after update of email_confirmed_at on auth.users
  for each row execute function public.handle_user_email_confirmed();
