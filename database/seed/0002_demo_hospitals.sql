-- =============================================================================
-- MediReach — DEMONSTRATION hospital records
-- =============================================================================
-- ⚠ DO NOT LOAD THIS FILE IN PRODUCTION.
--
-- Every row below is FICTIONAL. The names are invented and prefixed so they
-- cannot be mistaken for a real institution, and `is_demo_record` is true on
-- every row so the user interface can label them.
--
-- ON COORDINATES
--   These are synthetic points scattered around the geographic centre of
--   Bengaluru purely so the map, the radius filter and the distance ordering
--   have something to exercise. They are NOT the locations of real facilities.
--
-- ON EMERGENCY SERVICES
--   `emergency_verified` is FALSE on every row, because no demonstration record
--   has been checked against a citable source. The locator's emergency filter
--   keys off that column, so with only demo data loaded the emergency filter
--   correctly returns NOTHING. That is the intended behaviour: it is far better
--   to show an empty emergency list than to route someone in crisis to an
--   invented hospital. Real emergency records must be loaded separately, with
--   `emergency_verified_source` naming where each was confirmed.
-- =============================================================================

-- IDEMPOTENCY
--   `on conflict do nothing` below cannot fire: the only unique key on
--   hospitals is its primary key `id`, which defaults to gen_random_uuid(), so
--   every run generated fresh identifiers, conflicted with nothing, and
--   inserted a second copy of all six records. Re-running the seed duplicated
--   the demonstration hospitals each time.
--
--   Clearing the demonstration rows first makes the file re-runnable. The
--   predicate is `is_demo_record`, the column that exists precisely to mark
--   these rows, so this can never touch a genuine hospital record even if one
--   shares a name.
delete from public.hospitals where is_demo_record;

insert into public.hospitals (
  name, type, address_line, city, state, pincode, phone,
  latitude, longitude,
  has_emergency, emergency_verified, emergency_verified_source,
  operating_hours, facilities, rating_average, is_demo_record
) values
  ('[DEMO] Lakeside Multispecialty Hospital', 'multispecialty',
   '12 Sample Avenue, Demo Layout', 'Bengaluru', 'Karnataka', '560001', '+918000000001',
   12.9810, 77.5990,
   true, false, null,
   'Open 24 hours', array['ICU','Pharmacy','Diagnostics','Blood bank'], 4.3, true),

  ('[DEMO] Northgate Government Hospital', 'government',
   '4 Example Road, Demo North', 'Bengaluru', 'Karnataka', '560024', '+918000000002',
   13.0210, 77.5890,
   true, false, null,
   'Open 24 hours', array['General ward','Pharmacy','Maternity'], 3.9, true),

  ('[DEMO] Riverbend Private Hospital', 'private',
   '88 Specimen Street, Demo East', 'Bengaluru', 'Karnataka', '560038', '+918000000003',
   12.9650, 77.6400,
   true, false, null,
   'Open 24 hours', array['ICU','Cardiology','Radiology'], 4.5, true),

  ('[DEMO] Parkview Family Clinic', 'clinic',
   '3 Placeholder Lane, Demo South', 'Bengaluru', 'Karnataka', '560076', '+918000000004',
   12.9120, 77.5920,
   false, false, null,
   'Mon–Sat, 09:00–20:00', array['General medicine','Vaccination'], 4.1, true),

  ('[DEMO] Westfield Community Clinic', 'clinic',
   '21 Mock Circle, Demo West', 'Bengaluru', 'Karnataka', '560079', '+918000000005',
   12.9740, 77.5180,
   false, false, null,
   'Mon–Fri, 10:00–18:00', array['General medicine','Physiotherapy'], 3.8, true),

  ('[DEMO] Hillcrest Orthopedic Centre', 'private',
   '7 Fixture Road, Demo Hills', 'Bengaluru', 'Karnataka', '560103', '+918000000006',
   12.9280, 77.6760,
   false, false, null,
   'Mon–Sat, 08:00–19:00', array['Orthopedics','Imaging','Day surgery'], 4.6, true);
