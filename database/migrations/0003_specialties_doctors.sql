-- =============================================================================
-- MediReach — 0003: specialties, doctors, credentials
-- =============================================================================

create table if not exists public.specialties (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  name        text not null unique,
  icon        text,
  description text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),

  constraint specialties_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);

create index if not exists specialties_active_idx on public.specialties (is_active)
  where is_active;

drop trigger if exists specialties_set_updated_at on public.specialties;
create trigger specialties_set_updated_at
  before update on public.specialties
  for each row execute function public.set_updated_at();

comment on table public.specialties is
  'Reference table of medical specialties. Seeded from src/config/constants.ts SPECIALTIES.';

-- =============================================================================
-- doctors
-- -----------------------------------------------------------------------------
-- Keyed by profiles.id (1:1 with the account). `specialty_id` is a FK rather
-- than a text column so renaming a specialty does not orphan doctors — the
-- third-normal-form requirement that non-key attributes must not depend on
-- another non-key attribute.
--
-- rating_average / rating_count are a deliberate, documented denormalisation:
-- they are derived from `reviews` but maintained by a trigger (0006), because
-- recomputing an aggregate on every search result would dominate query cost.
-- =============================================================================

create table if not exists public.doctors (
  id                    uuid primary key references public.profiles (id) on delete cascade,
  specialty_id          uuid references public.specialties (id) on delete set null,

  registration_number   text not null,
  registration_council  text,
  qualifications        text not null,
  experience_years      integer not null default 0,

  consultation_fee        numeric(10,2) not null default 0,
  video_consultation_fee  numeric(10,2),
  offers_video            boolean not null default false,

  bio        text,
  languages  text[] not null default '{}',

  clinic_name    text,
  clinic_address text,
  city           text,
  state          text,
  pincode        text,
  latitude       double precision,
  longitude      double precision,

  verification_status public.verification_status not null default 'pending',
  verified_at      timestamptz,
  verified_by      uuid references public.profiles (id) on delete set null,
  rejection_reason text,

  -- Maintained by trigger from `reviews`; never written by the client.
  rating_average numeric(3,2) not null default 0,
  rating_count   integer      not null default 0,

  is_accepting_patients boolean not null default true,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint doctors_registration_not_blank check (length(btrim(registration_number)) > 0),
  constraint doctors_qualifications_not_blank check (length(btrim(qualifications)) > 0),
  constraint doctors_experience_sane check (experience_years between 0 and 70),
  constraint doctors_fee_non_negative check (consultation_fee >= 0),
  constraint doctors_video_fee_non_negative check (
    video_consultation_fee is null or video_consultation_fee >= 0
  ),
  -- A doctor offering video consultations must price them.
  constraint doctors_video_fee_present check (
    not offers_video or video_consultation_fee is not null
  ),
  constraint doctors_latitude_range  check (latitude  is null or (latitude  between -90  and 90)),
  constraint doctors_longitude_range check (longitude is null or (longitude between -180 and 180)),
  constraint doctors_coords_paired check ((latitude is null) = (longitude is null)),
  constraint doctors_pincode_format check (pincode is null or pincode ~ '^[1-9][0-9]{5}$'),
  constraint doctors_rating_range check (rating_average between 0 and 5),
  constraint doctors_rating_count_non_negative check (rating_count >= 0),
  -- A verified record must carry an audit trail; a rejected one must say why.
  constraint doctors_verified_has_audit check (
    verification_status <> 'verified' or (verified_at is not null and verified_by is not null)
  ),
  constraint doctors_rejected_has_reason check (
    verification_status <> 'rejected' or length(btrim(coalesce(rejection_reason, ''))) > 0
  )
);

-- A medical registration number must be unique per council. Two councils can
-- legitimately issue the same number, so the pair is the real key.
create unique index if not exists doctors_registration_unique
  on public.doctors (lower(btrim(registration_number)), lower(btrim(coalesce(registration_council, ''))));

-- Search-path indexes. The partial predicate matters: every patient-facing
-- query filters on verification_status = 'verified', so indexing only those
-- rows keeps the index small and hot.
create index if not exists doctors_specialty_idx on public.doctors (specialty_id)
  where verification_status = 'verified';
create index if not exists doctors_city_idx on public.doctors (city)
  where verification_status = 'verified';
create index if not exists doctors_verification_idx on public.doctors (verification_status);
create index if not exists doctors_fee_idx on public.doctors (consultation_fee)
  where verification_status = 'verified';
create index if not exists doctors_rating_idx on public.doctors (rating_average desc)
  where verification_status = 'verified';

-- Composite index backing the bounding-box prefilter of ALGORITHM 2: the
-- nearby search issues `latitude between ? and ? and longitude between ? and ?`,
-- which this supports as an index range scan instead of a sequential scan.
create index if not exists doctors_location_idx
  on public.doctors (latitude, longitude)
  where verification_status = 'verified' and latitude is not null;

drop trigger if exists doctors_set_updated_at on public.doctors;
create trigger doctors_set_updated_at
  before update on public.doctors
  for each row execute function public.set_updated_at();

comment on column public.doctors.verification_status is
  'Only ''verified'' doctors are discoverable or bookable. Enforced in RLS (0009) and in application code.';
comment on column public.doctors.rating_average is
  'Denormalised from reviews, maintained by trigger refresh_doctor_rating(). Not client-writable.';

-- =============================================================================
-- doctor_credentials — uploaded proof documents, reviewed by an administrator
-- =============================================================================

