-- =============================================================================
-- 0023 — browse by the kind of care you need, and rank emergencies properly
--
-- SUPERSEDES 0022. This recreates search_hospitals_nearby whole, including
-- 0022's facilities matching, so applying this one alone is sufficient if
-- 0022 was never run.
--
-- WHY A CURATED LIST AND NOT THE RAW TAGS
--   The obvious dropdown is "distinct values of hospitals.facilities".
--   Measured against the live data that is unusable: 47 distinct values over
--   1,077 facilities, of which only 10% carry any tag at all. The values
--   include "Dentistry" (66) next to "Dentist" (2), and one-off free text
--   split out of semicolon lists — " psychosomatic disorders", "Specialized
--   in treating ncds", "Chromotherapy". A patient would be reading a tag
--   dump, not choosing care.
--
--   So the list below is curated, and each entry matches on NAME as well as
--   tags. That matters because the name is where the information actually
--   is: tags cover 10% of rows, while name+tags together classify 48%.
--
-- WHY THE PATTERNS LIVE HERE AND NOT IN TYPESCRIPT
--   One definition. If the dropdown's idea of "eye care" and the query's
--   idea of it drift apart, the count beside a label stops matching what
--   clicking it returns, and nobody notices for months.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- The patterns for one care type. Returns an empty array for an unknown slug,
-- which the search treats as "no care-type filter" rather than "no results".
-- -----------------------------------------------------------------------------
create or replace function public.care_type_patterns(p_slug text)
returns text[]
language sql
immutable
parallel safe
as $$
  select case lower(coalesce(p_slug, ''))
    when 'dentist'      then array['%dent%', '%odont%']
    when 'physiotherapy' then array['%physio%', '%rehabilitation%']
    when 'eye'          then array['%eye%', '%ophthalm%', '%retina%', '%lasik%', '%optical%', '%optom%', '%vision%']
    when 'maternity'    then array['%matern%', '%obstetr%', '%gyn%', '%women%', '%fertility%', '%ivf%']
    when 'children'     then array['%child%', '%paediatr%', '%pediatr%', '%neonat%']
    when 'skin'         then array['%skin%', '%derma%', '%cosmetol%', '%trichol%']
    when 'heart'        then array['%cardio%', '%cardiac%', '%heart%']
    when 'bones'        then array['%orthop%', '%spine%', '%fracture%', '%joint%']
    when 'diagnostics'  then array['%diagnost%', '%scan%', '%x-ray%', '%patholog%', '%imaging%', '%radiolog%', '%ultrasound%']
    when 'kidney'       then array['%dialysis%', '%nephro%', '%kidney%', '%urolog%']
    when 'cancer'       then array['%oncolog%', '%cancer%']
    when 'mental'       then array['%psychiatr%', '%psycholog%', '%mental%', '%psychotherap%', '%de-addict%']
    when 'ent'          then array['%otorhino%', '%audiolog%', '% ent %', '%ent %', '% ent%']
    when 'diabetes'     then array['%diabet%', '%endocrin%']
    when 'alternative'  then array['%ayurved%', '%homeo%', '%siddha%', '%unani%', '%naturopath%', '%yoga%', '%acupunct%']
    when 'neurology'    then array['%neuro%']
    when 'general'      then array['%clinic%', '%polyclinic%', '%dispensary%', '%general%']
    else array[]::text[]
  end;
$$;

comment on function public.care_type_patterns is
  'Name and facility patterns for one care-type slug. Single definition, shared by the search and the dropdown counts, so a label can never disagree with what clicking it returns.';

