'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { env } from '@/config/env';
import { ROLE_HOME } from '@/config/constants';
import {
  GENERIC_CREDENTIALS_ERROR,
  describeSignInFailure,
  describeSignUpFailure,
  isAlreadyRegistered,
} from '@/lib/auth/errors';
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
 *   An unknown email and a wrong password return one generic message, because
 *   distinguishing them would turn the login form into an account-enumeration
 *   oracle. Every OTHER failure — an unconfirmed address, a mail quota, a
 *   provider switched off — is reported for what it is, by error code, in
 *   src/lib/auth/errors.ts. Hiding those behind the credentials message is not
 *   security; it just sends people to retry a password that was never wrong.
 */

export interface ActionState {
  ok: boolean;
  message?: string;
  /** Field-level errors, keyed by form field name. */
  fieldErrors?: Record<string, string>;
  /**
   * The account exists and its password was accepted, but the email address
   * has not been confirmed. The form uses this to offer a new link.
   */
  needsConfirmation?: boolean;
  /** Echoed back so the resend form does not ask for the address again. */
  email?: string;
}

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
    const failure = describeSignInFailure(error.code, error.status);
    return {
      ok: false,
      message: failure.message,
      needsConfirmation: failure.needsConfirmation,
      email: failure.needsConfirmation ? parsed.data.email : undefined,
    };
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

  const { data: signUp, error } = await supabase.auth.signUp({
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
        /*
         * DPDP Act consent, recorded by the trigger rather than by an UPDATE
         * from here. When the project requires email confirmation, sign-up
         * returns no session, so the UPDATE this replaces ran as `anon` and
         * matched nothing: profiles_update_own is `to authenticated` with
         * `id = auth.uid()`. It reported no error and wrote no row, so every
         * patient who accepted the terms was recorded as never having done so.
         */
        consent_accepted_at: new Date().toISOString(),
      },
    },
  });

  if (error) {
    const failure = describeSignUpFailure(error.code, error.message);
    return {
      // A neutral answer is reported as success: it is the same reply an
      // unregistered address gets, which is the point of it.
      ok: Boolean(failure.neutral),
      message: failure.message,
      email: parsed.data.email,
      /*
       * And it carries the same resend offer, for the same reason. An
       * already-registered address that showed no "send a new link" button
       * where a fresh one did would be an enumeration oracle built out of
       * layout — the neutral wording above would be undone by which controls
       * appear beneath it.
       */
      needsConfirmation: failure.neutral,
    };
  }

  /*
   * Sign-up succeeded, which is not the same as the account being usable.
   * Whether it is turns on one thing: did Supabase return a session?
   *
   *   session present — "Confirm email" is off. The cookies are already set,
   *     so the account is not merely created, it is signed in.
   *   session absent  — "Confirm email" is on. The account exists but cannot
   *     sign in until the link in the email is opened, and that link is a
   *     single email which may never arrive.
   *
   * These need different answers. Issuing one message for both is how the
   * previous version came to tell people to check an inbox that no mail had
   * been sent to.
   *
   * An address that is already registered arrives here too, not in the error
   * branch: with confirmation on, Supabase disguises it as a fresh sign-up
   * (empty `identities`) rather than admit the account exists. That lands on
   * the message below, which is the neutral answer we would have chosen
   * anyway — so, unlike the doctor form, this one has no reason to unpick the
   * disguise. See registerDoctorAction for why that form does.
   */
  if (signUp.session) {
    revalidatePath('/', 'layout');
    redirect(ROLE_HOME.patient);
  }

  return {
    ok: true,
    email: parsed.data.email,
    needsConfirmation: true,
    message:
      'Account created. Check your inbox for a confirmation link — you cannot sign in until that link is opened.',
  };
}

/* -------------------------------------------------------------------------- */
/* Resend confirmation                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Send a fresh confirmation link.
 *
 * Needed because the first one can simply never arrive: it is a single email,
 * sent once, and if the mail quota was spent or the address was mistyped there
 * was previously no way forward except creating another account — which the
 * duplicate-address check then refuses.
 *
 * The reply never says whether the address is registered or already confirmed.
 * Unlike sign-in, this endpoint takes no password, so an honest answer here
 * really would be an enumeration oracle.
 */
