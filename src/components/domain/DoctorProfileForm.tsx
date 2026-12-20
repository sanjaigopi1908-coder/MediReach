'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Crosshair, Loader2, Save, ShieldCheck } from 'lucide-react';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Textarea, Checkbox } from '@/components/ui/Field';
import { Alert } from '@/components/ui/Alert';
import { updateDoctorProfileAction } from '@/services/profile.actions';

export interface DoctorProfileValues {
  fullName: string;
  phone: string;
  specialtySlug: string;
  qualifications: string;
  experienceYears: number;
  consultationFee: number;
  offersVideo: boolean;
  videoConsultationFee: number;
  bio: string;
  clinicName: string;
  clinicAddress: string;
  city: string;
  state: string;
  pincode: string;
  latitude: number | null;
  longitude: number | null;
  languages: string[];
  isAcceptingPatients: boolean;
}

export function DoctorProfileForm({
  initial,
  specialties,
  registrationNumber,
  verificationStatus,
}: {
  initial: DoctorProfileValues;
  specialties: { slug: string; name: string }[];
  registrationNumber: string;
  verificationStatus: 'pending' | 'verified' | 'rejected';
}) {
  const router = useRouter();
  const [values, setValues] = React.useState(initial);
  const [languagesText, setLanguagesText] = React.useState(initial.languages.join(', '));
  const [busy, setBusy] = React.useState(false);
  const [locating, setLocating] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);

  const set = <K extends keyof DoctorProfileValues>(key: K, value: DoctorProfileValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  function useMyLocation() {
    setError(null);
    if (!navigator.geolocation) {
      setError('This browser cannot detect a location. Enter the coordinates manually.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setValues((v) => ({
          ...v,
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
        }));
      },
      () => {
        setLocating(false);
        setError('Could not detect your location. Enter the clinic coordinates manually.');
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);

    const languages = languagesText
      .split(',')
      .map((l) => l.trim())
      .filter(Boolean);

    const result = await updateDoctorProfileAction({
      ...values,
      languages,
      latitude: values.latitude ?? undefined,
      longitude: values.longitude ?? undefined,
      videoConsultationFee: values.offersVideo ? values.videoConsultationFee : undefined,
    });

    setBusy(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    setSaved(true);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      {error && <Alert tone="error">{error}</Alert>}
      {saved && <Alert tone="success">Your profile has been saved.</Alert>}

      {/*
        Registration number and verification status are shown but not editable.
        Two database triggers reject any attempt to change them from here —
        a doctor marking themselves verified would defeat the whole process.
      */}
      <Card>
        <CardHeader>
          <CardTitle>Medical registration</CardTitle>
        </CardHeader>
        <CardBody>
          <dl className="grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-sm text-ink-muted">Registration number</dt>
              <dd className="font-mono font-medium text-ink">{registrationNumber}</dd>
            </div>
            <div>
              <dt className="text-sm text-ink-muted">Verification</dt>
              <dd className="flex items-center gap-1.5 font-medium">
                {verificationStatus === 'verified' ? (
                  <>
                    <ShieldCheck className="size-4 text-teal-600" aria-hidden />
                    <span className="text-teal-700">Verified</span>
                  </>
                ) : verificationStatus === 'pending' ? (
                  <span className="text-amber-700">Awaiting review</span>
                ) : (
                  <span className="text-red-700">Rejected</span>
                )}
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-xs leading-relaxed text-ink-muted">
            Neither field can be changed here. Your registration number is never published on your
            public profile — patients see only that an administrator checked it.
          </p>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>About you</CardTitle>
        </CardHeader>
        <CardBody className="space-y-4">
          <Field label="Full name" htmlFor="d-name" required>
            <Input
              id="d-name"
              value={values.fullName}
              onChange={(e) => set('fullName', e.target.value)}
              maxLength={120}
            />
          </Field>

          <Field label="Phone" htmlFor="d-phone">
            <Input
              id="d-phone"
              type="tel"
              value={values.phone}
              onChange={(e) => set('phone', e.target.value)}
            />
          </Field>

          <Field label="Specialty" htmlFor="d-specialty" required>
            <Select
              id="d-specialty"
              value={values.specialtySlug}
              onChange={(e) => set('specialtySlug', e.target.value)}
            >
              {specialties.map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Qualifications" htmlFor="d-quals" required>
            <Input
              id="d-quals"
              value={values.qualifications}
              onChange={(e) => set('qualifications', e.target.value)}
              maxLength={200}
              placeholder="MBBS, MD (General Medicine)"
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Years of experience" htmlFor="d-exp" required>
              <Input
                id="d-exp"
                type="number"
                min={0}
                max={70}
                value={values.experienceYears}
                onChange={(e) => set('experienceYears', Number(e.target.value))}
              />
            </Field>
            <Field
              label="Languages"
              htmlFor="d-languages"
              hint="Comma separated"
            >
              <Input
                id="d-languages"
                value={languagesText}
                onChange={(e) => setLanguagesText(e.target.value)}
                placeholder="English, Tamil, Hindi"
              />
            </Field>
          </div>

          <Field
            label="About"
            htmlFor="d-bio"
            hint="Shown on your public profile"
          >
            <Textarea
              id="d-bio"
              value={values.bio}
              onChange={(e) => set('bio', e.target.value)}
              rows={4}
              maxLength={2000}
            />
          </Field>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Consultation</CardTitle>
        </CardHeader>
        <CardBody className="space-y-4">
          <Field label="In-person fee (₹)" htmlFor="d-fee" required>
            <Input
              id="d-fee"
              type="number"
              min={0}
              max={100000}
              value={values.consultationFee}
              onChange={(e) => set('consultationFee', Number(e.target.value))}
            />
          </Field>

          <Checkbox
            checked={values.offersVideo}
            onChange={(e) => set('offersVideo', e.target.checked)}
            label="I offer video consultations"
          />

          {values.offersVideo && (
            <Field label="Video consultation fee (₹)" htmlFor="d-vfee">
              <Input
                id="d-vfee"
                type="number"
                min={0}
                max={100000}
                value={values.videoConsultationFee}
                onChange={(e) => set('videoConsultationFee', Number(e.target.value))}
              />
            </Field>
          )}

          <Checkbox
            checked={values.isAcceptingPatients}
            onChange={(e) => set('isAcceptingPatients', e.target.checked)}
            label="Accepting new appointments"
            hint="Turning this off stops new bookings; confirmed appointments are unaffected"
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Where you practise</CardTitle>
        </CardHeader>
        <CardBody className="space-y-4">
          <Field label="Clinic or hospital name" htmlFor="d-clinic">
            <Input
              id="d-clinic"
              value={values.clinicName}
              onChange={(e) => set('clinicName', e.target.value)}
              maxLength={160}
            />
          </Field>

          <Field label="Address" htmlFor="d-address">
            <Textarea
              id="d-address"
              value={values.clinicAddress}
              onChange={(e) => set('clinicAddress', e.target.value)}
              rows={2}
              maxLength={400}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="City" htmlFor="d-city">
              <Input
                id="d-city"
                value={values.city}
                onChange={(e) => set('city', e.target.value)}
              />
            </Field>
            <Field label="State" htmlFor="d-state">
              <Input
                id="d-state"
                value={values.state}
                onChange={(e) => set('state', e.target.value)}
              />
            </Field>
            <Field label="PIN code" htmlFor="d-pincode">
              <Input
                id="d-pincode"
                value={values.pincode}
                onChange={(e) => set('pincode', e.target.value)}
                inputMode="numeric"
                maxLength={6}
              />
            </Field>
          </div>

          <fieldset className="rounded-lg border border-hairline p-3">
            <legend className="px-1 text-sm font-semibold text-ink">Map location</legend>
            <p className="mb-3 text-xs leading-relaxed text-ink-muted">
              Without coordinates you will not appear in distance-based searches at all. Use your
              clinic&apos;s real position — set it while you are there, or copy it from Google
              Maps. A wrong location sends patients somewhere else.
            </p>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Latitude" htmlFor="d-lat">
                <Input
                  id="d-lat"
                  type="number"
                  step="0.000001"
                  min={-90}
                  max={90}
                  value={values.latitude ?? ''}
                  onChange={(e) =>
                    set('latitude', e.target.value === '' ? null : Number(e.target.value))
                  }
                />
              </Field>
              <Field label="Longitude" htmlFor="d-lng">
                <Input
                  id="d-lng"
                  type="number"
                  step="0.000001"
                  min={-180}
                  max={180}
                  value={values.longitude ?? ''}
                  onChange={(e) =>
                    set('longitude', e.target.value === '' ? null : Number(e.target.value))
                  }
                />
              </Field>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={useMyLocation}
              disabled={locating}
            >
              {locating ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <Crosshair className="size-4" aria-hidden />
              )}
              Use my current location
            </Button>
          </fieldset>
        </CardBody>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" loading={busy}>
          <Save className="size-4.5" aria-hidden />
          Save profile
        </Button>
      </div>
    </form>
  );
}
