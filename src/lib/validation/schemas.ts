/**
 * Zod schemas — the single definition of what counts as valid input.
 *
 * Each schema is used in THREE places:
 *   1. React Hook Form, for instant client-side feedback;
 *   2. the Server Action, which re-validates because client validation is a
 *      convenience and not a control;
 *   3. implicitly by the database CHECK constraints, which are the last word.
 *
 * Error messages are written for patients, not developers: "Enter a 10-digit
 * mobile number" rather than "String must match /^[6-9]\d{9}$/".
 */
import { z } from 'zod';
import {
  CONSULTATION_TYPES,
  HOSPITAL_TYPES,
  ANY_DISTANCE,
  SEARCH_RADII_KM,
  SLOT_DURATIONS_MINUTES,
  CERTIFICATE_KINDS,
  CERTIFICATE_MAX_PERIOD_DAYS,
} from '@/config/constants';

/* -------------------------------------------------------------------------- */
/* Primitives                                                                 */
/* -------------------------------------------------------------------------- */

export const emailSchema = z
  .string()
  .trim()
  .min(1, 'Enter your email address')
  .email('That does not look like a valid email address')
  .max(254)
  .toLowerCase();

/**
 * Indian mobile number: ten digits starting 6–9, with optional +91 and common
 * separators, normalised to E.164 (+91XXXXXXXXXX).
 */
export const phoneSchema = z
  .string()
  .trim()
  .min(1, 'Enter your mobile number')
  .transform((v) => v.replace(/[\s()-]/g, ''))
  .refine((v) => /^(\+?91)?[6-9]\d{9}$/.test(v), 'Enter a valid 10-digit Indian mobile number')
  .transform((v) => (v.startsWith('+91') ? v : `+91${v.replace(/^91/, '')}`));

/**
 * Password rules kept deliberately modest: length is what actually matters.
 * Demanding punctuation mostly produces "Password1!" and a sticky note.
 */
export const passwordSchema = z
  .string()
  .min(8, 'Use at least 8 characters')
  .max(72, 'Passwords cannot be longer than 72 characters')
  .refine((v) => /[a-zA-Z]/.test(v), 'Include at least one letter')
  .refine((v) => /\d/.test(v), 'Include at least one number');

export const fullNameSchema = z
  .string()
  .trim()
  .min(2, 'Enter your full name')
  .max(120, 'That name is too long')
  .refine((v) => /\p{L}/u.test(v), 'Enter your name using letters');

export const pincodeSchema = z
  .string()
  .trim()
  .regex(/^[1-9][0-9]{5}$/, 'Enter a valid 6-digit PIN code');

export const latitudeSchema = z.number().min(-90).max(90);
export const longitudeSchema = z.number().min(-180).max(180);

/* -------------------------------------------------------------------------- */
/* Authentication                                                             */
/* -------------------------------------------------------------------------- */

