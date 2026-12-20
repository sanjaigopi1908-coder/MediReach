'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { env } from '@/config/env';
import { ROLE_HOME } from '@/config/constants';
import {
  doctorRegistrationSchema,
  forgotPasswordSchema,
  loginSchema,
  patientRegistrationSchema,
  resetPasswordSchema,
} from '@/lib/validation/schemas';

/**
 * Authentication Server Actions.
 *
 * Every action re-validates its input with the same Zod schema the form used.
 * Client-side validation is a convenience for the user; this is the control.
 *
 * ERROR MESSAGES
 *   Sign-in failures return one generic message whether the email is unknown
 *   or the password is wrong. Distinguishing them would turn the login form
 *   into an account-enumeration oracle.
 */

export interface ActionState {
  ok: boolean;
  message?: string;
  /** Field-level errors, keyed by form field name. */
  fieldErrors?: Record<string, string>;
}

const GENERIC_CREDENTIALS_ERROR = 'That email address and password do not match an account.';

/** Turn a ZodError into the flat shape the forms render. */
function fieldErrorsFrom(error: {
  issues: { path: PropertyKey[]; message: string }[];
}): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? '_');
    out[key] ??= issue.message;
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* Sign in                                                                    */
/* -------------------------------------------------------------------------- */

export async function signInAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = loginSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    return { ok: false, message: GENERIC_CREDENTIALS_ERROR };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, message: GENERIC_CREDENTIALS_ERROR };

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, account_status')
    .eq('id', user.id)
    .single();

  if (profile && profile.account_status !== 'active') {
    await supabase.auth.signOut();
    return {
      ok: false,
      message:
        'This account has been suspended. Contact support@medireach.example if you think this is a mistake.',
    };
  }

  // `next` is validated to be a local path: an open redirect here would let a
  // phishing link bounce users to an attacker's site via our domain.
  const rawNext = String(formData.get('next') ?? '');
  const safeNext =
    rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : null;

  revalidatePath('/', 'layout');
  redirect(safeNext ?? ROLE_HOME[profile?.role ?? 'patient']);
}

/* -------------------------------------------------------------------------- */
/* Patient registration                                                       */
/* -------------------------------------------------------------------------- */

export async function registerPatientAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = patientRegistrationSchema.safeParse({
    fullName: formData.get('fullName'),
    email: formData.get('email'),
    phone: formData.get('phone'),
    password: formData.get('password'),
    confirmPassword: formData.get('confirmPassword'),
    acceptTerms: formData.get('acceptTerms') === 'on',
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const supabase = await createClient();

  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: `${env.NEXT_PUBLIC_SITE_URL}/auth/callback`,
      // Consumed by the handle_new_user() trigger. The trigger ignores any
      // role other than 'patient' or 'doctor', so this cannot grant admin.
      data: {
        full_name: parsed.data.fullName,
        phone: parsed.data.phone,
        role: 'patient',
      },
    },
  });

  if (error) {
    // Supabase returns a distinct error for an existing address. Collapse it
    // into a neutral message so the form cannot be used to enumerate accounts.
    if (/already registered|already exists/i.test(error.message)) {
      return {
        ok: true,
        message:
          'Check your inbox — if that address is not already registered, a confirmation link is on its way.',
      };
    }
    return { ok: false, message: error.message };
  }

  // Record consent for the DPDP Act notice.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) {
    await supabase
      .from('profiles')
      .update({ consent_accepted_at: new Date().toISOString() })
      .eq('id', user.id);
  }

  return {
    ok: true,
    message:
      'Account created. Check your inbox for a confirmation link, then sign in.',
  };
}

/* -------------------------------------------------------------------------- */
/* Doctor registration                                                        */
/* -------------------------------------------------------------------------- */

