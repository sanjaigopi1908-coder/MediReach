'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { CheckCheck } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { markAllNotificationsReadAction } from '@/services/notification.actions';

/** "Mark all read" — isolated as a client component so the feed stays a server one. */
export function MarkAllReadButton() {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);

  return (
    <Button
      variant="outline"
      size="sm"
      loading={busy}
      onClick={async () => {
        setBusy(true);
        await markAllNotificationsReadAction();
        setBusy(false);
        router.refresh();
      }}
    >
      <CheckCheck className="size-4" aria-hidden />
      Mark all read
    </Button>
  );
}
