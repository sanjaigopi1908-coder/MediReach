'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import { resetPasswordAction, type ActionState } from '@/services/auth.actions';
import { Field, PasswordInput } from '@/components/ui/Field';
import { Alert } from '@/components/ui/Alert';
import { SubmitButton } from './SubmitButton';

const INITIAL: ActionState = { ok: false };

export function ResetPasswordForm() {
  const [state, formAction] = useActionState(resetPasswordAction, INITIAL);

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-ink">Choose a new password</h1>

      {state.message && (
        <Alert tone={state.ok ? 'success' : 'error'} className="mt-5">
          {state.message}
        </Alert>
      )}

      {!state.ok && (
        <form action={formAction} className="mt-6 space-y-4" noValidate>
          <Field
            label="New password"
            htmlFor="password"
            error={state.fieldErrors?.password}
            hint="At least 8 characters, including a letter and a number"
            required
          >
            <PasswordInput
              id="password"
              name="password"
              autoComplete="new-password"
              invalid={Boolean(state.fieldErrors?.password)}
              required
            />
          </Field>
          <Field
            label="Confirm new password"
            htmlFor="confirmPassword"
            error={state.fieldErrors?.confirmPassword}
            required
          >
            <PasswordInput
              id="confirmPassword"
              name="confirmPassword"
              autoComplete="new-password"
              invalid={Boolean(state.fieldErrors?.confirmPassword)}
              required
            />
          </Field>
          <SubmitButton pendingLabel="Saving…">Change password</SubmitButton>
        </form>
      )}

      {state.ok && (
        <p className="mt-6 text-center text-sm">
          <Link href="/login" className="font-semibold text-brand-700 hover:text-brand-800">
            Go to sign in
          </Link>
        </p>
      )}
    </div>
  );
}
