import 'server-only';
import { createClient } from '@/lib/supabase/server';
import type { UrgentCareDoctor } from '@/types/domain';

/**
 * Reads for urgent video consultations.
 *
 * This is the "talk to a doctor now" path, not emergency care. Nothing here
 * decides whether a situation is an emergency; the pages that use it put
 * "call 112" above everything, because software cannot make that call and
 * should not look as though it is trying to.
 */

/** Verified, video-capable doctors on call right now — nearest first. */
export async function getUrgentCareDoctors(
  origin?: { lat: number; lng: number },
  limit = 12,
): Promise<UrgentCareDoctor[]> {
  const supabase = await createClient();

  const { data, error } = await supabase.rpc('urgent_care_doctors', {
    p_latitude: origin?.lat ?? null,
    p_longitude: origin?.lng ?? null,
    p_limit: limit,
  });

  if (error) {
    console.error('getUrgentCareDoctors failed:', error.message);
    return [];
  }

  return (data ?? []).map((row) => ({
    doctorId: row.doctor_id,
    fullName: row.full_name,
    avatarUrl: row.avatar_url,
    specialtyName: row.specialty_name,
    qualifications: row.qualifications,
    experienceYears: row.experience_years,
    videoConsultationFee: Number(row.video_consultation_fee),
    city: row.city,
    ratingAverage: Number(row.rating_average),
    ratingCount: row.rating_count,
    availableUntil: row.available_until,
    distanceKm: row.distance_km,
  }));
}

/**
 * The signed-in doctor's own on-call deadline, or null.
 *
 * Read from `doctors` rather than from the session so the toggle always
 * shows the truth after the window has quietly expired.
 */
export async function getMyUrgentAvailability(doctorId: string): Promise<string | null> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('doctors')
    .select('urgent_available_until')
    .eq('id', doctorId)
    .maybeSingle();

  if (error || !data?.urgent_available_until) return null;

  // An elapsed deadline is not "on call" — report it the way the database
  // reads it, so the UI never shows a stale "you are available".
  return new Date(data.urgent_available_until) > new Date()
    ? data.urgent_available_until
    : null;
}
