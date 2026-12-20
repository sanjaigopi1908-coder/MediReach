'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getSessionUser } from '@/lib/auth/session';
import type { ServiceResult } from '@/types/domain';

/**
 * Urgent video consultation mutations.
 *
 * Both of these are thin: every rule lives in the SECURITY DEFINER function
 * they call, where it sits next to the data and applies no matter which
 * client is talking. The checks here exist to give a clear message without a
 * round trip, not to be the control.
 */

/** A doctor goes on call for N minutes, or stands down with 0. */
export async function setUrgentAvailabilityAction(
  minutes: number,
): Promise<ServiceResult<{ availableUntil: string | null }>> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: 'Sign in first.' };
  if (user.role !== 'doctor') {
    return { ok: false, error: 'Only a doctor can go on call.' };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('set_urgent_availability', {
    p_minutes: Math.trunc(minutes),
  });

  if (error) {
    return { ok: false, error: error.message.split('\nCONTEXT:')[0].trim(), code: error.code };
  }

  revalidatePath('/doctor/dashboard');
  revalidatePath('/doctor/availability');
  return { ok: true, data: { availableUntil: data ?? null } };
}

/**
 * A patient starts an immediate video consultation with an on-call doctor.
 *
 * Returns the appointment id so the caller can go straight to the room —
 * the point of this path is that there is no waiting step.
 */
export async function startUrgentConsultationAction(
  doctorId: string,
  reason?: string,
): Promise<ServiceResult<{ appointmentId: string }>> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: 'Sign in first.' };
  if (user.role !== 'patient') {
    return { ok: false, error: 'Only a patient account can start a consultation.' };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('start_urgent_consultation', {
    p_doctor_id: doctorId,
    p_reason: reason?.trim() ? reason.trim().slice(0, 500) : null,
  });

  if (error) {
    return { ok: false, error: error.message.split('\nCONTEXT:')[0].trim(), code: error.code };
  }
  if (!data) return { ok: false, error: 'Could not start the consultation.' };

  revalidatePath('/patient/appointments');
  revalidatePath('/urgent-care');
  return { ok: true, data: { appointmentId: data.id } };
}
