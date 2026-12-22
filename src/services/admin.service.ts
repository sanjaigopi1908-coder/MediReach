import 'server-only';
import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import type { AdminDoctorRow, AdminPatientRow, AdminReviewRow, PlatformStatistics } from '@/types/domain';

/**
 * Administrator reads.
 *
 * Every query here runs as the signed-in administrator, NOT with the
 * service-role key. The admin RLS policies (`using (public.is_admin())`) are
 * what grant the wider visibility, which means an administrator's reads are
 * still bounded by the database rather than by this file remembering to
 * filter. Using the service-role client here would bypass RLS entirely and
 * make every bug in this layer a data breach.
 */

/*
 * cache() deduplicates within one render pass. The admin layout needs
 * pendingDoctors for the sidebar badge and the overview page needs the whole
 * set; without this that is a second call for figures already in hand.
 */
export const getPlatformStatistics = cache(async (): Promise<PlatformStatistics | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('platform_statistics');

  if (error || !data) {
    console.error('platform_statistics failed:', error?.message);
    return null;
  }

  const stats = data as Record<string, unknown>;
  const num = (key: string) => Number(stats[key] ?? 0);

  return {
    totalPatients: num('total_patients'),
    totalDoctors: num('total_doctors'),
    verifiedDoctors: num('verified_doctors'),
    pendingDoctors: num('pending_doctors'),
    totalHospitals: num('total_hospitals'),
    totalSpecialties: num('total_specialties'),
    totalAppointments: num('total_appointments'),
    appointmentsByStatus: (stats.appointments_by_status ?? {}) as Record<string, number>,
    appointmentsLast30Days: num('appointments_last_30_days'),
    totalReviews: num('total_reviews'),
    hiddenReviews: num('hidden_reviews'),
    suspendedAccounts: num('suspended_accounts'),
  };
});

/** Doctors awaiting or holding a verification decision. */
export async function getDoctorsForReview(
  status?: 'pending' | 'verified' | 'rejected',
): Promise<AdminDoctorRow[]> {
  const supabase = await createClient();

  let query = supabase
    .from('doctors')
    .select(
      `
      id, specialty_id, qualifications, experience_years, consultation_fee,
      verification_status, rejection_reason, verified_at,
      clinic_name, city, state, is_accepting_patients, created_at,
      profile:profiles!doctors_id_fkey (
        full_name, email, phone, avatar_url, account_status, created_at
      ),
      specialty:specialties ( name ),
      credentials:doctor_credentials ( id, document_type, storage_path, file_name, uploaded_at )
    `,
    )
    .order('created_at', { ascending: false });

  if (status) query = query.eq('verification_status', status);

  const { data, error } = await query;
  if (error || !data) {
    console.error('getDoctorsForReview failed:', error?.message);
    return [];
  }

  interface Row {
    id: string;
    qualifications: string | null;
    experience_years: number;
    consultation_fee: number;
    verification_status: 'pending' | 'verified' | 'rejected';
    rejection_reason: string | null;
    verified_at: string | null;
    clinic_name: string | null;
    city: string | null;
    state: string | null;
    is_accepting_patients: boolean;
    created_at: string;
    profile: {
      full_name: string;
      email: string;
      phone: string | null;
      avatar_url: string | null;
      account_status: 'active' | 'suspended' | 'deleted';
    } | null;
    specialty: { name: string } | null;
    credentials:
      | {
          id: string;
          document_type: string;
          storage_path: string;
          file_name: string;
          uploaded_at: string;
        }[]
      | null;
  }

  return (data as unknown as Row[]).map((row) => ({
    doctorId: row.id,
    fullName: row.profile?.full_name ?? 'Unknown',
    email: row.profile?.email ?? '',
    phone: row.profile?.phone ?? null,
    avatarUrl: row.profile?.avatar_url ?? null,
    accountStatus: row.profile?.account_status ?? 'active',
    specialtyName: row.specialty?.name ?? null,
    qualifications: row.qualifications,
    experienceYears: row.experience_years,
    consultationFee: Number(row.consultation_fee),
    verificationStatus: row.verification_status,
    rejectionReason: row.rejection_reason,
    verifiedAt: row.verified_at,
    clinicName: row.clinic_name,
    city: row.city,
    state: row.state,
    isAcceptingPatients: row.is_accepting_patients,
    createdAt: row.created_at,
    credentials: (row.credentials ?? []).map((c) => ({
      id: c.id,
      documentType: c.document_type,
      // The object key inside the private doctor-credentials bucket.
      storagePath: c.storage_path,
      fileName: c.file_name,
      uploadedAt: c.uploaded_at,
    })),
  }));
}