export async function resendConfirmationAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = forgotPasswordSchema.safeParse({ email: formData.get('email') });

  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: parsed.data.email,
    options: { emailRedirectTo: `${env.NEXT_PUBLIC_SITE_URL}/auth/callback` },
  });

  // A quota failure is the one thing worth reporting: staying silent would
  // leave the user waiting for a message that was never sent.
  if (error?.code === 'over_email_send_rate_limit') {
    return {
      ok: false,
      email: parsed.data.email,
      message:
        'This deployment has hit its hourly limit on outgoing mail, so no email was sent. ' +
        'Try again in an hour, or ask the site operator to configure a mail provider.',
    };
  }

  return {
    ok: true,
    email: parsed.data.email,
    message:
      'If that address is registered and still unconfirmed, a new confirmation link is on its way. ' +
      'Check your spam folder too.',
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
      data: {
        full_name: d.fullName,
        phone: d.phone,
        role: 'doctor',
        consent_accepted_at: new Date().toISOString(),
      },
    },
  });

  if (signUpError) {
    const failure = describeSignUpFailure(signUpError.code, signUpError.message);
    // A doctor who already has an account is told so plainly: they are about
    // to submit a registration number, and a silent no-op would leave them
    // waiting for a review that was never queued. The enumeration trade-off
    // is decided differently here for that reason.
    return {
      ok: false,
      email: d.email,
      message: failure.neutral
        ? 'An account already exists for that email address. Try signing in instead.'
        : failure.message,
    };
  }

  /*
   * A sign-up for an address that is ALREADY registered does not come back as
   * an error when the project confirms email addresses. Supabase answers with
   * a user object built to look like a new one — a fresh random id and an
   * empty `identities` array — so that the endpoint cannot be used to discover
   * who has an account. Empty identities is the documented tell.
   *
   * Missing it meant the id was then used as a foreign key, and the insert
   * below failed against an auth user that does not exist, reporting a
   * constraint violation for what is simply an address already in use.
   */
  if (isAlreadyRegistered(signUp.user)) {
    return {
      ok: false,
      email: d.email,
      message: 'An account already exists for that email address. Try signing in instead.',
    };
  }

  const userId = signUp.user?.id;
  if (!userId) {
    return {
      ok: false,
      message:
        'The account could not be created. Nothing you entered was wrong — please try again.',
    };
  }

  const { data: specialty } = await supabase
    .from('specialties')
    .select('id')
    .eq('slug', d.specialtySlug)
    .single();

  /*
   * WHY THE SERVICE-ROLE CLIENT, AND WHY IT IS NOT A WEAKENING
   *
   * The obvious client is the request's own, as the doctor who just signed
   * up. That worked only when the project did not confirm email addresses.
   * With confirmation on, signUp() returns no session, so the statement ran
   * as `anon`, and doctors_insert_own is
   *
   *   for insert to authenticated with check (id = auth.uid() and …)
   *
   * which `anon` cannot satisfy. The auth user had already been created by
   * then, so the doctor got "new row violates row-level security policy" for
   * a registration that had in fact half-succeeded — and the retry they were
   * invited to make hit "an account already exists".
   *
   * The alternative was to defer this row until first sign-in, carrying every
   * professional field through raw_user_meta_data. That puts client-writable
   * data in the path of a row the verification queue reads, and leaves a
   * window in which a doctor account exists with no doctors row for the rest
   * of the app to trip over.
   *
   * So: write it here, now, with the key that does not need a session. The
   * two things RLS was protecting are preserved explicitly —
   *
   *   id   comes from signUp()'s own response, never from the form, so this
   *        cannot write a row for somebody else;
   *   verification_status is pinned to 'pending' below, so this cannot
   *        self-verify. It is no longer "omitted because the policy rejects
   *        anything else" — the policy is not consulting us any more, which
   *        is exactly why it is now stated outright.
   */
  const admin = createAdminClient();

  const { error: doctorError } = await admin.from('doctors').insert({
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
    // Never from input, and never derived from it. An administrator moves a
    // doctor out of 'pending'; registration cannot.
    verification_status: 'pending',
    languages: d.languages,
  });

  if (doctorError) {
    /*
     * The professional details are the registration. An account that exists
     * without them is a doctor who cannot be verified, cannot be found, and
     * cannot register again because the address is taken — so undo the
     * account rather than leave that behind. We created it moments ago in
     * this same request and nothing else has touched it, which is what makes
     * deleting it safe to do without asking.
     */
    await admin.auth.admin.deleteUser(userId);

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

  // Consent is recorded by handle_new_user() from the sign-up metadata; see
  // migration 0019. The UPDATE that used to sit here ran unauthenticated and
  // silently wrote nothing.

  if (signUp.session) {
    // Confirmation is off: they are already signed in, so take them to the
    // dashboard that explains what happens next instead of to a notice.
    revalidatePath('/', 'layout');
    redirect(ROLE_HOME.doctor);
  }

  return {
    ok: true,
    email: d.email,
    needsConfirmation: true,
    message:
      'Registration received, and your professional details are saved. Confirm your email address ' +
      'from the link we sent, then sign in to upload your credentials. An administrator will review ' +
      'them before your profile becomes visible to patients.',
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
