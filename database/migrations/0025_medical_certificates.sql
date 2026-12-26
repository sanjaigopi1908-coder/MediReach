-- =============================================================================
-- 0025 — medical certificates: a patient asks, a doctor signs, an employer
--        can check it is real
-- =============================================================================
-- WHAT THIS IS
--   A sick-leave or fitness certificate, requested in the app and issued by a
--   doctor the patient has actually consulted. It is the service line this
--   project was missing and the one that costs least to add honestly: the
--   doctor, the consultation history, the notifications and the authorisation
--   rules all exist already.
--
-- THE FAILURE MODE THIS SCHEMA IS BUILT AGAINST
--   A medical certificate is a legal document. Forged ones are a real trade,
--   and a healthcare app that will mint a plausible-looking one on request is
--   a forgery service with a nicer landing page. Three rules follow from that,
--   and every one of them is enforced here rather than in the interface, where
--   a changed component could quietly drop it:
--
--     1. A certificate can only be requested from a doctor the patient has
--        a COMPLETED appointment with. No consultation, no certificate. This
--        mirrors reviews_insert_own, which refuses a review of a doctor you
--        never saw, for the same reason.
--     2. Only a verified, active doctor can issue one, and only for a request
--        addressed to them. Checked in decide_medical_certificate, not in a
--        policy, so the error message can say which rule was broken.
--     3. The certificate number is issued by the database, is unguessable,
--        and is the only thing an employer needs in order to confirm the
--        document is genuine — without being shown the diagnosis.
--
-- WHAT IT STILL DOES NOT DO
--   It does not attest that the doctor examined the patient properly, and no
--   schema can. The doctor types what the certificate will say and their name
--   goes on it; that is the same accountability a paper pad carries. It is
--   also not backdating-proof: period_start may precede the request, because
--   people fall ill before they think about paperwork, and refusing that
--   would just push them to a worse channel.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'certificate_kind') then
    create type public.certificate_kind as enum (
      'sick_leave',          -- unfit for work/school for a period
      'fitness_to_work',     -- fit to resume duties
      'fitness_to_travel',   -- fit to fly
      'medical_condition'    -- a condition stated for an employer or insurer
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'certificate_status') then
    create type public.certificate_status as enum (
      'requested',
      'issued',
      'rejected',
      'withdrawn'            -- the patient changed their mind before a decision
    );
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- medical_certificates
-- -----------------------------------------------------------------------------
create table if not exists public.medical_certificates (
  id uuid primary key default gen_random_uuid(),

  patient_id uuid not null references public.profiles (id) on delete cascade,

  -- RESTRICT, not CASCADE. An issued certificate is a record an employer may
  -- rely on months later; it must not disappear because the doctor's row was
  -- removed. Account closure in this app is a status change, not a DELETE,
  -- so this blocks nothing that normally happens.
  doctor_id uuid not null references public.doctors (id) on delete restrict,

  -- The consultation this was asked for. Nullable because an appointment may
  -- be purged for retention reasons long after the certificate is issued, and
  -- losing the certificate with it would be the worse outcome. The right to
  -- request is checked against appointments at INSERT time regardless.
  appointment_id uuid references public.appointments (id) on delete set null,

  kind public.certificate_kind not null,

  -- The patient's own words. What they are asking for and why.
  reason text not null,

  period_start date not null,
  period_end   date not null,

  status public.certificate_status not null default 'requested',

  -- What the certificate itself will say, written by the doctor. Separate
  -- from `reason` on purpose: the patient's account of their illness is not
  -- a clinical finding and must never be printed as though a doctor wrote it.
  clinical_statement text,

  -- Shown to the patient. Required when refusing, so a refusal is never
  -- a silent dead end.
  doctor_note text,

  -- Assigned by issue_certificate_number() at the moment of issue. NULL until
  -- then, so an unissued row cannot be passed off as a document.
  certificate_number text unique,

  issued_at  timestamptz,
  decided_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint certificates_reason_not_blank
    check (length(btrim(reason)) between 10 and 2000),

  constraint certificates_period_ordered
    check (period_end >= period_start),

  -- Three months is longer than any sick note a normal employer accepts, and
  -- a cap means a typo in the year cannot certify someone unfit until 2047.
  constraint certificates_period_sane
    check (period_end - period_start <= 92),

  -- A refusal without a reason is worse than no answer at all.
  constraint certificates_rejection_has_note
    check (
      status <> 'rejected'
      or length(btrim(coalesce(doctor_note, ''))) > 0
    ),

  -- An issued certificate is complete or it is not issued: it carries a
  -- number, a timestamp and the clinical wording that will be printed.
  constraint certificates_issued_is_complete
    check (
      status <> 'issued'
      or (
        certificate_number is not null
        and issued_at is not null
        and length(btrim(coalesce(clinical_statement, ''))) > 0
      )
    ),

  -- And the converse: nothing that is not issued may carry a number. Without
  -- this, a rejected row could still be verified as genuine.
  constraint certificates_number_only_when_issued
    check (status = 'issued' or certificate_number is null),

  constraint certificates_decided_has_timestamp
    check (status in ('requested') or decided_at is not null)
);

