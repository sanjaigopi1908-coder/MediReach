/**
 * Domain model shared across the application and data layers.
 * These mirror the PostgreSQL tables defined in database/migrations.
 */
import type {
  AccountStatus,
  AppointmentStatus,
  ConsultationType,
  HospitalType,
  UserRole,
  VerificationStatus,
} from '@/config/constants';

/** A geographic point. Latitude -90..90, longitude -180..180. */
export interface Coordinates {
  latitude: number;
  longitude: number;
}

/** Resolved user location plus how we obtained it (affects the UI copy). */
export interface UserLocation extends Coordinates {
  label: string;
  source: 'gps' | 'manual';
  accuracyMeters?: number | null;
  resolvedAt: string;
}

/* -------------------------------------------------------------------------- */
/* Accounts                                                                   */
/* -------------------------------------------------------------------------- */

export interface Profile {
  id: string;
  role: UserRole;
  fullName: string;
  email: string;
  phone: string | null;
  avatarUrl: string | null;
  accountStatus: AccountStatus;
  emailVerified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Patient {
  id: string;
  dateOfBirth: string | null;
  gender: 'male' | 'female' | 'other' | 'prefer_not_to_say' | null;
  bloodGroup: string | null;
  addressLine: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  latitude: number | null;
  longitude: number | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  /** Explicit consent timestamp - required by the DPDP Act notice. */
  consentAcceptedAt: string | null;
}

export interface Specialty {
  id: string;
  slug: string;
  name: string;
  icon: string | null;
  description: string | null;
  isActive: boolean;
}

export interface Doctor {
  id: string;
  specialtyId: string | null;
  registrationNumber: string;
  registrationCouncil: string | null;
  qualifications: string;
  experienceYears: number;
  consultationFee: number;
  videoConsultationFee: number | null;
  offersVideo: boolean;
  bio: string | null;
  languages: string[];
  clinicName: string | null;
  clinicAddress: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  latitude: number | null;
  longitude: number | null;
  verificationStatus: VerificationStatus;
  verifiedAt: string | null;
  verifiedBy: string | null;
  rejectionReason: string | null;
  /** Denormalised aggregates maintained by database triggers. */
  ratingAverage: number;
  ratingCount: number;
  isAcceptingPatients: boolean;
  createdAt: string;
  updatedAt: string;
}

/** A doctor on call for an immediate video consultation. */
export interface UrgentCareDoctor {
  doctorId: string;
  fullName: string;
  avatarUrl: string | null;
  specialtyName: string | null;
  qualifications: string;
  experienceYears: number;
  videoConsultationFee: number;
  city: string | null;
  ratingAverage: number;
  ratingCount: number;
  /** When this doctor's on-call window closes. */
  availableUntil: string;
  distanceKm: number | null;
}

/** A doctor joined with their profile, specialty and (optionally) distance. */
export interface DoctorListing {
  doctorId: string;
  fullName: string;
  avatarUrl: string | null;
  specialtyName: string | null;
  specialtySlug: string | null;
  qualifications: string;
  experienceYears: number;
  consultationFee: number;
  videoConsultationFee: number | null;
  offersVideo: boolean;
  clinicName: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  ratingAverage: number;
  ratingCount: number;
  verificationStatus: VerificationStatus;
  isAcceptingPatients: boolean;
  /** Populated only when the search supplied an origin. */
  distanceKm?: number | null;
  /** Populated by availability lookups. */
  nextAvailableAt?: string | null;
}

export interface DoctorCredential {
  id: string;
  doctorId: string;
  documentType: 'degree' | 'registration_certificate' | 'identity_proof' | 'other';
  fileUrl: string;
  fileName: string;
  uploadedAt: string;
  reviewStatus: VerificationStatus;
  reviewNote: string | null;
}

/* -------------------------------------------------------------------------- */
/* Hospitals                                                                  */
/* -------------------------------------------------------------------------- */

export interface Hospital {
  id: string;
  name: string;
  type: HospitalType;
  addressLine: string;
  city: string;
  state: string;
  pincode: string | null;
  phone: string | null;
  website: string | null;
  latitude: number;
  longitude: number;
  /**
   * Whether this record's emergency department details were confirmed against
   * a verifiable source. Unverified records must not be presented as an
   * emergency facility.
   */
  hasEmergency: boolean;
  emergencyVerified: boolean;
  emergencyVerifiedSource: string | null;
  operatingHours: string | null;
  facilities: string[];
  ratingAverage: number | null;
  /**
   * Inpatient bed capacity, and the evidence for it. null means unknown,
   * which is the honest default -- never 0. The interface shows the number
   * only together with its source and the date it was read, for the same
   * reason an unverified emergency department never gets a badge.
   *
   * Optional, like distanceKm, because only the detail query projects them:
   * the search RPC and the admin list do not, and an absent column is not the
   * same claim as a known-empty one.
   */
  bedsTotal?: number | null;
  bedsSource?: string | null;
  bedsSourceUrl?: string | null;
  bedsQuote?: string | null;
  bedsCheckedAt?: string | null;
  /** True for seeded demonstration records. Surfaced in the UI. */
  isDemoRecord: boolean;
  /** False withdraws the record from public search; administrators only. */
  isActive: boolean;
  distanceKm?: number | null;
}

/* -------------------------------------------------------------------------- */
/* Availability & appointments                                                */
/* -------------------------------------------------------------------------- */

/** A doctor's recurring weekly working window. */
export interface DoctorAvailability {
  id: string;
  doctorId: string;
  /** 0 = Sunday ... 6 = Saturday. */
  weekday: number;
  startTime: string; // 'HH:MM'
  endTime: string; // 'HH:MM'
  slotDurationMinutes: number;
  breakStartTime: string | null;
  breakEndTime: string | null;
  consultationType: ConsultationType | 'both';
  isActive: boolean;
}

/** A specific date a doctor is unavailable (leave, blocked day). */
export interface AvailabilityException {
  id: string;
  doctorId: string;
  date: string; // 'YYYY-MM-DD'
  reason: string | null;
  isFullDay: boolean;
  startTime: string | null;
  endTime: string | null;
}

/** A concrete bookable slot produced by the slot-allocation algorithm. */
export interface TimeSlot {
  startsAt: string; // ISO timestamp
  endsAt: string; // ISO timestamp
  isAvailable: boolean;
  /** Why the slot cannot be booked, when isAvailable is false. */
  unavailableReason?: 'booked' | 'break' | 'past' | 'blocked' | 'leave';
}

export interface Appointment {
  id: string;
  patientId: string;
  doctorId: string;
  consultationType: ConsultationType;
  status: AppointmentStatus;
  scheduledStart: string;
  scheduledEnd: string;
  reasonForVisit: string | null;
  doctorNote: string | null;
  cancellationReason: string | null;
  rejectionReason: string | null;
  cancelledBy: string | null;
  feeAmount: number;
  paymentStatus: 'unpaid' | 'simulated_paid' | 'paid' | 'refunded' | 'failed';
  rescheduledFromId: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Appointment joined with the counterpart's display details. */
export interface AppointmentDetail extends Appointment {
  doctorName: string;
  doctorAvatarUrl: string | null;
  doctorSpecialty: string | null;
  doctorClinic: string | null;
  /** Clinic location, for routing a patient to an in-person appointment. */
  doctorClinicAddress: string | null;
  doctorLatitude: number | null;
  doctorLongitude: number | null;
  patientName: string;
  patientAvatarUrl: string | null;
  patientPhone: string | null;
  hasReview: boolean;
}

/* -------------------------------------------------------------------------- */
/* Reviews, messaging, notifications                                          */
/* -------------------------------------------------------------------------- */

export interface Review {
  id: string;
  appointmentId: string;
  patientId: string;
  doctorId: string;
  rating: number; // 1..5
  comment: string | null;
  isHidden: boolean;
  moderationNote: string | null;
  createdAt: string;
  patientName?: string;
  patientAvatarUrl?: string | null;
}

export interface Conversation {
  id: string;
  patientId: string;
  doctorId: string;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
  createdAt: string;
}

export interface ConversationSummary extends Conversation {
  counterpartName: string;
  counterpartAvatarUrl: string | null;
  counterpartRole: UserRole;
  /** Secondary line in the inbox: the doctor's specialty, or "Patient". */
  counterpartSubtitle: string;
  unreadCount: number;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export type NotificationType =
  | 'appointment_requested'
  | 'appointment_confirmed'
  | 'appointment_rejected'
  | 'appointment_cancelled'
  | 'appointment_rescheduled'
  | 'appointment_reminder'
  | 'consultation_starting'
  | 'availability_updated'
  | 'doctor_verified'
  | 'doctor_rejected'
  | 'new_message'
  | 'review_received'
  | 'certificate_requested'
  | 'certificate_issued'
  | 'certificate_rejected';

export interface AppNotification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  /** In-app deep link, e.g. /patient/appointments/<id>. */
  actionUrl: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface VideoConsultation {
  id: string;
  appointmentId: string;
  roomName: string;
  provider: 'demo' | 'daily' | 'agora';
  startedAt: string | null;
  endedAt: string | null;
  durationSeconds: number | null;
  patientJoinedAt: string | null;
  doctorJoinedAt: string | null;
}

/* -------------------------------------------------------------------------- */
/* Search                                                                     */
/* -------------------------------------------------------------------------- */

export interface DoctorSearchFilters {
  query?: string;
  specialtySlug?: string;
  origin?: Coordinates | null;
  radiusKm?: number;
  maxFee?: number;
  minRating?: number;
  videoOnly?: boolean;
  availableOnly?: boolean;
  sortBy?: 'distance' | 'rating' | 'fee_asc' | 'fee_desc' | 'experience';
  page?: number;
  pageSize?: number;
}

export interface HospitalSearchFilters {
  query?: string;
  origin?: Coordinates | null;
  radiusKm?: number;
  types?: HospitalType[];
  emergencyOnly?: boolean;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

/** Uniform result wrapper returned by service-layer mutations. */
/* -------------------------------------------------------------------------- */
/* Medical certificates                                                       */
/* -------------------------------------------------------------------------- */

export type CertificateKind =
  | 'sick_leave'
  | 'fitness_to_work'
  | 'fitness_to_travel'
  | 'medical_condition';

export type CertificateStatus = 'requested' | 'issued' | 'rejected' | 'withdrawn';

export interface MedicalCertificate {
  id: string;
  patientId: string;
  doctorId: string;
  appointmentId: string | null;
  kind: CertificateKind;
  /**
   * The patient's own account of what they need. Shown to the doctor deciding
   * the request and to the patient; never rendered on the certificate itself,
   * because a patient's description of their illness is not a clinical finding.
   */
  reason: string;
  /** ISO date (no time): the first day covered. */
  periodStart: string;
  /** ISO date (no time): the last day covered, inclusive. */
  periodEnd: string;
  status: CertificateStatus;
  /** The doctor's wording, and the only clinical text the document carries. */
  clinicalStatement: string | null;
  doctorNote: string | null;
  /** Null unless issued. Presence of a number IS the proof it was issued. */
  certificateNumber: string | null;
  issuedAt: string | null;
  decidedAt: string | null;
  createdAt: string;
}

/** A certificate with the names needed to render or print it. */
export interface MedicalCertificateDetail extends MedicalCertificate {
  patientName: string;
  patientDateOfBirth: string | null;
  doctorName: string;
  doctorQualifications: string | null;
  doctorRegistrationNumber: string;
  doctorSpecialty: string | null;
}

/**
 * What a third party holding a printout is told. No diagnosis: confirming a
 * document is genuine does not require disclosing why it was issued.
 */
export interface CertificateVerification {
  certificateNumber: string;
  kind: CertificateKind;
  patientName: string;
  doctorName: string;
  doctorRegistration: string;
  periodStart: string;
  periodEnd: string;
  issuedAt: string;
}

export type ServiceResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: string };

/* -------------------------------------------------------------------------- */
/* Administration                                                             */
/* -------------------------------------------------------------------------- */

export interface PlatformStatistics {
  totalPatients: number;
  totalDoctors: number;
  verifiedDoctors: number;
  pendingDoctors: number;
  totalHospitals: number;
  totalSpecialties: number;
  totalAppointments: number;
  /** Keyed by appointment status; a status with no rows is simply absent. */
  appointmentsByStatus: Record<string, number>;
  appointmentsLast30Days: number;
  totalReviews: number;
  hiddenReviews: number;
  suspendedAccounts: number;
}

/** A doctor as an administrator sees them during verification. */
export interface AdminDoctorRow {
  doctorId: string;
  fullName: string;
  email: string;
  phone: string | null;
  avatarUrl: string | null;
  accountStatus: AccountStatus;
  specialtyName: string | null;
  qualifications: string | null;
  experienceYears: number;
  consultationFee: number;
  verificationStatus: VerificationStatus;
  rejectionReason: string | null;
  verifiedAt: string | null;
  clinicName: string | null;
  city: string | null;
  state: string | null;
  isAcceptingPatients: boolean;
  createdAt: string;
  /**
   * The uploaded credential documents. Only their metadata travels: the files
   * live in a private Storage bucket and are fetched through a short-lived
   * signed URL when an administrator actually opens one.
   */
  credentials: {
    id: string;
    documentType: string;
    storagePath: string;
    fileName: string;
    uploadedAt: string;
  }[];
}

export interface AdminPatientRow {
  patientId: string;
  fullName: string;
  email: string;
  phone: string | null;
  avatarUrl: string | null;
  accountStatus: AccountStatus;
  city: string | null;
  state: string | null;
  createdAt: string;
}

export interface AdminReviewRow {
  reviewId: string;
  rating: number;
  comment: string | null;
  isHidden: boolean;
  moderationNote: string | null;
  createdAt: string;
  doctorName: string;
  patientName: string;
}
