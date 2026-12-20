#!/usr/bin/env node
/**
 * Create clearly-labelled demonstration accounts.
 *
 * HONESTY RULES THIS SCRIPT FOLLOWS
 * ---------------------------------
 *   * Every demo doctor's name is prefixed "[DEMO]" and their bio states that
 *     they are fictional. A fabricated practitioner must never be mistakable
 *     for a real one.
 *   * Registration numbers use the reserved prefix DEMO- and are not valid
 *     medical council numbers.
 *   * Coordinates are real points in real cities, because a Haversine search
 *     with invented coordinates would demonstrate nothing. They are the city
 *     centres, not the addresses of actual clinics.
 *   * It refuses to run against anything that is not plainly a local or
 *     explicitly-confirmed database.
 *
 * Usage:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/seed-demo-accounts.mjs
 *   add --confirm-remote to allow a non-localhost URL.
 */

import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const allowRemote = process.argv.includes('--confirm-remote');

if (!url || !serviceKey) {
  console.error(
    '\nSet SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.\n\n' +
      'The service-role key bypasses row-level security. Never put it in\n' +
      '.env.local with a NEXT_PUBLIC_ prefix, and never commit it.\n',
  );
  process.exit(1);
}

const isLocal = /localhost|127\.0\.0\.1/.test(url);
if (!isLocal && !allowRemote) {
  console.error(
    `\nRefusing to seed demo data into ${url}\n\n` +
      'That does not look like a local database. Demo accounts are fictional\n' +
      'and must not end up in anything people might treat as real. Re-run with\n' +
      '--confirm-remote if you are certain.\n',
  );
  process.exit(1);
}

const supabase = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const PASSWORD = 'MediReach-Demo-1!';

/** Real city-centre coordinates; not the location of any actual clinic. */
const CITIES = {
  bengaluru: { city: 'Bengaluru', state: 'Karnataka', lat: 12.9716, lng: 77.5946 },
  chennai: { city: 'Chennai', state: 'Tamil Nadu', lat: 13.0827, lng: 80.2707 },
  coimbatore: { city: 'Coimbatore', state: 'Tamil Nadu', lat: 11.0168, lng: 76.9558 },
  hyderabad: { city: 'Hyderabad', state: 'Telangana', lat: 17.385, lng: 78.4867 },
};

const DOCTORS = [
  { key: 'cardiologist', name: 'Asha Ramanathan', quals: 'MBBS, MD, DM (Cardiology)', years: 14, fee: 800, video: 600, place: 'bengaluru', langs: ['English', 'Tamil', 'Kannada'] },
  { key: 'dermatologist', name: 'Vikram Shetty', quals: 'MBBS, MD (Dermatology)', years: 9, fee: 600, video: 450, place: 'bengaluru', langs: ['English', 'Hindi', 'Kannada'] },
  { key: 'pediatrician', name: 'Meera Krishnan', quals: 'MBBS, MD (Paediatrics)', years: 17, fee: 550, video: 400, place: 'chennai', langs: ['English', 'Tamil'] },
  { key: 'orthopedic-specialist', name: 'Sanjay Pillai', quals: 'MBBS, MS (Orthopaedics)', years: 21, fee: 900, video: null, place: 'chennai', langs: ['English', 'Malayalam', 'Tamil'] },
  { key: 'general-physician', name: 'Fatima Noor', quals: 'MBBS, MD (General Medicine)', years: 7, fee: 400, video: 300, place: 'coimbatore', langs: ['English', 'Tamil', 'Urdu'] },
  { key: 'gynecologist', name: 'Lakshmi Venkatesh', quals: 'MBBS, MS (Obstetrics & Gynaecology)', years: 12, fee: 700, video: 550, place: 'hyderabad', langs: ['English', 'Telugu', 'Hindi'] },
];

const PATIENTS = [
  { name: 'Demo Patient One', email: 'patient1@demo.medireach.test', place: 'bengaluru' },
  { name: 'Demo Patient Two', email: 'patient2@demo.medireach.test', place: 'chennai' },
];

