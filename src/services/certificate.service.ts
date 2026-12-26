import 'server-only';
import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import type {
  CertificateVerification,
  MedicalCertificate,
  MedicalCertificateDetail,
} from '@/types/domain';
import type { CertificateKind, CertificateStatus } from '@/types/domain';

/**
 * Medical certificate reads.
 *
 * Writes live in certificate.actions.ts and go through RPCs, because the table
 * has no UPDATE policy at all: once a certificate is issued, its text is
 * evidence, and evidence a client can edit is not evidence. Reads here rely on
 * certificates_read_own — a patient sees their own, a doctor sees the ones
 * addressed to them.
 *
 * The embedded `profiles` joins work because a certificate can only exist
 * where a completed appointment exists, which is exactly what
 * profiles_select_counterpart permits.
 */

/** Everything needed to show a certificate in a list. */
const LIST_SELECT = `
  id, patient_id, doctor_id, appointment_id, kind, reason,
  period_start, period_end, status, clinical_statement, doctor_note,
  certificate_number, issued_at, decided_at, created_at
`;

/** Plus the names and registration number the printed document carries. */
const DETAIL_SELECT = `
  ${LIST_SELECT},
  patient:profiles!medical_certificates_patient_id_fkey ( full_name ),
  doctor:doctors!medical_certificates_doctor_id_fkey (
    registration_number, qualifications,
    profile:profiles!doctors_id_fkey ( full_name ),
    specialty:specialties ( name )
  )
`;

interface CertificateRow {
  id: string;
  patient_id: string;
  doctor_id: string;
  appointment_id: string | null;
  kind: CertificateKind;
  reason: string;
  period_start: string;
  period_end: string;
  status: CertificateStatus;
  clinical_statement: string | null;
  doctor_note: string | null;
  certificate_number: string | null;
  issued_at: string | null;
  decided_at: string | null;
  created_at: string;
}

interface JoinedRow extends CertificateRow {
  patient: { full_name: string } | null;
  doctor: {
    registration_number: string;
    qualifications: string | null;
    profile: { full_name: string } | null;
    specialty: { name: string } | null;
  } | null;
}

function toCertificate(row: CertificateRow): MedicalCertificate {
  return {
    id: row.id,
    patientId: row.patient_id,
    doctorId: row.doctor_id,
    appointmentId: row.appointment_id,
    kind: row.kind,
    reason: row.reason,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    status: row.status,
    clinicalStatement: row.clinical_statement,
    doctorNote: row.doctor_note,
    certificateNumber: row.certificate_number,
    issuedAt: row.issued_at,
    decidedAt: row.decided_at,
    createdAt: row.created_at,
  };
}

function toDetail(row: JoinedRow): MedicalCertificateDetail {
  return {
    ...toCertificate(row),
    patientName: row.patient?.full_name ?? 'Unknown patient',
    // Not selected: a date of birth is not needed to identify someone to an
    // employer who already knows them, and putting it on a document that gets
    // photocopied and emailed is a liability, not a feature.
    patientDateOfBirth: null,
    doctorName: row.doctor?.profile?.full_name ?? 'Unknown doctor',
    doctorQualifications: row.doctor?.qualifications ?? null,
    doctorRegistrationNumber: row.doctor?.registration_number ?? '',
    doctorSpecialty: row.doctor?.specialty?.name ?? null,
  };
}

/* -------------------------------------------------------------------------- */
/* Patient                                                                    */
/* -------------------------------------------------------------------------- */

/** A patient's certificates and open requests, newest first. */
export async function getMyCertificates(patientId: string): Promise<MedicalCertificate[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('medical_certificates')
    .select(LIST_SELECT)
    .eq('patient_id', patientId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error || !data) {
    if (error) console.error('getMyCertificates failed:', error.message);
    return [];
  }

  return (data as unknown as CertificateRow[]).map(toCertificate);
}

/**
 * The doctors this patient may ask, which is exactly the doctors they have
 * completed a consultation with.
 *
 * This list is not a convenience: certificates_request_own refuses an INSERT
 * naming anyone else, so an empty list here and a refused request are the same
 * rule seen from two sides. Offering a doctor the patient has never seen would
 * produce a form that fails on submit with a database error.
 */
