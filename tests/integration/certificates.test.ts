import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createUser, deleteUsers, hasTestDatabase, serviceClient, testEmail } from './setup';

/**
 * TC-INT-CERT-01..10 — medical certificates.
 *
 * A medical certificate is a legal document, and the thing standing between
 * this feature and a forgery service is the DATABASE, not the interface. Every
 * assertion below therefore goes through an anon-key client subject to RLS,
 * exactly as a browser is. The service client appears only to arrange
 * fixtures, never to prove anything.
 *
 * The four rules under test:
 *   1. You cannot request a certificate from a doctor you never consulted.
 *   2. An unverified doctor cannot issue one.
 *   3. Nobody can edit an issued certificate afterwards — there is no UPDATE
 *      policy at all, for anyone.
 *   4. The public verification endpoint discloses no clinical text.
 */
describe.skipIf(!hasTestDatabase)('Medical certificates', () => {
  const created: string[] = [];

  let patient: Awaited<ReturnType<typeof createUser>>;
  let stranger: Awaited<ReturnType<typeof createUser>>;
  let doctor: Awaited<ReturnType<typeof createUser>>;
  let otherDoctor: Awaited<ReturnType<typeof createUser>>;

  beforeAll(async () => {
    const admin = serviceClient();

    patient = await createUser(testEmail('cert-patient'), 'patient', 'Cert Patient');
    stranger = await createUser(testEmail('cert-stranger'), 'patient', 'Cert Stranger');
    doctor = await createUser(testEmail('cert-doctor'), 'doctor', 'Dr Cert');
    otherDoctor = await createUser(testEmail('cert-other'), 'doctor', 'Dr Other');
    created.push(patient.id, stranger.id, doctor.id, otherDoctor.id);

    // A COMPLETED consultation between patient and doctor. This single row is
    // what makes a certificate request legal; without it every request below
    // is refused, which is TC-INT-CERT-02.
    const { error } = await admin.from('appointments').insert({
      patient_id: patient.id,
      doctor_id: doctor.id,
      consultation_type: 'in_person',
      status: 'completed',
      scheduled_start: new Date(Date.now() - 3 * 86_400_000).toISOString(),
      scheduled_end: new Date(Date.now() - 3 * 86_400_000 + 1_800_000).toISOString(),
    });
    if (error) throw new Error(`Could not arrange the consultation: ${error.message}`);
  });

  afterAll(async () => {
    await deleteUsers(created);
  });

  const request = () => ({
    patient_id: patient.id,
    doctor_id: doctor.id,
    kind: 'sick_leave' as const,
    reason: 'I need a certificate for the three days I was off after our consultation.',
    period_start: '2026-03-10',
    period_end: '2026-03-12',
  });

  /* ---------------------------------------------------------------------- */
  /* Requesting                                                             */
  /* ---------------------------------------------------------------------- */

  it('TC-INT-CERT-01 lets a patient request one from a doctor who consulted them', async () => {
    const { data, error } = await patient.client
      .from('medical_certificates')
      .insert(request())
      .select('id, status, certificate_number')
      .single();

    expect(error).toBeNull();
    expect(data?.status).toBe('requested');
    // The number is the proof of issue. An unanswered request must not carry
    // one, or a screenshot of this row would pass for a document.
    expect(data?.certificate_number).toBeNull();
  });

  it('TC-INT-CERT-02 refuses a request to a doctor the patient never consulted', async () => {
    // This is the rule that keeps the feature honest. otherDoctor has no
    // appointment with this patient.
    const { error } = await patient.client
      .from('medical_certificates')
      .insert({ ...request(), doctor_id: otherDoctor.id });

    expect(error).not.toBeNull();
    expect(error?.code).toBe('42501');
  });

  it('TC-INT-CERT-03 refuses a request made on somebody else’s behalf', async () => {
    const { error } = await stranger.client
      .from('medical_certificates')
      .insert({ ...request(), patient_id: patient.id });

    expect(error).not.toBeNull();
  });

  it('TC-INT-CERT-04 refuses a request that arrives pre-issued', async () => {
    // Belt and braces: the insert policy pins status to 'requested' and the
    // number to null, so a client cannot post itself a finished certificate.
    const { error } = await patient.client.from('medical_certificates').insert({
      ...request(),
      status: 'issued',
      certificate_number: 'MR-2026-FORGED01',
      clinical_statement: 'Unfit for work.',
    } as never);

    expect(error).not.toBeNull();
  });

  /* ---------------------------------------------------------------------- */
  /* Reading                                                                */
  /* ---------------------------------------------------------------------- */

  it('TC-INT-CERT-05 does not let an unrelated patient read it', async () => {
    const { data } = await stranger.client
      .from('medical_certificates')
      .select('id')
      .eq('patient_id', patient.id);

    // RLS filters the rows out rather than erroring.
    expect(data).toEqual([]);
  });

  /* ---------------------------------------------------------------------- */
  /* Deciding                                                               */
  /* ---------------------------------------------------------------------- */

  it('TC-INT-CERT-06 refuses an unverified doctor', async () => {
    // createUser leaves verification_status at its default, 'pending'. A
    // doctor whose credentials nobody checked must not put their registration
    // number on a legal document.
    const { data: row } = await serviceClient()
      .from('medical_certificates')
      .select('id')
      .eq('patient_id', patient.id)
      .eq('status', 'requested')
      .limit(1)
      .single();

    const { error } = await doctor.client.rpc('decide_medical_certificate', {
      p_certificate_id: row!.id,
      p_issue: true,
      p_clinical_statement: 'I examined this patient and they were unfit for work.',
    });

    expect(error).not.toBeNull();
    expect(error?.message).toMatch(/verification/i);
  });

  it('TC-INT-CERT-07 refuses a doctor the request was not addressed to', async () => {
    const admin = serviceClient();
    // Verify the other doctor, so the only thing left refusing them is
    // ownership of the request rather than their verification status.
    await admin
      .from('doctors')
      .update({
        verification_status: 'verified',
        verified_at: new Date().toISOString(),
        verified_by: otherDoctor.id,
      })
      .eq('id', otherDoctor.id);

    const { data: row } = await admin
      .from('medical_certificates')
      .select('id')
      .eq('patient_id', patient.id)
      .eq('status', 'requested')
      .limit(1)
      .single();

    const { error } = await otherDoctor.client.rpc('decide_medical_certificate', {
      p_certificate_id: row!.id,
      p_issue: true,
      p_clinical_statement: 'I examined this patient and they were unfit for work.',
    });

    expect(error).not.toBeNull();
  });

  it('TC-INT-CERT-08 issues a numbered certificate for the right doctor', async () => {
    const admin = serviceClient();
    await admin
      .from('doctors')
      .update({
        verification_status: 'verified',
        verified_at: new Date().toISOString(),
        verified_by: doctor.id,
      })
      .eq('id', doctor.id);

    const { data: row } = await admin
      .from('medical_certificates')
      .select('id')
      .eq('patient_id', patient.id)
      .eq('status', 'requested')
      .limit(1)
      .single();

    const { data, error } = await doctor.client.rpc('decide_medical_certificate', {
      p_certificate_id: row!.id,
      p_issue: true,
      p_clinical_statement: 'I examined this patient and they were unfit for work for the period.',
    });

    expect(error).toBeNull();
    expect(data?.status).toBe('issued');
    expect(data?.certificate_number).toMatch(/^MR-\d{4}-[0-9ABCDEFGHJKMNPQRSTVWXYZ]{8}$/);
  });

  it('TC-INT-CERT-09 does not let anyone edit an issued certificate', async () => {
    const { data: row } = await serviceClient()
      .from('medical_certificates')
      .select('id')
      .eq('status', 'issued')
      .eq('patient_id', patient.id)
      .limit(1)
      .single();

    // No UPDATE policy exists, for any role. Both parties are refused, and
    // that is the property that makes the document evidence of anything.
    for (const actor of [patient, doctor]) {
      const { data } = await actor.client
        .from('medical_certificates')
        // The typed Update is `never` precisely to stop this being written by
        // accident; the cast is the test deliberately trying it anyway.
        .update({ clinical_statement: 'Unfit for six months.' } as never)
        .eq('id', row!.id)
        .select('id');

      // Zero rows affected: RLS filtered the UPDATE out entirely.
      expect(data ?? []).toEqual([]);
    }

    const { data: after } = await serviceClient()
      .from('medical_certificates')
      .select('clinical_statement')
      .eq('id', row!.id)
      .single();

    expect(after?.clinical_statement).not.toContain('six months');
  });

  /* ---------------------------------------------------------------------- */
  /* Public verification                                                    */
  /* ---------------------------------------------------------------------- */

  it('TC-INT-CERT-10 verifies a number publicly without disclosing the diagnosis', async () => {
    const { data: row } = await serviceClient()
      .from('medical_certificates')
      .select('certificate_number')
      .eq('status', 'issued')
      .eq('patient_id', patient.id)
      .limit(1)
      .single();

    // stranger.client is an ordinary anon-key client — the same thing an
    // employer's browser would use.
    const { data, error } = await stranger.client.rpc('verify_medical_certificate', {
      p_number: row!.certificate_number!,
    });

    expect(error).toBeNull();
    const result = Array.isArray(data) ? data[0] : null;
    expect(result?.patient_name).toBe('Cert Patient');
    expect(result?.doctor_name).toBe('Dr Cert');

    // The whole point: confirming the document is genuine must not hand the
    // enquirer a diagnosis.
    expect(JSON.stringify(result)).not.toMatch(/unfit for work/i);
    expect(Object.keys(result ?? {})).not.toContain('clinical_statement');
  });

  it('TC-INT-CERT-11 returns nothing for a number that was never issued', async () => {
    const { data } = await stranger.client.rpc('verify_medical_certificate', {
      p_number: 'MR-2026-ZZZZZZZZ',
    });

    expect(Array.isArray(data) ? data : []).toEqual([]);
  });
});
