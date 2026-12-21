import 'server-only';
import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import type { AppointmentDetail } from '@/types/domain';
import type { AppointmentStatus } from '@/config/constants';

/**
 * Appointment reads.
 *
 * Writes live in appointment.actions.ts and always go through a database RPC;
 * `appointments` has no RLS insert or update policy, so there is no other way
 * in. Reads here rely on the select policy: a patient sees only their own
 * appointments, a doctor only theirs.
 */

/** The join used everywhere an appointment is displayed with its counterpart. */
const DETAIL_SELECT = `
  id, patient_id, doctor_id, slot_id, consultation_type, status,
  scheduled_start, scheduled_end, reason_for_visit, doctor_note,
  cancellation_reason, rejection_reason, cancelled_by,
  fee_amount, payment_status, rescheduled_from_id,
  confirmed_at, completed_at, cancelled_at, created_at, updated_at,
  doctor:doctors!appointments_doctor_id_fkey (
    clinic_name, clinic_address, latitude, longitude,
    profile:profiles!doctors_id_fkey ( full_name, avatar_url ),
    specialty:specialties ( name )
  ),
  patient:patients!appointments_patient_id_fkey (
    profile:profiles!patients_id_fkey ( full_name, avatar_url, phone )
  ),
  review:reviews ( id )
`;

/* The shape Supabase returns for the embedded relations above. */
interface JoinedRow {
  id: string;
  patient_id: string;
  doctor_id: string;
  slot_id: string | null;
  consultation_type: 'in_person' | 'video';
  status: AppointmentStatus;
  scheduled_start: string;
  scheduled_end: string;
  reason_for_visit: string | null;
  doctor_note: string | null;
  cancellation_reason: string | null;
  rejection_reason: string | null;
  cancelled_by: string | null;
  fee_amount: number;
  payment_status: 'unpaid' | 'simulated_paid' | 'paid' | 'refunded' | 'failed';
  rescheduled_from_id: string | null;
  confirmed_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
  doctor: {
    clinic_name: string | null;
    clinic_address: string | null;
    latitude: number | null;
    longitude: number | null;
    profile: { full_name: string; avatar_url: string | null } | null;
    specialty: { name: string } | null;
  } | null;
  patient: {
    profile: { full_name: string; avatar_url: string | null; phone: string | null } | null;
  } | null;
  review: { id: string }[] | null;
}

function toDetail(row: JoinedRow): AppointmentDetail {
  return {
    id: row.id,
    patientId: row.patient_id,
    doctorId: row.doctor_id,
    consultationType: row.consultation_type,
    status: row.status,
    scheduledStart: row.scheduled_start,
    scheduledEnd: row.scheduled_end,
    reasonForVisit: row.reason_for_visit,
    doctorNote: row.doctor_note,
    cancellationReason: row.cancellation_reason,
    rejectionReason: row.rejection_reason,
    cancelledBy: row.cancelled_by,
    feeAmount: Number(row.fee_amount),
    paymentStatus: row.payment_status,
    rescheduledFromId: row.rescheduled_from_id,
    completedAt: row.completed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,

    doctorName: row.doctor?.profile?.full_name ?? 'Doctor',
    doctorAvatarUrl: row.doctor?.profile?.avatar_url ?? null,
    doctorSpecialty: row.doctor?.specialty?.name ?? null,
    doctorClinic: row.doctor?.clinic_name ?? null,
    doctorClinicAddress: row.doctor?.clinic_address ?? null,
    doctorLatitude: row.doctor?.latitude ?? null,
    doctorLongitude: row.doctor?.longitude ?? null,
    patientName: row.patient?.profile?.full_name ?? 'Patient',
    patientAvatarUrl: row.patient?.profile?.avatar_url ?? null,
    patientPhone: row.patient?.profile?.phone ?? null,
    hasReview: (row.review?.length ?? 0) > 0,
  };
}

export interface AppointmentFilter {
  /** 'upcoming' = pending/confirmed in the future; 'past' = everything else. */
  scope?: 'upcoming' | 'past' | 'all';
  statuses?: AppointmentStatus[];
  limit?: number;
}

