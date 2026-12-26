'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getSessionUser } from '@/lib/auth/session';
import {
  certificateDecisionSchema,
  certificateRequestSchema,
} from '@/lib/validation/schemas';
import type { ServiceResult } from '@/types/domain';

/**
 * Medical certificate mutations.
 *
 * THE ONE RULE WORTH RESTATING HERE
 *   A medical certificate is a legal document, and an app that mints one on
 *   request is a forgery service. Three things stop that, and none of them is
 *   in this file:
 *
 *     * certificates_request_own refuses a request naming a doctor the patient
 *       has no COMPLETED appointment with;
 *     * decide_medical_certificate refuses a doctor who is not verified, not
 *       active, or not the one the request was addressed to;
 *     * the table has no UPDATE policy, so an issued certificate's text cannot
 *       be altered afterwards by anyone, administrators included.
 *
 *   This file validates input and turns database errors into sentences. It is
 *   not where the rules live, deliberately: a server action is one import away
 *   from being called by something that forgot to check.
 */

/** Turn a Postgres error into the sentence the user should read. */
function errorMessage(raw: string): string {
  return raw.split('\nCONTEXT:')[0].trim();
}

/* -------------------------------------------------------------------------- */
/* Patient                                                                    */
/* -------------------------------------------------------------------------- */

export async function requestCertificateAction(
  input: unknown,
): Promise<ServiceResult<{ certificateId: string }>> {
  const parsed = certificateRequestSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check the form and try again.' };
  }

  const user = await getSessionUser();
  if (!user) return { ok: false, error: 'Sign in first.' };
  if (user.role !== 'patient') {
    return { ok: false, error: 'Only a patient can request a certificate.' };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('medical_certificates')
    .insert({
      patient_id: user.userId,
      doctor_id: parsed.data.doctorId,
      appointment_id: parsed.data.appointmentId || null,
      kind: parsed.data.kind,
      reason: parsed.data.reason.trim(),
      period_start: parsed.data.periodStart,
      period_end: parsed.data.periodEnd,
    })
    .select('id')
    .single();

  if (error) {
    // 42501 is the insert policy refusing, and it has exactly one cause worth
    // naming: no completed consultation with that doctor. Saying "permission
    // denied" would leave the patient with no idea what to do next.
    if (error.code === '42501') {
      return {
        ok: false,
        error:
          'You can only request a certificate from a doctor you have completed a consultation with.',
      };
    }
    if (error.code === '23514') {
      return { ok: false, error: 'Check the dates and the description, then try again.' };
    }
    return { ok: false, error: 'Your request could not be sent. Please try again.' };
  }

  revalidatePath('/patient/certificates');
  revalidatePath('/notifications');

  return { ok: true, data: { certificateId: data.id } };
}

export async function withdrawCertificateAction(
  certificateId: string,
): Promise<ServiceResult<null>> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: 'Sign in first.' };

  const supabase = await createClient();
  const { error } = await supabase.rpc('withdraw_medical_certificate', {
    p_certificate_id: certificateId,
  });

  if (error) {
    return { ok: false, error: errorMessage(error.message), code: error.code };
  }

  revalidatePath('/patient/certificates');
  return { ok: true, data: null };
}

/* -------------------------------------------------------------------------- */
/* Doctor                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Issue or refuse. One action for both because the database treats it as one
 * decision — the row moves out of `requested` exactly once, under a row lock,
 * so a double-clicked "Issue" cannot produce two certificate numbers.
 */
export async function decideCertificateAction(
  input: unknown,
): Promise<ServiceResult<{ certificateNumber: string | null }>> {
  const parsed = certificateDecisionSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check the form and try again.' };
  }

  const user = await getSessionUser();
  if (!user) return { ok: false, error: 'Sign in first.' };
  if (user.role !== 'doctor') {
    return { ok: false, error: 'Only a doctor can decide a certificate request.' };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('decide_medical_certificate', {
    p_certificate_id: parsed.data.certificateId,
    p_issue: parsed.data.issue,
    p_clinical_statement: parsed.data.clinicalStatement?.trim() || null,
    p_doctor_note: parsed.data.doctorNote?.trim() || null,
  });

  if (error) {
    return { ok: false, error: errorMessage(error.message), code: error.code };
  }

  revalidatePath('/doctor/certificates');
  revalidatePath('/doctor/dashboard');

  return { ok: true, data: { certificateNumber: data?.certificate_number ?? null } };
}