-- -----------------------------------------------------------------------------
-- The dropdown itself: slug, label, and how many facilities are within reach.
--
-- The count is the point. A label with a real number beside it tells a
-- patient whether this is worth clicking, and a care type with none near them
-- is left out entirely rather than leading to an empty page.
-- -----------------------------------------------------------------------------
create or replace function public.care_types_nearby(
  p_latitude  double precision default null,
  p_longitude double precision default null,
  p_radius_km double precision default null
)
returns table (slug text, label text, facility_count integer)
language sql
stable
parallel safe
set search_path = public, extensions
as $$
  with defs(slug, label, sort_order) as (
    values
      ('general',       'General clinic',          1),
      ('dentist',       'Dentist',                 2),
      ('eye',           'Eye care',                3),
      ('maternity',     'Maternity & women''s health', 4),
      ('children',      'Children',                5),
      ('skin',          'Skin & hair',             6),
      ('bones',         'Bones & joints',          7),
      ('physiotherapy', 'Physiotherapy',           8),
      ('heart',         'Heart',                   9),
      ('ent',           'Ear, nose & throat',     10),
      ('diabetes',      'Diabetes & hormones',    11),
      ('kidney',        'Kidney & dialysis',      12),
      ('neurology',     'Neurology',              13),
      ('cancer',        'Cancer care',            14),
      ('mental',        'Mental health',          15),
      ('diagnostics',   'Diagnostics & scans',    16),
      ('alternative',   'Ayurveda & alternative', 17)
  )
  select
    d.slug,
    d.label,
    count(h.id)::integer as facility_count
  from defs d
  left join public.hospitals h
    on h.is_active
   and (
     p_latitude is null or p_radius_km is null
     or public.haversine_km(p_latitude, p_longitude, h.latitude, h.longitude) <= p_radius_km
   )
   and exists (
     select 1
     from unnest(public.care_type_patterns(d.slug)) as pat(p)
     where h.name ilike pat.p
        or exists (
          select 1 from unnest(h.facilities) as f(value) where f.value ilike pat.p
        )
   )
  group by d.slug, d.label, d.sort_order
  having count(h.id) > 0
  order by d.sort_order;
$$;

comment on function public.care_types_nearby is
  'The care-type dropdown, with a live count of matching facilities within reach. Types with nothing nearby are omitted rather than offered as a dead end.';

grant execute on function public.care_type_patterns(text) to anon, authenticated;
grant execute on function public.care_types_nearby(double precision, double precision, double precision) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Search, with the care-type filter and emergency-first ordering.
--
-- DROP FIRST, AND THIS IS NOT TIDYING.
--   `create or replace function` replaces a function with the SAME argument
--   list. This version adds p_care_type and p_emergency_first, so it does not
--   replace the seven-argument function from 0016 — it creates a SECOND
--   overload beside it. A seven-argument call then matches both, and
--   PostgREST refuses an ambiguous overload (PGRST203) rather than guessing.
--   The result would be a hospital search that returns nothing at all, on
--   every page that uses it, immediately after this migration "succeeds".
--
--   Dropping the old signature explicitly is what makes this a replacement.
--   It is spelled out in full because `drop function` also matches on the
--   argument list.
-- -----------------------------------------------------------------------------
drop function if exists public.search_hospitals_nearby(
  double precision, double precision, double precision, text,
  public.hospital_type[], boolean, integer
);

