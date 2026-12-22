'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth/session';
import {
  hospitalSchema,
  moderateReviewSchema,
  specialtySchema,
  verifyDoctorSchema,
} from '@/lib/validation/schemas';
import type { ServiceResult } from '@/types/domain';
import type { AccountStatus } from '@/config/constants';

/**
 * Administrator mutations.
 *
 * THE AUTHORIZATION MODEL, stated once:
 *
 *   1. PostgreSQL is the authority. `verify_doctor`, `set_account_status` and
 *      `moderate_review` each call `public.is_admin()` themselves and raise
 *      42501 otherwise. `is_admin()` reads the caller's role from `profiles`,
 *      so it cannot be spoofed by a JWT claim the client controls.
 *   2. `requireRole('admin')` here gives a clean error instead of a raw
 *      database exception, and stops the request before it travels.
 *   3. The UI only decides what to render.
 *
 * Remove (2) and (3) and the system is still secure. Remove (1) and it is not.
 * That is why no administrator action is implemented as a direct table write
 * guarded by an `if` in this file.
 */

async function requireAdmin() {
  const user = await requireRole('admin');
  if (!user) {
    return { ok: false as const, error: 'Administrator access is required.' };
  }
  return { ok: true as const, user };
}

function toUserMessage(error: { code?: string; message: string }): string {
  if (error.code === '42501') return 'Administrator access is required.';
  return error.message.split('\nCONTEXT:')[0].trim() || 'Something went wrong.';
}

/* -------------------------------------------------------------------------- */
/* Doctor verification                                                        */
/* -------------------------------------------------------------------------- */

export async function verifyDoctorAction(
  input: unknown,
): Promise<ServiceResult<{ status: string }>> {
  const parsed = verifyDoctorSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check the decision.' };
  }

  const session = await requireAdmin();
  if (!session.ok) return { ok: false, error: session.error };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('verify_doctor', {
    p_doctor_id: parsed.data.doctorId,
    p_approve: parsed.data.approve,
    p_reason: parsed.data.reason ?? null,
  });

  if (error) return { ok: false, error: toUserMessage(error), code: error.code };

  revalidatePath('/admin/doctors');
  revalidatePath('/admin/dashboard');
  // A newly verified doctor becomes publicly listable.
  revalidatePath('/doctors');

  return { ok: true, data: { status: data?.verification_status ?? 'unknown' } };
}

/**
 * A short-lived signed URL for one credential document.
 *
 * Credentials live in a PRIVATE Storage bucket. No public URL exists, and the
 * link produced here expires in 60 seconds, so a medical registration
 * certificate cannot leak through a copied address or a browser history entry.
 */
export async function getCredentialUrlAction(
  storagePath: string,
): Promise<ServiceResult<{ url: string }>> {
  const session = await requireAdmin();
  if (!session.ok) return { ok: false, error: session.error };

  // Reject anything that tries to climb out of the bucket.
  if (storagePath.includes('..') || storagePath.startsWith('/')) {
    return { ok: false, error: 'Invalid document path.' };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.storage
    .from('doctor-credentials')
    .createSignedUrl(storagePath, 60);

  if (error || !data) return { ok: false, error: 'Could not open that document.' };

  return { ok: true, data: { url: data.signedUrl } };
}

/* -------------------------------------------------------------------------- */
/* Account status                                                             */
/* -------------------------------------------------------------------------- */

export async function setAccountStatusAction(
  userId: string,
  status: AccountStatus,
): Promise<ServiceResult<{ status: string }>> {
  const session = await requireAdmin();
  if (!session.ok) return { ok: false, error: session.error };

  // An administrator locking themselves out is a support ticket nobody can
  // resolve from inside the application.
  if (userId === session.user.userId) {
    return { ok: false, error: 'You cannot change the status of your own account.' };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('set_account_status', {
    p_user_id: userId,
    p_status: status,
  });

  if (error) return { ok: false, error: toUserMessage(error), code: error.code };

  revalidatePath('/admin/patients');
  revalidatePath('/admin/doctors');

  return { ok: true, data: { status: data?.account_status ?? status } };
}

/* -------------------------------------------------------------------------- */
/* Review moderation                                                          */
/* -------------------------------------------------------------------------- */

export async function moderateReviewAction(
  input: unknown,
): Promise<ServiceResult<{ hidden: boolean }>> {
  const parsed = moderateReviewSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check the decision.' };
  }

  const session = await requireAdmin();
  if (!session.ok) return { ok: false, error: session.error };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('moderate_review', {
    p_review_id: parsed.data.reviewId,
    p_hide: parsed.data.hide,
    p_note: parsed.data.note ?? null,
  });

  if (error) return { ok: false, error: toUserMessage(error), code: error.code };

  revalidatePath('/admin/reviews');
  return { ok: true, data: { hidden: data?.is_hidden ?? parsed.data.hide } };
}

/* -------------------------------------------------------------------------- */
/* Hospitals                                                                  */
/* -------------------------------------------------------------------------- */

export async function saveHospitalAction(
  input: unknown,
  hospitalId?: string,
): Promise<ServiceResult<{ id: string }>> {
  const parsed = hospitalSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check the hospital details.' };
  }

  const session = await requireAdmin();
  if (!session.ok) return { ok: false, error: session.error };

  const d = parsed.data;
  const supabase = await createClient();

  /*
   * emergency_verified can be set here, but only together with the source it
   * was checked against — hospitalSchema refuses the combination otherwise,
   * and so does the hospitals_emergency_verified_has_source CHECK constraint.
   *
   * That pairing is the whole safeguard. This flag is what decides whether
   * MediReach tells someone in an emergency that a facility has an emergency
   * department, so it may never be a bare checkbox: recording it obliges the
   * administrator to name what they verified it against, and the timestamp
   * below records when.
   */
  const row = {
    name: d.name.trim(),
    type: d.type,
    address_line: d.addressLine.trim(),
    city: d.city.trim(),
    state: d.state.trim(),
    pincode: d.pincode?.trim() || null,
    phone: d.phone?.trim() || null,
    website: d.website?.trim() || null,
    latitude: d.latitude,
    longitude: d.longitude,
    has_emergency: d.hasEmergency,
    emergency_verified: d.emergencyVerified,
    emergency_verified_source: d.emergencyVerifiedSource?.trim() || null,
    emergency_verified_at: d.emergencyVerified ? new Date().toISOString() : null,
    operating_hours: d.operatingHours?.trim() || null,
    facilities: d.facilities ?? [],
    is_active: d.isActive,

    /*
     * Bed capacity travels with its evidence or not at all. Clearing the
     * number clears the provenance too, so a stale source can never be left
     * attached to a figure that is no longer there, and beds_checked_at is
     * stamped here rather than taken from the form — "when was this checked"
     * means when it was recorded, not when someone says it was.
     */
    beds_total: d.bedsTotal ?? null,
    beds_source: d.bedsTotal === undefined ? null : d.bedsSource || 'manual',
    beds_source_url: d.bedsTotal === undefined ? null : d.bedsSourceUrl?.trim() || null,
    beds_quote: d.bedsTotal === undefined ? null : d.bedsQuote?.trim() || null,
    beds_checked_at: d.bedsTotal === undefined ? null : new Date().toISOString(),
  };

  const query = hospitalId
    ? supabase.from('hospitals').update(row).eq('id', hospitalId).select('id').single()
    : supabase.from('hospitals').insert(row).select('id').single();

  const { data, error } = await query;

  if (error) return { ok: false, error: toUserMessage(error), code: error.code };

  revalidatePath('/admin/hospitals');
  revalidatePath('/hospitals');

  return { ok: true, data: { id: data.id } };
}

