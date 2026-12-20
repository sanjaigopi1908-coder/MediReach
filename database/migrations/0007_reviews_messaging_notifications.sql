-- =============================================================================
-- MediReach — 0007: reviews, conversations, messages, notifications, video
-- =============================================================================

-- -----------------------------------------------------------------------------
-- reviews
-- -----------------------------------------------------------------------------
-- A review is tied to ONE completed appointment. The UNIQUE constraint on
-- appointment_id is what makes duplicate reviews impossible — not an
-- application check, which two concurrent submissions could both pass.
-- -----------------------------------------------------------------------------
create table if not exists public.reviews (
  id             uuid primary key default gen_random_uuid(),
  appointment_id uuid not null unique references public.appointments (id) on delete cascade,
  patient_id     uuid not null references public.patients (id) on delete cascade,
  doctor_id      uuid not null references public.doctors  (id) on delete cascade,
  rating         smallint not null,
  comment        text,
  -- Moderation: an admin can hide a review without destroying the record.
  is_hidden       boolean not null default false,
  moderation_note text,
  moderated_by    uuid references public.profiles (id) on delete set null,
  moderated_at    timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint reviews_rating_range check (rating between 1 and 5),
  constraint reviews_comment_length check (comment is null or length(comment) <= 2000),
  constraint reviews_hidden_has_note check (
    not is_hidden or length(btrim(coalesce(moderation_note, ''))) > 0
  )
);

create index if not exists reviews_doctor_idx on public.reviews (doctor_id, created_at desc)
  where not is_hidden;
create index if not exists reviews_patient_idx on public.reviews (patient_id);

drop trigger if exists reviews_set_updated_at on public.reviews;
create trigger reviews_set_updated_at
  before update on public.reviews
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Enforce "only after a completed appointment, by that appointment's patient"
-- at the database level, so the rule holds even for a direct SQL insert.
-- -----------------------------------------------------------------------------
create or replace function public.guard_review_eligibility()
returns trigger
language plpgsql
set search_path = public, extensions
as $$
declare
  v_appointment public.appointments;
begin
  select * into v_appointment
    from public.appointments
   where id = new.appointment_id;

  if not found then
    raise exception 'Cannot review an appointment that does not exist.'
      using errcode = 'foreign_key_violation';
  end if;

  if v_appointment.status <> 'completed' then
    raise exception 'You can only review an appointment after it has been completed.'
      using errcode = 'check_violation';
  end if;

  if v_appointment.patient_id <> new.patient_id then
    raise exception 'Only the patient who attended may review this appointment.'
      using errcode = 'check_violation';
  end if;

  -- Keep the denormalised doctor_id honest rather than trusting the client.
  new.doctor_id := v_appointment.doctor_id;

  return new;
end;
$$;

drop trigger if exists reviews_guard_eligibility on public.reviews;
create trigger reviews_guard_eligibility
  before insert on public.reviews
  for each row execute function public.guard_review_eligibility();

-- -----------------------------------------------------------------------------
-- Maintain doctors.rating_average / rating_count
-- -----------------------------------------------------------------------------
-- Hidden reviews are excluded from the aggregate, so moderating a review
-- immediately corrects the doctor's displayed rating.
-- -----------------------------------------------------------------------------
create or replace function public.refresh_doctor_rating()
returns trigger
language plpgsql
set search_path = public, extensions
as $$
declare
  v_doctor_id uuid := coalesce(new.doctor_id, old.doctor_id);
begin
  update public.doctors d
     set rating_average = coalesce(agg.avg_rating, 0),
         rating_count   = coalesce(agg.n, 0)
    from (
      select round(avg(rating)::numeric, 2) as avg_rating, count(*) as n
        from public.reviews
       where doctor_id = v_doctor_id
         and not is_hidden
    ) agg
   where d.id = v_doctor_id;

  return null;
end;
$$;

drop trigger if exists reviews_refresh_rating on public.reviews;
create trigger reviews_refresh_rating
  after insert or update or delete on public.reviews
  for each row execute function public.refresh_doctor_rating();

-- Notify the doctor of a new review.
create or replace function public.notify_review_received()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  insert into public.notifications (user_id, type, title, body, action_url)
  values (
    new.doctor_id,
    'review_received',
    'You received a new review',
    format('A patient rated your consultation %s out of 5.', new.rating),
    '/doctor/reviews'
  );
  return null;
end;
$$;

drop trigger if exists reviews_notify on public.reviews;
create trigger reviews_notify
  after insert on public.reviews
  for each row execute function public.notify_review_received();

