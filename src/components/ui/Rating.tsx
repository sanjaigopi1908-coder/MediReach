import { Star } from 'lucide-react';
import { cn, pluralise } from '@/lib/utils';

/** Read-only star rating with an accessible text equivalent. */
export function Rating({
  value,
  count,
  size = 'sm',
  className,
  showCount = true,
}: {
  value: number;
  count?: number;
  size?: 'sm' | 'md';
  className?: string;
  showCount?: boolean;
}) {
  const px = size === 'sm' ? 'size-3.5' : 'size-4.5';
  const hasRatings = (count ?? 0) > 0;

  if (!hasRatings) {
    return <span className={cn('text-sm text-ink-muted', className)}>No ratings yet</span>;
  }

  return (
    <span
      className={cn('inline-flex items-center gap-1', className)}
      aria-label={`Rated ${value.toFixed(1)} out of 5 from ${pluralise(count ?? 0, 'review')}`}
    >
      <Star className={cn(px, 'fill-amber-400 text-amber-400')} aria-hidden />
      <span className={cn('font-semibold text-ink', size === 'sm' ? 'text-sm' : 'text-base')}>
        {value.toFixed(1)}
      </span>
      {showCount && <span className="text-sm text-ink-muted">({count})</span>}
    </span>
  );
}
