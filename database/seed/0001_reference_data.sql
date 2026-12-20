-- =============================================================================
-- MediReach — reference data (specialties)
-- =============================================================================
-- This file contains genuine, non-fabricated reference data: the names of
-- recognised medical specialties. It is safe to run in any environment.
-- Demonstration doctors and hospitals live in 0002_demo_data.sql, which must
-- NOT be loaded into production.
-- =============================================================================

insert into public.specialties (slug, name, icon, description) values
  ('general-physician',     'General Physician',     'Stethoscope',  'Everyday illnesses, check-ups and referrals'),
  ('cardiologist',          'Cardiologist',          'HeartPulse',   'Heart, blood pressure and circulation'),
  ('dermatologist',         'Dermatologist',         'Sparkles',     'Skin, hair and nail conditions'),
  ('neurologist',           'Neurologist',           'Brain',        'Brain, spine and nervous system'),
  ('dentist',               'Dentist',               'Smile',        'Teeth, gums and oral health'),
  ('orthopedic-specialist', 'Orthopedic Specialist', 'Bone',         'Bones, joints, muscles and injuries'),
  ('pediatrician',          'Pediatrician',          'Baby',         'Infant, child and adolescent care'),
  ('gynecologist',          'Gynecologist',          'Ribbon',       'Women''s health and pregnancy care'),
  ('ophthalmologist',       'Ophthalmologist',       'Eye',          'Eyes, vision and eye surgery'),
  ('ent-specialist',        'ENT Specialist',        'Ear',          'Ear, nose, throat and sinuses'),
  ('psychiatrist',          'Psychiatrist',          'BrainCircuit', 'Mental health and wellbeing')
on conflict (slug) do update
  set name = excluded.name,
      icon = excluded.icon,
      description = excluded.description;
