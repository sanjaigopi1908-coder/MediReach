import 'server-only';
import { createClient } from '@/lib/supabase/server';
import { ANY_DISTANCE, DEFAULT_RADIUS_KM, PAGE_SIZE } from '@/config/constants';
import type { DoctorListing, Paginated, Review, Specialty } from '@/types/domain';
import type { DoctorSearchParams } from '@/lib/validation/schemas';

/**
 * Doctor data access.
 *
 * Search is delegated to the `search_doctors_nearby` RPC rather than assembled
 * here: the bounding-box prefilter must run inside PostgreSQL to use the
 * partial index on (latitude, longitude). Pulling candidate rows into Node and
 * filtering them would mean transferring the whole doctors table for every
 * search.
 *
 * The equivalent TypeScript implementation in src/lib/algorithms/nearby.ts is
 * not dead code — it is the unit-tested reference for the ranking rules, and
 * it is used for client-side re-sorting of a page of results.
 */

/** Map a snake_case search row onto the camelCase domain model. */
function toListing(row: {
  doctor_id: string;
  full_name: string;
  avatar_url: string | null;
  specialty_name: string | null;
  specialty_slug: string | null;
  qualifications: string;
  experience_years: number;
  consultation_fee: number;
  video_consultation_fee: number | null;
  offers_video: boolean;
  clinic_name: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  rating_average: number;
  rating_count: number;
  is_accepting_patients: boolean;
  distance_km: number | null;
}): DoctorListing {
  return {
    doctorId: row.doctor_id,
    fullName: row.full_name,
    avatarUrl: row.avatar_url,
    specialtyName: row.specialty_name,
    specialtySlug: row.specialty_slug,
    qualifications: row.qualifications,
    experienceYears: row.experience_years,
    consultationFee: Number(row.consultation_fee),
    videoConsultationFee:
      row.video_consultation_fee === null ? null : Number(row.video_consultation_fee),
    offersVideo: row.offers_video,
    clinicName: row.clinic_name,
    city: row.city,
    latitude: row.latitude,
    longitude: row.longitude,
    ratingAverage: Number(row.rating_average),
    ratingCount: row.rating_count,
    // Only verified doctors are returned by the RPC at all.
    verificationStatus: 'verified',
    isAcceptingPatients: row.is_accepting_patients,
    distanceKm: row.distance_km,
  };
}

export async function searchDoctors(
  params: DoctorSearchParams,
): Promise<Paginated<DoctorListing>> {
  const supabase = await createClient();

  const page = params.page ?? 1;
  const hasOrigin = params.lat !== undefined && params.lng !== undefined;

  /*
   * Three distinct cases, and conflating any two of them loses meaning:
   * no origin at all (no distances), an origin with a radius (bounded), and
   * an origin with ANY_DISTANCE (ranked by distance, nobody excluded). The
   * last sends a null radius, which the database reads as "no bound".
   */
  const radiusKm =
    !hasOrigin || params.radius === ANY_DISTANCE
      ? null
      : (params.radius ?? DEFAULT_RADIUS_KM);

  const { data, error } = await supabase.rpc('search_doctors_nearby', {
    p_latitude: hasOrigin ? params.lat! : null,
    p_longitude: hasOrigin ? params.lng! : null,
    p_radius_km: radiusKm,
    p_specialty_slug: params.specialty ?? null,
    p_query: params.q ?? null,
    p_max_fee: params.maxFee ?? null,
    p_min_rating: params.minRating ?? null,
    p_video_only: params.video ?? false,
    p_available_only: params.available ?? false,
    p_sort_by: params.sort ?? (hasOrigin ? 'distance' : 'rating'),
    p_limit: PAGE_SIZE,
    p_offset: (page - 1) * PAGE_SIZE,
  });

  if (error) {
    // Surfacing the raw Postgres message to a patient is unhelpful and leaks
    // schema detail; log it and return an empty, honest result.
    console.error('searchDoctors failed:', error.message);
    return { items: [], total: 0, page, pageSize: PAGE_SIZE, hasMore: false };
  }

  const rows = data ?? [];
  // total_count is a window function over the filtered set, identical on every
  // row, so the first row carries the true total.
  const total = rows.length > 0 ? Number(rows[0].total_count) : 0;

  return {
    items: rows.map(toListing),
    total,
    page,
    pageSize: PAGE_SIZE,
    hasMore: page * PAGE_SIZE < total,
  };
}

/** Full public profile of one doctor, or null when not found/unverified. */
export async function getDoctorProfile(doctorId: string) {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('doctor_directory')
    .select('*')
    .eq('doctor_id', doctorId)
    .maybeSingle();

  if (error || !data) return null;
  return data;
}

/** Visible reviews for a doctor, newest first. Hidden ones are excluded by RLS. */
export async function getDoctorReviews(doctorId: string, limit = 20): Promise<Review[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('reviews')
    .select('id, appointment_id, patient_id, doctor_id, rating, comment, is_hidden, moderation_note, created_at')
    .eq('doctor_id', doctorId)
    .eq('is_hidden', false)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error || !data) return [];

  return data.map((r) => ({
    id: r.id,
    appointmentId: r.appointment_id,
    patientId: r.patient_id,
    doctorId: r.doctor_id,
    rating: r.rating,
    comment: r.comment,
    isHidden: r.is_hidden,
    moderationNote: r.moderation_note,
    createdAt: r.created_at,
  }));
}

export async function listSpecialties(): Promise<Specialty[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('specialties')
    .select('id, slug, name, icon, description, is_active')
    .eq('is_active', true)
    .order('name');

  if (error || !data) return [];

  return data.map((s) => ({
    id: s.id,
    slug: s.slug,
    name: s.name,
    icon: s.icon,
    description: s.description,
    isActive: s.is_active,
  }));
}

/** Count of verified doctors per specialty, for the specialties page. */
export async function getSpecialtyCounts(): Promise<Record<string, number>> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('doctor_directory')
    .select('specialty_slug');

  if (error || !data) return {};

  const counts: Record<string, number> = {};
  for (const row of data) {
    if (row.specialty_slug) counts[row.specialty_slug] = (counts[row.specialty_slug] ?? 0) + 1;
  }
  return counts;
}
