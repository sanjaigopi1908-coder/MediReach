import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createUser, deleteUsers, hasTestDatabase, serviceClient, testEmail } from './setup';

/**
 * TC-INT-AUTH-01..05 — administrator authorization.
 *
 * Each admin RPC calls `public.is_admin()` itself. These tests prove that the
 * check is in the DATABASE and not merely in the application, by calling the
 * same RPCs with an ordinary patient's credentials.
 */
describe.skipIf(!hasTestDatabase)('Administrator authorization', () => {
  const created: string[] = [];
  let patient: Awaited<ReturnType<typeof createUser>>;
  let doctor: Awaited<ReturnType<typeof createUser>>;
  let admin: Awaited<ReturnType<typeof createUser>>;

  beforeAll(async () => {
    patient = await createUser(testEmail('auth-patient'), 'patient', 'Auth Patient');
    doctor = await createUser(testEmail('auth-doctor'), 'doctor', 'Dr Auth');
    admin = await createUser(testEmail('auth-admin'), 'admin', 'Auth Admin');
    created.push(patient.id, doctor.id, admin.id);

    // The handle_new_user trigger honours the role in user_metadata, but an
    // administrator is promoted explicitly here so the test does not depend on
    // self-service admin registration being possible (it must not be).
    await serviceClient().from('profiles').update({ role: 'admin' }).eq('id', admin.id);
  });

  afterAll(async () => {
    await deleteUsers(created);
  });

  it('TC-INT-AUTH-01 refuses verify_doctor to a patient', async () => {
    const { error } = await patient.client.rpc('verify_doctor', {
      p_doctor_id: doctor.id,
      p_approve: true,
      p_reason: null,
    });

    expect(error).not.toBeNull();
    expect(error?.code).toBe('42501');
  });

  it('TC-INT-AUTH-02 refuses set_account_status to a patient', async () => {
    const { error } = await patient.client.rpc('set_account_status', {
      p_user_id: doctor.id,
      p_status: 'suspended',
    });

    expect(error).not.toBeNull();
    expect(error?.code).toBe('42501');
  });

  it('TC-INT-AUTH-03 allows verify_doctor for an administrator', async () => {
    const { data, error } = await admin.client.rpc('verify_doctor', {
      p_doctor_id: doctor.id,
      p_approve: true,
      p_reason: null,
    });

    expect(error).toBeNull();
    expect(data?.verification_status).toBe('verified');
  });

  it('TC-INT-AUTH-04 requires a reason when rejecting', async () => {
    const { error } = await admin.client.rpc('verify_doctor', {
      p_doctor_id: doctor.id,
      p_approve: false,
      p_reason: '   ',
    });

    // A rejection with no explanation leaves the doctor nothing to act on.
    expect(error).not.toBeNull();
  });

  it('TC-INT-AUTH-05 lets an administrator read platform statistics', async () => {
    const { data, error } = await admin.client.rpc('platform_statistics');

    expect(error).toBeNull();
    expect(data).toBeTruthy();
    expect(Number((data as Record<string, unknown>).total_doctors)).toBeGreaterThan(0);
  });
});
