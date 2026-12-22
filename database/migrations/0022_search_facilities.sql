-- =============================================================================
-- 0022 — let a search for a treatment find the places that provide it
--
-- Typing "physiotherapy" matched nothing useful. p_query searched name,
-- address_line and city only, so a clinic was found when the word happened to
-- be in its NAME and missed otherwise. Measured against OpenStreetMap's
-- Chennai data: of 12 physiotherapy practices, 10 carry it in the name and 2
-- ("Sahar's Rehab", tagged healthcare=physiotherapist) do not. Those two were
-- unreachable by any search a patient would think to type.
--
-- The fix is to search `facilities` as well, which is where the importer puts
-- healthcare:speciality. A patient searches for the treatment they need, not
-- for the brand name of the clinic that happens to provide it.
--
-- Everything else about the function is unchanged, and it is reproduced whole
-- because `create or replace` on a function returning a table cannot alter the
-- signature piecemeal.
-- =============================================================================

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
      -- NEW: the treatment, not just the brand name above the door.
      or exists (
        select 1
        from unnest(h.facilities) as f(value)
        where f.value ilike '%' || btrim(p_query) || '%'
      )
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

comment on function public.search_hospitals_nearby is
  'ALGORITHM 2 + 7: bounding-box prefilter, exact Haversine, predicate filters and ranking. A null radius ranks every facility by distance instead of returning nothing. p_query matches name, address, city and facilities, so a search for a treatment finds the places that provide it.';

notify pgrst, 'reload schema';