comment on table public.medical_certificates is
  'Sick-leave and fitness certificates requested by a patient and issued by a doctor they have consulted. Issued rows carry an unguessable certificate_number that verify_medical_certificate() confirms without disclosing the diagnosis.';

comment on column public.medical_certificates.reason is
  'The patient''s own statement of what they need and why. Never printed as a clinical finding.';

comment on column public.medical_certificates.clinical_statement is
  'The wording the doctor puts on the certificate. This, not `reason`, is what the document says.';

comment on column public.medical_certificates.certificate_number is
  'Unguessable public identifier, assigned only at issue. The one thing an employer needs in order to check the document is genuine.';

create index if not exists certificates_patient_idx
  on public.medical_certificates (patient_id, created_at desc);

-- The doctor's queue: open requests addressed to them, oldest first.
create index if not exists certificates_doctor_pending_idx
  on public.medical_certificates (doctor_id, created_at)
  where status = 'requested';

create index if not exists certificates_doctor_idx
  on public.medical_certificates (doctor_id, created_at desc);

drop trigger if exists medical_certificates_set_updated_at on public.medical_certificates;
create trigger medical_certificates_set_updated_at
  before update on public.medical_certificates
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Row-level security
-- -----------------------------------------------------------------------------
-- No UPDATE or DELETE policy for anyone, administrators included. Every
-- transition goes through decide_medical_certificate() or
-- withdraw_medical_certificate(), which are SECURITY DEFINER. A document
-- whose text can be edited after it was issued is not evidence of anything.
-- -----------------------------------------------------------------------------
alter table public.medical_certificates enable row level security;

drop policy if exists certificates_read_own on public.medical_certificates;
create policy certificates_read_own on public.medical_certificates
  for select to authenticated
  using (
    patient_id = auth.uid()
    or doctor_id = auth.uid()
    or public.is_admin()
  );

-- INSERT is the only client write, and this is the rule that matters: the
-- pair must have completed a consultation together.
drop policy if exists certificates_request_own on public.medical_certificates;
create policy certificates_request_own on public.medical_certificates
  for insert to authenticated
  with check (
    patient_id = auth.uid()
    and status = 'requested'
    and certificate_number is null
    and clinical_statement is null
    and decided_at is null
    and issued_at is null
    and exists (
      select 1
        from public.appointments a
       where a.patient_id = auth.uid()
         and a.doctor_id = medical_certificates.doctor_id
         and a.status = 'completed'
    )
  );

-- -----------------------------------------------------------------------------
-- issue_certificate_number() — the public identifier
-- -----------------------------------------------------------------------------
-- Crockford base32 without I, L, O and U: no character pair that a human
-- reading a printout can confuse, and no accidental words. Forty bits over
-- eight characters, so guessing a valid number in order to confirm somebody
-- else's sick leave is not a practical attack.
--
-- The year prefix is for the humans filing them, not for uniqueness.
-- -----------------------------------------------------------------------------
create or replace function public.issue_certificate_number()
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  v_candidate text;
  v_attempt   integer := 0;
