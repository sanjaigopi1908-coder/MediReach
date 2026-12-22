-- =============================================================================
-- 0021 — Bed capacity for hospitals, with the provenance that makes it usable
-- =============================================================================
-- WHY A NUMBER IS NOT ENOUGH
--   "250 beds" on a hospital page is a number somebody may act on: it is the
--   difference between driving to a district hospital and driving to a clinic
--   with four beds. A wrong one is worse than none, so this follows the rule
--   the emergency columns already set in 0003 — the claim and the evidence for
--   it live together, and the interface never shows one without the other.
--
--   hospitals.beds_total  the number
--   hospitals.beds_source where it came from, as a short machine-readable tag
--   hospitals.beds_source_url  the page it was read from, so a reader can check
--   hospitals.beds_quote  the sentence it was read from, verbatim
--   hospitals.beds_checked_at  when, because capacity changes
--
--   The CHECK constraint makes an unsourced bed count impossible to store.
--   That is deliberate: it means no later import, admin screen or hotfix can
--   quietly introduce a number nobody can trace.
--
-- WHY beds_quote
--   Hospital websites say things like "a 1,200-bed network across 14 cities".
--   Scraped naively that becomes a 1,200-bed branch clinic. Keeping the
--   sentence lets a human see at a glance that the number describes the group
--   and not this building, which is the failure mode that matters here.
--
-- ON COVERAGE
--   OpenStreetMap carries a `beds` tag, and as of this migration not one of
--   the 626 imported hospitals has it set — the tag exists but is unused in
--   this region. So this column starts empty and fills in by review, not by
--   import. An empty column that cannot hold an unsourced number is the
--   correct starting state.
-- =============================================================================

alter table public.hospitals
  add column if not exists beds_total      integer,
  add column if not exists beds_source     text,
  add column if not exists beds_source_url text,
  add column if not exists beds_quote      text,
  add column if not exists beds_checked_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'hospitals_beds_total_sane'
  ) then
    -- The largest hospitals in the world are around 10,000 beds. Anything
    -- above 20,000 is a parsing error, not a hospital.
    alter table public.hospitals
      add constraint hospitals_beds_total_sane
      check (beds_total is null or beds_total between 1 and 20000);
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'hospitals_beds_source_known'
  ) then
    alter table public.hospitals
      add constraint hospitals_beds_source_known
      check (
        beds_source is null
        or beds_source in ('official-website', 'govt', 'osm', 'manual')
      );
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'hospitals_beds_have_a_source'
  ) then
    -- Same shape as hospitals_emergency_verified_has_source: the claim cannot
    -- exist without something to cite for it.
    alter table public.hospitals
      add constraint hospitals_beds_have_a_source
      check (
        beds_total is null
        or (
          length(btrim(coalesce(beds_source, ''))) > 0
          and beds_checked_at is not null
        )
      );
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'hospitals_beds_url_is_http'
  ) then
    alter table public.hospitals
      add constraint hospitals_beds_url_is_http
      check (beds_source_url is null or beds_source_url ~* '^https?://');
  end if;
end $$;

comment on column public.hospitals.beds_total is
  'Inpatient bed capacity. NULL means unknown, which is the honest default — never 0.';
comment on column public.hospitals.beds_source is
  'Where the count came from: official-website, govt (registry), osm, or manual.';
comment on column public.hospitals.beds_source_url is
  'The exact page the count was read from, so a reader can verify it themselves.';
comment on column public.hospitals.beds_quote is
  'The sentence the count was read from, verbatim. Guards against a group-wide figure being recorded as one branch''s capacity.';
comment on column public.hospitals.beds_checked_at is
  'When the source was last read. Capacity changes; a stale number is shown with its date.';
