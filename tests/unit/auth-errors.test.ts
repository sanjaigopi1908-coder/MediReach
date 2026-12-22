import { describe, expect, it } from 'vitest';
import {
  GENERIC_CREDENTIALS_ERROR,
  describeSignInFailure,
  describeSignUpFailure,
  isAlreadyRegistered,
} from '@/lib/auth/errors';

/**
 * These cases come from a real failure on the hosted project, not from
 * imagination. Patient registration was returning
 *
 *   HTTP 429 {"error_code":"over_email_send_rate_limit"}
 *
 * because "Confirm email" is on with no custom SMTP, and sign-in for an
 * account that did get created answered "That email address and password do
 * not match an account." The password was right; the address was unconfirmed.
 *
 * The tests therefore assert two things at once: that the honest cases say
 * what is wrong, and that the two enumerable cases still do not.
 */

describe('describeSignInFailure', () => {
  it('TC-AUTHERR-01 keeps a wrong password and an unknown address identical', () => {
    const wrongPassword = describeSignInFailure('invalid_credentials', 400);
    const noSuchUser = describeSignInFailure('user_not_found', 400);

    expect(wrongPassword.message).toBe(GENERIC_CREDENTIALS_ERROR);
    expect(noSuchUser.message).toBe(wrongPassword.message);
    expect(wrongPassword.needsConfirmation).toBeFalsy();
  });

  it('TC-AUTHERR-02 says plainly when only the email is unconfirmed', () => {
    const failure = describeSignInFailure('email_not_confirmed', 400);

    expect(failure.needsConfirmation).toBe(true);
    expect(failure.message).toMatch(/not been confirmed/i);
    // The whole point: it must not accuse the password.
    expect(failure.message).not.toBe(GENERIC_CREDENTIALS_ERROR);
  });

  it('TC-AUTHERR-03 does not blame the credentials for a rate limit', () => {
    for (const code of ['over_email_send_rate_limit', 'over_request_rate_limit']) {
      const failure = describeSignInFailure(code, 429);
      expect(failure.message).toMatch(/too many/i);
      expect(failure.message).not.toBe(GENERIC_CREDENTIALS_ERROR);
    }
  });

  it('TC-AUTHERR-04 names the misconfiguration when the provider is off', () => {
    const failure = describeSignInFailure('email_provider_disabled', 422);
    expect(failure.message).toMatch(/Supabase dashboard/);
  });

  it('TC-AUTHERR-05 falls back to the generic message for an unknown code', () => {
    // An unrecognised code could be anything, so it must not assert a cause.
    expect(describeSignInFailure('something_new_in_a_later_release', 400).message).toBe(
      GENERIC_CREDENTIALS_ERROR,
    );
    expect(describeSignInFailure(undefined).message).toBe(GENERIC_CREDENTIALS_ERROR);
  });

  it('TC-AUTHERR-06 distinguishes the service being down from a bad password', () => {
    expect(describeSignInFailure(undefined, 503).message).toMatch(/not responding/i);
  });
});

describe('describeSignUpFailure', () => {
  it('TC-AUTHERR-07 answers an existing address exactly as it answers a new one', () => {
    for (const code of ['user_already_exists', 'email_exists']) {
      const failure = describeSignUpFailure(code, 'ignored');
      expect(failure.neutral).toBe(true);
      expect(failure.message).toMatch(/if that address is not already registered/i);
      // "already registered" must not appear as a statement of fact.
      expect(failure.message).not.toMatch(/this address is already/i);
    }
  });

  it('TC-AUTHERR-08 admits that a mail quota created no account', () => {
    const failure = describeSignUpFailure('over_email_send_rate_limit', 'email rate limit exceeded');

    expect(failure.neutral).toBeFalsy();
    expect(failure.retryable).toBe(true);
    expect(failure.message).toMatch(/no account was created/i);
    // The previous behaviour was to show Supabase's own words, which told the
    // user nothing they could act on.
    expect(failure.message).not.toBe('email rate limit exceeded');
    // And it must not send them to an inbox that will stay empty.
    expect(failure.message).not.toMatch(/check your inbox/i);
  });

  it('TC-AUTHERR-09 does not treat a quota failure as a duplicate address', () => {
    // Both are 429-ish rejections of a sign-up; conflating them would tell a
    // first-time registrant that they already have an account.
    const quota = describeSignUpFailure('over_email_send_rate_limit', 'x');
    const duplicate = describeSignUpFailure('email_exists', 'x');
    expect(quota.message).not.toBe(duplicate.message);
  });

  it('TC-AUTHERR-10 passes an unknown failure through as retryable', () => {
    const failure = describeSignUpFailure(undefined, 'Database error saving new user');
    expect(failure.message).toBe('Database error saving new user');
    expect(failure.retryable).toBe(true);
    expect(failure.neutral).toBeFalsy();
  });

  it('TC-AUTHERR-11 is driven by codes, not by Supabase prose', () => {
    // The code this replaces matched /already registered|already exists/ on
    // error.message. A reworded message would have fallen through to the raw
    // text and leaked the duplicate-address signal the check existed to hide.
    const failure = describeSignUpFailure('email_exists', 'A user with this address already exists');
    expect(failure.message).not.toMatch(/already exists/);
  });
});

describe('isAlreadyRegistered', () => {
  it('TC-AUTHERR-12 reads an empty identities array as the duplicate disguise', () => {
    // What Supabase returns for a sign-up on an address that already exists,
    // when the project confirms email addresses: HTTP 200, a plausible user,
    // a freshly minted id that belongs to nobody.
    expect(
      isAlreadyRegistered({
        id: '00000000-0000-4000-8000-000000000000',
        email: 'taken@example.com',
        identities: [],
      }),
    ).toBe(true);
  });

  it('TC-AUTHERR-13 reads a populated identities array as a real new account', () => {
    expect(
      isAlreadyRegistered({
        id: '11111111-1111-4111-8111-111111111111',
        identities: [{ provider: 'email' }],
      }),
    ).toBe(false);
  });

  it('TC-AUTHERR-14 does not treat a missing identities field as a duplicate', () => {
    // Absent is not empty. Reading it as a duplicate would reject genuine
    // registrations on any response that omits the relation.
    expect(isAlreadyRegistered({ id: 'x' })).toBe(false);
    expect(isAlreadyRegistered({ id: 'x', identities: undefined })).toBe(false);
    expect(isAlreadyRegistered({ id: 'x', identities: null })).toBe(false);
    expect(isAlreadyRegistered(null)).toBe(false);
    expect(isAlreadyRegistered(undefined)).toBe(false);
  });
});
