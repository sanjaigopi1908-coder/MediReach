'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getSessionUser } from '@/lib/auth/session';
import {
  bookingSchema,
  cancelAppointmentSchema,
  rescheduleSchema,
  respondToAppointmentSchema,
  reviewSchema,
} from '@/lib/validation/schemas';
import type { ServiceResult } from '@/types/domain';

/**
 * Appointment mutations.
 *
 * Every one of these delegates to a PostgreSQL function. None of them writes
 * to `appointments` directly, and they could not even if they tried — the
 * table has no RLS insert or update policy. The reasons:
 *
 *   - the slot reservation must be atomic with the appointment insert, which
 *     needs one transaction, which means one round-trip;
 *   - the business rules (verified doctor, valid status transition, declining
 *     requires a reason) then hold for any client, not just this one.
 *
 * The job here is therefore input validation, authorization pre-checks for
 * friendly errors, and translating Postgres error codes into something a
 * patient can act on.
 */

/**
 * Map a Postgres error to a message worth showing.
 *
 * `book_appointment()` raises `unique_violation` for a slot that was taken
 * between the page render and the submit — a normal race, not a failure, and
 * the message says so.
 */
function toUserMessage(error: { code?: string; message: string }): string {
  // Our RPCs raise with explicit, already-user-facing messages.
  if (error.message && !error.message.startsWith('duplicate key')) {
    // Strip the PL/pgSQL context suffix Supabase sometimes appends.
    return error.message.split('\nCONTEXT:')[0].trim();
  }

  switch (error.code) {
    case '23P01': // exclusion_violation
    case '23505': // unique_violation
      return 'That time has just been taken. Please choose another slot.';
    case '42501':
      return 'You are not allowed to do that.';
    case 'P0002':
      return 'That appointment could not be found.';
    default:
      return 'Something went wrong. Please try again.';
  }
}

/* -------------------------------------------------------------------------- */
/* Booking                                                                    */
/* -------------------------------------------------------------------------- */

export async function bookAppointmentAction(
  input: unknown,
): Promise<ServiceResult<{ appointmentId: string }>> {
  const parsed = bookingSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check the booking details.' };
  }

  const user = await getSessionUser();
  if (!user) {
    return { ok: false, error: 'Sign in to book an appointment.', code: 'unauthenticated' };
  }
  if (user.role !== 'patient') {
    return { ok: false, error: 'Only a patient account can book appointments.', code: 'wrong_role' };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('book_appointment', {
    p_doctor_id: parsed.data.doctorId,
    p_starts_at: parsed.data.startsAt,
    p_consultation_type: parsed.data.consultationType,
    p_reason: parsed.data.reason ?? null,
  });

  if (error) return { ok: false, error: toUserMessage(error), code: error.code };
  if (!data) return { ok: false, error: 'The booking did not complete. Please try again.' };

  revalidatePath('/patient/appointments');
  revalidatePath('/patient/dashboard');

  return { ok: true, data: { appointmentId: data.id } };
}

/* -------------------------------------------------------------------------- */
/* Doctor response                                                            */
/* -------------------------------------------------------------------------- */

export async function respondToAppointmentAction(
  input: unknown,
): Promise<ServiceResult<{ status: string }>> {
  const parsed = respondToAppointmentSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check your response.' };
  }

  const user = await getSessionUser();
  if (!user || user.role !== 'doctor') {
    return { ok: false, error: 'Only a doctor can respond to appointment requests.' };
  }
  // The database enforces this too; checking here gives a clearer message.
  if (!user.doctorVerified) {
    return {
      ok: false,
      error:
        'Your account is awaiting verification. An administrator must approve your credentials before you can accept appointments.',
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('respond_to_appointment', {
    p_appointment_id: parsed.data.appointmentId,
    p_accept: parsed.data.accept,
    p_reason: parsed.data.reason ?? null,
  });

  if (error) return { ok: false, error: toUserMessage(error), code: error.code };

  revalidatePath('/doctor/appointments');
  revalidatePath('/doctor/dashboard');

  return { ok: true, data: { status: data?.status ?? 'unknown' } };
}

/* -------------------------------------------------------------------------- */
/* Cancellation, rescheduling, completion                                     */
/* -------------------------------------------------------------------------- */

export async function cancelAppointmentAction(
  input: unknown,
): Promise<ServiceResult<{ status: string }>> {
  const parsed = cancelAppointmentSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check the details.' };
  }

  const user = await getSessionUser();
  if (!user) return { ok: false, error: 'Sign in first.' };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('cancel_appointment', {
    p_appointment_id: parsed.data.appointmentId,
    p_reason: parsed.data.reason ?? null,
  });

  if (error) return { ok: false, error: toUserMessage(error), code: error.code };

  revalidatePath('/patient/appointments');
  revalidatePath('/doctor/appointments');

  return { ok: true, data: { status: data?.status ?? 'cancelled' } };
}

