import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createUser,
  deleteUsers,
  hasTestDatabase,
  serviceClient,
  testEmail,
} from './setup';

/**
 * TC-INT-BOOK-01..07 — the booking transaction.
 *
 * This is the suite that matters most. Double-booking is the defect that
 * damages real people: two patients told the same slot is theirs, one of whom
 * travels to a clinic that is not expecting them. Three independent mechanisms
 * are meant to prevent it, and only a live database can prove they do.
 */
describe.skipIf(!hasTestDatabase)('Appointment booking', () => {
  const created: string[] = [];
  let patientA: Awaited<ReturnType<typeof createUser>>;
  let patientB: Awaited<ReturnType<typeof createUser>>;
  let doctor: Awaited<ReturnType<typeof createUser>>;
  let verifier: Awaited<ReturnType<typeof createUser>>;
  let slotStart: string;

  beforeAll(async () => {
    patientA = await createUser(testEmail('book-a'), 'patient', 'Booking Patient A');
    patientB = await createUser(testEmail('book-b'), 'patient', 'Booking Patient B');
    doctor = await createUser(testEmail('book-doc'), 'doctor', 'Dr Booking');
    // doctors_verified_has_audit requires a named verifier, so the fixture
    // needs a real administrator to stand as one.
    verifier = await createUser(testEmail('book-admin'), 'admin', 'Booking Verifier');
    created.push(patientA.id, patientB.id, doctor.id, verifier.id);

    const admin = serviceClient();

    // Verify the doctor and give them a weekly window — book_appointment()
    // refuses an unverified doctor, which is itself asserted below.
    const { data: specialty } = await admin
      .from('specialties')
      .select('id')
      .limit(1)
      .single();

    // verified_at and verified_by are required by doctors_verified_has_audit
    // (0003): a verified record with no audit trail is rejected. Omitting them
    // made this UPDATE fail — and because the error was discarded, the doctor
    // silently stayed 'pending', ensure_slots_for_date() returned without
    // materialising anything, and the fixture failed much later with the
    // uninformative "no open slots were generated".
    const { error: verifyError } = await admin
      .from('doctors')
      .update({
        verification_status: 'verified',
        verified_at: new Date().toISOString(),
        verified_by: verifier.id,
        is_accepting_patients: true,
        specialty_id: specialty!.id,
        consultation_fee: 500,
      })
      .eq('id', doctor.id);

    if (verifyError) {
      throw new Error(`Fixture failed: could not verify doctor: ${verifyError.message}`);
    }

    // A window covering every weekday, so the test does not depend on which
    // day it happens to run.
    for (let weekday = 0; weekday < 7; weekday++) {
      const { error: ruleError } = await admin.from('doctor_availability').insert({
        doctor_id: doctor.id,
        weekday,
        start_time: '09:00',
        end_time: '17:00',
        slot_duration_minutes: 30,
        consultation_type: 'both',
        is_active: true,
      });

      if (ruleError) {
        throw new Error(
          `Fixture failed: could not add weekday ${weekday}: ${ruleError.message}`,
        );
      }
    }

    // Materialise tomorrow's inventory and take the first open slot.
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const dateKey = tomorrow.toISOString().slice(0, 10);

    await admin.rpc('ensure_slots_for_date', { p_doctor_id: doctor.id, p_date: dateKey });

    const { data: slots } = await admin
      .from('availability_slots')
      .select('starts_at')
      .eq('doctor_id', doctor.id)
      .eq('status', 'open')
      .order('starts_at')
      .limit(1);

    if (!slots || slots.length === 0) {
      throw new Error('Fixture failed: no open slots were generated.');
    }
    slotStart = slots[0].starts_at;
  });

  afterAll(async () => {
    await deleteUsers(created);
  });

  it('TC-INT-BOOK-01 books an available slot', async () => {
    const { data, error } = await patientA.client.rpc('book_appointment', {
      p_doctor_id: doctor.id,
      p_starts_at: slotStart,
      p_consultation_type: 'in_person',
      p_reason: 'Integration test',
    });

    expect(error).toBeNull();
    expect(data?.status).toBe('pending');
    expect(data?.patient_id).toBe(patientA.id);
  });

  it('TC-INT-BOOK-02 marks the slot booked', async () => {
    const admin = serviceClient();
    const { data } = await admin
      .from('availability_slots')
      .select('status')
      .eq('doctor_id', doctor.id)
      .eq('starts_at', slotStart)
      .maybeSingle();

    expect(data?.status).toBe('booked');
  });

  it('TC-INT-BOOK-03 refuses a second booking of the same slot', async () => {
    const { error } = await patientB.client.rpc('book_appointment', {
      p_doctor_id: doctor.id,
      p_starts_at: slotStart,
      p_consultation_type: 'in_person',
      p_reason: null,
    });

    expect(error).not.toBeNull();
  });

  it('TC-INT-BOOK-04 yields exactly one appointment under concurrent booking', async () => {
    const admin = serviceClient();

    // A fresh slot for this test.
    const { data: slots } = await admin
      .from('availability_slots')
      .select('starts_at')
      .eq('doctor_id', doctor.id)
      .eq('status', 'open')
      .order('starts_at')
      .limit(1);

    const target = slots![0].starts_at;

    // Both patients submit at the same instant. SELECT … FOR UPDATE inside
    // book_appointment() serialises them; exactly one must win.
    const results = await Promise.allSettled([
      patientA.client.rpc('book_appointment', {
        p_doctor_id: doctor.id,
        p_starts_at: target,
        p_consultation_type: 'in_person',
        p_reason: null,
      }),
      patientB.client.rpc('book_appointment', {
        p_doctor_id: doctor.id,
        p_starts_at: target,
        p_consultation_type: 'in_person',
        p_reason: null,
      }),
    ]);

    const succeeded = results.filter(
      (r) => r.status === 'fulfilled' && r.value.error === null,
    );

    expect(succeeded).toHaveLength(1);

    const { count } = await admin
      .from('appointments')
      .select('id', { count: 'exact', head: true })
      .eq('doctor_id', doctor.id)
      .eq('scheduled_start', target)
      .in('status', ['pending', 'confirmed']);

    expect(count).toBe(1);
  });

  it('TC-INT-BOOK-05 rejects a time in the past', async () => {
    const { error } = await patientA.client.rpc('book_appointment', {
      p_doctor_id: doctor.id,
      p_starts_at: new Date(Date.now() - 3_600_000).toISOString(),
      p_consultation_type: 'in_person',
      p_reason: null,
    });

    expect(error).not.toBeNull();
  });

  it('TC-INT-BOOK-06 refuses an unverified doctor', async () => {
    const admin = serviceClient();
    await admin
      .from('doctors')
      .update({ verification_status: 'pending' })
      .eq('id', doctor.id);

    try {
      const { data: slots } = await admin
        .from('availability_slots')
        .select('starts_at')
        .eq('doctor_id', doctor.id)
        .eq('status', 'open')
        .limit(1);

      const { error } = await patientA.client.rpc('book_appointment', {
        p_doctor_id: doctor.id,
        p_starts_at: slots![0].starts_at,
        p_consultation_type: 'in_person',
        p_reason: null,
      });

      expect(error).not.toBeNull();
    } finally {
      await admin
        .from('doctors')
        .update({ verification_status: 'verified' })
        .eq('id', doctor.id);
    }
  });

  it('TC-INT-BOOK-07 releases the slot when an appointment is cancelled', async () => {
    const admin = serviceClient();

    const { data: slots } = await admin
      .from('availability_slots')
      .select('starts_at')
      .eq('doctor_id', doctor.id)
      .eq('status', 'open')
      .order('starts_at')
      .limit(1);

    const target = slots![0].starts_at;

    const { data: appointment } = await patientA.client.rpc('book_appointment', {
      p_doctor_id: doctor.id,
      p_starts_at: target,
      p_consultation_type: 'in_person',
      p_reason: null,
    });

    await patientA.client.rpc('cancel_appointment', {
      p_appointment_id: appointment!.id,
      p_reason: 'Integration test cleanup',
    });

    const { data: slot } = await admin
      .from('availability_slots')
      .select('status')
      .eq('doctor_id', doctor.id)
      .eq('starts_at', target)
      .maybeSingle();

    // Cancelled and rejected reopen the slot; completed and no_show do not.
    expect(slot?.status).toBe('open');
  });
});