export async function registerDoctorAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = doctorRegistrationSchema.safeParse({
    fullName: formData.get('fullName'),
    email: formData.get('email'),
    phone: formData.get('phone'),
    password: formData.get('password'),
    confirmPassword: formData.get('confirmPassword'),
    specialtySlug: formData.get('specialtySlug'),
    registrationNumber: formData.get('registrationNumber'),
    registrationCouncil: formData.get('registrationCouncil') ?? '',
    qualifications: formData.get('qualifications'),
    experienceYears: formData.get('experienceYears'),
    consultationFee: formData.get('consultationFee'),
    offersVideo: formData.get('offersVideo') === 'on',
    videoConsultationFee: formData.get('videoConsultationFee') || undefined,
    clinicName: formData.get('clinicName') ?? '',
    clinicAddress: formData.get('clinicAddress') ?? '',
    city: formData.get('city'),
    state: formData.get('state'),
    pincode: formData.get('pincode') ?? '',
    languages: String(formData.get('languages') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    acceptTerms: formData.get('acceptTerms') === 'on',
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const d = parsed.data;
  const supabase = await createClient();

  const { data: signUp, error: signUpError } = await supabase.auth.signUp({
    email: d.email,
    password: d.password,
    options: {
      emailRedirectTo: `${env.NEXT_PUBLIC_SITE_URL}/auth/callback`,
      data: { full_name: d.fullName, phone: d.phone, role: 'doctor' },
    },
  });

  if (signUpError) {
    if (/already registered|already exists/i.test(signUpError.message)) {
      return {
        ok: false,
        message: 'An account already exists for that email address. Try signing in instead.',
      };
    }
    return { ok: false, message: signUpError.message };
  }

  const userId = signUp.user?.id;
  if (!userId) {
    return {
      ok: true,
      message:
        'Account created. Confirm your email address, then sign in to finish your professional profile.',
    };
  }

  const { data: specialty } = await supabase
    .from('specialties')
    .select('id')
    .eq('slug', d.specialtySlug)
    .single();

  // verification_status is deliberately omitted: it defaults to 'pending' and
  // the RLS insert policy rejects any other value.
  const { error: doctorError } = await supabase.from('doctors').insert({
    id: userId,
    specialty_id: specialty?.id ?? null,
    registration_number: d.registrationNumber,
    registration_council: d.registrationCouncil || null,
    qualifications: d.qualifications,
    experience_years: d.experienceYears,
    consultation_fee: d.consultationFee,
    offers_video: d.offersVideo,
    video_consultation_fee: d.offersVideo ? (d.videoConsultationFee ?? null) : null,
    clinic_name: d.clinicName || null,
    clinic_address: d.clinicAddress || null,
    city: d.city,
    state: d.state,
    pincode: d.pincode || null,
    languages: d.languages,
    verification_status: 'pending',
  });

  if (doctorError) {
    if (doctorError.code === '23505') {
      return {
        ok: false,
        fieldErrors: {
          registrationNumber:
            'That registration number is already recorded against another account.',
        },
      };
    }
    return { ok: false, message: doctorError.message };
  }

  await supabase
    .from('profiles')
    .update({ consent_accepted_at: new Date().toISOString() })
    .eq('id', userId);

  return {
    ok: true,
    message:
      'Registration received. Confirm your email address, then upload your credentials. ' +
      'An administrator will review them before your profile becomes visible to patients.',
  };
}

/* -------------------------------------------------------------------------- */
/* Password reset                                                             */
/* -------------------------------------------------------------------------- */

export async function forgotPasswordAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = forgotPasswordSchema.safeParse({ email: formData.get('email') });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${env.NEXT_PUBLIC_SITE_URL}/reset-password`,
  });

  // Always the same reply, whether or not the address exists.
  return {
    ok: true,
    message:
      'If an account exists for that address, a password reset link is on its way. Check your inbox.',
  };
}

export async function resetPasswordAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = resetPasswordSchema.safeParse({
    password: formData.get('password'),
    confirmPassword: formData.get('confirmPassword'),
  });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });

  if (error) {
    return {
      ok: false,
      message:
        'That reset link has expired or has already been used. Request a new one.',
    };
  }

  return { ok: true, message: 'Your password has been changed. You can sign in now.' };
}

/* -------------------------------------------------------------------------- */
/* Sign out & account deletion                                                */
/* -------------------------------------------------------------------------- */

export async function signOutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath('/', 'layout');
  redirect('/');
}

/**
 * DPDP Act erasure. The RPC scrubs personal data, cancels outstanding
 * appointments and locks the account; clinical history is retained in
 * de-identified form.
 */
export async function deleteAccountAction(): Promise<ActionState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc('delete_my_account');

  if (error) return { ok: false, message: error.message };

  await supabase.auth.signOut();
  revalidatePath('/', 'layout');
  redirect('/?deleted=1');
}