export const loginSchema = z.object({
  email: emailSchema,
  // No strength rules on sign-in: an existing password must be accepted as-is.
  password: z.string().min(1, 'Enter your password'),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const patientRegistrationSchema = z
  .object({
    fullName: fullNameSchema,
    email: emailSchema,
    phone: phoneSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
    acceptTerms: z.literal(true, {
      message: 'You must accept the terms and privacy policy to create an account',
    }),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Both passwords must match',
    path: ['confirmPassword'],
  });
export type PatientRegistrationInput = z.infer<typeof patientRegistrationSchema>;

export const doctorRegistrationSchema = z
  .object({
    fullName: fullNameSchema,
    email: emailSchema,
    phone: phoneSchema,
    password: passwordSchema,
    confirmPassword: z.string(),

    specialtySlug: z.string().min(1, 'Choose your specialty'),
    registrationNumber: z.string().trim().min(3, 'Enter your medical registration number').max(50),
    registrationCouncil: z.string().trim().max(120).optional().or(z.literal('')),
    qualifications: z.string().trim().min(2, 'Enter your qualifications, e.g. MBBS, MD').max(200),
    experienceYears: z.coerce
      .number({ message: 'Enter your years of experience' })
      .int('Enter a whole number of years')
      .min(0, 'Experience cannot be negative')
      .max(70, 'Please check the number of years'),

    consultationFee: z.coerce
      .number({ message: 'Enter your consultation fee' })
      .min(0, 'A fee cannot be negative')
      .max(100000, 'Please check the fee'),
    offersVideo: z.boolean().default(false),
    videoConsultationFee: z.coerce.number().min(0).max(100000).optional(),

    clinicName: z.string().trim().max(160).optional().or(z.literal('')),
    clinicAddress: z.string().trim().max(400).optional().or(z.literal('')),
    city: z.string().trim().min(1, 'Enter your city').max(80),
    state: z.string().trim().min(1, 'Enter your state').max(80),
    pincode: pincodeSchema.optional().or(z.literal('')),
    languages: z.array(z.string().trim().min(1)).max(10).default([]),

    acceptTerms: z.literal(true, {
      message: 'You must accept the terms and privacy policy to register',
    }),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Both passwords must match',
    path: ['confirmPassword'],
  })
  // Mirrors the doctors_video_fee_present CHECK constraint.
  .refine((d) => !d.offersVideo || d.videoConsultationFee !== undefined, {
    message: 'Set a fee for video consultations, or turn them off',
    path: ['videoConsultationFee'],
  });
export type DoctorRegistrationInput = z.infer<typeof doctorRegistrationSchema>;

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const resetPasswordSchema = z
  .object({ password: passwordSchema, confirmPassword: z.string() })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Both passwords must match',
    path: ['confirmPassword'],
  });

/* -------------------------------------------------------------------------- */
/* Profiles                                                                   */
/* -------------------------------------------------------------------------- */

export const patientProfileSchema = z.object({
  fullName: fullNameSchema,
  phone: phoneSchema.optional().or(z.literal('')),
  dateOfBirth: z
    .string()
    .optional()
    .or(z.literal(''))
    .refine((v) => !v || new Date(v) <= new Date(), 'A date of birth cannot be in the future'),
  gender: z.enum(['male', 'female', 'other', 'prefer_not_to_say']).optional(),
  bloodGroup: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']).optional(),
  addressLine: z.string().trim().max(400).optional().or(z.literal('')),
  city: z.string().trim().max(80).optional().or(z.literal('')),
  state: z.string().trim().max(80).optional().or(z.literal('')),
  pincode: pincodeSchema.optional().or(z.literal('')),
});

export const doctorProfileSchema = z.object({
  fullName: fullNameSchema,
  phone: phoneSchema.optional().or(z.literal('')),
  specialtySlug: z.string().min(1, 'Choose your specialty'),
  qualifications: z.string().trim().min(2).max(200),
  experienceYears: z.coerce.number().int().min(0).max(70),
  consultationFee: z.coerce.number().min(0).max(100000),
  offersVideo: z.boolean(),
  videoConsultationFee: z.coerce.number().min(0).max(100000).optional(),
  bio: z.string().trim().max(2000).optional().or(z.literal('')),
  clinicName: z.string().trim().max(160).optional().or(z.literal('')),
  clinicAddress: z.string().trim().max(400).optional().or(z.literal('')),
  city: z.string().trim().max(80).optional().or(z.literal('')),
  state: z.string().trim().max(80).optional().or(z.literal('')),
  pincode: pincodeSchema.optional().or(z.literal('')),
  latitude: latitudeSchema.optional(),
  longitude: longitudeSchema.optional(),
  languages: z.array(z.string().trim().min(1)).max(10).default([]),
  isAcceptingPatients: z.boolean().default(true),
});

