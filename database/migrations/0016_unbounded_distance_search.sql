-- =============================================================================
-- 0016 — let a location search run without a radius limit
-- =============================================================================
-- Both nearby searches build a latitude/longitude bounding box from the radius
-- and use it as an index prefilter. When an origin was supplied but no radius,
-- every bound evaluated to NULL, so `between NULL and NULL` yielded NULL and
-- the row was dropped. The result: a search with a known origin and no radius
-- returned nothing at all, instead of ranking every doctor by real distance.
--
-- The exact Haversine filter further down already handles a NULL radius
-- correctly; only the prefilter needed the same guard. Adding it makes
-- "nearest first, any distance" possible, which is what the directory falls
-- back to when nothing lies inside the chosen radius.
--
-- search_doctors_nearby is recreated in full rather than altered because
-- CREATE OR REPLACE rewrites the whole definition. Note `security definer`:
-- 0014 set it so the public directory can join profiles, and a replacement
-- that omitted it would silently revert to SECURITY INVOKER and empty the
-- directory for signed-out visitors again.
-- =============================================================================

create or replace function public.search_doctors_nearby(
  p_latitude       double precision default null,
  p_longitude      double precision default null,
  p_radius_km      double precision default null,
  p_specialty_slug text default null,
  p_query          text default null,
  p_max_fee        numeric default null,
  p_min_rating     numeric default null,
  p_video_only     boolean default false,
  p_available_only boolean default false,
  p_sort_by        text default 'distance',
  p_limit          integer default 12,
  p_offset         integer default 0
)
returns table (
  doctor_id uuid,
  full_name text,
  avatar_url text,
  specialty_name text,
  specialty_slug text,
  qualifications text,
  experience_years integer,
  consultation_fee numeric,
  video_consultation_fee numeric,
  offers_video boolean,
  clinic_name text,
  city text,
  latitude double precision,
  longitude double precision,
  rating_average numeric,
  rating_count integer,
  is_accepting_patients boolean,
  distance_km double precision,
  total_count bigint
)
language sql
stable
parallel safe
security definer
set search_path = public, extensions
as $$
  with bounds as (
    select
      case when p_latitude is null or p_radius_km is null then null
           else p_latitude - (p_radius_km / 111.045) end as min_lat,
      case when p_latitude is null or p_radius_km is null then null
           else p_latitude + (p_radius_km / 111.045) end as max_lat,
      case when p_latitude is null or p_radius_km is null then null
           else p_longitude - (p_radius_km / (111.045 * greatest(cos(radians(p_latitude)), 0.000001))) end as min_lon,
      case when p_latitude is null or p_radius_km is null then null
           else p_longitude + (p_radius_km / (111.045 * greatest(cos(radians(p_latitude)), 0.000001))) end as max_lon
  ),
  candidates as (
    select
      d.id,
      p.full_name,
      p.avatar_url,
      s.name as specialty_name,
      s.slug as specialty_slug,
      d.qualifications,
      d.experience_years,
      d.consultation_fee,
      d.video_consultation_fee,
      d.offers_video,
      d.clinic_name,
      d.city,
      d.latitude,
      d.longitude,
      d.rating_average,
      d.rating_count,
      d.is_accepting_patients,
      case
        when p_latitude is null or d.latitude is null then null
        else public.haversine_km(p_latitude, p_longitude, d.latitude, d.longitude)
      end as distance_km
    from public.doctors d
    join public.profiles p on p.id = d.id
    left join public.specialties s on s.id = d.specialty_id
    cross join bounds b
    where d.verification_status = 'verified'
      and p.account_status = 'active'
      -- Bounding-box prefilter (index range scan). Only meaningful when the
      -- search is actually bounded; without a radius there is no box.
      and (
        p_latitude is null
        or p_radius_km is null
        or (d.latitude between b.min_lat and b.max_lat
            and d.longitude between b.min_lon and b.max_lon)
      )
      and (p_specialty_slug is null or s.slug = p_specialty_slug)
      and (p_max_fee is null or d.consultation_fee <= p_max_fee)
      -- A doctor with no reviews cannot satisfy a minimum-rating filter.
      and (p_min_rating is null or (d.rating_count > 0 and d.rating_average >= p_min_rating))
      and (not p_video_only or d.offers_video)
      and (not p_available_only or d.is_accepting_patients)
      and (
        p_query is null
        or btrim(p_query) = ''
        or (
          p.full_name        ilike '%' || btrim(p_query) || '%'
          or d.qualifications ilike '%' || btrim(p_query) || '%'
          or coalesce(d.clinic_name, '') ilike '%' || btrim(p_query) || '%'
          or coalesce(d.city, '')        ilike '%' || btrim(p_query) || '%'
          or coalesce(s.name, '')        ilike '%' || btrim(p_query) || '%'
        )
      )
  ),
  within_radius as (
    -- Exact Haversine check. A doctor with unknown coordinates is excluded from
    -- a radius search rather than shown with an invented distance.
    select * from candidates
     where p_latitude is null
        or p_radius_km is null
        or (distance_km is not null and distance_km <= p_radius_km)
  )
  select
    w.id,
    w.full_name,
    w.avatar_url,
    w.specialty_name,
    w.specialty_slug,
    w.qualifications,
    w.experience_years,
    w.consultation_fee,
    w.video_consultation_fee,
    w.offers_video,
    w.clinic_name,
    w.city,
    w.latitude,
    w.longitude,
    w.rating_average,
    w.rating_count,
    w.is_accepting_patients,
    w.distance_km,
    count(*) over () as total_count
  from within_radius w
  order by
    -- NULLS LAST on distance: unknown is never "nearest".
    case when p_sort_by = 'distance' then w.distance_km end asc nulls last,
    case when p_sort_by = 'rating' then w.rating_average end desc nulls last,
    case when p_sort_by = 'rating' then w.rating_count end desc,
    case when p_sort_by = 'fee_asc' then w.consultation_fee end asc,
    case when p_sort_by = 'fee_desc' then w.consultation_fee end desc,
    case when p_sort_by = 'experience' then w.experience_years end desc,
    w.full_name asc
  limit greatest(coalesce(p_limit, 12), 1)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

comment on function public.search_doctors_nearby is
  'ALGORITHM 2 + 7: bounding-box prefilter, exact Haversine, predicate filters and ranking. A null radius ranks every doctor by distance instead of returning nothing.';

-- -----------------------------------------------------------------------------
-- The hospital search carried the identical defect.
-- -----------------------------------------------------------------------------
create or replace function public.search_hospitals_nearby(
  p_latitude       double precision default null,
  p_longitude      double precision default null,
  p_radius_km      double precision default null,
  p_query          text default null,
  p_types          public.hospital_type[] default null,
  p_emergency_only boolean default false,
  p_limit          integer default 50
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
    )
    and (
      p_latitude is null or p_radius_km is null
      or public.haversine_km(p_latitude, p_longitude, h.latitude, h.longitude) <= p_radius_km
    )
  order by
    case when p_latitude is null then null
         else public.haversine_km(p_latitude, p_longitude, h.latitude, h.longitude)
    end asc nulls last,
    h.name asc
  limit greatest(coalesce(p_limit, 50), 1);
$$;

notify pgrst, 'reload schema';
