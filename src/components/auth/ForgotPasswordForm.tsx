'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import { Mail } from 'lucide-react';
import { forgotPasswordAction, type ActionState } from '@/services/auth.actions';
import { Field, Input } from '@/components/ui/Field';
import { Alert } from '@/components/ui/Alert';
import { SubmitButton } from './SubmitButton';

const INITIAL: ActionState = { ok: false };

export function ForgotPasswordForm() {
  const [state, formAction] = useActionState(forgotPasswordAction, INITIAL);

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-ink">Reset your password</h1>
      <p className="mt-1.5 text-ink-soft">
        Enter your email address and we will send you a reset link.
      </p>

      {state.message && (
        <Alert tone={state.ok ? 'success' : 'error'} className="mt-5">
          {state.message}
        </Alert>
      )}

      {!state.ok && (
        <form action={formAction} className="mt-6 space-y-4" noValidate>
          <Field label="Email address" htmlFor="email" error={state.fieldErrors?.email} required>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              leading={<Mail className="size-4.5" aria-hidden />}
              invalid={Boolean(state.fieldErrors?.email)}
              required
            />
          </Field>
          <SubmitButton pendingLabel="Sending…">Send reset link</SubmitButton>
        </form>
      )}

      <p className="mt-6 text-center text-sm text-ink-soft">
        <Link href="/login" className="font-semibold text-brand-700 hover:text-brand-800">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
