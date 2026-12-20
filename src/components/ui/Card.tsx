import * as React from 'react';
import { cn } from '@/lib/utils';

export function Card({
  className,
  interactive = false,
  ...rest
}: React.HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  return (
    <div
      {...rest}
      className={cn(
        'rounded-xl border border-hairline bg-white shadow-[0_1px_2px_rgba(14,23,38,0.04)]',
        interactive &&
          'transition-all duration-150 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-[0_8px_24px_rgba(14,23,38,0.08)]',
        className,
      )}
    />
  );
}

/**
 * Card header. `action` sits opposite the title — a "View all" link, a filter,
 * a small button — and is laid out only when present, so a plain header keeps
 * its simple block layout.
 */
export function CardHeader({
  className,
  action,
  children,
  ...rest
}: React.HTMLAttributes<HTMLDivElement> & { action?: React.ReactNode }) {
  return (
    <div {...rest} className={cn('border-b border-hairline px-5 py-4', className)}>
      {action ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">{children}</div>
          <div className="shrink-0">{action}</div>
        </div>
      ) : (
        children
      )}
    </div>
  );
}

export function CardTitle({ className, ...rest }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h3 {...rest} className={cn('text-base font-semibold text-ink', className)} />;
}

export function CardDescription({ className, ...rest }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p {...rest} className={cn('mt-0.5 text-sm text-ink-soft', className)} />;
}

export function CardBody({ className, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return <div {...rest} className={cn('px-5 py-4', className)} />;
}

export function CardFooter({ className, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...rest}
      className={cn('flex items-center gap-2 border-t border-hairline px-5 py-3', className)}
    />
  );
}
