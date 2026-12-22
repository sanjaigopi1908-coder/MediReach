'use client';

import type { ComponentProps, ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import { Button } from '@/components/ui/Button';

/**
 * Submit button wired to the parent form's pending state, so every auth form
 * gets a loading state without managing it by hand.
 */
export function SubmitButton({
  children,
  pendingLabel,
  variant = 'primary',
  size = 'lg',
}: {
  children: ReactNode;
  pendingLabel?: string;
  variant?: ComponentProps<typeof Button>['variant'];
  size?: ComponentProps<typeof Button>['size'];
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" fullWidth size={size} variant={variant} loading={pending}>
      {pending ? (pendingLabel ?? 'Please wait…') : children}
    </Button>
  );
}