export const emergencyContactSchema = z.object({
  name: z.string().trim().min(2, 'Enter a name').max(120),
  relationship: z.string().trim().max(60).optional().or(z.literal('')),
  phone: phoneSchema,
  isPrimary: z.boolean().default(false),
});

/* -------------------------------------------------------------------------- */
/* Search                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Parsed straight from URL search params, which are entirely user-controlled.
 * `catch()` is used rather than a hard failure so a malformed or hand-edited
 * query string degrades to sensible defaults instead of a 500.
 */
export const doctorSearchParamsSchema = z.object({
  q: z.string().trim().max(120).optional().catch(undefined),
  specialty: z.string().trim().max(60).optional().catch(undefined),
  lat: z.coerce.number().min(-90).max(90).optional().catch(undefined),
  lng: z.coerce.number().min(-180).max(180).optional().catch(undefined),
  place: z.string().trim().max(120).optional().catch(undefined),
  // 'any' means "rank by distance, exclude nobody". Absent means "use the
  // default radius" — a different thing, so the two are not collapsed.
  radius: z
    .union([
      z.literal(ANY_DISTANCE),
      z.coerce.number().refine((v) => (SEARCH_RADII_KM as readonly number[]).includes(v)),
    ])
    .optional()
    .catch(undefined),
  maxFee: z.coerce.number().min(0).max(100000).optional().catch(undefined),
  minRating: z.coerce.number().min(0).max(5).optional().catch(undefined),
  video: z.coerce.boolean().optional().catch(undefined),
  available: z.coerce.boolean().optional().catch(undefined),
  sort: z
    .enum(['distance', 'rating', 'fee_asc', 'fee_desc', 'experience'])
    .optional()
    .catch(undefined),
  page: z.coerce.number().int().min(1).max(500).optional().catch(1),
});
export type DoctorSearchParams = z.infer<typeof doctorSearchParamsSchema>;

export const hospitalSearchParamsSchema = z.object({
  q: z.string().trim().max(120).optional().catch(undefined),
  lat: z.coerce.number().min(-90).max(90).optional().catch(undefined),
  lng: z.coerce.number().min(-180).max(180).optional().catch(undefined),
  radius: z
    .union([z.literal(ANY_DISTANCE), z.coerce.number().min(1).max(50)])
    .optional()
    .catch(undefined),
  types: z
    .string()
    .optional()
    .transform((v) =>
      v
        ? v
            .split(',')
            .map((t) => t.trim())
            .filter((t): t is (typeof HOSPITAL_TYPES)[number] =>
              (HOSPITAL_TYPES as readonly string[]).includes(t),
            )
        : undefined,
    )
    .catch(undefined),
  emergency: z.coerce.boolean().optional().catch(undefined),
  view: z.enum(['list', 'map']).optional().catch('list'),
  /*
   * A care-type slug from care_types_nearby. Deliberately NOT an enum here:
   * the list lives in care_type_patterns() in the database so the dropdown's
   * labels and the query can never disagree, and duplicating it as a TS enum
   * would reintroduce exactly that drift. An unknown slug is ignored by the
   * search rather than returning nothing, so a stale bookmark still works.
   */
  care: z
    .string()
    .trim()
    .regex(/^[a-z]{1,24}$/)
    .optional()
    .catch(undefined),
});

/* -------------------------------------------------------------------------- */
/* Appointments                                                               */
/* -------------------------------------------------------------------------- */

export const bookingSchema = z.object({
  doctorId: z.string().uuid('Choose a doctor'),
  startsAt: z.string().datetime({ offset: true, message: 'Choose an appointment time' }),
  consultationType: z.enum(CONSULTATION_TYPES),
  reason: z.string().trim().max(500, 'Keep the reason under 500 characters').optional(),
});
export type BookingInput = z.infer<typeof bookingSchema>;

export const cancelAppointmentSchema = z.object({
  appointmentId: z.string().uuid(),
  reason: z.string().trim().max(300).optional(),
});

