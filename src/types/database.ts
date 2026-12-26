/**
 * Typed shape of the MediReach PostgreSQL schema.
 *
 * Hand-maintained to mirror database/migrations exactly. Once a Supabase
 * project exists, this file can be regenerated instead:
 *
 *   npx supabase gen types typescript --project-id <ref> > src/types/database.ts
 *
 * Keep the two in step — a drift here shows up as a confident but wrong
 * autocomplete, which is worse than no types at all.
 */

export type Json = string | number | boolean | null | { [k: string]: Json } | Json[];

/* -------------------------------------------------------------------------- */
/* Enums — mirror of 0001_extensions_and_enums.sql                            */
/* -------------------------------------------------------------------------- */

export type DbUserRole = 'patient' | 'doctor' | 'admin';
export type DbAccountStatus = 'active' | 'suspended' | 'deleted';
export type DbVerificationStatus = 'pending' | 'verified' | 'rejected';
export type DbAppointmentStatus =
  | 'pending'
  | 'confirmed'
  | 'completed'
  | 'cancelled'
  | 'rejected'
  | 'no_show';
export type DbConsultationType = 'in_person' | 'video';
export type DbAvailabilityType = 'in_person' | 'video' | 'both';
export type DbHospitalType = 'government' | 'private' | 'clinic' | 'multispecialty';
export type DbSlotStatus = 'open' | 'booked' | 'blocked';
export type DbPaymentStatus = 'unpaid' | 'simulated_paid' | 'paid' | 'refunded' | 'failed';
export type DbCredentialType = 'degree' | 'registration_certificate' | 'identity_proof' | 'other';
export type DbGender = 'male' | 'female' | 'other' | 'prefer_not_to_say';
export type DbVideoProvider = 'demo' | 'daily' | 'agora';
export type DbNotificationType =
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

export type DbCertificateKind =
  | 'sick_leave'
  | 'fitness_to_work'
  | 'fitness_to_travel'
  | 'medical_condition';

export type DbCertificateStatus = 'requested' | 'issued' | 'rejected' | 'withdrawn';

/* -------------------------------------------------------------------------- */
/* Row shapes                                                                 */
/* -------------------------------------------------------------------------- */