create table if not exists public.doctor_credentials (
  id            uuid primary key default gen_random_uuid(),
  doctor_id     uuid not null references public.doctors (id) on delete cascade,
  document_type public.credential_type not null,
  -- Storage object path inside the private `doctor-credentials` bucket.
  -- Never a public URL: access goes through a signed URL issued to admins.
  storage_path  text not null,
  file_name     text not null,
  file_size_bytes bigint,
  mime_type     text,
  review_status public.verification_status not null default 'pending',
  review_note   text,
  reviewed_by   uuid references public.profiles (id) on delete set null,
  reviewed_at   timestamptz,
  uploaded_at   timestamptz not null default now(),

  constraint doctor_credentials_path_not_blank check (length(btrim(storage_path)) > 0),
  constraint doctor_credentials_size_sane check (
    file_size_bytes is null or (file_size_bytes > 0 and file_size_bytes <= 10485760)
  ),
  constraint doctor_credentials_mime_allowed check (
    mime_type is null or mime_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
  )
);

create index if not exists doctor_credentials_doctor_idx
  on public.doctor_credentials (doctor_id);
create index if not exists doctor_credentials_pending_idx
  on public.doctor_credentials (review_status)
  where review_status = 'pending';

comment on table public.doctor_credentials is
  'Private credential documents. Readable only by the owning doctor and administrators.';

-- =============================================================================
-- hospitals
-- =============================================================================

create table if not exists public.hospitals (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  type         public.hospital_type not null,
  address_line text not null,
  city         text not null,
  state        text not null,
  pincode      text,
  phone        text,
  website      text,

  -- NOT NULL: a hospital with no coordinates cannot be placed on a map or
  -- ranked by distance, so it has no place in the locator.
  latitude     double precision not null,
  longitude    double precision not null,

  -- `has_emergency` is the claim; `emergency_verified` is whether we confirmed
  -- it against a citable source. The locator's emergency filter keys off the
  -- VERIFIED column only — routing a patient in crisis to an unconfirmed
  -- emergency department is not an acceptable failure mode.
  has_emergency           boolean not null default false,
  emergency_verified      boolean not null default false,
  emergency_verified_source text,
  emergency_verified_at   timestamptz,

  operating_hours text,
  facilities      text[] not null default '{}',
  rating_average  numeric(3,2),

  -- True for seeded demonstration records. Surfaced in the UI so fictional
  -- data is never mistaken for a real verified healthcare provider.
  is_demo_record boolean not null default false,

  -- False withdraws the hospital from public search without destroying it.
  --
  -- A flag rather than a DELETE because: doctor_hospitals references this row,
  -- so deleting would silently strip a doctor's practice locations; a record
  -- withdrawn in error must be recoverable, and re-entering an address and
  -- coordinates from memory is exactly how wrong location data gets into a
  -- healthcare directory.
  is_active boolean not null default true,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint hospitals_name_not_blank check (length(btrim(name)) > 0),
  constraint hospitals_latitude_range  check (latitude  between -90  and 90),
  constraint hospitals_longitude_range check (longitude between -180 and 180),
  -- Reject the (0,0) "null island" sentinel that broken geocoders emit.
  constraint hospitals_not_null_island check (not (latitude = 0 and longitude = 0)),
  constraint hospitals_pincode_format check (pincode is null or pincode ~ '^[1-9][0-9]{5}$'),
  constraint hospitals_phone_format check (phone is null or phone ~ '^\+?[0-9 ()-]{8,20}$'),
  constraint hospitals_rating_range check (rating_average is null or rating_average between 0 and 5),
  -- An emergency department cannot be "verified" without a source, and cannot
  -- be verified at all unless the hospital claims to have one.
  constraint hospitals_emergency_verified_has_source check (
    not emergency_verified
    or (has_emergency and length(btrim(coalesce(emergency_verified_source, ''))) > 0)
  )
);

-- Every public query filters on is_active, and withdrawn rows are the rare
-- case, so only the live set is worth indexing.
create index if not exists hospitals_active_city_idx
  on public.hospitals (city)
  where is_active;

create index if not exists hospitals_city_idx on public.hospitals (city);
create index if not exists hospitals_type_idx on public.hospitals (type);
create index if not exists hospitals_emergency_idx on public.hospitals (emergency_verified)
  where emergency_verified;
-- Bounding-box prefilter for ALGORITHM 3.
create index if not exists hospitals_location_idx on public.hospitals (latitude, longitude);
-- Trigram index for fuzzy name search.
create index if not exists hospitals_name_trgm_idx
  on public.hospitals using gin (name extensions.gin_trgm_ops);

drop trigger if exists hospitals_set_updated_at on public.hospitals;
create trigger hospitals_set_updated_at
  before update on public.hospitals
  for each row execute function public.set_updated_at();

-- =============================================================================
-- doctor_hospitals — many-to-many affiliation
-- -----------------------------------------------------------------------------
-- A doctor may practise at several hospitals and a hospital employs many
-- doctors, so the relationship needs its own table (first normal form: no
-- repeating hospital_1_id, hospital_2_id columns).
-- =============================================================================

create table if not exists public.doctor_hospitals (
  doctor_id    uuid not null references public.doctors (id) on delete cascade,
  hospital_id  uuid not null references public.hospitals (id) on delete cascade,
  role_title   text,
  is_primary   boolean not null default false,
  created_at   timestamptz not null default now(),

  primary key (doctor_id, hospital_id)
);

create index if not exists doctor_hospitals_hospital_idx
  on public.doctor_hospitals (hospital_id);

-- At most one primary affiliation per doctor.
create unique index if not exists doctor_hospitals_one_primary
  on public.doctor_hospitals (doctor_id)
  where is_primary;