export const respondToAppointmentSchema = z
  .object({
    appointmentId: z.string().uuid(),
    accept: z.boolean(),
    reason: z.string().trim().max(300).optional(),
  })
  // Mirrors the database rule: declining requires an explanation.
  .refine((d) => d.accept || (d.reason && d.reason.length > 0), {
    message: 'Give the patient a reason for declining',
    path: ['reason'],
  });

export const rescheduleSchema = z.object({
  appointmentId: z.string().uuid(),
  newStartsAt: z.string().datetime({ offset: true }),
});

/* -------------------------------------------------------------------------- */
/* Availability                                                               */
/* -------------------------------------------------------------------------- */

const timeString = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a 24-hour time such as 09:30');

export const availabilityRuleSchema = z
  .object({
    weekday: z.coerce.number().int().min(0).max(6),
    startTime: timeString,
    endTime: timeString,
    slotDurationMinutes: z.coerce
      .number()
      .refine(
        (v) => (SLOT_DURATIONS_MINUTES as readonly number[]).includes(v),
        'Choose one of the available slot lengths',
      ),
    breakStartTime: timeString.optional().or(z.literal('')),
    breakEndTime: timeString.optional().or(z.literal('')),
    consultationType: z.enum(['in_person', 'video', 'both']).default('both'),
    isActive: z.boolean().default(true),
  })
  .refine((d) => d.startTime < d.endTime, {
    message: 'The end time must be after the start time',
    path: ['endTime'],
  })
  .refine((d) => !d.breakStartTime === !d.breakEndTime, {
    message: 'Set both a break start and a break end, or neither',
    path: ['breakEndTime'],
  })
  .refine((d) => !d.breakStartTime || !d.breakEndTime || d.breakStartTime < d.breakEndTime, {
    message: 'The break must end after it starts',
    path: ['breakEndTime'],
  })
  .refine(
    (d) =>
      !d.breakStartTime ||
      !d.breakEndTime ||
      (d.breakStartTime >= d.startTime && d.breakEndTime <= d.endTime),
    { message: 'The break must fall inside your working hours', path: ['breakStartTime'] },
  );
export type AvailabilityRuleInput = z.infer<typeof availabilityRuleSchema>;

/**
 * A calendar date as 'YYYY-MM-DD'.
 *
 * The shape is checked here rather than left to PostgreSQL so a typo comes
 * back as a field error instead of a `date` cast failure, and the real-date
 * check rejects 2026-02-30, which the regex alone would accept.
 */
const dateKeyString = z
  .string()
  .regex(/^d{4}-d{2}-d{2}$/, 'Choose a date')
  .refine((v) => {
    const [y, m, d] = v.split('-').map(Number);
    const parsed = new Date(y, m - 1, d);
    return (
      parsed.getFullYear() === y && parsed.getMonth() === m - 1 && parsed.getDate() === d
    );
  }, 'That date does not exist');

export const availabilityExceptionSchema = z
  .object({
    date: dateKeyString,
    reason: z.string().trim().max(200).optional().or(z.literal('')),
    isFullDay: z.boolean().default(true),
    startTime: timeString.optional().or(z.literal('')),
    endTime: timeString.optional().or(z.literal('')),
  })
  .refine((d) => d.isFullDay || (d.startTime && d.endTime), {
    message: 'Give a start and end time, or block the whole day',
    path: ['startTime'],
  });

/* -------------------------------------------------------------------------- */
/* Reviews & messaging                                                        */
/* -------------------------------------------------------------------------- */

export const reviewSchema = z.object({
  appointmentId: z.string().uuid(),
  rating: z.coerce
    .number({ message: 'Choose a rating' })
    .int()
    .min(1, 'Choose a rating from 1 to 5')
    .max(5, 'Choose a rating from 1 to 5'),
  comment: z.string().trim().max(2000, 'Keep your review under 2000 characters').optional(),
});

