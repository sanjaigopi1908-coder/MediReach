'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import { Mail, Phone, User } from 'lucide-react';
import { registerPatientAction, type ActionState } from '@/services/auth.actions';
import { Checkbox, Field, Input, PasswordInput } from '@/components/ui/Field';
import { Alert } from '@/components/ui/Alert';
import { SubmitButton } from './SubmitButton';
import { ResendConfirmation } from './ResendConfirmation';

const INITIAL: ActionState = { ok: false };

export function RegisterPatientForm() {
  const [state, formAction] = useActionState(registerPatientAction, INITIAL);

  // On success the form is replaced by the confirmation notice: re-submitting
  // would only create a second sign-up attempt.
  if (state.ok && state.message) {
    return (
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">Almost there</h1>
        <Alert tone="success" className="mt-5">
          {state.message}
        </Alert>

        {/* The link can fail to arrive — a mail quota, a typo, a spam filter.
            Offer a second one here rather than leaving a dead end that looks
            like a rejected password at the next sign-in attempt. */}
        {state.needsConfirmation && state.email && <ResendConfirmation email={state.email} />}

        <p className="mt-6 text-sm text-ink-soft">
          Already confirmed?{' '}
          <Link href="/login" className="font-semibold text-brand-700 hover:text-brand-800">
            Sign in
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-ink">Create your account</h1>
      <p className="mt-1.5 text-ink-soft">
        Find nearby doctors and book appointments in under a minute.
      </p>

      {state.message && !state.ok && (
        <Alert tone="error" className="mt-5">
          {state.message}
        </Alert>
      )}

      <form action={formAction} className="mt-6 space-y-4" noValidate>
        <Field label="Full name" htmlFor="fullName" error={state.fieldErrors?.fullName} required>
          <Input
            id="fullName"
            name="fullName"
            autoComplete="name"
            placeholder="Your full name"
            leading={<User className="size-4.5" aria-hidden />}
            invalid={Boolean(state.fieldErrors?.fullName)}
            required
          />
        </Field>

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

        <Field
          label="Mobile number"
          htmlFor="phone"
          error={state.fieldErrors?.phone}
          hint="Used for appointment reminders"
          required
        >
          <Input
            id="phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            placeholder="9876543210"
            leading={<Phone className="size-4.5" aria-hidden />}
            invalid={Boolean(state.fieldErrors?.phone)}
            required
          />
        </Field>

        <Field
          label="Password"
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
          label="Confirm password"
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

        <Checkbox
          name="acceptTerms"
          label={
            <>
              I agree to the{' '}
              <Link href="/terms" className="font-semibold text-brand-700 underline">
                terms &amp; conditions
              </Link>{' '}
              and the{' '}
              <Link href="/privacy" className="font-semibold text-brand-700 underline">
                privacy policy
              </Link>
              , including how my health information is stored and used.
            </>
          }
        />
        {state.fieldErrors?.acceptTerms && (
          <p className="text-sm text-red-600" role="alert">
            {state.fieldErrors.acceptTerms}
          </p>
        )}

        <SubmitButton pendingLabel="Creating your account…">Create account</SubmitButton>
      </form>

      <p className="mt-6 text-center text-sm text-ink-soft">
        Already have an account?{' '}
        <Link href="/login" className="font-semibold text-brand-700 hover:text-brand-800">
          Sign in
        </Link>
      </p>
    </div>
  );
}
