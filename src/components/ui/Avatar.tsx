import Image from 'next/image';
import { cn, initials } from '@/lib/utils';

const sizeMap = {
  xs: 'size-7 text-[0.65rem]',
  sm: 'size-9 text-xs',
  md: 'size-11 text-sm',
  lg: 'size-14 text-base',
  xl: 'size-20 text-xl',
} as const;

const pixelMap = { xs: 28, sm: 36, md: 44, lg: 56, xl: 80 } as const;

export function Avatar({
  src,
  name,
  size = 'md',
  className,
}: {
  src?: string | null;
  name?: string | null;
  size?: keyof typeof sizeMap;
  className?: string;
}) {
  const label = name ?? 'User';
  if (src) {
    return (
      <Image
        src={src}
        alt={label}
        width={pixelMap[size]}
        height={pixelMap[size]}
        className={cn('shrink-0 rounded-full object-cover ring-1 ring-hairline', sizeMap[size], className)}
      />
    );
  }
  return (
    <span
      aria-label={label}
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-brand-100 font-semibold text-brand-700 ring-1 ring-brand-200',
        sizeMap[size],
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