async function queryAppointments(
  column: 'patient_id' | 'doctor_id',
  userId: string,
  filter: AppointmentFilter = {},
): Promise<AppointmentDetail[]> {
  const supabase = await createClient();
  const nowIso = new Date().toISOString();

  let query = supabase.from('appointments').select(DETAIL_SELECT).eq(column, userId);

  if (filter.statuses && filter.statuses.length > 0) {
    query = query.in('status', filter.statuses);
  }

  if (filter.scope === 'upcoming') {
    query = query
      .in('status', ['pending', 'confirmed'])
      .gte('scheduled_end', nowIso)
      .order('scheduled_start', { ascending: true });
  } else if (filter.scope === 'past') {
    // Anything finished, declined, or simply in the past.
    query = query
      .or(`scheduled_end.lt.${nowIso},status.in.(completed,cancelled,rejected,no_show)`)
      .order('scheduled_start', { ascending: false });
  } else {
    query = query.order('scheduled_start', { ascending: false });
  }

  if (filter.limit) query = query.limit(filter.limit);

  const { data, error } = await query;

  if (error) {
    console.error('queryAppointments failed:', error.message);
    return [];
  }

  return (data as unknown as JoinedRow[]).map(toDetail);
}

export const getPatientAppointments = (patientId: string, filter?: AppointmentFilter) =>
  queryAppointments('patient_id', patientId, filter);

export const getDoctorAppointments = (doctorId: string, filter?: AppointmentFilter) =>
  queryAppointments('doctor_id', doctorId, filter);

export async function getAppointment(id: string): Promise<AppointmentDetail | null> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('appointments')
    .select(DETAIL_SELECT)
    .eq('id', id)
    .maybeSingle();

  // RLS makes a non-participant's read return no rows, which lands here as
  // null — the same answer as a genuinely missing appointment. That is
  // intentional: it does not confirm the id exists.
  if (error || !data) return null;
  return toDetail(data as unknown as JoinedRow);
}

/*
 * Counts for the doctor's dashboard tiles.
 *
 * cache() deduplicates within one render pass. The doctor layout needs
 * pendingRequests for the sidebar badge and the dashboard below it needs the
 * whole set; without this that is a second round of queries for figures
 * already in hand.
 */
export const getDoctorDashboardStats = cache(async (doctorId: string) => {
  const supabase = await createClient();
  const now = new Date();
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(startOfDay);
  endOfDay.setDate(endOfDay.getDate() + 1);

  const [total, today, pending, completed, patients] = await Promise.all([
    supabase.from('appointments').select('id', { count: 'exact', head: true }).eq('doctor_id', doctorId),
    supabase
      .from('appointments')
      .select('id', { count: 'exact', head: true })
      .eq('doctor_id', doctorId)
      .in('status', ['pending', 'confirmed'])
      .gte('scheduled_start', startOfDay.toISOString())
      .lt('scheduled_start', endOfDay.toISOString()),
    supabase
      .from('appointments')
      .select('id', { count: 'exact', head: true })
      .eq('doctor_id', doctorId)
      .eq('status', 'pending'),
    supabase
      .from('appointments')
      .select('id', { count: 'exact', head: true })
      .eq('doctor_id', doctorId)
      .eq('status', 'completed'),
    supabase.from('appointments').select('patient_id').eq('doctor_id', doctorId),
  ]);

  return {
    totalAppointments: total.count ?? 0,
    todayAppointments: today.count ?? 0,
    pendingRequests: pending.count ?? 0,
    completedConsultations: completed.count ?? 0,
    // Distinct patients, counted in application code: Supabase has no
    // count(distinct) over PostgREST.
    totalPatients: new Set((patients.data ?? []).map((r) => r.patient_id)).size,
  };
});

/** Counts for the patient's dashboard tiles. */
export const getPatientDashboardStats = cache(async (patientId: string) => {
  const supabase = await createClient();
  const nowIso = new Date().toISOString();

  const [upcoming, completed, total] = await Promise.all([
    supabase
      .from('appointments')
      .select('id', { count: 'exact', head: true })
      .eq('patient_id', patientId)
      .in('status', ['pending', 'confirmed'])
      .gte('scheduled_end', nowIso),
    supabase
      .from('appointments')
      .select('id', { count: 'exact', head: true })
      .eq('patient_id', patientId)
      .eq('status', 'completed'),
    supabase
      .from('appointments')
      .select('id', { count: 'exact', head: true })
      .eq('patient_id', patientId),
  ]);

  return {
    upcomingAppointments: upcoming.count ?? 0,
    completedAppointments: completed.count ?? 0,
    totalAppointments: total.count ?? 0,
  };
});

/** Unread notification count for the dashboard bell. */
export const getUnreadNotificationCount = cache(async (userId: string): Promise<number> => {
  const supabase = await createClient();
  const { count } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .is('read_at', null);
  return count ?? 0;
});
