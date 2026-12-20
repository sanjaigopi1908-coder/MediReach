'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Ban, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { setAccountStatusAction } from '@/services/admin.actions';
import type { AccountStatus } from '@/config/constants';

/**
 * Suspend or reinstate one account.
 *
 * Only ever suspends — it does not delete. Suspension locks sign-in while
 * preserving the account's clinical history; deletion is a separate, explicit
 * operation because an appointment record is a medical record, not a row to be
 * tidied away.
 */
export function AccountStatusControl({
  userId,
  name,
  status,
}: {
  userId: string;
  name: string;
  status: AccountStatus;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const suspended = status === 'suspended';

  // A deleted account has already been scrubbed; there is nothing to toggle.
  if (status === 'deleted') {
    return <span className="text-xs text-ink-muted">—</span>;
  }

  async function apply() {
    setBusy(true);
    setError(null);
    const result = await setAccountStatusAction(userId, suspended ? 'active' : 'suspended');
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        {suspended ? (
          <>
            <RotateCcw className="size-4" aria-hidden />
            Reinstate
          </>
        ) : (
          <>
            <Ban className="size-4" aria-hidden />
            Suspend
          </>
        )}
      </Button>

      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={apply}
        loading={busy}
        tone={suspended ? 'primary' : 'danger'}
        title={suspended ? `Reinstate ${name}?` : `Suspend ${name}?`}
        confirmLabel={suspended ? 'Reinstate account' : 'Suspend account'}
        message={
          <>
            <p>
              {suspended
                ? 'They will be able to sign in again and use MediReach normally.'
                : 'They will be signed out and unable to sign in or book appointments. Their existing appointments and records are preserved, and you can reinstate the account at any time.'}
            </p>
            {error && <p className="mt-3 text-sm font-semibold text-red-700">{error}</p>}
          </>
        }
      />
    </>
  );
}