export type ProfileRow = {
  id: string;
  role: DbUserRole;
  full_name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  account_status: DbAccountStatus;
  email_verified: boolean;
  consent_accepted_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export type PatientRow = {
  id: string;
  date_of_birth: string | null;
  gender: DbGender | null;
  blood_group: string | null;
  address_line: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  latitude: number | null;
  longitude: number | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  created_at: string;
  updated_at: string;
}

export type EmergencyContactRow = {
  id: string;
  patient_id: string;
  name: string;
  relationship: string | null;
  phone: string;
  is_primary: boolean;
  created_at: string;
  updated_at: string;
}

export type NotificationRow = {
  id: string;
  user_id: string;
  type: DbNotificationType;
  title: string;
  body: string;
  action_url: string | null;
  read_at: string | null;
  created_at: string;
}

export type SpecialtyRow = {
  id: string;
  slug: string;
  name: string;
  icon: string | null;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type DoctorRow = {
  id: string;
  specialty_id: string | null;
  registration_number: string;
  registration_council: string | null;
  qualifications: string;
  experience_years: number;
  consultation_fee: number;
  video_consultation_fee: number | null;
  offers_video: boolean;
  bio: string | null;
  languages: string[];
  clinic_name: string | null;
  clinic_address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  latitude: number | null;
  longitude: number | null;
  verification_status: DbVerificationStatus;
  verified_at: string | null;
  verified_by: string | null;
  rejection_reason: string | null;
  rating_average: number;
  rating_count: number;
  is_accepting_patients: boolean;
  /** On call for an immediate video consultation until this moment; null when not. */
  urgent_available_until: string | null;
  created_at: string;
  updated_at: string;
}

export type DoctorCredentialRow = {
  id: string;
  doctor_id: string;
  document_type: DbCredentialType;
  storage_path: string;
  file_name: string;
  file_size_bytes: number | null;
  mime_type: string | null;
  review_status: DbVerificationStatus;
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  uploaded_at: string;
}

export type HospitalRow = {
  id: string;
  name: string;
  type: DbHospitalType;
  address_line: string;
  city: string;
  state: string;
  pincode: string | null;
  phone: string | null;
  website: string | null;
  latitude: number;
  longitude: number;
  has_emergency: boolean;
  emergency_verified: boolean;
  emergency_verified_source: string | null;
  emergency_verified_at: string | null;
  operating_hours: string | null;
  facilities: string[];
  rating_average: number | null;
  is_demo_record: boolean;
  /** False withdraws the hospital from public search; administrators only. */
  is_active: boolean;
  /**
   * Bed capacity and the evidence for it (migration 0021). The CHECK
   * constraint hospitals_beds_have_a_source refuses a beds_total without a
   * beds_source and beds_checked_at, so these five move together.
   */
  beds_total: number | null;
  beds_source: string | null;
  beds_source_url: string | null;
  beds_quote: string | null;
  beds_checked_at: string | null;
  created_at: string;
  updated_at: string;
}

export type DoctorHospitalRow = {
  doctor_id: string;
  hospital_id: string;
  role_title: string | null;
  is_primary: boolean;
  created_at: string;
}

export type DoctorAvailabilityRow = {
  id: string;
  doctor_id: string;
  weekday: number;
  start_time: string;
  end_time: string;
  slot_duration_minutes: number;
  break_start_time: string | null;
  break_end_time: string | null;
  consultation_type: DbAvailabilityType;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type AvailabilityExceptionRow = {
  id: string;
  doctor_id: string;
  exception_date: string;
  reason: string | null;
  is_full_day: boolean;
  start_time: string | null;
  end_time: string | null;
  created_at: string;
}

export type AvailabilitySlotRow = {
  id: string;
  doctor_id: string;
  starts_at: string;
  ends_at: string;
  consultation_type: DbAvailabilityType;
  status: DbSlotStatus;
  appointment_id: string | null;
  source_rule_id: string | null;
  created_at: string;
  updated_at: string;
}

export type AppointmentRow = {
  id: string;
  patient_id: string;
  doctor_id: string;
  slot_id: string | null;
  consultation_type: DbConsultationType;
  status: DbAppointmentStatus;
  scheduled_start: string;
  scheduled_end: string;
  reason_for_visit: string | null;
  doctor_note: string | null;
  cancellation_reason: string | null;
  rejection_reason: string | null;
  cancelled_by: string | null;
  fee_amount: number;
  payment_status: DbPaymentStatus;
  rescheduled_from_id: string | null;
  confirmed_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
}

export type ReviewRow = {
  id: string;
  appointment_id: string;
  patient_id: string;
  doctor_id: string;
  rating: number;
  comment: string | null;
  is_hidden: boolean;
  moderation_note: string | null;
  moderated_by: string | null;
  moderated_at: string | null;
  created_at: string;
  updated_at: string;
}

export type MedicalCertificateRow = {
  id: string;
  patient_id: string;
  doctor_id: string;
  appointment_id: string | null;
  kind: DbCertificateKind;
  /** The patient's own statement. Never printed as a clinical finding. */
  reason: string;
  period_start: string;
  period_end: string;
  status: DbCertificateStatus;
  /** What the certificate says, written by the doctor. Null until issued. */
  clinical_statement: string | null;
  doctor_note: string | null;
  /** Allocated by the database at issue; null in every other state. */
  certificate_number: string | null;
  issued_at: string | null;
  decided_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Return shape of verify_medical_certificate(): no diagnosis, by design. */
export type CertificateVerificationRow = {
  certificate_number: string;
  kind: DbCertificateKind;
  patient_name: string;
  doctor_name: string;
  doctor_registration: string;
  period_start: string;
  period_end: string;
  issued_at: string;
}

export type ConversationRow = {
  id: string;
  patient_id: string;
  doctor_id: string;
  last_message_at: string | null;
  last_message_preview: string | null;
  created_at: string;
  updated_at: string;
}

export type MessageRow = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  read_at: string | null;
  created_at: string;
}

export type VideoConsultationRow = {
  id: string;
  appointment_id: string;
  room_name: string;
  provider: DbVideoProvider;
  started_at: string | null;
  ended_at: string | null;
  duration_seconds: number | null;
  patient_joined_at: string | null;
  doctor_joined_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Return shape of urgent_care_doctors(). */
export type UrgentCareDoctorRow = {
  doctor_id: string;
  full_name: string;
  avatar_url: string | null;
  specialty_name: string | null;
  qualifications: string;
  experience_years: number;
  video_consultation_fee: number;
  city: string | null;
  rating_average: number;
  rating_count: number;
  available_until: string;
  distance_km: number | null;
};

/** Return shape of search_doctors_nearby(). */
export type DoctorSearchResultRow = {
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
  total_count: number;
}

/**
 * Return shape of care_types_nearby(): the care-type dropdown, counted
 * against what is in range. See migration 0023.
 */
export interface CareTypeRow {
  slug: string;
  label: string;
  facility_count: number;
}

/** Return shape of search_hospitals_nearby(). */
export type HospitalSearchResultRow = Omit<
  HospitalRow,
  'website' | 'emergency_verified_at' | 'created_at' | 'updated_at'
> & {
  distance_km: number | null;
};

/* -------------------------------------------------------------------------- */
/* Supabase Database generic                                                  */
/* -------------------------------------------------------------------------- */

/** Columns a client may supply on insert: derived rather than restated. */
type Insertable<T, Required extends keyof T = never> = Partial<T> & Pick<T, Required>;

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: ProfileRow;
        Insert: Insertable<ProfileRow, 'id' | 'full_name' | 'email'>;
        Update: Partial<ProfileRow>;
        Relationships: [];
      };
      patients: {
        Row: PatientRow;
        Insert: Insertable<PatientRow, 'id'>;
        Update: Partial<PatientRow>;
        Relationships: [];
      };
      emergency_contacts: {
        Row: EmergencyContactRow;
        Insert: Insertable<EmergencyContactRow, 'patient_id' | 'name' | 'phone'>;
        Update: Partial<EmergencyContactRow>;
        Relationships: [];
      };
      medical_certificates: {
        Row: MedicalCertificateRow;
        /*
         * No Update. Every transition runs through
         * decide_medical_certificate / withdraw_medical_certificate, and the
         * table has no UPDATE policy, so a typed .update() here would only
         * compile and then fail at runtime with 42501.
         */
        Insert: Insertable<
          MedicalCertificateRow,
          'patient_id' | 'doctor_id' | 'kind' | 'reason' | 'period_start' | 'period_end'
        >;
        Update: never;
        Relationships: [];
      };
      notifications: {
        Row: NotificationRow;
        Insert: Insertable<NotificationRow, 'user_id' | 'type' | 'title' | 'body'>;
        Update: Partial<NotificationRow>;
        Relationships: [];
      };
      specialties: {
        Row: SpecialtyRow;
        Insert: Insertable<SpecialtyRow, 'slug' | 'name'>;
        Update: Partial<SpecialtyRow>;
        Relationships: [];
      };
      doctors: {
        Row: DoctorRow;
        Insert: Insertable<DoctorRow, 'id' | 'registration_number' | 'qualifications'>;
        Update: Partial<DoctorRow>;
        Relationships: [];
      };
      doctor_credentials: {
        Row: DoctorCredentialRow;
        Insert: Insertable<
          DoctorCredentialRow,
          'doctor_id' | 'document_type' | 'storage_path' | 'file_name'
        >;
        Update: Partial<DoctorCredentialRow>;
        Relationships: [];
      };
      hospitals: {
        Row: HospitalRow;
        Insert: Insertable<
          HospitalRow,
          'name' | 'type' | 'address_line' | 'city' | 'state' | 'latitude' | 'longitude'
        >;
        Update: Partial<HospitalRow>;
        Relationships: [];
      };
      doctor_hospitals: {
        Row: DoctorHospitalRow;
        Insert: Insertable<DoctorHospitalRow, 'doctor_id' | 'hospital_id'>;
        Update: Partial<DoctorHospitalRow>;
        Relationships: [];
      };
      doctor_availability: {
        Row: DoctorAvailabilityRow;
        Insert: Insertable<
          DoctorAvailabilityRow,
          'doctor_id' | 'weekday' | 'start_time' | 'end_time'
        >;
        Update: Partial<DoctorAvailabilityRow>;
        Relationships: [];
      };
      availability_exceptions: {
        Row: AvailabilityExceptionRow;
        Insert: Insertable<AvailabilityExceptionRow, 'doctor_id' | 'exception_date'>;
        Update: Partial<AvailabilityExceptionRow>;
        Relationships: [];
      };
      availability_slots: {
        Row: AvailabilitySlotRow;
        Insert: Insertable<AvailabilitySlotRow, 'doctor_id' | 'starts_at' | 'ends_at'>;
        Update: Partial<AvailabilitySlotRow>;
        Relationships: [];
      };
      appointments: {
        Row: AppointmentRow;
        // NOTE: appointments has no RLS insert/update policy, so these
        // operations always fail from a client. Every mutation goes through
        // the RPCs below (book_appointment, cancel_appointment, ...). The
        // types stay permissive because supabase-js requires a valid table
        // shape; the database is what refuses the write.
        Insert: Insertable<AppointmentRow, 'patient_id' | 'doctor_id' | 'consultation_type' | 'scheduled_start' | 'scheduled_end'>;
        Update: Partial<AppointmentRow>;
        Relationships: [];
      };
      reviews: {
        Row: ReviewRow;
        Insert: Insertable<ReviewRow, 'appointment_id' | 'patient_id' | 'doctor_id' | 'rating'>;
        Update: Partial<ReviewRow>;
        Relationships: [];
      };
      conversations: {
        Row: ConversationRow;
        Insert: Insertable<ConversationRow, 'patient_id' | 'doctor_id'>;
        Update: Partial<ConversationRow>;
        Relationships: [];
      };
      messages: {
        Row: MessageRow;
        Insert: Insertable<MessageRow, 'conversation_id' | 'sender_id' | 'body'>;
        Update: Partial<MessageRow>;
        Relationships: [];
      };
      video_consultations: {
        Row: VideoConsultationRow;
        Insert: Insertable<VideoConsultationRow, 'appointment_id'>;
        Update: Partial<VideoConsultationRow>;
        Relationships: [];
      };
    };
    Views: {
      doctor_directory: {
        Row: {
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
          bio: string | null;
          languages: string[];
          clinic_name: string | null;
          clinic_address: string | null;
          city: string | null;
          state: string | null;
          latitude: number | null;
          longitude: number | null;
          rating_average: number;
          rating_count: number;
          is_accepting_patients: boolean;
          verification_status: DbVerificationStatus;
          is_verified: boolean;
        };
        Relationships: [];
      };
    };
    Functions: {
      search_doctors_nearby: {
        Args: {
          p_latitude?: number | null;
          p_longitude?: number | null;
          p_radius_km?: number | null;
          p_specialty_slug?: string | null;
          p_query?: string | null;
          p_max_fee?: number | null;
          p_min_rating?: number | null;
          p_video_only?: boolean;
          p_available_only?: boolean;
          p_sort_by?: string;
          p_limit?: number;
          p_offset?: number;
        };
        Returns: DoctorSearchResultRow[];
      };
      urgent_care_doctors: {
        Args: {
          p_latitude?: number | null;
          p_longitude?: number | null;
          p_limit?: number;
        };
        Returns: UrgentCareDoctorRow[];
      };
      set_urgent_availability: {
        Args: { p_minutes: number };
        /** The new deadline, or null when standing down. */
        Returns: string | null;
      };
      start_urgent_consultation: {
        Args: { p_doctor_id: string; p_reason?: string | null };
        Returns: AppointmentRow;
      };
      search_hospitals_nearby: {
        Args: {
          p_latitude?: number | null;
          p_longitude?: number | null;
          p_radius_km?: number | null;
          p_query?: string | null;
          p_types?: DbHospitalType[] | null;
          p_emergency_only?: boolean;
          p_limit?: number;
          /** Curated care-type slug; see care_type_patterns() (migration 0023). */
          p_care_type?: string | null;
          /** Order confirmed emergency departments above nearer facilities. */
          p_emergency_first?: boolean;
        };
        Returns: HospitalSearchResultRow[];
      };
      care_types_nearby: {
        Args: {
          p_latitude?: number | null;
          p_longitude?: number | null;
          p_radius_km?: number | null;
        };
        Returns: CareTypeRow[];
      };
      ensure_slots_for_date: {
        Args: { p_doctor_id: string; p_date: string };
        Returns: undefined;
      };
      ensure_slots_for_range: {
        Args: { p_doctor_id: string; p_from: string; p_to: string };
        Returns: undefined;
      };
      book_appointment: {
        Args: {
          p_doctor_id: string;
          p_starts_at: string;
          p_consultation_type: DbConsultationType;
          p_reason?: string | null;
        };
        Returns: AppointmentRow;
      };
      respond_to_appointment: {
        Args: { p_appointment_id: string; p_accept: boolean; p_reason?: string | null };
        Returns: AppointmentRow;
      };
      cancel_appointment: {
        Args: { p_appointment_id: string; p_reason?: string | null };
        Returns: AppointmentRow;
      };
      reschedule_appointment: {
        Args: { p_appointment_id: string; p_new_starts_at: string };
        Returns: AppointmentRow;
      };
      complete_appointment: {
        Args: { p_appointment_id: string; p_note?: string | null };
        Returns: AppointmentRow;
      };
      verify_doctor: {
        Args: { p_doctor_id: string; p_approve: boolean; p_reason?: string | null };
        Returns: DoctorRow;
      };
      set_account_status: {
        Args: { p_user_id: string; p_status: DbAccountStatus };
        Returns: ProfileRow;
      };
      moderate_review: {
        Args: { p_review_id: string; p_hide: boolean; p_note?: string | null };
        Returns: ReviewRow;
      };
      platform_statistics: {
        Args: Record<string, never>;
        Returns: Json;
      };
      delete_my_account: {
        Args: Record<string, never>;
        Returns: undefined;
      };
      ensure_conversation: {
        Args: { p_doctor_id: string };
        Returns: ConversationRow;
      };
      get_consultation_room: {
        Args: { p_appointment_id: string };
        Returns: VideoConsultationRow;
      };
      haversine_km: {
        Args: { lat1: number; lon1: number; lat2: number; lon2: number };
        Returns: number;
      };
      /**
       * Reads the caller's role from `profiles`, NOT from a JWT claim, so it
       * cannot be spoofed by a client that edits its own token.
       */
      is_admin: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      decide_medical_certificate: {
        Args: {
          p_certificate_id: string;
          p_issue: boolean;
          p_clinical_statement?: string | null;
          p_doctor_note?: string | null;
        };
        Returns: MedicalCertificateRow;
      };
      withdraw_medical_certificate: {
        Args: { p_certificate_id: string };
        Returns: MedicalCertificateRow;
      };
      verify_medical_certificate: {
        Args: { p_number: string };
        Returns: CertificateVerificationRow[];
      };
    };
    Enums: {
      user_role: DbUserRole;
      account_status: DbAccountStatus;
      verification_status: DbVerificationStatus;
      appointment_status: DbAppointmentStatus;
      consultation_type: DbConsultationType;
      availability_type: DbAvailabilityType;
      hospital_type: DbHospitalType;
      slot_status: DbSlotStatus;
      payment_status: DbPaymentStatus;
      credential_type: DbCredentialType;
      notification_type: DbNotificationType;
      certificate_kind: DbCertificateKind;
      certificate_status: DbCertificateStatus;
      gender: DbGender;
      video_provider: DbVideoProvider;
    };
    CompositeTypes: Record<string, never>;
  };
}