begin
  loop
    v_candidate := 'MR-' || to_char(now(), 'YYYY') || '-';

    for i in 1..8 loop
      v_candidate := v_candidate
        || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::integer, 1);
    end loop;

    exit when not exists (
      select 1 from public.medical_certificates where certificate_number = v_candidate
    );

    -- A collision is vanishingly unlikely; an infinite loop under one is not
    -- acceptable regardless.
    v_attempt := v_attempt + 1;
    if v_attempt > 20 then
      raise exception 'Could not allocate a certificate number. Try again.';
    end if;
  end loop;

  return v_candidate;
end;
$$;

comment on function public.issue_certificate_number is
  'Allocates an unguessable MR-YYYY-XXXXXXXX certificate number in a confusion-free alphabet.';

-- -----------------------------------------------------------------------------
-- decide_medical_certificate() — the doctor signs, or refuses
-- -----------------------------------------------------------------------------
create or replace function public.decide_medical_certificate(
  p_certificate_id     uuid,
  p_issue              boolean,
  p_clinical_statement text default null,
  p_doctor_note        text default null
)
returns public.medical_certificates
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_doctor_id   uuid := auth.uid();
  v_doctor      public.doctors;
  v_certificate public.medical_certificates;
  v_doctor_name text;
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
    raise exception 'Only an active doctor can decide a certificate request.'
      using errcode = 'insufficient_privilege';
  end if;

  -- Same bar as taking a booking. A doctor whose credentials have not been
  -- checked must not be putting their name on a legal document.
  if v_doctor.verification_status <> 'verified' then
    raise exception 'Your account is still awaiting verification.'
      using errcode = 'insufficient_privilege';
  end if;

  -- FOR UPDATE: two browser tabs, or a double-clicked button, must not both
  -- get past the status check and issue two numbers for one request.
  select *
    into v_certificate
    from public.medical_certificates
   where id = p_certificate_id
     and doctor_id = v_doctor_id
     for update;

  if not found then
    raise exception 'That certificate request was not found.' using errcode = 'no_data_found';
  end if;

  if v_certificate.status <> 'requested' then
    raise exception 'That request has already been answered.' using errcode = 'check_violation';
  end if;

  if p_issue then
    if length(btrim(coalesce(p_clinical_statement, ''))) = 0 then
      raise exception 'Write what the certificate should say before issuing it.'
        using errcode = 'check_violation';
    end if;

    update public.medical_certificates
       set status             = 'issued',
           clinical_statement = btrim(p_clinical_statement),
           doctor_note        = nullif(btrim(coalesce(p_doctor_note, '')), ''),
           certificate_number = public.issue_certificate_number(),
           issued_at          = now(),
           decided_at         = now()
     where id = p_certificate_id
     returning * into v_certificate;
  else
    if length(btrim(coalesce(p_doctor_note, ''))) = 0 then
      raise exception 'Tell the patient why you cannot issue this.'
        using errcode = 'check_violation';
    end if;

    update public.medical_certificates
       set status      = 'rejected',
           doctor_note = btrim(p_doctor_note),
           decided_at  = now()
     where id = p_certificate_id
     returning * into v_certificate;
  end if;

  select full_name into v_doctor_name from public.profiles where id = v_doctor_id;

  insert into public.notifications (user_id, type, title, body, action_url)
  values (
    v_certificate.patient_id,
    case when p_issue then 'certificate_issued' else 'certificate_rejected' end,
    case
      when p_issue then 'Your medical certificate is ready'
      else 'Your certificate request was declined'
    end,
    case
      when p_issue then
        coalesce(v_doctor_name, 'Your doctor') || ' has issued certificate '
        || v_certificate.certificate_number || '.'
      else
        coalesce(v_doctor_name, 'Your doctor') || ' could not issue this certificate. '
        || v_certificate.doctor_note
    end,
    '/patient/certificates'
  );

  return v_certificate;
end;
$$;

comment on function public.decide_medical_certificate is
  'A verified doctor issues or refuses a certificate request addressed to them, allocating the number and notifying the patient in one transaction.';

