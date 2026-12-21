-- =============================================================================
-- 0018 — Provenance for imported hospital records
-- =============================================================================
-- WHY
--   Hospital rows are about to arrive from an external dataset (OpenStreetMap)
--   rather than by hand. Two problems come with that, and this migration fixes
--   both before the first import rather than after.
--
--   1. IDEMPOTENCY. `hospitals` has no unique key but its primary key, which
--      defaults to gen_random_uuid(). Every import run would therefore conflict
--      with nothing and insert a second copy of every hospital — precisely the
--      defect already fixed once for the demonstration seed. `source_ref`
--      carries the upstream identity (for example 'osm:node/123456789') and a
--      unique index on it makes re-running an import an update, not a
--      duplication.
--
--   2. ATTRIBUTION AND REVIEW. OpenStreetMap is ODbL-licensed and requires
--      credit, so the interface has to know which rows came from there.
--      `source` answers that. It also answers a question staff will ask
--      constantly once real data is loaded: did a human enter this, or did a
--      robot?
--
-- ON EMERGENCY DEPARTMENTS
--   Nothing here sets `emergency_verified`. OpenStreetMap carries an
--   `emergency=yes` tag, but that is a volunteer's assertion, not a citable
--   source, and this project's rule is that an unverified emergency claim must
--   never reach a patient in crisis as a badge. Imported rows therefore land
--   with emergency_verified = false and are promoted one at a time, by a human,
--   with emergency_verified_source naming where it was confirmed.
-- =============================================================================

-- Where the row came from. NULL means it predates this column or was typed in.
alter table public.hospitals
  add column if not exists source text;

-- Stable upstream identity, namespaced by provider so two sources cannot
-- collide on a bare numeric id.
alter table public.hospitals
  add column if not exists source_ref text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'hospitals_source_known'
  ) then
    alter table public.hospitals
      add constraint hospitals_source_known
      check (source is null or source in ('manual', 'osm', 'govt'));
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'hospitals_source_ref_namespaced'
  ) then
    -- 'osm:node/123', 'govt:TN/4567'. The prefix is what keeps the unique
    -- index meaningful across providers.
    alter table public.hospitals
      add constraint hospitals_source_ref_namespaced
      check (source_ref is null or source_ref ~ '^[a-z]+:[A-Za-z0-9_/.\-]+$');
  end if;
end $$;

-- Partial, so the many hand-entered rows with a NULL source_ref do not collide
-- with one another.
create unique index if not exists hospitals_source_ref_key
  on public.hospitals (source_ref)
  where source_ref is not null;

comment on column public.hospitals.source is
  'Origin of the row: manual (typed in), osm (OpenStreetMap, ODbL — requires attribution), govt (official registry).';

comment on column public.hospitals.source_ref is
  'Stable upstream identity, namespaced, e.g. osm:node/123456789. Unique where present, which is what makes re-importing idempotent.';
