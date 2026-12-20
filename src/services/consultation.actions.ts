'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getSessionUser } from '@/lib/auth/session';
import type { ServiceResult } from '@/types/domain';

/**
 * Consultation attendance records.
 *
 * These write only timestamps, and only for a room the caller already reached
 * through `get_consultation_room` — the RLS update policy on
 * `video_consultations` restricts the row set to the appointment's two
 * participants, so a forged consultation id matches nothing.
 *
 * Attendance is recorded because a no-show is a real clinical and billing
 * event: "the patient never joined" has to be answerable afterwards.
 */

export async function recordJoinAction(
  consultationId: string,
): Promise<ServiceResult<null>> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: 'Sign in first.' };
  if (user.role !== 'patient' && user.role !== 'doctor') {
    return { ok: false, error: 'Only the appointment participants can join.' };
  }

  const supabase = await createClient();
  const now = new Date().toISOString();

  // Read first so a rejoin does not overwrite the original arrival time: the
  // question we care about is when someone FIRST joined.
  const { data: existing } = await supabase
    .from('video_consultations')
    .select('started_at, patient_joined_at, doctor_joined_at')
    .eq('id', consultationId)
    .maybeSingle();

  if (!existing) return { ok: false, error: 'That consultation room was not found.' };

  const patch: {
    patient_joined_at?: string;
    doctor_joined_at?: string;
    started_at?: string;
  } = {};
  if (user.role === 'patient' && existing.patient_joined_at === null) {
    patch.patient_joined_at = now;
  }
  if (user.role === 'doctor' && existing.doctor_joined_at === null) {
    patch.doctor_joined_at = now;
  }
  if (existing.started_at === null) patch.started_at = now;

  if (Object.keys(patch).length === 0) return { ok: true, data: null };

  const { error } = await supabase
    .from('video_consultations')
    .update(patch)
    .eq('id', consultationId);

  if (error) return { ok: false, error: 'Could not record your arrival.' };

  return { ok: true, data: null };
}

export async function recordLeaveAction(
  consultationId: string,
): Promise<ServiceResult<null>> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: 'Sign in first.' };

  const supabase = await createClient();

  const { data: existing } = await supabase
    .from('video_consultations')
    .select('started_at, ended_at')
    .eq('id', consultationId)
    .maybeSingle();

  if (!existing) return { ok: false, error: 'That consultation room was not found.' };
  // Already closed: the first person to leave ends the recorded session.
  if (existing.ended_at !== null) return { ok: true, data: null };

  const endedAt = new Date();
  const startedAt = existing.started_at ? new Date(existing.started_at) : null;

  const { error } = await supabase
    .from('video_consultations')
    .update({
      ended_at: endedAt.toISOString(),
      duration_seconds: startedAt
        ? Math.max(0, Math.round((endedAt.getTime() - startedAt.getTime()) / 1000))
        : null,
    })
    .eq('id', consultationId);

  if (error) return { ok: false, error: 'Could not close the consultation.' };

  revalidatePath('/consultation');
  return { ok: true, data: null };
}
