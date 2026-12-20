'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, KeyRound, Trash2 } from 'lucide-react';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button, LinkButton } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field, Input } from '@/components/ui/Field';
import { Alert } from '@/components/ui/Alert';
import { deleteMyAccountAction } from '@/services/profile.actions';

/**
 * Account settings shared by patients and doctors.
 *
 * Deletion requires typing the confirmation word. That friction is deliberate:
 * the operation is irreversible, and a mis-click should not erase someone's
 * healthcare account.
 */
export function AccountSettings({ email, role }: { email: string; role: 'patient' | 'doctor' }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [confirmation, setConfirmation] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const CONFIRM_WORD = 'DELETE';

  async function remove() {
    if (confirmation !== CONFIRM_WORD) {
      setError(`Type ${CONFIRM_WORD} to confirm.`);
      return;
    }

    setBusy(true);
    setError(null);

    const result = await deleteMyAccountAction();

    setBusy(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    router.push('/?deleted=1');
  }

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Sign-in</CardTitle>
        </CardHeader>
        <CardBody className="space-y-4">
          <div>
            <p className="text-sm text-ink-muted">Email address</p>
            <p className="font-medium text-ink">{email}</p>
            <p className="mt-1 text-xs text-ink-muted">
              Your email is your sign-in identity and cannot be changed here.
            </p>
          </div>

          <LinkButton href="/forgot-password" variant="outline" size="sm">
            <KeyRound className="size-4" aria-hidden />
            Change password
          </LinkButton>
        </CardBody>
      </Card>

      <Card className="border-red-200">
        <CardHeader>
          <CardTitle className="text-emergency">Delete your account</CardTitle>
        </CardHeader>
        <CardBody>
          <div className="rounded-lg bg-red-50 p-4 text-sm leading-relaxed text-ink-soft">
            <p className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-4.5 shrink-0 text-emergency" aria-hidden />
              <span>
                <strong className="text-ink">This cannot be undone.</strong> Your name, email,
                phone number and address are erased and you will be signed out permanently.
              </span>
            </p>
            <p className="mt-3">
              {role === 'doctor'
                ? 'Your appointment history and the reviews patients left are retained in de-identified form. They are part of a clinical and professional record, and deleting them would remove evidence that care was given.'
                : 'Your appointment records are retained in de-identified form and unlinked from you. They are part of your doctors’ clinical records, which we are not entitled to destroy.'}
            </p>
            <p className="mt-3">
              If you have upcoming appointments, cancel them first so your doctors are told.
            </p>
          </div>

          <Button variant="danger" className="mt-4" onClick={() => setOpen(true)}>
            <Trash2 className="size-4.5" aria-hidden />
            Delete my account
          </Button>
        </CardBody>
      </Card>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Delete your account permanently?"
        description="There is no way to recover it afterwards."
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
              Keep my account
            </Button>
            <Button
              variant="danger"
              onClick={remove}
              loading={busy}
              disabled={confirmation !== CONFIRM_WORD}
            >
              Delete permanently
            </Button>
          </>
        }
      >
        {error && (
          <Alert tone="error" className="mb-4">
            {error}
          </Alert>
        )}

        <Field
          label={`Type ${CONFIRM_WORD} to confirm`}
          htmlFor="delete-confirm"
          required
        >
          <Input
            id="delete-confirm"
            value={confirmation}
            onChange={(e) => setConfirmation(e.target.value)}
            autoComplete="off"
            placeholder={CONFIRM_WORD}
          />
        </Field>
      </Dialog>
    </div>
  );
}
