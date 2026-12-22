'use client';

import { useActionState, useState } from 'react';
import Link from 'next/link';
import { BadgeCheck, Mail, Phone, User } from 'lucide-react';
import { registerDoctorAction, type ActionState } from '@/services/auth.actions';
import { Checkbox, Field, Input, PasswordInput, Select, Textarea } from '@/components/ui/Field';
import { Alert } from '@/components/ui/Alert';
import { SubmitButton } from './SubmitButton';
import { ResendConfirmation } from './ResendConfirmation';
import { SPECIALTIES } from '@/config/constants';

const INITIAL: ActionState = { ok: false };

function Fieldset({ legend, children }: { legend: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-4 border-t border-hairline pt-5 first:border-0 first:pt-0">
      <legend className="sr-only">{legend}</legend>
      <p className="text-xs font-bold tracking-wide text-teal-600 uppercase">{legend}</p>
      {children}
    </fieldset>
  );
}

export function RegisterDoctorForm() {
  const [state, formAction] = useActionState(registerDoctorAction, INITIAL);
  const [offersVideo, setOffersVideo] = useState(false);

  if (state.ok && state.message) {
    return (
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">Registration received</h1>
        <Alert tone="success" className="mt-5">
          {state.message}
        </Alert>

        {/* The professional details are saved by this point, so a confirmation
            link that never arrives costs the whole registration — the address
            is taken and the form cannot be filled in again. */}
        {state.needsConfirmation && state.email && <ResendConfirmation email={state.email} />}

        <p className="mt-6 text-sm text-ink-soft">
          <Link href="/login" className="font-semibold text-brand-700 hover:text-brand-800">
            Go to sign in
          </Link>
        </p>
      </div>
    );
  }

  const err = state.fieldErrors ?? {};

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-ink">Register as a doctor</h1>
      <p className="mt-1.5 text-ink-soft">
        Join MediReach so patients nearby can find and book you.
      </p>

      <Alert tone="info" className="mt-5" title="Verification is required">
        Your profile stays hidden from patients until an administrator has checked your medical
        registration and credential documents. You will upload those after signing in.
      </Alert>

      {state.message && !state.ok && (
        <Alert tone="error" className="mt-4">
          {state.message}
        </Alert>
      )}

      <form action={formAction} className="mt-6 space-y-5" noValidate>
        <Fieldset legend="Your account">
          <Field label="Full name" htmlFor="fullName" error={err.fullName} required>
            <Input
              id="fullName"
              name="fullName"
              autoComplete="name"
              placeholder="Dr Asha Menon"
              leading={<User className="size-4.5" aria-hidden />}
              invalid={Boolean(err.fullName)}
              required
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Email address" htmlFor="email" error={err.email} required>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                leading={<Mail className="size-4.5" aria-hidden />}
                invalid={Boolean(err.email)}
                required
              />
            </Field>
            <Field label="Mobile number" htmlFor="phone" error={err.phone} required>
              <Input
                id="phone"
                name="phone"
                type="tel"
                autoComplete="tel"
                placeholder="9876543210"
                leading={<Phone className="size-4.5" aria-hidden />}
                invalid={Boolean(err.phone)}
                required
              />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Password"
              htmlFor="password"
              error={err.password}
              hint="8+ characters, a letter and a number"
              required
            >
              <PasswordInput
                id="password"
                name="password"
                autoComplete="new-password"
                invalid={Boolean(err.password)}
                required
              />
            </Field>
            <Field
              label="Confirm password"
              htmlFor="confirmPassword"
              error={err.confirmPassword}
              required
            >
              <PasswordInput
                id="confirmPassword"
                name="confirmPassword"
                autoComplete="new-password"
                invalid={Boolean(err.confirmPassword)}
                required
              />
            </Field>
          </div>
        </Fieldset>

        <Fieldset legend="Professional details">
          <Field label="Specialty" htmlFor="specialtySlug" error={err.specialtySlug} required>
            <Select
              id="specialtySlug"
              name="specialtySlug"
              defaultValue=""
              invalid={Boolean(err.specialtySlug)}
              required
            >
              <option value="" disabled>
                Choose your specialty
              </option>
              {SPECIALTIES.map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Medical registration number"
              htmlFor="registrationNumber"
              error={err.registrationNumber}
              required
            >
              <Input
                id="registrationNumber"
                name="registrationNumber"
                placeholder="e.g. KMC/12345"
                leading={<BadgeCheck className="size-4.5" aria-hidden />}
                invalid={Boolean(err.registrationNumber)}
                required
              />
            </Field>
            <Field
              label="Issuing council"
              htmlFor="registrationCouncil"
              error={err.registrationCouncil}
              hint="Optional"
            >
              <Input
                id="registrationCouncil"
                name="registrationCouncil"
                placeholder="e.g. Karnataka Medical Council"
              />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Qualifications"
              htmlFor="qualifications"
              error={err.qualifications}
              required
            >
              <Input
                id="qualifications"
                name="qualifications"
                placeholder="MBBS, MD (Cardiology)"
                invalid={Boolean(err.qualifications)}
                required
              />
            </Field>
            <Field
              label="Years of experience"
              htmlFor="experienceYears"
              error={err.experienceYears}
              required
            >
              <Input
                id="experienceYears"
                name="experienceYears"
                type="number"
                min={0}
                max={70}
                defaultValue={0}
                invalid={Boolean(err.experienceYears)}
                required
              />
            </Field>
          </div>

          <Field
            label="Languages you consult in"
            htmlFor="languages"
            hint="Comma separated, e.g. English, Hindi, Kannada"
          >
            <Input id="languages" name="languages" placeholder="English, Hindi" />
          </Field>
        </Fieldset>

        <Fieldset legend="Consultation and fees">
          <Field
            label="In-person consultation fee (₹)"
            htmlFor="consultationFee"
            error={err.consultationFee}
            required
          >
            <Input
              id="consultationFee"
              name="consultationFee"
              type="number"
              min={0}
              step={50}
              defaultValue={500}
              invalid={Boolean(err.consultationFee)}
              required
            />
          </Field>

          <Checkbox
            name="offersVideo"
            checked={offersVideo}
            onChange={(e) => setOffersVideo(e.target.checked)}
            label="I also offer video consultations"
          />

          {offersVideo && (
            <Field
              label="Video consultation fee (₹)"
              htmlFor="videoConsultationFee"
              error={err.videoConsultationFee}
              required
            >
              <Input
                id="videoConsultationFee"
                name="videoConsultationFee"
                type="number"
                min={0}
                step={50}
                defaultValue={400}
                invalid={Boolean(err.videoConsultationFee)}
                required
              />
            </Field>
          )}
        </Fieldset>

        <Fieldset legend="Where you practise">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Clinic or hospital name" htmlFor="clinicName" error={err.clinicName}>
              <Input id="clinicName" name="clinicName" placeholder="Lakeview Clinic" />
            </Field>
            <Field label="City" htmlFor="city" error={err.city} required>
              <Input id="city" name="city" invalid={Boolean(err.city)} required />
            </Field>
          </div>

          <Field label="Clinic address" htmlFor="clinicAddress" error={err.clinicAddress}>
            <Textarea
              id="clinicAddress"
              name="clinicAddress"
              rows={2}
              placeholder="Street, area, landmark"
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="State" htmlFor="state" error={err.state} required>
              <Input id="state" name="state" invalid={Boolean(err.state)} required />
            </Field>
            <Field label="PIN code" htmlFor="pincode" error={err.pincode}>
              <Input id="pincode" name="pincode" inputMode="numeric" placeholder="560001" />
            </Field>
          </div>

          <p className="text-xs leading-relaxed text-ink-muted">
            You can set your exact map location from your profile after signing in. Until a
            location is set, your profile will not appear in distance-based searches.
          </p>
        </Fieldset>

        <Checkbox
          name="acceptTerms"
          label={
            <>
              I confirm the details above are accurate, and I agree to the{' '}
              <Link href="/terms" className="font-semibold text-brand-700 underline">
                terms &amp; conditions
              </Link>{' '}
              and{' '}
              <Link href="/privacy" className="font-semibold text-brand-700 underline">
                privacy policy
              </Link>
              .
            </>
          }
        />
        {err.acceptTerms && (
          <p className="text-sm text-red-600" role="alert">
            {err.acceptTerms}
          </p>
        )}

        <SubmitButton pendingLabel="Submitting registration…">Register as a doctor</SubmitButton>
      </form>

      <p className="mt-6 text-center text-sm text-ink-soft">
        Already registered?{' '}
        <Link href="/login" className="font-semibold text-brand-700 hover:text-brand-800">
          Sign in
        </Link>
      </p>
    </div>
  );
}
