-- =============================================================================
-- MediReach — 0014: make the public doctor directory actually public
-- =============================================================================
-- THE BUG
--
-- `doctor_directory` (0009) is created with security_invoker = on, so the RLS
-- policies of its underlying tables are evaluated as the querying role. It
-- joins public.profiles for the doctor's name and avatar — and profiles has no
-- SELECT policy for `anon` at all, while its policies for `authenticated`
-- cover only one's own row (profiles_select_own) and a counterpart one already
-- shares an appointment with (profiles_select_counterpart).
--
-- The join therefore matched nothing for ordinary callers, and the entire
-- public doctor directory — /doctors, /doctors/[id], the landing page search,
-- the specialty pages — returned an empty list to every visitor and every
-- signed-in patient. Only an administrator, or a doctor looking at themselves,
-- saw any rows. Product discovery, the core of the application, was silently
-- unavailable.
--
-- WHY THE FIX IS NOT AN RLS POLICY ON profiles
--
-- The obvious patch is a policy letting anyone read the profile of a verified
-- doctor. That would be wrong: profiles holds `email` and `phone`, so such a
-- policy publishes every verified doctor's personal contact details to
-- anonymous callers, who can query public.profiles directly — the view's
-- careful column list protects nothing once the row is readable.
--
-- THE FIX
--
-- Let the view be the access control, which is what it was written to be. It
-- already restricts rows to
--     verification_status = 'verified' AND account_status = 'active'
-- and already projects a safe column list: full_name, avatar_url, specialty,
-- qualifications, experience, fees, bio, languages, clinic name and address,
-- city, state, coordinates and ratings. It exposes neither email nor phone nor
-- account_status nor any credential.
--
-- With security_invoker off, the view runs as its owner, so the directory is
-- readable without granting any broader access to the tables beneath it.
-- SELECT on the view is granted to anon in 0011; that grant plus this view
-- definition is the whole of the public exposure, and it is auditable by
-- reading one CREATE VIEW.
--
-- This narrows what anonymous callers can reach rather than widening it: the
-- alternative published contact details, and this publishes a directory entry.
-- =============================================================================

alter view public.doctor_directory set (security_invoker = off);

-- -----------------------------------------------------------------------------
-- The same defect, in the search function behind /doctors
-- -----------------------------------------------------------------------------
-- search_doctors_nearby() does not read the view: it joins public.profiles
-- itself, for full_name and avatar_url. Declared without SECURITY DEFINER it
-- runs as the caller, so the same missing profiles policy emptied every
-- result — which is why /doctors rendered no doctors even once the view had
-- been fixed and the REST endpoint returned all six.
--
-- Safe to run as owner for exactly the reason the view is: the function's own
-- WHERE clause already carries the same boundary,
--     d.verification_status = 'verified' AND p.account_status = 'active'
-- and its RETURNS TABLE projects the same safe column list, with no email,
-- phone or account_status. An unverified doctor is excluded by the query
-- itself, not by RLS, so TC-INT-RLS-07 continues to hold.
--
-- ALTER rather than CREATE OR REPLACE: the body is long, correct, and the
-- documented twin of ALGORITHM 2. Restating it here to change one keyword
-- would invite the copy and the original to drift apart.
alter function public.search_doctors_nearby(
  double precision, double precision, double precision, text, text,
  numeric, numeric, boolean, boolean, text, integer, integer
) security definer;

-- search_hospitals_nearby() needs no such change: it reads only
-- public.hospitals, which anon may already select under
-- hospitals_public_read, and joins nothing behind a stricter policy.

comment on view public.doctor_directory is
  'Public doctor catalogue. Runs as owner (security_invoker = off) and is '
  'itself the access boundary: rows are restricted to verified, active '
  'doctors and columns to a safe projection that excludes email and phone. '
  'Do not add a column here without checking it is fit to publish to an '
  'anonymous visitor.';