create or replace function public.search_hospitals_nearby(
  p_latitude        double precision default null,
  p_longitude       double precision default null,
  p_radius_km       double precision default null,
  p_query           text default null,
  p_types           public.hospital_type[] default null,
  p_emergency_only  boolean default false,
  p_limit           integer default 50,
  p_care_type       text default null,
  p_emergency_first boolean default false
)
returns table (
  id uuid,
  name text,
  type public.hospital_type,
  address_line text,
  city text,
  state text,
  pincode text,
  phone text,
  latitude double precision,
  longitude double precision,
  has_emergency boolean,
  emergency_verified boolean,
  emergency_verified_source text,
  operating_hours text,
  facilities text[],
  rating_average numeric,
  is_demo_record boolean,
  beds_total integer,
  beds_source text,
  beds_checked_at timestamptz,
  distance_km double precision
)
language sql
stable
parallel safe
set search_path = public, extensions
as $$
  with bounds as (
    select
      case when p_latitude is null or p_radius_km is null then null
           else p_latitude  - (p_radius_km / 111.045) end as min_lat,
      case when p_latitude is null or p_radius_km is null then null
           else p_latitude  + (p_radius_km / 111.045) end as max_lat,
      case when p_latitude is null or p_radius_km is null then null
           else p_longitude - (p_radius_km / (111.045 * greatest(cos(radians(p_latitude)), 0.000001))) end as min_lon,
      case when p_latitude is null or p_radius_km is null then null
           else p_longitude + (p_radius_km / (111.045 * greatest(cos(radians(p_latitude)), 0.000001))) end as max_lon
  )
  select
    h.id, h.name, h.type, h.address_line, h.city, h.state, h.pincode, h.phone,
    h.latitude, h.longitude,
    h.has_emergency, h.emergency_verified, h.emergency_verified_source,
    h.operating_hours, h.facilities, h.rating_average, h.is_demo_record,
    -- Bed CAPACITY, never availability. There is no source for free beds.
    h.beds_total, h.beds_source, h.beds_checked_at,
    case when p_latitude is null then null
         else public.haversine_km(p_latitude, p_longitude, h.latitude, h.longitude)
    end as distance_km
  from public.hospitals h
  cross join bounds b
  where (
      p_latitude is null
      or p_radius_km is null
      or (h.latitude between b.min_lat and b.max_lat
          and h.longitude between b.min_lon and b.max_lon)
    )
    and (p_types is null or h.type = any (p_types))
    -- Emergency filter keys off VERIFIED services, never the bare claim.
    and h.is_active
    and (not p_emergency_only or h.emergency_verified)
    and (
      p_query is null or btrim(p_query) = ''
      or h.name ilike '%' || btrim(p_query) || '%'
      or h.address_line ilike '%' || btrim(p_query) || '%'
      or h.city ilike '%' || btrim(p_query) || '%'
      -- From 0022: the treatment, not just the brand name above the door.
      or exists (
        select 1 from unnest(h.facilities) as f(value)
        where f.value ilike '%' || btrim(p_query) || '%'
      )
    )
    and (
      p_care_type is null
      or cardinality(public.care_type_patterns(p_care_type)) = 0
      or exists (
        select 1
        from unnest(public.care_type_patterns(p_care_type)) as pat(p)
        where h.name ilike pat.p
           or exists (
             select 1 from unnest(h.facilities) as f(value) where f.value ilike pat.p
           )
      )
    )
    and (
      p_latitude is null or p_radius_km is null
      or public.haversine_km(p_latitude, p_longitude, h.latitude, h.longitude) <= p_radius_km
    )
  order by
    /*
     * EMERGENCY ORDERING, when asked for.
     *
     * Confirmed emergency departments first, then the ones that merely claim
     * one, then everything else — and distance only decides within a band.
     * A confirmed A&E 6 km away beats a day clinic 300 m away when someone
     * is bleeding, and plain distance ordering gets that exactly backwards.
     *
     * It is NOT a bed-availability ranking. Nothing here knows which
     * hospitals have a free bed, and this ordering does not pretend to.
     */
    case when p_emergency_first and h.emergency_verified then 0
         when p_emergency_first and h.has_emergency      then 1
         when p_emergency_first                          then 2
         else 0
    end asc,
    case when p_latitude is null then null
         else public.haversine_km(p_latitude, p_longitude, h.latitude, h.longitude)
    end asc nulls last,
    h.name asc
  limit greatest(coalesce(p_limit, 50), 1);
$$;

comment on function public.search_hospitals_nearby is
  'ALGORITHM 2 + 7: bounding-box prefilter, exact Haversine, predicate filters and ranking. A null radius ranks every facility by distance instead of returning nothing. p_query matches name, address, city and facilities; p_care_type filters to a curated kind of care; p_emergency_first puts confirmed emergency departments above nearer facilities without one.';

notify pgrst, 'reload schema';