export async function getPatientsForAdmin(search?: string): Promise<AdminPatientRow[]> {
  const supabase = await createClient();

  /*
   * `!inner` and the role filter are both load-bearing.
   *
   * A `patients` row is created by handle_new_user() for every account that
   * does not declare itself a doctor — administrators included, since an
   * admin is made by promoting an ordinary account after the fact. The row it
   * left behind is harmless in itself, but listing this table unfiltered put
   * the administrator in "Registered patients", with a Suspend button beside
   * their own account.
   *
   * `profiles.role` is the authoritative column (see 0002), so filter on it
   * rather than trying to keep the patients table free of non-patients. That
   * also covers any other account whose role has changed since sign-up.
   * PostgREST only applies a filter to an embedded resource when the join is
   * inner, hence `!inner`.
   */
  const query = supabase
    .from('patients')
    .select(
      `
      id, date_of_birth, gender, blood_group, city, state, created_at,
      profile:profiles!patients_id_fkey!inner (
        full_name, email, phone, avatar_url, account_status, created_at, role
      )
    `,
    )
    .eq('profile.role', 'patient')
    .order('created_at', { ascending: false })
    .limit(100);

  const { data, error } = await query;
  if (error || !data) return [];

  interface Row {
    id: string;
    date_of_birth: string | null;
    gender: string | null;
    blood_group: string | null;
    city: string | null;
    state: string | null;
    created_at: string;
    profile: {
      full_name: string;
      email: string;
      phone: string | null;
      avatar_url: string | null;
      account_status: 'active' | 'suspended' | 'deleted';
      role: string;
    } | null;
  }

  const rows = (data as unknown as Row[]).map((row) => ({
    patientId: row.id,
    fullName: row.profile?.full_name ?? 'Unknown',
    email: row.profile?.email ?? '',
    phone: row.profile?.phone ?? null,
    avatarUrl: row.profile?.avatar_url ?? null,
    accountStatus: row.profile?.account_status ?? ('active' as const),
    city: row.city,
    state: row.state,
    createdAt: row.created_at,
  }));

  // Filtered here rather than in SQL because the searchable fields live on the
  // joined profile, which PostgREST cannot filter across in one request.
  if (!search) return rows;
  const needle = search.toLowerCase();
  return rows.filter(
    (r) =>
      r.fullName.toLowerCase().includes(needle) || r.email.toLowerCase().includes(needle),
  );
}

export async function getReviewsForModeration(
  hiddenOnly = false,
): Promise<AdminReviewRow[]> {
  const supabase = await createClient();

  let query = supabase
    .from('reviews')
    .select(
      `
      id, rating, comment, is_hidden, moderation_note, created_at,
      doctor:doctors!reviews_doctor_id_fkey (
        profile:profiles!doctors_id_fkey ( full_name )
      ),
      patient:patients!reviews_patient_id_fkey (
        profile:profiles!patients_id_fkey ( full_name )
      )
    `,
    )
    .order('created_at', { ascending: false })
    .limit(100);

  if (hiddenOnly) query = query.eq('is_hidden', true);

  const { data, error } = await query;
  if (error || !data) return [];

  interface Row {
    id: string;
    rating: number;
    comment: string | null;
    is_hidden: boolean;
    moderation_note: string | null;
    created_at: string;
    doctor: { profile: { full_name: string } | null } | null;
    patient: { profile: { full_name: string } | null } | null;
  }

  return (data as unknown as Row[]).map((row) => ({
    reviewId: row.id,
    rating: row.rating,
    comment: row.comment,
    isHidden: row.is_hidden,
    moderationNote: row.moderation_note,
    createdAt: row.created_at,
    doctorName: row.doctor?.profile?.full_name ?? 'Unknown doctor',
    patientName: row.patient?.profile?.full_name ?? 'Unknown patient',
  }));
}

/** Platform-wide appointment monitoring. */
export async function getAppointmentsForAdmin(limit = 100) {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('appointments')
    .select(
      `
      id, status, consultation_type, scheduled_start, scheduled_end,
      fee_amount, created_at,
      doctor:doctors!appointments_doctor_id_fkey (
        profile:profiles!doctors_id_fkey ( full_name )
      ),
      patient:patients!appointments_patient_id_fkey (
        profile:profiles!patients_id_fkey ( full_name )
      )
    `,
    )
    .order('scheduled_start', { ascending: false })
    .limit(limit);

  if (error || !data) return [];

  interface Row {
    id: string;
    status: string;
    consultation_type: string;
    scheduled_start: string;
    scheduled_end: string;
    fee_amount: number;
    created_at: string;
    doctor: { profile: { full_name: string } | null } | null;
    patient: { profile: { full_name: string } | null } | null;
  }

  return (data as unknown as Row[]).map((row) => ({
    id: row.id,
    status: row.status,
    consultationType: row.consultation_type,
    scheduledStart: row.scheduled_start,
    scheduledEnd: row.scheduled_end,
    feeAmount: Number(row.fee_amount),
    doctorName: row.doctor?.profile?.full_name ?? '—',
    patientName: row.patient?.profile?.full_name ?? '—',
  }));
}
