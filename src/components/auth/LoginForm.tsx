'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Mail } from 'lucide-react';
import { signInAction, type ActionState } from '@/services/auth.actions';
import { Field, Input, PasswordInput } from '@/components/ui/Field';
import { Alert } from '@/components/ui/Alert';
import { SubmitButton } from './SubmitButton';
import { ResendConfirmation } from './ResendConfirmation';

const INITIAL: ActionState = { ok: false };

export function LoginForm() {
  const [state, formAction] = useActionState(signInAction, INITIAL);
  const params = useSearchParams();

  const next = params.get('next') ?? '';
  const linkError = params.get('error');

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-ink">Welcome back</h1>
      <p className="mt-1.5 text-ink-soft">Sign in to manage your appointments.</p>

      {linkError === 'invalid_link' && (
        <Alert tone="warning" className="mt-5">
          That confirmation link has expired or has already been used. Sign in, or request a new
          link.
        </Alert>
      )}

      {state.message && (
        /*
         * An unconfirmed address is a warning, not an error: nothing the user
         * typed was wrong, and there is a way forward directly below.
         */
        <Alert tone={state.needsConfirmation ? 'warning' : 'error'} className="mt-5">
          {state.message}
        </Alert>
      )}

      {state.needsConfirmation && state.email && <ResendConfirmation email={state.email} />}

      <form action={formAction} className="mt-6 space-y-4" noValidate>
        <input type="hidden" name="next" value={next} />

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

        <Field label="Password" htmlFor="password" error={state.fieldErrors?.password} required>
          <PasswordInput
            id="password"
            name="password"
            autoComplete="current-password"
            placeholder="Your password"
            invalid={Boolean(state.fieldErrors?.password)}
            required
          />
        </Field>

        <div className="flex justify-end">
          <Link
            href="/forgot-password"
            className="text-sm font-semibold text-brand-700 hover:text-brand-800"
          >
            Forgot your password?
          </Link>
        </div>

        <SubmitButton pendingLabel="Signing in…">Sign in</SubmitButton>
      </form>

      <p className="mt-6 text-center text-sm text-ink-soft">
        New to MediReach?{' '}
        <Link href="/register" className="font-semibold text-brand-700 hover:text-brand-800">
          Create a patient account
        </Link>
      </p>
      <p className="mt-2 text-center text-sm text-ink-muted">
        Are you a doctor?{' '}
        <Link href="/register/doctor" className="font-semibold text-brand-700 hover:text-brand-800">
          Register here
        </Link>
      </p>
    </div>
  );
}
