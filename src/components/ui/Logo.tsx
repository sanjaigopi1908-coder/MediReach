import Link from 'next/link';
import { cn } from '@/lib/utils';
import { APP_NAME } from '@/config/constants';

/**
 * MediReach wordmark. The glyph is a stylised location pin whose centre is a
 * medical cross - "care, near you" in one shape.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('size-8', className)} role="img" aria-label={APP_NAME}>
      <defs>
        <linearGradient id="mr-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#2e76ef" />
          <stop offset="100%" stopColor="#0fb5a5" />
        </linearGradient>
      </defs>
      <path
        fill="url(#mr-grad)"
        d="M16 2c-5.8 0-10.5 4.6-10.5 10.3 0 7.3 9.1 17 10 17.9.3.3.7.3 1 0 .9-.9 10-10.6 10-17.9C26.5 6.6 21.8 2 16 2z"
      />
      <path
        fill="#fff"
        d="M14.3 7.4h3.4v3.5h3.5v3.4h-3.5v3.5h-3.4v-3.5h-3.5v-3.4h3.5z"
      />
    </svg>
  );
}

export function Logo({
  className,
  href = '/',
  showTagline = false,
}: {
  className?: string;
  href?: string;
  showTagline?: boolean;
}) {
  return (
    <Link href={href} className={cn('group inline-flex items-center gap-2.5', className)}>
      <LogoMark />
      <span className="flex flex-col leading-none">
        <span className="text-lg font-bold tracking-tight text-ink">
          Medi<span className="text-brand-600">Reach</span>
        </span>
        {showTagline && (
          <span className="mt-0.5 text-[0.65rem] font-medium text-ink-muted">
            Healthcare, Just a Reach Away
          </span>
        )}
      </span>
    </Link>
  );
}
