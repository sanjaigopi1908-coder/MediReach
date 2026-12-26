'use client';

import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/Button';

/**
 * Opens the browser's print dialog, which is also its "Save as PDF".
 *
 * A client component for one line, because `window.print` is the whole
 * feature and shipping a PDF generator to produce the same file would be a
 * dependency, a cold start and a second layout to keep in step.
 */
export function PrintButton() {
  return (
    <Button size="sm" variant="secondary" onClick={() => window.print()}>
      <Printer className="size-4" aria-hidden />
      Print or save as PDF
    </Button>
  );
}