-- -----------------------------------------------------------------------------
-- withdraw_medical_certificate() — the patient changes their mind
-- -----------------------------------------------------------------------------
-- Only while it is still unanswered. A certificate that has been issued is a
-- document that may already have been handed to an employer; withdrawing it
-- is not the patient's to do.
-- -----------------------------------------------------------------------------
create or replace function public.withdraw_medical_certificate(p_certificate_id uuid)
returns public.medical_certificates
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_certificate public.medical_certificates;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = 'insufficient_privilege';
  end if;

  update public.medical_certificates
     set status     = 'withdrawn',
         decided_at = now()
   where id = p_certificate_id
     and patient_id = auth.uid()
     and status = 'requested'
   returning * into v_certificate;

  if not found then
    raise exception 'That request cannot be withdrawn.' using errcode = 'check_violation';
  end if;

  return v_certificate;
end;
$$;

comment on function public.withdraw_medical_certificate is
  'The patient cancels their own certificate request, while it is still unanswered.';

-- -----------------------------------------------------------------------------
-- notify_certificate_requested — the doctor learns there is something waiting
-- -----------------------------------------------------------------------------
create or replace function public.notify_certificate_requested()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_patient_name text;
begin
  select full_name into v_patient_name from public.profiles where id = new.patient_id;

  insert into public.notifications (user_id, type, title, body, action_url)
  values (
    new.doctor_id,
    'certificate_requested',
    'Certificate request',
    coalesce(v_patient_name, 'A patient')
      || ' has asked for a '
      || replace(new.kind::text, '_', ' ')
      || ' certificate covering '
      || to_char(new.period_start, 'DD Mon YYYY')
      || ' to '
      || to_char(new.period_end, 'DD Mon YYYY')
      || '.',
    '/doctor/certificates'
  );

  return new;
end;
$$;

drop trigger if exists medical_certificates_notify_requested on public.medical_certificates;
create trigger medical_certificates_notify_requested
  after insert on public.medical_certificates
  for each row execute function public.notify_certificate_requested();

-- -----------------------------------------------------------------------------
-- verify_medical_certificate() — is this document real?
-- -----------------------------------------------------------------------------
-- Readable by anon, because the person who needs it is an employer or a
-- school office holding a printout, and making them register would mean they
-- simply do not check.
--
-- WHAT IT DELIBERATELY WITHHOLDS
--   The clinical statement and the patient's reason. Confirming that a
--   certificate is genuine does not require disclosing a diagnosis to whoever
--   typed the number in, and an employer is not entitled to one. It returns
--   the patient's name because matching the document to the person is the
--   whole purpose, and the period, because that is what is being relied on.
--
--   An unissued, rejected or withdrawn row returns nothing at all rather than
--   "not issued" — the number does not exist until issue, so there is no
--   state to leak.
-- -----------------------------------------------------------------------------
create or replace function public.verify_medical_certificate(p_number text)
returns table (
  certificate_number text,
  kind               public.certificate_kind,
  patient_name       text,
  doctor_name        text,
  doctor_registration text,
  period_start       date,
  period_end         date,
  issued_at          timestamptz
)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select
    c.certificate_number,
    c.kind,
    pp.full_name  as patient_name,
    dp.full_name  as doctor_name,
    d.registration_number as doctor_registration,
    c.period_start,
    c.period_end,
    c.issued_at
  from public.medical_certificates c
  join public.profiles pp on pp.id = c.patient_id
  join public.doctors  d  on d.id  = c.doctor_id
  join public.profiles dp on dp.id = d.id
  where c.status = 'issued'
    and c.certificate_number = upper(btrim(p_number));
$$;

comment on function public.verify_medical_certificate is
  'Public authenticity check for a certificate number. Confirms who issued it, to whom and for when; never discloses the diagnosis.';

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
grant select, insert on public.medical_certificates to authenticated;

grant execute on function public.decide_medical_certificate(uuid, boolean, text, text)
  to authenticated;
grant execute on function public.withdraw_medical_certificate(uuid) to authenticated;
grant execute on function public.verify_medical_certificate(text) to anon, authenticated;

-- issue_certificate_number is an internal detail of decide_medical_certificate.
-- Nobody else may mint a number.
revoke all on function public.issue_certificate_number() from anon, authenticated;
