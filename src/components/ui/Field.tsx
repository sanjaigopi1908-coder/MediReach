'use client';

import * as React from 'react';
import { AlertCircle, Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';

const control =
  'w-full rounded-lg border bg-white px-3.5 text-[0.95rem] text-ink placeholder:text-ink-muted ' +
  'transition-colors focus:outline-none focus:ring-4 disabled:bg-slate-50 disabled:text-ink-muted';

const controlOk = 'border-hairline focus:border-brand-500 focus:ring-brand-100';
const controlBad = 'border-red-300 focus:border-red-500 focus:ring-red-100';

/** Label + hint + error wrapper shared by every form control. */
export function Field({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
  className,
}: {
  label?: string;
  htmlFor?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      {label && (
        <label htmlFor={htmlFor} className="block text-sm font-semibold text-ink-soft">
          {label}
          {required && (
            <span className="ml-0.5 text-red-600" aria-hidden>
              *
            </span>
          )}
        </label>
      )}
      {children}
      {error ? (
        <p className="flex items-start gap-1.5 text-sm text-red-600" role="alert">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {error}
        </p>
      ) : hint ? (
        <p className="text-sm text-ink-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean; leading?: React.ReactNode }
>(function Input({ className, invalid, leading, ...rest }, ref) {
  if (leading) {
    return (
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-ink-muted">
          {leading}
        </span>
        <input
          ref={ref}
          aria-invalid={invalid || undefined}
          {...rest}
          className={cn(control, invalid ? controlBad : controlOk, 'h-11 pl-10', className)}
        />
      </div>
    );
  }
  return (
    <input
      ref={ref}
      aria-invalid={invalid || undefined}
      {...rest}
      className={cn(control, invalid ? controlBad : controlOk, 'h-11', className)}
    />
  );
});

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }
>(function Textarea({ className, invalid, rows = 4, ...rest }, ref) {
  return (
    <textarea
      ref={ref}
      rows={rows}
      aria-invalid={invalid || undefined}
      {...rest}
      className={cn(control, invalid ? controlBad : controlOk, 'py-2.5 leading-relaxed', className)}
    />
  );
});

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }
>(function Select({ className, invalid, children, ...rest }, ref) {
  return (
    <select
      ref={ref}
      aria-invalid={invalid || undefined}
      {...rest}
      className={cn(
        control,
        invalid ? controlBad : controlOk,
        'h-11 cursor-pointer appearance-none bg-[url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 20 20\' fill=\'%2355637a\'%3E%3Cpath fill-rule=\'evenodd\' d=\'M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z\' clip-rule=\'evenodd\'/%3E%3C/svg%3E")] bg-[length:1.25rem] bg-[position:right_0.75rem_center] bg-no-repeat pr-10',
        className,
      )}
    >
      {children}
    </select>
  );
});

/** Password input with a show/hide toggle. */
export const PasswordInput = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }
>(function PasswordInput({ className, invalid, ...rest }, ref) {
  const [visible, setVisible] = React.useState(false);
  return (
    <div className="relative">
      <input
        ref={ref}
        type={visible ? 'text' : 'password'}
        aria-invalid={invalid || undefined}
        {...rest}
        className={cn(control, invalid ? controlBad : controlOk, 'h-11 pr-11', className)}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-ink-muted hover:text-ink"
        aria-label={visible ? 'Hide password' : 'Show password'}
      >
        {visible ? <EyeOff className="size-4.5" aria-hidden /> : <Eye className="size-4.5" aria-hidden />}
      </button>
    </div>
  );
});

export const Checkbox = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement> & {
    label: React.ReactNode;
    /** Secondary line under the label, linked with aria-describedby. */
    hint?: React.ReactNode;
  }
>(function Checkbox({ className, label, hint, id, ...rest }, ref) {
  const autoId = React.useId();
  const inputId = id ?? autoId;
  const hintId = `${inputId}-hint`;
  return (
    <div className={cn('flex items-start gap-2.5', className)}>
      <input
        ref={ref}
        id={inputId}
        type="checkbox"
        aria-describedby={hint ? hintId : undefined}
        {...rest}
        className="mt-0.5 size-4.5 shrink-0 cursor-pointer rounded border-hairline text-brand-600 accent-brand-600"
      />
      <span className="min-w-0">
        <label htmlFor={inputId} className="cursor-pointer text-sm leading-relaxed text-ink-soft">
          {label}
        </label>
        {hint && (
          <span id={hintId} className="mt-0.5 block text-xs text-ink-muted">
            {hint}
          </span>
        )}
      </span>
    </div>
  );
});
