'use client';

import type { ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import { Button } from '@/components/ui/Button';

/**
 * Submit button wired to the parent form's pending state, so every auth form
 * gets a loading state without managing it by hand.
 */
export function SubmitButton({
  children,
  pendingLabel,
}: {
  children: ReactNode;
  pendingLabel?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" fullWidth size="lg" loading={pending}>
      {pending ? (pendingLabel ?? 'Please wait…') : children}
    </Button>
  );
}
