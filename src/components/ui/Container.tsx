import * as React from 'react';
import { cn } from '@/lib/utils';

export function Container({
  className,
  size = 'default',
  ...rest
}: React.HTMLAttributes<HTMLDivElement> & { size?: 'narrow' | 'default' | 'wide' }) {
  const width = {
    narrow: 'max-w-3xl',
    default: 'max-w-6xl',
    wide: 'max-w-7xl',
  }[size];
  return <div {...rest} className={cn('mx-auto w-full px-4 sm:px-6 lg:px-8', width, className)} />;
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  align = 'center',
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  align?: 'left' | 'center';
  className?: string;
}) {
  return (
    <div
      className={cn(
        'max-w-2xl',
        align === 'center' ? 'mx-auto text-center' : 'text-left',
        className,
      )}
    >
      {eyebrow && (
        <p className="mb-2 text-sm font-bold tracking-wide text-teal-600 uppercase">{eyebrow}</p>
      )}
      <h2 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">{title}</h2>
      {description && <p className="mt-3 text-base leading-relaxed text-ink-soft">{description}</p>}
    </div>
  );
}