-- -----------------------------------------------------------------------------
-- conversations + messages
-- -----------------------------------------------------------------------------
-- One conversation per (patient, doctor) pair. The UNIQUE constraint means the
-- "open a chat" action is a safe upsert rather than a check-then-insert race.
-- -----------------------------------------------------------------------------
create table if not exists public.conversations (
  id         uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete cascade,
  doctor_id  uuid not null references public.doctors  (id) on delete cascade,
  last_message_at      timestamptz,
  last_message_preview text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint conversations_unique_pair unique (patient_id, doctor_id),
  constraint conversations_distinct_parties check (patient_id <> doctor_id)
);

create index if not exists conversations_patient_idx
  on public.conversations (patient_id, last_message_at desc nulls last);
create index if not exists conversations_doctor_idx
  on public.conversations (doctor_id, last_message_at desc nulls last);

drop trigger if exists conversations_set_updated_at on public.conversations;
create trigger conversations_set_updated_at
  before update on public.conversations
  for each row execute function public.set_updated_at();

create table if not exists public.messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id       uuid not null references public.profiles (id) on delete cascade,
  body            text not null,
  read_at         timestamptz,
  created_at      timestamptz not null default now(),

  constraint messages_body_not_blank check (length(btrim(body)) > 0),
  constraint messages_body_length check (length(body) <= 5000)
);

create index if not exists messages_conversation_idx
  on public.messages (conversation_id, created_at desc);
-- Unread badge count.
create index if not exists messages_unread_idx
  on public.messages (conversation_id, sender_id)
  where read_at is null;

-- The sender must be one of the two participants. Without this, a third party
-- who somehow learned a conversation id could post into it.
create or replace function public.guard_message_sender()
returns trigger
language plpgsql
set search_path = public, extensions
as $$
begin
  if not exists (
    select 1 from public.conversations c
     where c.id = new.conversation_id
       and (c.patient_id = new.sender_id or c.doctor_id = new.sender_id)
  ) then
    raise exception 'Only a participant may post in this conversation.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists messages_guard_sender on public.messages;
create trigger messages_guard_sender
  before insert on public.messages
  for each row execute function public.guard_message_sender();

-- Keep the conversation preview current and notify the recipient.
create or replace function public.on_message_inserted()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_conversation public.conversations;
  v_recipient    uuid;
  v_sender_name  text;
begin
  update public.conversations
     set last_message_at = new.created_at,
         last_message_preview = left(new.body, 140)
   where id = new.conversation_id
   returning * into v_conversation;

  v_recipient := case
                   when new.sender_id = v_conversation.patient_id then v_conversation.doctor_id
                   else v_conversation.patient_id
                 end;

  select full_name into v_sender_name from public.profiles where id = new.sender_id;

  insert into public.notifications (user_id, type, title, body, action_url)
  values (
    v_recipient,
    'new_message',
    format('New message from %s', coalesce(v_sender_name, 'your contact')),
    left(new.body, 140),
    '/messages/' || new.conversation_id
  );

  return null;
end;
$$;

drop trigger if exists messages_after_insert on public.messages;
create trigger messages_after_insert
  after insert on public.messages
  for each row execute function public.on_message_inserted();

-- -----------------------------------------------------------------------------
-- video_consultations
-- -----------------------------------------------------------------------------
-- One room per appointment. `room_name` is generated server-side from a random
-- UUID, never from the appointment id — a guessable room name would let an
-- outsider dial into a private consultation.
-- -----------------------------------------------------------------------------
create table if not exists public.video_consultations (
  id             uuid primary key default gen_random_uuid(),
  appointment_id uuid not null unique references public.appointments (id) on delete cascade,
  room_name      text not null unique default encode(extensions.gen_random_bytes(18), 'hex'),
  provider       public.video_provider not null default 'demo',
  started_at     timestamptz,
  ended_at       timestamptz,
  duration_seconds integer,
  patient_joined_at timestamptz,
  doctor_joined_at  timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint video_consultations_window_ordered check (
    ended_at is null or started_at is null or started_at <= ended_at
  ),
  constraint video_consultations_duration_non_negative check (
    duration_seconds is null or duration_seconds >= 0
  )
);

create index if not exists video_consultations_appointment_idx
  on public.video_consultations (appointment_id);

drop trigger if exists video_consultations_set_updated_at on public.video_consultations;
create trigger video_consultations_set_updated_at
  before update on public.video_consultations
  for each row execute function public.set_updated_at();

-- A consultation room may exist only for a video appointment.
create or replace function public.guard_video_consultation()
returns trigger
language plpgsql
set search_path = public, extensions
as $$
begin
  if not exists (
    select 1 from public.appointments a
     where a.id = new.appointment_id
       and a.consultation_type = 'video'
  ) then
    raise exception 'A consultation room can only be created for a video appointment.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists video_consultations_guard on public.video_consultations;
create trigger video_consultations_guard
  before insert on public.video_consultations
  for each row execute function public.guard_video_consultation();
