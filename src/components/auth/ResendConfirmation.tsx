'use client';

import { useActionState } from 'react';
import { resendConfirmationAction, type ActionState } from '@/services/auth.actions';
import { Alert } from '@/components/ui/Alert';
import { SubmitButton } from './SubmitButton';

const INITIAL: ActionState = { ok: false };

/**
 * "Send me another confirmation link."
 *
 * Shown when sign-in proved the password but the address is unconfirmed, and
 * after registering. Without it the only route past a confirmation email that
 * never arrived was to register again, which the duplicate-address check
 * refuses — a dead end that looked exactly like a rejected password.
 *
 * The address is carried in a hidden field rather than re-typed: it comes from
 * the attempt that just failed, so asking for it again invites the typo that
 * may have caused the problem.
 */
export function ResendConfirmation({ email }: { email: string }) {
  const [state, formAction] = useActionState(resendConfirmationAction, INITIAL);

  if (state.message) {
    return (
      <Alert tone={state.ok ? 'success' : 'error'} className="mt-4">
        {state.message}
      </Alert>
    );
  }

  return (
    <form action={formAction} className="mt-4">
      <input type="hidden" name="email" value={email} />
      <SubmitButton pendingLabel="Sending…" variant="outline" size="md">
        Send a new confirmation link
      </SubmitButton>
    </form>
  );
}