export const messageSchema = z.object({
  conversationId: z.string().uuid(),
  body: z.string().trim().min(1, 'Write a message first').max(5000, 'That message is too long'),
});

/* -------------------------------------------------------------------------- */
/* Administration                                                             */
/* -------------------------------------------------------------------------- */

export const specialtySchema = z.object({
  name: z.string().trim().min(2, 'Enter the specialty name').max(80),
  // Mirrors the specialties_slug_format CHECK constraint: lowercase words
  // joined by single hyphens. Validated here so a typo is a field error rather
  // than a constraint violation.
  slug: z
    .string()
    .trim()
    .min(2, 'Enter a slug')
    .max(80)
    .regex(
      /^[a-z0-9]+(-[a-z0-9]+)*$/,
      'Use lowercase letters, numbers and single hyphens, e.g. general-physician',
    ),
  description: z.string().trim().max(400).optional().or(z.literal('')),
  icon: z.string().trim().max(60).optional().or(z.literal('')),
  isActive: z.boolean().default(true),
});

export const verifyDoctorSchema = z
  .object({
    doctorId: z.string().uuid(),
    approve: z.boolean(),
    reason: z.string().trim().max(400).optional(),
  })
  .refine((d) => d.approve || (d.reason && d.reason.length > 0), {
    message: 'A rejection must include a reason',
    path: ['reason'],
  });

export const moderateReviewSchema = z
  .object({
    reviewId: z.string().uuid(),
    hide: z.boolean(),
    note: z.string().trim().max(400).optional(),
  })
  .refine((d) => !d.hide || (d.note && d.note.length > 0), {
    message: 'Hiding a review requires a moderation note',
    path: ['note'],
  });

export const hospitalSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter the hospital name').max(200),
    type: z.enum(HOSPITAL_TYPES),
    addressLine: z.string().trim().min(3, 'Enter the address').max(400),
    city: z.string().trim().min(1, 'Enter the city').max(80),
    state: z.string().trim().min(1, 'Enter the state').max(80),
    pincode: pincodeSchema.optional().or(z.literal('')),
    phone: z.string().trim().max(20).optional().or(z.literal('')),
    website: z.string().trim().url('Enter a full URL, including https://').max(300).optional().or(z.literal('')),
    latitude: latitudeSchema,
    longitude: longitudeSchema,
    hasEmergency: z.boolean().default(false),
    emergencyVerified: z.boolean().default(false),
    emergencyVerifiedSource: z.string().trim().max(300).optional().or(z.literal('')),
    operatingHours: z.string().trim().max(200).optional().or(z.literal('')),
    facilities: z.array(z.string().trim()).max(30).default([]),
    isActive: z.boolean().default(true),

    /*
     * Bed capacity, and the evidence for it. An empty field means "unknown",
     * which is a real answer here, so '' is normalised to undefined rather
     * than failing number parsing.
     */
    /*
     * .optional() belongs INSIDE the preprocess, not outside it. Outside, the
     * preprocess turns '' into undefined and then hands that undefined to a
     * required number, which refuses it — so every save of a hospital with no
     * bed count, which is 626 of 628 of them, would have failed. Caught by
     * TC-BED-02.
     */
    bedsTotal: z.preprocess(
      (v) => (v === '' || v === null || v === undefined ? undefined : v),
      z.coerce
        .number()
        .int('Bed capacity must be a whole number')
        .min(1, 'Bed capacity must be at least 1')
        .max(20000, 'That is larger than any hospital in the world — check the figure')
        .optional(),
    ),
    bedsSource: z.enum(['official-website', 'govt', 'osm', 'manual']).optional().or(z.literal('')),
    bedsSourceUrl: z
      .string()
      .trim()
      .url('Enter a full URL, including https://')
      .max(500)
      .optional()
      .or(z.literal('')),
    bedsQuote: z.string().trim().max(300).optional().or(z.literal('')),
  })
  .refine(
    // Mirrors hospitals_beds_have_a_source: a bed count is a number patients
    // act on, so it cannot be stored without saying where it came from.
    (d) => d.bedsTotal === undefined || !!d.bedsSource,
    {
      message: 'Say where the bed count came from before recording it',
      path: ['bedsSource'],
    },
  )
  .refine(
    // Mirrors hospitals_emergency_verified_has_source: an emergency department
    // cannot be marked verified without naming the source it was checked against.
    (d) => !d.emergencyVerified || (d.hasEmergency && !!d.emergencyVerifiedSource),
    {
      message:
        'To mark emergency services verified, tick "has emergency" and name the source it was confirmed against',
      path: ['emergencyVerifiedSource'],
    },
  );

