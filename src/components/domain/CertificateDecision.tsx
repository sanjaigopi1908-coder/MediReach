'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Check, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { Field, Textarea } from '@/components/ui/Field';
import { decideCertificateAction } from '@/services/certificate.actions';
import { withdrawCertificateAction } from '@/services/certificate.actions';
import {
  CERTIFICATE_KIND_LABELS,
  type CertificateKind,
} from '@/config/constants';

/**
 * The doctor's decision on one request.
 *
 * Two things here are deliberate and should survive a redesign:
 *
 *   * The clinical statement box starts EMPTY, not pre-filled with the
 *     patient's words. A default the doctor only has to click past is how a
 *     patient's self-diagnosis ends up printed as a clinical finding over a
 *     doctor's registration number.
 *   * Refusing demands a note. The constraint
 *     certificates_rejection_has_note enforces it anyway; asking for it here
 *     means the doctor finds out before they lose what they typed.
 */
export function CertificateDecision({
  certificateId,
  kind,
  patientName,
  suggestedWording,
}: {
  certificateId: string;
  kind: CertificateKind;
  patientName: string;
  suggestedWording: string;
}) {
  const router = useRouter();
  const [mode, setMode] = React.useState<'idle' | 'issue' | 'refuse'>('idle');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function submit(issue: boolean, form: FormData) {
    setBusy(true);
    setError(null);

    const result = await decideCertificateAction({
      certificateId,
      issue,
      clinicalStatement: String(form.get('clinicalStatement') ?? ''),
      doctorNote: String(form.get('doctorNote') ?? ''),
    });

    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  }

  if (mode === 'idle') {
    return (
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => setMode('issue')}>
          <Check className="size-4" aria-hidden />
          Issue certificate
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setMode('refuse')}>
          <X className="size-4" aria-hidden />
          Decline
        </Button>
      </div>
    );
  }

  return (
    <form
      className="mt-2 space-y-3 rounded-lg border border-hairline bg-slate-50 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit(mode === 'issue', new FormData(event.currentTarget));
      }}
    >
      {error && (
        <Alert tone="error" title="Not saved">
          {error}
        </Alert>
      )}

      {mode === 'issue' ? (
        <>
          <Field
            label="What the certificate will say"
            htmlFor={`statement-${certificateId}`}
            hint="Your words, printed over your name and registration number. This is the only clinical text on the document."
            required
          >
            <Textarea
              id={`statement-${certificateId}`}
              name="clinicalStatement"
              required
              rows={4}
              minLength={10}
              maxLength={2000}
              placeholder={suggestedWording}
            />
          </Field>
          <Field
            label="A note for the patient (optional)"
            htmlFor={`note-${certificateId}`}
            hint="Not printed on the certificate."
          >
            <Textarea id={`note-${certificateId}`} name="doctorNote" rows={2} maxLength={1000} />
          </Field>
          <p className="text-xs text-ink-soft">
            Issuing this records a {CERTIFICATE_KIND_LABELS[kind].toLowerCase()} certificate for{' '}
            {patientName} under your registration. It cannot be edited afterwards.
          </p>
        </>
      ) : (
        <Field
          label="Why you cannot issue this"
          htmlFor={`refuse-${certificateId}`}
          hint="The patient sees this. A refusal without a reason leaves them with nowhere to go."
          required
        >
          <Textarea
            id={`refuse-${certificateId}`}
            name="doctorNote"
            required
            rows={3}
            minLength={5}
            maxLength={1000}
            placeholder="For example: this period is not covered by our consultation — please book a follow-up and I can certify from that date."
          />
        </Field>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" variant={mode === 'issue' ? 'primary' : 'danger'} loading={busy}>
          {mode === 'issue' ? 'Issue it' : 'Send the refusal'}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setMode('idle')} disabled={busy}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** The patient's own cancel, available only while nobody has answered yet. */
export function WithdrawCertificateButton({ certificateId }: { certificateId: string }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          const result = await withdrawCertificateAction(certificateId);
          setBusy(false);
          if (!result.ok) {
            setError(result.error);
            return;
          }
          router.refresh();
        }}
      >
        Withdraw request
      </Button>
      {error && <span className="text-xs text-red-700">{error}</span>}
    </>
  );
}
