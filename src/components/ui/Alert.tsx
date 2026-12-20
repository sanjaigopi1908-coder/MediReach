import * as React from 'react';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

type Tone = 'info' | 'success' | 'warning' | 'error';

const config: Record<Tone, { wrap: string; icon: React.ReactNode }> = {
  info: {
    wrap: 'border-brand-200 bg-brand-50 text-brand-900',
    icon: <Info className="size-4.5 shrink-0 text-brand-600" aria-hidden />,
  },
  success: {
    wrap: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    icon: <CheckCircle2 className="size-4.5 shrink-0 text-emerald-600" aria-hidden />,
  },
  warning: {
    wrap: 'border-amber-200 bg-amber-50 text-amber-900',
    icon: <AlertTriangle className="size-4.5 shrink-0 text-amber-600" aria-hidden />,
  },
  error: {
    wrap: 'border-red-200 bg-red-50 text-red-900',
    icon: <XCircle className="size-4.5 shrink-0 text-red-600" aria-hidden />,
  },
};

export function Alert({
  tone = 'info',
  title,
  children,
  className,
}: {
  tone?: Tone;
  title?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  const { wrap, icon } = config[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn('flex gap-3 rounded-lg border px-4 py-3 text-sm', wrap, className)}
    >
      {icon}
      <div className="min-w-0 space-y-0.5">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="leading-relaxed opacity-90">{children}</div>}
      </div>
    </div>
  );
}
