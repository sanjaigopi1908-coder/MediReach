'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { MessageSquare } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { startConversationAction } from '@/services/messaging.actions';

/**
 * Opens (or creates) the conversation with a doctor, then goes to it.
 *
 * This is a button rather than a link on purpose. `ensure_conversation`
 * creates a row the first time, and a plain link would make that a GET: a
 * link prefetch, a crawler or a refresh would each try to start a thread.
 * Here it happens once, on a click.
 *
 * The database still has the final say — `ensure_conversation` refuses
 * unless the two have an appointment together — so the worst a tampered
 * doctor id can do is produce the message below.
 */
export function MessageDoctorButton({
  doctorId,
  label = 'Message',
  variant = 'outline',
  size = 'sm',
  className,
}: {
  doctorId: string;
  label?: string;
  variant?: React.ComponentProps<typeof Button>['variant'];
  size?: React.ComponentProps<typeof Button>['size'];
  className?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function open() {
    setBusy(true);
    setError(null);

    const result = await startConversationAction(doctorId);

    if (!result.ok) {
      setError(result.error);
      setBusy(false);
      return;
    }

    // Deliberately not clearing `busy`: the button stays disabled while the
    // navigation runs, so a second click cannot fire a second action.
    router.push(`/messages/${result.data.conversationId}`);
  }

  return (
    <>
      <Button
        variant={variant}
        size={size}
        onClick={open}
        disabled={busy}
        className={className}
      >
        <MessageSquare className="size-4" aria-hidden />
        {busy ? 'Opening…' : label}
      </Button>

      {error && (
        <Alert tone="error" className="w-full">
          {error}
        </Alert>
      )}
    </>
  );
}
