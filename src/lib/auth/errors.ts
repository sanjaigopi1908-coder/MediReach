/**
 * Translating Supabase Auth failures into something a patient can act on.
 *
 * WHY THIS FILE EXISTS
 *   Sign-in used to answer every failure with one generic line, on the sound
 *   reasoning that "no such email" and "wrong password" must not be
 *   distinguishable — a login form that tells them apart is an
 *   account-enumeration oracle.
 *
 *   But that argument covers exactly two codes. It was being applied to all of
 *   them, so someone whose address was simply never confirmed was told their
 *   password was wrong, and someone blocked by a mail quota was told the same.
 *   Both then retried the password they knew was right, which is the worst
 *   outcome the message could produce.
 *
 *   Telling a caller who already holds the correct password that the account
 *   exists but is unconfirmed reveals nothing: they proved the account exists
 *   by authenticating. Enumeration needs a signal available WITHOUT the
 *   password, and this returns the generic line in precisely those cases.
 */

/** Supabase error codes that must stay indistinguishable from one another. */
const INDISTINGUISHABLE = new Set([
  'invalid_credentials',
  'user_not_found',
  'validation_failed',
]);

export const GENERIC_CREDENTIALS_ERROR =
  'That email address and password do not match an account.';

export interface AuthFailure {
  message: string;
  /** True when the account exists and only needs its email address confirmed. */
  needsConfirmation?: boolean;
}

/**
 * A sign-in failure, as the user should read it.
 *
 * Takes the code rather than the message: Supabase's prose changes between
 * releases, and the previous regexes against `error.message` were one wording
 * change away from silently failing open.
 */
export function describeSignInFailure(
  code: string | undefined,
  status?: number,
): AuthFailure {
  if (code && INDISTINGUISHABLE.has(code)) {
    return { message: GENERIC_CREDENTIALS_ERROR };
  }

  switch (code) {
    case 'email_not_confirmed':
      return {
        needsConfirmation: true,
        message:
          'Your password is correct, but this email address has not been confirmed yet. ' +
          'Check your inbox and spam folder for the confirmation link, or send a new one below.',
      };

    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return {
        message:
          'Too many attempts from this address in a short time. Wait a few minutes and try again.',
      };

    case 'user_banned':
      return {
        message:
          'This account has been suspended. Contact support@medireach.example if you think this is a mistake.',
      };

    case 'signup_disabled':
    case 'email_provider_disabled':
      return {
        message:
          'Email sign-in is switched off for this deployment. If you are running MediReach yourself, ' +
          'enable the email provider under Authentication → Sign In / Providers in the Supabase dashboard.',
      };

    default:
      // An unrecognised code is far more likely to be a misconfiguration than
      // a wrong password, but we cannot know which — so stay generic rather
      // than assert something false.
      return {
        message:
          status === 500 || status === 503
            ? 'The authentication service is not responding. Try again in a moment.'
            : GENERIC_CREDENTIALS_ERROR,
      };
  }
}

/**
 * A sign-up failure, as the user should read it.
 *
 * `neutral` marks the one case we deliberately answer as though it had
 * succeeded: an address that is already registered. Saying so plainly would
 * turn the registration form into the enumeration oracle that sign-in refuses
 * to be.
 */
export interface SignUpFailure extends AuthFailure {
  /** Report as a success notice rather than an error. */
  neutral?: boolean;
  /** No account was created; the form should stay on screen to be retried. */
  retryable?: boolean;
}

export function describeSignUpFailure(
  code: string | undefined,
  fallbackMessage: string,
): SignUpFailure {
  switch (code) {
    case 'user_already_exists':
    case 'email_exists':
      return {
        neutral: true,
        message:
          'Check your inbox — if that address is not already registered, a confirmation link is on its way.',
      };

    /*
     * This is the one that actually stopped registration on the hosted
     * project. With "Confirm email" on and no custom SMTP, every sign-up has
     * to send a message through Supabase's shared mail service, which allows
     * a couple of emails an hour. Past that, sign-up returns 429 and NO
     * ACCOUNT IS CREATED — so the previous message ("check your inbox") was
     * both unhelpful and untrue.
     */
    case 'over_email_send_rate_limit':
      return {
        retryable: true,
        message:
          'We could not send the confirmation email: this deployment has hit its hourly limit on ' +
          'outgoing mail, so no account was created. Nothing you entered was wrong — try again in ' +
          'an hour, or ask the site operator to configure a mail provider.',
      };

    case 'over_request_rate_limit':
      return {
        retryable: true,
        message: 'Too many sign-up attempts from this address. Wait a few minutes and try again.',
      };

    case 'signup_disabled':
      return {
        message:
          'New registrations are closed on this deployment. If you are running MediReach yourself, ' +
          're-enable sign-ups under Authentication → Sign In / Providers in the Supabase dashboard.',
      };

    case 'weak_password':
      return { message: 'Choose a stronger password: at least 8 characters, with a letter and a number.' };

    case 'email_address_invalid':
      return { message: 'That email address was rejected as invalid. Check it for typos.' };

    default:
      return { retryable: true, message: fallbackMessage };
  }
}

/**
 * Did this sign-up actually create an account, or is it a disguised
 * "that address is already registered"?
 *
 * When a project confirms email addresses, Supabase answers a sign-up for an
 * existing address with HTTP 200 and a user object shaped like a new one, so
 * that the endpoint cannot be used to discover who has an account. The id is
 * freshly generated and belongs to nobody. The one field that gives it away
 * is `identities`, which is empty for the disguise and populated for a real
 * new user.
 *
 * Worth being exact about the third case: `identities` absent altogether is
 * not the disguise. It means the response did not include the relation, and
 * treating that as a duplicate would reject legitimate registrations.
 */
export function isAlreadyRegistered(user: unknown): boolean {
  const identities = (user as { identities?: unknown } | null | undefined)?.identities;
  return Array.isArray(identities) && identities.length === 0;
}
