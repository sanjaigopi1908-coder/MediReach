'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getSessionUser } from '@/lib/auth/session';
import { doctorProfileSchema, patientProfileSchema } from '@/lib/validation/schemas';
import type { ServiceResult } from '@/types/domain';

/**
 * Profile updates.
 *
 * Writes go straight to the tables because RLS restricts each row set to
 * `id = auth.uid()`, and two triggers police the fields a user must not be
 * able to change about themselves:
 *
 *   * `guard_profile_self_update` — role and account_status are immutable from
 *     here. Without it, any user could promote themselves to administrator by
 *     editing one field in a profile form.
 *   * `guard_doctor_self_update` — verification_status and the registration
 *     number are immutable from here. A doctor marking themselves verified
 *     would defeat the entire verification process.
 *
 * So this file deliberately does not list those columns, AND the database
 * would reject them if it did.
 */

export async function updatePatientProfileAction(
  input: unknown,
): Promise<ServiceResult<null>> {
  const parsed = patientProfileSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check your details.' };
  }

  const user = await getSessionUser();
  if (!user) return { ok: false, error: 'Sign in first.' };
  if (user.role !== 'patient') {
    return { ok: false, error: 'This is a patient profile form.' };
  }

  const d = parsed.data;
  const supabase = await createClient();

  const { error: profileError } = await supabase
    .from('profiles')
    .update({ full_name: d.fullName.trim(), phone: d.phone?.trim() || null })
    .eq('id', user.userId);

  if (profileError) {
    return { ok: false, error: 'Could not save your name and phone number.' };
  }

  const { error: patientError } = await supabase
    .from('patients')
    .update({
      date_of_birth: d.dateOfBirth || null,
      gender: d.gender ?? null,
      blood_group: d.bloodGroup ?? null,
      address_line: d.addressLine?.trim() || null,
      city: d.city?.trim() || null,
      state: d.state?.trim() || null,
      pincode: d.pincode?.trim() || null,
    })
    .eq('id', user.userId);

  if (patientError) {
    return { ok: false, error: 'Could not save your patient details.' };
  }

  revalidatePath('/patient/profile');
  revalidatePath('/patient/dashboard');
  return { ok: true, data: null };
}

export async function updateDoctorProfileAction(
  input: unknown,
): Promise<ServiceResult<null>> {
  const parsed = doctorProfileSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check your details.' };
  }

  const user = await getSessionUser();
  if (!user) return { ok: false, error: 'Sign in first.' };
  if (user.role !== 'doctor') {
    return { ok: false, error: 'This is a doctor profile form.' };
  }

  const d = parsed.data;
  const supabase = await createClient();

  // Resolve the specialty slug to its id; an unknown slug is rejected rather
  // than silently clearing the doctor's specialty.
  const { data: specialty } = await supabase
    .from('specialties')
    .select('id')
    .eq('slug', d.specialtySlug)
    .maybeSingle();

  if (!specialty) return { ok: false, error: 'That specialty was not recognised.' };

  const { error: profileError } = await supabase
    .from('profiles')
    .update({ full_name: d.fullName.trim(), phone: d.phone?.trim() || null })
    .eq('id', user.userId);

  if (profileError) {
    return { ok: false, error: 'Could not save your name and phone number.' };
  }

  const { error: doctorError } = await supabase
    .from('doctors')
    .update({
      specialty_id: specialty.id,
      qualifications: d.qualifications.trim(),
      experience_years: d.experienceYears,
      consultation_fee: d.consultationFee,
      offers_video: d.offersVideo,
      video_consultation_fee: d.offersVideo ? (d.videoConsultationFee ?? null) : null,
      bio: d.bio?.trim() || null,
      clinic_name: d.clinicName?.trim() || null,
      clinic_address: d.clinicAddress?.trim() || null,
      city: d.city?.trim() || null,
      state: d.state?.trim() || null,
      pincode: d.pincode?.trim() || null,
      latitude: d.latitude ?? null,
      longitude: d.longitude ?? null,
      languages: d.languages,
      is_accepting_patients: d.isAcceptingPatients,
    })
    .eq('id', user.userId);

  if (doctorError) {
    // The self-update guard raises when an immutable column is touched.
    if (doctorError.message.includes('verification')) {
      return {
        ok: false,
        error:
          'Verification status and registration number cannot be changed from your profile.',
      };
    }
    return { ok: false, error: 'Could not save your practice details.' };
  }

  revalidatePath('/doctor/profile');
  revalidatePath('/doctor/dashboard');
  revalidatePath(`/doctors/${user.userId}`);
  return { ok: true, data: null };
}

/**
 * DPDP Act erasure.
 *
 * Delegates to `delete_my_account()`, which scrubs every direct identifier and
 * locks the account while retaining de-identified appointment and review rows.
 * Those are a doctor's clinical and professional record; destroying them would
 * erase evidence that care was given, which the right to erasure does not
 * require and patient safety argues against.
 */
export async function deleteMyAccountAction(): Promise<ServiceResult<null>> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: 'Sign in first.' };

  const supabase = await createClient();
  const { error } = await supabase.rpc('delete_my_account');

  if (error) {
    return { ok: false, error: error.message.split('\nCONTEXT:')[0].trim() };
  }

  await supabase.auth.signOut();
  return { ok: true, data: null };
}
