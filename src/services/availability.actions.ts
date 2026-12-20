'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getSessionUser } from '@/lib/auth/session';
import {
  availabilityExceptionSchema,
  availabilityRuleSchema,
} from '@/lib/validation/schemas';
import type { ServiceResult } from '@/types/domain';

/**
 * Doctor availability management.
 *
 * Unlike appointments, these tables DO have RLS write policies scoped to
 * `doctor_id = auth.uid()`, so a doctor edits their own schedule directly.
 * The database still has the final say: overlapping-break and
 * window-fits-a-slot checks are CHECK constraints, mirrored by the Zod schema
 * only so the error appears next to the right field.
 */

/**
 * Tagged union rather than `{ user } | { error }`: TypeScript's `in` narrowing
 * cannot discriminate object types whose extra properties are merely optional,
 * so an explicit `ok` tag is what makes `session.user` non-nullable below.
 */
type DoctorSession =
  | { ok: true; user: NonNullable<Awaited<ReturnType<typeof getSessionUser>>> }
  | { ok: false; error: string };

async function requireDoctorSession(): Promise<DoctorSession> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: 'Sign in first.' };
  if (user.role !== 'doctor') {
    return { ok: false, error: 'Only a doctor can manage availability.' };
  }
  return { ok: true, user };
}

function toUserMessage(error: { code?: string; message: string }): string {
  // Translate the CHECK constraint names into something actionable.
  if (error.message.includes('doctor_availability_window_ordered')) {
    return 'The end time must be after the start time.';
  }
  if (error.message.includes('doctor_availability_break_within_window')) {
    return 'The break must fall inside your working hours.';
  }
  if (error.message.includes('doctor_availability_window_fits_slot')) {
    return 'That window is shorter than one consultation slot.';
  }
  if (error.code === '23505') {
    return 'You already have a rule for that day and time.';
  }
  return error.message.split('\nCONTEXT:')[0].trim();
}

export async function saveAvailabilityRuleAction(
  input: unknown,
  ruleId?: string,
): Promise<ServiceResult<{ id: string }>> {
  const parsed = availabilityRuleSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check the working hours.' };
  }

  const session = await requireDoctorSession();
  if (!session.ok) return { ok: false, error: session.error };

  const d = parsed.data;
  const supabase = await createClient();

  const row = {
    doctor_id: session.user.userId,
    weekday: d.weekday,
    start_time: d.startTime,
    end_time: d.endTime,
    slot_duration_minutes: d.slotDurationMinutes,
    break_start_time: d.breakStartTime || null,
    break_end_time: d.breakEndTime || null,
    consultation_type: d.consultationType,
    is_active: d.isActive,
  };

  const query = ruleId
    ? supabase
        .from('doctor_availability')
        .update(row)
        .eq('id', ruleId)
        .eq('doctor_id', session.user.userId)
        .select('id')
        .single()
    : supabase.from('doctor_availability').insert(row).select('id').single();

  const { data, error } = await query;

  if (error) return { ok: false, error: toUserMessage(error), code: error.code };

  revalidatePath('/doctor/availability');
  return { ok: true, data: { id: data.id } };
}

export async function deleteAvailabilityRuleAction(
  ruleId: string,
): Promise<ServiceResult<null>> {
  const session = await requireDoctorSession();
  if (!session.ok) return { ok: false, error: session.error };

  const supabase = await createClient();
  const { error } = await supabase
    .from('doctor_availability')
    .delete()
    .eq('id', ruleId)
    .eq('doctor_id', session.user.userId);

  if (error) return { ok: false, error: toUserMessage(error), code: error.code };

  revalidatePath('/doctor/availability');
  return { ok: true, data: null };
}

export async function addAvailabilityExceptionAction(
  input: unknown,
): Promise<ServiceResult<{ id: string }>> {
  const parsed = availabilityExceptionSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check the dates.' };
  }

  const session = await requireDoctorSession();
  if (!session.ok) return { ok: false, error: session.error };

  const d = parsed.data;
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('availability_exceptions')
    .insert({
      doctor_id: session.user.userId,
      exception_date: d.date,
      reason: d.reason || null,
      is_full_day: d.isFullDay,
      start_time: d.isFullDay ? null : d.startTime || null,
      end_time: d.isFullDay ? null : d.endTime || null,
    })
    .select('id')
    .single();

  if (error) return { ok: false, error: toUserMessage(error), code: error.code };

  revalidatePath('/doctor/availability');
  return { ok: true, data: { id: data.id } };
}

export async function deleteAvailabilityExceptionAction(
  exceptionId: string,
): Promise<ServiceResult<null>> {
  const session = await requireDoctorSession();
  if (!session.ok) return { ok: false, error: session.error };

  const supabase = await createClient();
  const { error } = await supabase
    .from('availability_exceptions')
    .delete()
    .eq('id', exceptionId)
    .eq('doctor_id', session.user.userId);

  if (error) return { ok: false, error: toUserMessage(error), code: error.code };

  revalidatePath('/doctor/availability');
  return { ok: true, data: null };
}

/** Pause or resume accepting new appointments. */
export async function setAcceptingPatientsAction(
  accepting: boolean,
): Promise<ServiceResult<null>> {
  const session = await requireDoctorSession();
  if (!session.ok) return { ok: false, error: session.error };

  const supabase = await createClient();
  const { error } = await supabase
    .from('doctors')
    .update({ is_accepting_patients: accepting })
    .eq('id', session.user.userId);

  if (error) return { ok: false, error: toUserMessage(error), code: error.code };

  revalidatePath('/doctor/availability');
  revalidatePath('/doctor/dashboard');
  return { ok: true, data: null };
}

/* -------------------------------------------------------------------------- */
/* Slot lookup for the booking wizard                                         */
/* -------------------------------------------------------------------------- */

/**
 * Slots for one doctor-day, callable from the client.
 *
 * Exposed as a Server Action rather than a Route Handler so it shares the
 * request's Supabase session and RLS context with no extra plumbing. It is a
 * read of a verified doctor's published availability, which is public
 * information, so there is no authorization check beyond RLS.
 */
export async function getSlotsAction(
  doctorId: string,
  dateKey: string,
  consultationType?: 'in_person' | 'video',
): Promise<ServiceResult<import('@/types/domain').TimeSlot[]>> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    return { ok: false, error: 'Invalid date.' };
  }
  if (!/^[0-9a-f-]{36}$/i.test(doctorId)) {
    return { ok: false, error: 'Invalid doctor.' };
  }

  const { getSlotsForDate } = await import('./availability.service');

  // Parse as local midnight so the day boundary matches the user's time zone.
  const [y, m, d] = dateKey.split('-').map(Number);
  const slots = await getSlotsForDate(doctorId, new Date(y, m - 1, d), consultationType);

  return { ok: true, data: slots };
}
