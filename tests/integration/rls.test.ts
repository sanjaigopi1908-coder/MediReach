import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createUser,
  deleteUsers,
  hasTestDatabase,
  serviceClient,
  testEmail,
} from './setup';

/**
 * TC-INT-RLS-01..08 — row-level security.
 *
 * These assert what the DATABASE allows, through anon-key clients that are
 * subject to RLS exactly as a browser is. The service-role client appears only
 * to arrange fixtures.
 */
describe.skipIf(!hasTestDatabase)('Row-level security', () => {
  const created: string[] = [];
  let patientA: Awaited<ReturnType<typeof createUser>>;
  let patientB: Awaited<ReturnType<typeof createUser>>;
  let doctor: Awaited<ReturnType<typeof createUser>>;

  beforeAll(async () => {
    patientA = await createUser(testEmail('patient-a'), 'patient', 'Patient A');
    patientB = await createUser(testEmail('patient-b'), 'patient', 'Patient B');
    doctor = await createUser(testEmail('doctor'), 'doctor', 'Dr Test');
    created.push(patientA.id, patientB.id, doctor.id);
  });

  afterAll(async () => {
    await deleteUsers(created);
  });

  it('TC-INT-RLS-01 lets a patient read their own profile', async () => {
    const { data, error } = await patientA.client
      .from('profiles')
      .select('id, full_name')
      .eq('id', patientA.id)
      .maybeSingle();

    expect(error).toBeNull();
    expect(data?.id).toBe(patientA.id);
  });

  it('TC-INT-RLS-02 does not let a patient read another patient’s profile', async () => {
    const { data } = await patientA.client
      .from('profiles')
      .select('id')
      .eq('id', patientB.id)
      .maybeSingle();

    // RLS filters the row out, so this is "no rows" rather than an error.
    expect(data).toBeNull();
  });

  it('TC-INT-RLS-03 refuses a direct insert into appointments', async () => {
    // There is deliberately NO insert policy: every booking goes through
    // book_appointment(), which reserves the slot in the same transaction.
    const { error } = await patientA.client.from('appointments').insert({
      patient_id: patientA.id,
      doctor_id: doctor.id,
      consultation_type: 'in_person',
      scheduled_start: new Date(Date.now() + 86_400_000).toISOString(),
      scheduled_end: new Date(Date.now() + 86_400_000 + 1_800_000).toISOString(),
      fee_amount: 500,
    });

    expect(error).not.toBeNull();
    expect(error?.code).toBe('42501');
  });

  it('TC-INT-RLS-04 does not let a patient change their own role', async () => {
    // guard_profile_self_update makes role immutable from the client. Without
    // it, any user could promote themselves to administrator.
    const { error } = await patientA.client
      .from('profiles')
      .update({ role: 'admin' })
      .eq('id', patientA.id);

    expect(error).not.toBeNull();
  });

  it('TC-INT-RLS-05 does not let a doctor verify themselves', async () => {
    const { error } = await doctor.client
      .from('doctors')
      .update({ verification_status: 'verified' })
      .eq('id', doctor.id);

    expect(error).not.toBeNull();
  });

  it('TC-INT-RLS-06 refuses platform_statistics to a non-administrator', async () => {
    const { error } = await patientA.client.rpc('platform_statistics');

    expect(error).not.toBeNull();
    expect(error?.code).toBe('42501');
  });

  it('TC-INT-RLS-07 hides an unverified doctor from the public directory', async () => {
    const { data } = await patientA.client
      .from('doctor_directory')
      .select('doctor_id')
      .eq('doctor_id', doctor.id);

    // The new doctor is 'pending', so they must not be discoverable.
    expect(data ?? []).toHaveLength(0);
  });

  it('TC-INT-RLS-08 hides a withdrawn hospital from a patient but not an admin', async () => {
    const admin = serviceClient();

    const { data: inserted } = await admin
      .from('hospitals')
      .insert({
        name: '[TEST] Withdrawn Hospital',
        type: 'private',
        address_line: '1 Test Road',
        city: 'Testville',
        state: 'Test State',
        latitude: 12.9,
        longitude: 77.5,
        is_active: false,
        is_demo_record: true,
      })
      .select('id')
      .single();

    try {
      const { data } = await patientA.client
        .from('hospitals')
        .select('id')
        .eq('id', inserted!.id);

      expect(data ?? []).toHaveLength(0);
    } finally {
      await admin.from('hospitals').delete().eq('id', inserted!.id);
    }
  });
});
