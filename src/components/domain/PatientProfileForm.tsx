'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Save } from 'lucide-react';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select } from '@/components/ui/Field';
import { Alert } from '@/components/ui/Alert';
import { updatePatientProfileAction } from '@/services/profile.actions';
import { BLOOD_GROUPS, GENDERS, GENDER_LABEL } from '@/config/constants';

export interface PatientProfileValues {
  fullName: string;
  phone: string;
  dateOfBirth: string;
  gender: string;
  bloodGroup: string;
  addressLine: string;
  city: string;
  state: string;
  pincode: string;
}

export function PatientProfileForm({ initial }: { initial: PatientProfileValues }) {
  const router = useRouter();
  const [values, setValues] = React.useState(initial);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);

  const set = <K extends keyof PatientProfileValues>(key: K, value: string) =>
    setValues((v) => ({ ...v, [key]: value }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);

    const result = await updatePatientProfileAction({
      ...values,
      gender: values.gender || undefined,
      bloodGroup: values.bloodGroup || undefined,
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

      <Card>
        <CardHeader>
          <CardTitle>About you</CardTitle>
        </CardHeader>
        <CardBody className="space-y-4">
          <Field label="Full name" htmlFor="full-name" required>
            <Input
              id="full-name"
              value={values.fullName}
              onChange={(e) => set('fullName', e.target.value)}
              autoComplete="name"
              maxLength={120}
            />
          </Field>

          <Field
            label="Phone"
            htmlFor="phone"
            hint="Shared with a doctor only after they accept your appointment"
          >
            <Input
              id="phone"
              type="tel"
              value={values.phone}
              onChange={(e) => set('phone', e.target.value)}
              autoComplete="tel"
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Date of birth" htmlFor="dob">
              <Input
                id="dob"
                type="date"
                value={values.dateOfBirth}
                onChange={(e) => set('dateOfBirth', e.target.value)}
                autoComplete="bday"
              />
            </Field>

            <Field label="Gender" htmlFor="gender">
              <Select
                id="gender"
                value={values.gender}
                onChange={(e) => set('gender', e.target.value)}
              >
                <option value="">Prefer not to say</option>
                {GENDERS.map((g) => (
                  <option key={g} value={g}>
                    {GENDER_LABEL[g]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <Field
            label="Blood group"
            htmlFor="blood-group"
            hint="Useful to a doctor in an urgent consultation"
          >
            <Select
              id="blood-group"
              value={values.bloodGroup}
              onChange={(e) => set('bloodGroup', e.target.value)}
            >
              <option value="">Not known</option>
              {BLOOD_GROUPS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </Select>
          </Field>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Address</CardTitle>
        </CardHeader>
        <CardBody className="space-y-4">
          <Field label="Address" htmlFor="address">
            <Input
              id="address"
              value={values.addressLine}
              onChange={(e) => set('addressLine', e.target.value)}
              autoComplete="street-address"
              maxLength={400}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="City" htmlFor="city">
              <Input
                id="city"
                value={values.city}
                onChange={(e) => set('city', e.target.value)}
                autoComplete="address-level2"
              />
            </Field>
            <Field label="State" htmlFor="state">
              <Input
                id="state"
                value={values.state}
                onChange={(e) => set('state', e.target.value)}
                autoComplete="address-level1"
              />
            </Field>
            <Field label="PIN code" htmlFor="pincode">
              <Input
                id="pincode"
                value={values.pincode}
                onChange={(e) => set('pincode', e.target.value)}
                inputMode="numeric"
                maxLength={6}
                autoComplete="postal-code"
              />
            </Field>
          </div>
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