/* -------------------------------------------------------------------------- */
/* Medical certificates                                                       */
/* -------------------------------------------------------------------------- */

/** A calendar date with no time part, as the `date` columns store it. */
const isoDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date');

/**
 * A patient's request. Every bound here has a counterpart CHECK constraint in
 * migration 0025 — this layer exists to say which field is wrong and in what
 * words, not to be the only thing standing between a bad row and the table.
 */
export const certificateRequestSchema = z
  .object({
    doctorId: z.string().uuid('Choose the doctor who treated you'),
    appointmentId: z.string().uuid().optional().or(z.literal('')),
    kind: z.enum(CERTIFICATE_KINDS, { message: 'Choose what the certificate is for' }),
    reason: z
      .string()
      .trim()
      .min(10, 'Describe what you need in at least a few words')
      .max(2000, 'Keep this under 2000 characters'),
    periodStart: isoDate,
    periodEnd: isoDate,
  })
  .refine((d) => d.periodEnd >= d.periodStart, {
    // String comparison is correct for ISO dates and avoids a timezone round
    // trip that can move a date by a day either side of midnight.
    message: 'The end date cannot be before the start date',
    path: ['periodEnd'],
  })
  .refine(
    (d) => {
      const days =
        (Date.parse(`${d.periodEnd}T00:00:00Z`) - Date.parse(`${d.periodStart}T00:00:00Z`)) /
        86_400_000;
      return days <= CERTIFICATE_MAX_PERIOD_DAYS;
    },
    {
      message: `A certificate cannot cover more than ${CERTIFICATE_MAX_PERIOD_DAYS} days`,
      path: ['periodEnd'],
    },
  );
export type CertificateRequestInput = z.infer<typeof certificateRequestSchema>;

/**
 * A doctor's decision. The two branches need different fields, which is why
 * this is one schema with a refinement rather than two: the form posts one
 * shape and the error has to land on the field the doctor is looking at.
 */
export const certificateDecisionSchema = z
  .object({
    certificateId: z.string().uuid(),
    issue: z.coerce.boolean(),
    clinicalStatement: z
      .string()
      .trim()
      .max(2000, 'Keep the certificate wording under 2000 characters')
      .optional()
      .or(z.literal('')),
    doctorNote: z
      .string()
      .trim()
      .max(1000, 'Keep the note under 1000 characters')
      .optional()
      .or(z.literal('')),
  })
  .refine((d) => !d.issue || (d.clinicalStatement ?? '').trim().length >= 10, {
    message: 'Write what the certificate should say before issuing it',
    path: ['clinicalStatement'],
  })
  .refine((d) => d.issue || (d.doctorNote ?? '').trim().length >= 5, {
    message: 'Tell the patient why you cannot issue this',
    path: ['doctorNote'],
  });
export type CertificateDecisionInput = z.infer<typeof certificateDecisionSchema>;

/**
 * The number an employer types in. Accepts lower case and surrounding spaces
 * because it will be copied off a printout, and rejects anything else so the
 * lookup is never handed arbitrary text.
 */
export const certificateNumberSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^MR-\d{4}-[0-9ABCDEFGHJKMNPQRSTVWXYZ]{8}$/, 'That is not a MediReach certificate number');