export async function rescheduleAppointmentAction(
  input: unknown,
): Promise<ServiceResult<{ appointmentId: string }>> {
  const parsed = rescheduleSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Choose a new time.' };
  }

  const user = await getSessionUser();
  if (!user || user.role !== 'patient') {
    return { ok: false, error: 'Only the patient can reschedule their appointment.' };
  }

  const supabase = await createClient();
  // The RPC cancels the old appointment and books the new slot in ONE
  // transaction: if the new slot is gone, nothing changes and the patient
  // keeps their original time.
  const { data, error } = await supabase.rpc('reschedule_appointment', {
    p_appointment_id: parsed.data.appointmentId,
    p_new_starts_at: parsed.data.newStartsAt,
  });

  if (error) return { ok: false, error: toUserMessage(error), code: error.code };
  if (!data) return { ok: false, error: 'The reschedule did not complete. Please try again.' };

  revalidatePath('/patient/appointments');
  revalidatePath('/doctor/appointments');

  return { ok: true, data: { appointmentId: data.id } };
}

export async function completeAppointmentAction(
  appointmentId: string,
  note?: string,
): Promise<ServiceResult<{ status: string }>> {
  const user = await getSessionUser();
  if (!user || user.role !== 'doctor') {
    return { ok: false, error: 'Only the treating doctor can complete an appointment.' };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('complete_appointment', {
    p_appointment_id: appointmentId,
    p_note: note?.trim() || null,
  });

  if (error) return { ok: false, error: toUserMessage(error), code: error.code };

  revalidatePath('/doctor/appointments');
  revalidatePath('/doctor/dashboard');

  return { ok: true, data: { status: data?.status ?? 'completed' } };
}

/* -------------------------------------------------------------------------- */
/* Reviews                                                                    */
/* -------------------------------------------------------------------------- */

export async function submitReviewAction(
  input: unknown,
): Promise<ServiceResult<{ reviewId: string }>> {
  const parsed = reviewSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check your review.' };
  }

  const user = await getSessionUser();
  if (!user || user.role !== 'patient') {
    return { ok: false, error: 'Only a patient can leave a review.' };
  }

  const supabase = await createClient();

  // doctor_id is required by the schema but is overwritten by the
  // guard_review_eligibility trigger from the appointment itself, so a client
  // cannot attribute a review to a different doctor.
  const { data: appointment } = await supabase
    .from('appointments')
    .select('doctor_id, status')
    .eq('id', parsed.data.appointmentId)
    .maybeSingle();

  if (!appointment) return { ok: false, error: 'That appointment could not be found.' };
  if (appointment.status !== 'completed') {
    return { ok: false, error: 'You can only review an appointment after it has been completed.' };
  }

  const { data, error } = await supabase
    .from('reviews')
    .insert({
      appointment_id: parsed.data.appointmentId,
      patient_id: user.userId,
      doctor_id: appointment.doctor_id,
      rating: parsed.data.rating,
      comment: parsed.data.comment?.trim() || null,
    })
    .select('id')
    .single();

  if (error) {
    // UNIQUE(appointment_id) is what actually prevents a duplicate review,
    // including two submitted at the same instant.
    if (error.code === '23505') {
      return { ok: false, error: 'You have already reviewed this appointment.' };
    }
    return { ok: false, error: toUserMessage(error), code: error.code };
  }

  revalidatePath('/patient/appointments');

  return { ok: true, data: { reviewId: data.id } };
}
