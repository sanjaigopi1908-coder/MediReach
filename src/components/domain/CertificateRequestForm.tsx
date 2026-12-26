'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { FileText, Send } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { requestCertificateAction } from '@/services/certificate.actions';
import {
  CERTIFICATE_KINDS,
  CERTIFICATE_KIND_HINTS,
  CERTIFICATE_KIND_LABELS,
  CERTIFICATE_MAX_BACKDATE_DAYS,
  CERTIFICATE_MAX_PERIOD_DAYS,
  type CertificateKind,
} from '@/config/constants';

export interface EligibleDoctor {
  doctorId: string;
  fullName: string;
  specialtyName: string | null;
  lastSeen: string;
}

/** Local date in YYYY-MM-DD, which is what a `date` column and `<input type="date">` both want. */
function isoToday(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Asks a doctor the patient has already consulted for a certificate.
 *
 * The doctor list is not a dropdown of every doctor on the platform, and that
 * is the point: `certificates_request_own` refuses a request naming anyone the
 * patient has no completed appointment with, so offering a wider list would
 * only produce a form that fails on submit.
 */
export function CertificateRequestForm({ doctors }: { doctors: EligibleDoctor[] }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState(false);
  const [kind, setKind] = React.useState<CertificateKind>('sick_leave');

  if (doctors.length === 0) {
    return (
      <Alert tone="info" title="No doctor to ask yet">
        A certificate can only be issued by a doctor who has actually consulted you. Once you have
        completed a consultation, that doctor will appear here.
      </Alert>
    );
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);

    setBusy(true);
    setError(null);

    const result = await requestCertificateAction({
      doctorId: String(form.get('doctorId') ?? ''),
      kind: String(form.get('kind') ?? ''),
      reason: String(form.get('reason') ?? ''),
      periodStart: String(form.get('periodStart') ?? ''),
      periodEnd: String(form.get('periodEnd') ?? ''),
    });

    setBusy(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    setDone(true);
    router.refresh();
  }

  if (done) {
    return (
      <Alert tone="success" title="Request sent">
        Your doctor has been notified. You will get a notification as soon as they have decided, and
        the certificate will appear in the list below.
        <div className="mt-3">
          <Button variant="secondary" size="sm" onClick={() => setDone(false)}>
            Request another
          </Button>
        </div>
      </Alert>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {error && (
        <Alert tone="error" title="Could not send the request">
          {error}
        </Alert>
      )}

      <Field label="Which doctor" htmlFor="doctorId" required>
        <Select id="doctorId" name="doctorId" required defaultValue={doctors[0].doctorId}>
          {doctors.map((d) => (
            <option key={d.doctorId} value={d.doctorId}>
              {d.fullName}
              {d.specialtyName ? ` — ${d.specialtyName}` : ''}
            </option>
          ))}
        </Select>
      </Field>

      <Field label="What is it for" htmlFor="kind" hint={CERTIFICATE_KIND_HINTS[kind]} required>
        <Select
          id="kind"
          name="kind"
          required
          value={kind}
          onChange={(e) => setKind(e.target.value as CertificateKind)}
        >
          {CERTIFICATE_KINDS.map((k) => (
            <option key={k} value={k}>
              {CERTIFICATE_KIND_LABELS[k]}
            </option>
          ))}
        </Select>
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First day covered" htmlFor="periodStart" required>
          <Input
            id="periodStart"
            name="periodStart"
            type="date"
            required
            defaultValue={isoToday()}
            min={isoToday(-CERTIFICATE_MAX_BACKDATE_DAYS)}
          />
        </Field>
        <Field
          label="Last day covered"
          htmlFor="periodEnd"
          hint={`At most ${CERTIFICATE_MAX_PERIOD_DAYS} days in total`}
          required
        >
          <Input
            id="periodEnd"
            name="periodEnd"
            type="date"
            required
            defaultValue={isoToday()}
            min={isoToday(-CERTIFICATE_MAX_BACKDATE_DAYS)}
          />
        </Field>
      </div>

      <Field
        label="What do you need, and why"
        htmlFor="reason"
        hint="Your own words. Your doctor reads this; it is not printed on the certificate."
        required
      >
        <Textarea
          id="reason"
          name="reason"
          required
          rows={4}
          minLength={10}
          maxLength={2000}
          placeholder="For example: my employer needs a certificate for the three days I was off with a fever after our consultation on the 14th."
        />
      </Field>

      <p className="flex items-start gap-2 text-xs text-ink-soft">
        <FileText className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          Your doctor decides whether to issue this. They may decline, and they may word the
          certificate differently from your request — what it says is their clinical judgement, not
          yours or ours.
        </span>
      </p>

      <Button type="submit" loading={busy}>
        <Send className="size-4.5" aria-hidden />
        Send request
      </Button>
    </form>
  );
}