export async function getCertificateEligibleDoctors(
  patientId: string,
): Promise<{ doctorId: string; fullName: string; specialtyName: string | null; lastSeen: string }[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('appointments')
    .select(
      `doctor_id, scheduled_start,
       doctor:doctors!appointments_doctor_id_fkey (
         profile:profiles!doctors_id_fkey ( full_name ),
         specialty:specialties ( name )
       )`,
    )
    .eq('patient_id', patientId)
    .eq('status', 'completed')
    .order('scheduled_start', { ascending: false })
    .limit(200);

  if (error || !data) {
    if (error) console.error('getCertificateEligibleDoctors failed:', error.message);
    return [];
  }

  type Row = {
    doctor_id: string;
    scheduled_start: string;
    doctor: {
      profile: { full_name: string } | null;
      specialty: { name: string } | null;
    } | null;
  };

  // One entry per doctor, keeping the most recent consultation. The query is
  // already ordered newest-first, so the first sighting of a doctor wins.
  const seen = new Map<string, { doctorId: string; fullName: string; specialtyName: string | null; lastSeen: string }>();

  for (const row of data as unknown as Row[]) {
    if (seen.has(row.doctor_id)) continue;
    seen.set(row.doctor_id, {
      doctorId: row.doctor_id,
      fullName: row.doctor?.profile?.full_name ?? 'Your doctor',
      specialtyName: row.doctor?.specialty?.name ?? null,
      lastSeen: row.scheduled_start,
    });
  }

  return [...seen.values()];
}

/* -------------------------------------------------------------------------- */
/* Doctor                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * The doctor's queue. Open requests come oldest-first, because somebody is
 * waiting on each of them and the oldest has waited longest; everything else
 * is history and reads newest-first.
 */
export async function getDoctorCertificates(
  doctorId: string,
  options: { pendingOnly?: boolean } = {},
): Promise<MedicalCertificateDetail[]> {
  const supabase = await createClient();

  let query = supabase
    .from('medical_certificates')
    .select(DETAIL_SELECT)
    .eq('doctor_id', doctorId);

  query = options.pendingOnly
    ? query.eq('status', 'requested').order('created_at', { ascending: true })
    : query.order('created_at', { ascending: false });

  const { data, error } = await query.limit(100);

  if (error || !data) {
    if (error) console.error('getDoctorCertificates failed:', error.message);
    return [];
  }

  return (data as unknown as JoinedRow[]).map(toDetail);
}

/** How many requests are waiting on this doctor — for the navigation badge. */
export async function countPendingCertificates(doctorId: string): Promise<number> {
  const supabase = await createClient();

  const { count, error } = await supabase
    .from('medical_certificates')
    .select('id', { count: 'exact', head: true })
    .eq('doctor_id', doctorId)
    .eq('status', 'requested');

  if (error) return 0;
  return count ?? 0;
}

/* -------------------------------------------------------------------------- */
/* One certificate                                                            */
/* -------------------------------------------------------------------------- */

/**
 * A single certificate, for the page that prints it.
 *
 * `cache` because the print view reads it both for the document body and for
 * generateMetadata, and one render should not be two round trips.
 *
 * No authorisation argument: certificates_read_own is the authorisation, and
 * duplicating it here as an `.eq('patient_id', …)` would be a second rule that
 * can disagree with the first.
 */
export const getCertificate = cache(
  async (certificateId: string): Promise<MedicalCertificateDetail | null> => {
    const supabase = await createClient();

    const { data, error } = await supabase
      .from('medical_certificates')
      .select(DETAIL_SELECT)
      .eq('id', certificateId)
      .maybeSingle();

    if (error || !data) return null;
    return toDetail(data as unknown as JoinedRow);
  },
);

/* -------------------------------------------------------------------------- */
/* Public verification                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Confirm a certificate number is genuine. Callable by a signed-out visitor,
 * because the person checking is an employer or a school office holding a
 * printout, and a login wall means they simply do not check.
 *
 * Returns no clinical text. Whether the document is real and whom it covers is
 * all a third party is entitled to; why it was issued is between the patient
 * and their doctor.
 */
export async function verifyCertificate(
  certificateNumber: string,
): Promise<CertificateVerification | null> {
  const supabase = await createClient();

  const { data, error } = await supabase.rpc('verify_medical_certificate', {
    p_number: certificateNumber,
  });

  if (error) {
    console.error('verifyCertificate failed:', error.message);
    return null;
  }

  const row = Array.isArray(data) ? data[0] : null;
  if (!row) return null;

  return {
    certificateNumber: row.certificate_number,
    kind: row.kind,
    patientName: row.patient_name,
    doctorName: row.doctor_name,
    doctorRegistration: row.doctor_registration,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    issuedAt: row.issued_at,
  };
}
