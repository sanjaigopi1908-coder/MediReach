-- =============================================================================
-- MediReach — 0010: Supabase Storage buckets and access policies
-- =============================================================================
-- Two buckets with very different exposure:
--
--   avatars             PUBLIC   profile photographs; harmless if guessed
--   doctor-credentials  PRIVATE  degree certificates, registration proofs and
--                                identity documents — personal data under the
--                                DPDP Act. Never public; administrators read
--                                these through short-lived signed URLs.
--
-- Object paths are "<user-id>/<filename>". Every policy below pins the first
-- path segment to auth.uid(), so a user can only write inside their own folder
-- and cannot overwrite somebody else's file by guessing its name.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 2097152,
   array['image/jpeg', 'image/png', 'image/webp']),
  ('doctor-credentials', 'doctor-credentials', false, 10485760,
   array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- -----------------------------------------------------------------------------
-- avatars
-- -----------------------------------------------------------------------------
drop policy if exists "avatars are publicly readable" on storage.objects;
create policy "avatars are publicly readable" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'avatars');

drop policy if exists "users upload their own avatar" on storage.objects;
create policy "users upload their own avatar" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "users replace their own avatar" on storage.objects;
create policy "users replace their own avatar" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "users delete their own avatar" on storage.objects;
create policy "users delete their own avatar" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- -----------------------------------------------------------------------------
-- doctor-credentials  (private)
-- -----------------------------------------------------------------------------
-- No `anon` grant anywhere in this section. Reading is limited to the owning
-- doctor and to administrators.
-- -----------------------------------------------------------------------------
drop policy if exists "doctors read their own credentials" on storage.objects;
create policy "doctors read their own credentials" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'doctor-credentials'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

drop policy if exists "doctors upload their own credentials" on storage.objects;
create policy "doctors upload their own credentials" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'doctor-credentials'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.current_role_name() = 'doctor'
  );

-- A doctor may withdraw a document only while it is still pending review;
-- once an administrator has acted on it, it is part of the audit trail.
drop policy if exists "doctors delete pending credentials" on storage.objects;
create policy "doctors delete pending credentials" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'doctor-credentials'
    and (storage.foldername(name))[1] = auth.uid()::text
    and exists (
      select 1 from public.doctor_credentials c
       where c.storage_path = storage.objects.name
         and c.review_status = 'pending'
    )
  );

-- Deliberately NO update policy on doctor-credentials: a credential document
-- must not be swapped out after submission. Replacing one means deleting the
-- pending record and uploading a new file, which leaves a trail.
