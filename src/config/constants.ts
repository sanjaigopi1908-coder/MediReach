/**
 * Application-wide constants.
 * Single source of truth shared by UI, validation schemas and services,
 * so the database CHECK constraints and the frontend can never drift apart.
 */

export const APP_NAME = 'MediReach';
export const APP_TAGLINE = 'Healthcare, Just a Reach Away.';
export const APP_DESCRIPTION =
  'Find nearby doctors, specialists, clinics and hospitals, check real availability and book appointments or video consultations.';

/* -------------------------------------------------------------------------- */
/* Roles & account state                                                      */
/* -------------------------------------------------------------------------- */

export const USER_ROLES = ['patient', 'doctor', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ACCOUNT_STATUSES = ['active', 'suspended', 'deleted'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const VERIFICATION_STATUSES = ['pending', 'verified', 'rejected'] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

/** Where each role lands after signing in. */
export const ROLE_HOME: Record<UserRole, string> = {
  patient: '/patient/dashboard',
  doctor: '/doctor/dashboard',
  admin: '/admin/dashboard',
};

/* -------------------------------------------------------------------------- */
/* Appointments                                                               */
/* -------------------------------------------------------------------------- */

export const APPOINTMENT_STATUSES = [
  'pending',
  'confirmed',
  'completed',
  'cancelled',
  'rejected',
  'no_show',
] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const APPOINTMENT_STATUS_LABEL: Record<AppointmentStatus, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  completed: 'Completed',
  cancelled: 'Cancelled',
  rejected: 'Rejected',
  no_show: 'No-show',
};

/** Tailwind classes per status - imported by the StatusBadge component. */
export const APPOINTMENT_STATUS_STYLE: Record<AppointmentStatus, string> = {
  pending: 'bg-amber-50 text-amber-700 ring-amber-200',
  confirmed: 'bg-brand-50 text-brand-700 ring-brand-200',
  completed: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  cancelled: 'bg-slate-100 text-slate-600 ring-slate-200',
  rejected: 'bg-red-50 text-red-700 ring-red-200',
  no_show: 'bg-red-50 text-red-700 ring-red-200',
};

/** Statuses a patient or doctor may still act on. */
export const ACTIVE_APPOINTMENT_STATUSES: AppointmentStatus[] = ['pending', 'confirmed'];

export const CONSULTATION_TYPES = ['in_person', 'video'] as const;
export type ConsultationType = (typeof CONSULTATION_TYPES)[number];

export const CONSULTATION_TYPE_LABEL: Record<ConsultationType, string> = {
  in_person: 'In-person visit',
  video: 'Video consultation',
};

/** Minutes before the slot start that a patient may still cancel free of charge. */
export const CANCELLATION_WINDOW_MINUTES = 120;

/** How far ahead patients may book. */
export const MAX_BOOKING_DAYS_AHEAD = 60;

/* -------------------------------------------------------------------------- */
/* Medical specialties (seeded into the `specialties` table)                   */
/* -------------------------------------------------------------------------- */

export interface SpecialtySeed {
  slug: string;
  name: string;
  /** lucide-react icon name, resolved by the SpecialtyIcon component. */
  icon: string;
  description: string;
}

export const SPECIALTIES: SpecialtySeed[] = [
  { slug: 'general-physician', name: 'General Physician', icon: 'Stethoscope', description: 'Everyday illnesses, check-ups and referrals' },
  { slug: 'cardiologist', name: 'Cardiologist', icon: 'HeartPulse', description: 'Heart, blood pressure and circulation' },
  { slug: 'dermatologist', name: 'Dermatologist', icon: 'Sparkles', description: 'Skin, hair and nail conditions' },
  { slug: 'neurologist', name: 'Neurologist', icon: 'Brain', description: 'Brain, spine and nervous system' },
  { slug: 'dentist', name: 'Dentist', icon: 'Smile', description: 'Teeth, gums and oral health' },
  { slug: 'orthopedic-specialist', name: 'Orthopedic Specialist', icon: 'Bone', description: 'Bones, joints, muscles and injuries' },
  { slug: 'pediatrician', name: 'Pediatrician', icon: 'Baby', description: 'Infant, child and adolescent care' },
  { slug: 'gynecologist', name: 'Gynecologist', icon: 'Ribbon', description: "Women's health and pregnancy care" },
  { slug: 'ophthalmologist', name: 'Ophthalmologist', icon: 'Eye', description: 'Eyes, vision and eye surgery' },
  { slug: 'ent-specialist', name: 'ENT Specialist', icon: 'Ear', description: 'Ear, nose, throat and sinuses' },
  { slug: 'psychiatrist', name: 'Psychiatrist', icon: 'BrainCircuit', description: 'Mental health and wellbeing' },
];

/* -------------------------------------------------------------------------- */
/* Location & search                                                          */
/* -------------------------------------------------------------------------- */

/** Selectable search radii, in kilometres. */
export const SEARCH_RADII_KM = [2, 5, 10, 25, 50] as const;
export type SearchRadiusKm = (typeof SEARCH_RADII_KM)[number];

export const DEFAULT_RADIUS_KM: SearchRadiusKm = 10;

/**
 * The radius value meaning "no distance limit": rank by real distance but
 * exclude nobody. Spelled rather than encoded as 0 or a very large number, so
 * a hand-edited query string cannot land on it by accident.
 */
export const ANY_DISTANCE = 'any';
export type SearchRadius = SearchRadiusKm | typeof ANY_DISTANCE;

/**
 * How long an urgent video consultation is scheduled for. Mirrors
 * start_urgent_consultation() in migration 0017 — change both together.
 */
export const URGENT_CONSULTATION_MINUTES = 15;

/** On-call windows a doctor can choose, in minutes. Capped at 8 h in the database. */
export const URGENT_ON_CALL_OPTIONS = [30, 60, 120, 240] as const;

/** How many doctors to show when a bounded search found none nearby. */
export const NEAREST_FALLBACK_COUNT = 6;

export const SORT_OPTIONS = [
  { value: 'distance', label: 'Nearest first' },
  { value: 'rating', label: 'Highest rated' },
  { value: 'fee_asc', label: 'Lowest fee' },
  { value: 'fee_desc', label: 'Highest fee' },
  { value: 'experience', label: 'Most experienced' },
] as const;
export type SortOption = (typeof SORT_OPTIONS)[number]['value'];

/** Earth's mean radius in km - used by the Haversine implementation. */
export const EARTH_RADIUS_KM = 6371.0088;

/* -------------------------------------------------------------------------- */
/* Hospitals                                                                  */
/* -------------------------------------------------------------------------- */

export const HOSPITAL_TYPES = [
  'government',
  'private',
  'clinic',
  'multispecialty',
] as const;
export type HospitalType = (typeof HOSPITAL_TYPES)[number];

export const HOSPITAL_TYPE_LABEL: Record<HospitalType, string> = {
  government: 'Government hospital',
  private: 'Private hospital',
  clinic: 'Clinic',
  multispecialty: 'Multispecialty hospital',
};

/* -------------------------------------------------------------------------- */
/* Emergency (India)                                                          */
/* -------------------------------------------------------------------------- */

/** India's single integrated emergency number. */
export const EMERGENCY_NUMBER = '112';

/**
 * Shown wherever a ride-hailing option appears, without exception.
 *
 * Uber, Ola and Rapido send an ordinary taxi: no paramedic, no oxygen, no
 * defibrillator and no priority in traffic. Someone having a heart attack who
 * books a cab instead of calling ${EMERGENCY_NUMBER} loses the treatment that
 * begins the moment an ambulance arrives, and that delay is measured in lives.
 *
 * So the transport feature is for reaching booked care and for urgent
 * problems that are not life-threatening. It is never an alternative to the
 * emergency number, and no surface may render a ride option without carrying
 * this warning beside it.
 */
export const EMERGENCY_TRANSPORT_WARNING =
  `A taxi is not an ambulance. For chest pain, trouble breathing, stroke signs, severe bleeding or any life-threatening emergency, call ${EMERGENCY_NUMBER} instead — an ambulance brings treatment to you and does not wait in traffic.`;

/** Minutes allowed for parking, finding the department and checking in. */
export const ARRIVAL_BUFFER_MINUTES = 15;

/**
 * Symptom keywords that must trigger an immediate "call emergency services"
 * interstitial rather than any booking or consultation flow.
 * MediReach does not diagnose - this is a routing safeguard only.
 */
export const RED_FLAG_SYMPTOMS = [
  'chest pain',
  'difficulty breathing',
  'shortness of breath',
  'severe bleeding',
  'unconscious',
  'unresponsive',
  'stroke',
  'face drooping',
  'slurred speech',
  'seizure',
  'poisoning',
  'severe burn',
  'suicidal',
] as const;

/* -------------------------------------------------------------------------- */
/* Availability                                                               */
/* -------------------------------------------------------------------------- */

/** 0 = Sunday ... 6 = Saturday, matching JavaScript's Date#getDay(). */
export const WEEKDAYS = [
  { value: 0, short: 'Sun', label: 'Sunday' },
  { value: 1, short: 'Mon', label: 'Monday' },
  { value: 2, short: 'Tue', label: 'Tuesday' },
  { value: 3, short: 'Wed', label: 'Wednesday' },
  { value: 4, short: 'Thu', label: 'Thursday' },
  { value: 5, short: 'Fri', label: 'Friday' },
  { value: 6, short: 'Sat', label: 'Saturday' },
] as const;

export const SLOT_DURATIONS_MINUTES = [10, 15, 20, 30, 45, 60] as const;
export const DEFAULT_SLOT_DURATION = 15;

/* -------------------------------------------------------------------------- */
/* Pagination                                                                 */
/* -------------------------------------------------------------------------- */

export const PAGE_SIZE = 12;

/* -------------------------------------------------------------------------- */
/* Patient demographics                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Mirrors the `public.gender` enum exactly. Adding a value here without adding
 * it to the enum produces a runtime cast error, so the two move together.
 */
export const GENDERS = ['male', 'female', 'other', 'prefer_not_to_say'] as const;
export type Gender = (typeof GENDERS)[number];

export const GENDER_LABEL: Record<Gender, string> = {
  male: 'Male',
  female: 'Female',
  other: 'Other',
  prefer_not_to_say: 'Prefer not to say',
};

/**
 * Blood groups are stored as free text with a CHECK constraint rather than an
 * enum, because the set is stable and a text column keeps the seed data
 * readable. This list is what the UI offers.
 */
export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;
export type BloodGroup = (typeof BLOOD_GROUPS)[number];

/* -------------------------------------------------------------------------- */
/* Medical certificates                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Mirrors public.certificate_kind (migration 0025). The labels are what a
 * patient chooses from and what the issued document is headed with, so they
 * are written as a document title would be, not as a form field.
 */
export const CERTIFICATE_KINDS = [
  'sick_leave',
  'fitness_to_work',
  'fitness_to_travel',
  'medical_condition',
] as const;
export type CertificateKind = (typeof CERTIFICATE_KINDS)[number];

export const CERTIFICATE_KIND_LABELS: Record<CertificateKind, string> = {
  sick_leave: 'Sick leave',
  fitness_to_work: 'Fitness to work',
  fitness_to_travel: 'Fitness to travel',
  medical_condition: 'Medical condition',
};

/** The sentence under each option, so the patient picks the right one. */
export const CERTIFICATE_KIND_HINTS: Record<CertificateKind, string> = {
  sick_leave: 'You were unfit for work or school for a period that has passed or is ongoing.',
  fitness_to_work: 'You have recovered and need confirmation that you can resume your duties.',
  fitness_to_travel: 'An airline or visa office needs confirmation that you are fit to fly.',
  medical_condition: 'An employer or insurer needs a stated condition on record.',
};

/**
 * Mirrors certificates_period_sane in migration 0025. Kept in step by hand;
 * the database is the authority and will refuse anything longer.
 */
export const CERTIFICATE_MAX_PERIOD_DAYS = 92;

/**
 * How far back a certificate may be backdated in the request form. People
 * fall ill before they think about paperwork, so some backdating is normal
 * and refusing it altogether just pushes them to a worse channel. The
 * database does not enforce this — it is a sanity bound on the form.
 */
export const CERTIFICATE_MAX_BACKDATE_DAYS = 90;

export const CERTIFICATE_STATUS_LABEL: Record<
  'requested' | 'issued' | 'rejected' | 'withdrawn',
  string
> = {
  requested: 'Awaiting doctor',
  issued: 'Issued',
  rejected: 'Declined',
  withdrawn: 'Withdrawn',
};

/** Badge tones, matching the `Tone` union in components/ui/Badge. */
export const CERTIFICATE_STATUS_TONE: Record<
  'requested' | 'issued' | 'rejected' | 'withdrawn',
  'warning' | 'success' | 'danger' | 'neutral'
> = {
  requested: 'warning',
  issued: 'success',
  rejected: 'danger',
  withdrawn: 'neutral',
};