async function createAccount(email, password, role, fullName) {
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName, role },
  });

  if (error) {
    if (/already been registered|already exists/i.test(error.message)) {
      const { data: list } = await supabase.auth.admin.listUsers({ perPage: 1000 });
      const existing = list?.users.find((u) => u.email === email);
      if (existing) {
        console.log(`  · ${email} already exists, reusing`);
        return existing.id;
      }
    }
    throw new Error(`${email}: ${error.message}`);
  }

  console.log(`  + ${email}`);
  return data.user.id;
}

async function main() {
  console.log(`\nSeeding demonstration accounts into ${url}\n`);

  const { data: specialties, error: specialtyError } = await supabase
    .from('specialties')
    .select('id, slug');

  if (specialtyError || !specialties?.length) {
    console.error(
      'No specialties found. Load database/seed/0001_reference_data.sql first.\n',
    );
    process.exit(1);
  }

  const specialtyBySlug = new Map(specialties.map((s) => [s.slug, s.id]));

  console.log('Administrator:');
  const adminId = await createAccount(
    'admin@demo.medireach.test',
    PASSWORD,
    'admin',
    '[DEMO] Administrator',
  );
  // handle_new_user deliberately does NOT honour user_metadata.role = 'admin':
  // it maps every requested role but 'doctor' to 'patient', so that
  // self-service administrator registration is impossible. The promotion
  // therefore has to happen here, explicitly, through the service-role key.
  //
  // The error is checked. It previously was not, and the UPDATE was being
  // refused by guard_profile_self_update with "You cannot change your own
  // role" — so the demonstration administrator was quietly left as a patient
  // and every administrator screen appeared to be broken. See
  // database/migrations/0013_guard_scope_and_rating_sync.sql.
  const { error: promoteError } = await supabase
    .from('profiles')
    .update({ role: 'admin' })
    .eq('id', adminId);

  if (promoteError) {
    throw new Error(
      `Could not promote the demonstration administrator: ${promoteError.message}`,
    );
  }

  console.log('\nDoctors:');
  for (const [index, doctor] of DOCTORS.entries()) {
    const place = CITIES[doctor.place];
    const email = `doctor${index + 1}@demo.medireach.test`;
    const id = await createAccount(email, PASSWORD, 'doctor', `[DEMO] Dr ${doctor.name}`);

    const specialtyId = specialtyBySlug.get(doctor.key);
    if (!specialtyId) {
      console.warn(`    ! no specialty '${doctor.key}', skipping profile`);
      continue;
    }

    // INSERT when the row is absent, UPDATE when it is present — and never
    // UPSERT. Two separate database behaviours force this:
    //
    //   1. handle_new_user() creates a `patients` row for a patient but no
    //      `doctors` row for a doctor; the application does that itself in
    //      registerDoctor (auth.actions.ts). A seeded doctor never went
    //      through that action, so a plain UPDATE matches nothing — and
    //      PostgREST calls an UPDATE of zero rows a success, which is how
    //      this silently left `doctors` empty.
    //
    //   2. guard_doctor_self_update (0008) refuses any UPDATE that changes
    //      verification_status unless is_admin(). This script runs on the
    //      service-role key, which bypasses row-level security but NOT
    //      triggers, and carries no JWT — so auth.uid() is null and
    //      is_admin() is false. The guard is correct: a doctor must not be
    //      able to verify themselves, and holding a privileged key is not
    //      the same as being an administrator.
    //
    // So verification is set once, at INSERT, where no BEFORE UPDATE trigger
    // applies. A re-run updates the descriptive fields and leaves the
    // verification audit trail exactly as it was.
    const { data: existingDoctor } = await supabase
      .from('doctors')
      .select('id')
      .eq('id', id)
      .maybeSingle();

    const doctorFields = {
      specialty_id: specialtyId,
      registration_number: `DEMO-${String(index + 1).padStart(5, '0')}`,
      registration_council: 'DEMONSTRATION DATA — not a real council',
      qualifications: doctor.quals,
      experience_years: doctor.years,
      consultation_fee: doctor.fee,
      offers_video: doctor.video !== null,
      video_consultation_fee: doctor.video,
      bio:
        'This is a fictional demonstration profile created for testing MediReach. ' +
        'This person does not exist and holds no medical registration. ' +
        'Do not contact or rely on this listing for healthcare.',
      clinic_name: `[DEMO] ${place.city} Clinic`,
      clinic_address: `Demonstration address, ${place.city}`,
      city: place.city,
      state: place.state,
      // Real city-centre coordinates so distance search is meaningful;
      // offset slightly per doctor so they are not all one point.
      latitude: Number((place.lat + (index % 3) * 0.012).toFixed(6)),
      longitude: Number((place.lng + (index % 2) * 0.014).toFixed(6)),
      languages: doctor.langs,
      is_accepting_patients: true,
    };

    const { error } = existingDoctor
      ? await supabase.from('doctors').update(doctorFields).eq('id', id)
      : await supabase.from('doctors').insert({
          id,
          ...doctorFields,
          verification_status: 'verified',
          // doctors_verified_has_audit (0003) requires BOTH verified_at and
          // verified_by on a verified record: a verification naming no
          // verifier is not an audit trail. The demonstration administrator
          // seeded above stands as the verifier for demonstration doctors.
          verified_at: new Date().toISOString(),
          verified_by: adminId,
        });

    if (error) {
      console.warn(`    ! ${email}: ${error.message}`);
      continue;
    }

    // Mon-Sat 09:00-17:00 with a lunch break.
    //
    // Replace rather than upsert. doctor_availability has no unique
    // constraint on (doctor_id, weekday, start_time), so an ON CONFLICT
    // naming those columns fails with 42P10, "no unique or exclusion
    // constraint matching the ON CONFLICT specification". The previous
    // version passed exactly that onConflict and never inspected the error,
    // so every demonstration doctor ended up with zero availability rules —
    // and therefore no generated slots and nothing bookable anywhere in the
    // application. Errors below are reported rather than discarded.
    const { error: clearError } = await supabase
      .from('doctor_availability')
      .delete()
      .eq('doctor_id', id);

    if (clearError) {
      console.warn(`    ! ${email}: clearing availability: ${clearError.message}`);
      continue;
    }

    const { error: availabilityError } = await supabase
      .from('doctor_availability')
      .insert(
        [1, 2, 3, 4, 5, 6].map((weekday) => ({
          doctor_id: id,
          weekday,
          start_time: '09:00',
          end_time: '17:00',
          slot_duration_minutes: 30,
          break_start_time: '13:00',
          break_end_time: '14:00',
          consultation_type: doctor.video !== null ? 'both' : 'in_person',
          is_active: true,
        })),
      );

    if (availabilityError) {
      console.warn(`    ! ${email}: availability: ${availabilityError.message}`);
    }
  }

  console.log('\nPatients:');
  for (const patient of PATIENTS) {
    const place = CITIES[patient.place];
    const id = await createAccount(patient.email, PASSWORD, 'patient', patient.name);

    await supabase
      .from('patients')
      .update({
        city: place.city,
        state: place.state,
        latitude: place.lat,
        longitude: place.lng,
      })
      .eq('id', id);
  }

  console.log(`
Done.

  Administrator  admin@demo.medireach.test
  Doctors        doctor1@demo.medireach.test … doctor${DOCTORS.length}@demo.medireach.test
  Patients       patient1@demo.medireach.test, patient2@demo.medireach.test
  Password       ${PASSWORD}

Every account above is FICTIONAL. Doctor names carry a [DEMO] prefix, their
registration numbers are reserved DEMO- values that match no medical council,
and their bios say so. Do not present any of it as a real healthcare provider.
`);
}

main().catch((error) => {
  console.error('\nSeeding failed:', error.message, '\n');
  process.exit(1);
});