export async function setHospitalActiveAction(
  hospitalId: string,
  isActive: boolean,
): Promise<ServiceResult<null>> {
  const session = await requireAdmin();
  if (!session.ok) return { ok: false, error: session.error };

  const supabase = await createClient();
  const { error } = await supabase
    .from('hospitals')
    .update({ is_active: isActive })
    .eq('id', hospitalId);

  if (error) return { ok: false, error: toUserMessage(error), code: error.code };

  revalidatePath('/admin/hospitals');
  revalidatePath('/hospitals');
  return { ok: true, data: null };
}

/* -------------------------------------------------------------------------- */
/* Specialties                                                                */
/* -------------------------------------------------------------------------- */

export async function saveSpecialtyAction(
  input: unknown,
  specialtyId?: string,
): Promise<ServiceResult<{ id: string }>> {
  const parsed = specialtySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check the specialty details.' };
  }

  const session = await requireAdmin();
  if (!session.ok) return { ok: false, error: session.error };

  const d = parsed.data;
  const supabase = await createClient();

  const row = {
    name: d.name.trim(),
    slug: d.slug.trim(),
    description: d.description?.trim() || null,
    icon: d.icon?.trim() || null,
    is_active: d.isActive,
  };

  const query = specialtyId
    ? supabase.from('specialties').update(row).eq('id', specialtyId).select('id').single()
    : supabase.from('specialties').insert(row).select('id').single();

  const { data, error } = await query;

  if (error) {
    if (error.code === '23505') {
      return { ok: false, error: 'A specialty with that name or slug already exists.' };
    }
    return { ok: false, error: toUserMessage(error), code: error.code };
  }

  revalidatePath('/admin/specialties');
  revalidatePath('/specialties');

  return { ok: true, data: { id: data.id } };
}

/* -------------------------------------------------------------------------- */
/* Account deletion                                                           */
/* -------------------------------------------------------------------------- */

/**
 * Permanently remove an auth user.
 *
 * This is the ONE administrator operation that needs the service-role key:
 * deleting from `auth.users` is outside the scope of any RLS policy. It is
 * therefore guarded by `requireAdmin()` AND re-checks the caller's role
 * through the ordinary client first, because a mistake here is unrecoverable.
 *
 * Prefer `setAccountStatusAction(id, 'suspended')` in almost every case:
 * suspension is reversible and preserves clinical history, which deletion is
 * not and does not.
 */
export async function deleteAuthUserAction(
  userId: string,
): Promise<ServiceResult<null>> {
  const session = await requireAdmin();
  if (!session.ok) return { ok: false, error: session.error };

  if (userId === session.user.userId) {
    return { ok: false, error: 'You cannot delete your own account from here.' };
  }

  // Second check through the normal, RLS-bound client: confirm the caller
  // really is an administrator as the DATABASE sees them, not merely as the
  // session cookie claims.
  const supabase = await createClient();
  const { data: isAdmin, error: checkError } = await supabase.rpc('is_admin');
  if (checkError || isAdmin !== true) {
    return { ok: false, error: 'Administrator access is required.' };
  }

  const admin = createAdminClient();
  const { error } = await admin.auth.admin.deleteUser(userId);

  if (error) return { ok: false, error: 'Could not delete that account.' };

  revalidatePath('/admin/patients');
  revalidatePath('/admin/doctors');
  return { ok: true, data: null };
}
