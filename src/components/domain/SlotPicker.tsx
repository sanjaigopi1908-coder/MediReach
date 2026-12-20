'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';
import type { TimeSlot } from '@/types/domain';

const REASON_LABEL: Record<NonNullable<TimeSlot['unavailableReason']>, string> = {
  booked: 'Already booked',
  break: 'Doctor on break',
  past: 'Too soon to book',
  blocked: 'Blocked by the doctor',
  leave: 'Doctor on leave',
};

/** Local time, e.g. "10:30". */
function timeLabel(iso: string) {
  return new Date(iso).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/**
 * Time-slot grid.
 *
 * Unavailable slots are rendered disabled rather than hidden, with the reason
 * in the tooltip and in screen-reader text. Hiding them would leave a patient
 * wondering whether a gap means "booked" or "the doctor does not work then" —
 * and would make a busy day look like an empty one.
 */
export function SlotPicker({
  slots,
  value,
  onChange,
  disabled = false,
}: {
  slots: TimeSlot[];
  value: string | null;
  onChange: (startsAt: string) => void;
  disabled?: boolean;
}) {
  if (slots.length === 0) {
    return (
      <p className="rounded-lg bg-slate-50 px-4 py-6 text-center text-sm text-ink-soft">
        The doctor has no consultation hours on this date.
      </p>
    );
  }

  const availableCount = slots.filter((s) => s.isAvailable).length;

  return (
    <div>
      <p className="mb-3 text-sm text-ink-soft" aria-live="polite">
        {availableCount > 0
          ? `${availableCount} of ${slots.length} slots available`
          : 'Every slot on this date is taken'}
      </p>

      <div
        role="radiogroup"
        aria-label="Available appointment times"
        className="grid grid-cols-3 gap-2 sm:grid-cols-4"
      >
        {slots.map((slot) => {
          const selected = value === slot.startsAt;
          const unavailable = !slot.isAvailable;
          const reason = slot.unavailableReason
            ? REASON_LABEL[slot.unavailableReason]
            : undefined;

          return (
            <button
              key={slot.startsAt}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={unavailable || disabled}
              title={reason}
              onClick={() => onChange(slot.startsAt)}
              className={cn(
                'relative rounded-lg border px-2 py-2.5 text-sm font-semibold transition-all',
                selected && 'border-brand-600 bg-brand-600 text-white shadow-sm',
                !selected &&
                  !unavailable &&
                  'border-hairline bg-white text-ink hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700',
                unavailable &&
                  'cursor-not-allowed border-hairline bg-slate-50 text-ink-muted line-through',
              )}
            >
              {timeLabel(slot.startsAt)}
              {reason && <span className="sr-only"> — {reason}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Horizontal strip of selectable dates. */
export function DateStrip({
  dates,
  value,
  onChange,
}: {
  /** 'YYYY-MM-DD' keys the doctor actually works. */
  dates: string[];
  value: string | null;
  onChange: (date: string) => void;
}) {
  if (dates.length === 0) {
    return (
      <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
        This doctor has not published any consultation hours yet, so there is nothing to book.
      </p>
    );
  }

  return (
    <div
      role="radiogroup"
      aria-label="Available dates"
      className="flex gap-2 overflow-x-auto pb-2"
    >
      {dates.map((dateKey) => {
        // Parse as local midnight; `new Date('2026-03-01')` would be UTC and
        // can land on the previous day in negative-offset time zones.
        const [y, m, d] = dateKey.split('-').map(Number);
        const date = new Date(y, m - 1, d);
        const selected = value === dateKey;

        return (
          <button
            key={dateKey}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(dateKey)}
            className={cn(
              'flex min-w-18 shrink-0 flex-col items-center rounded-lg border px-3 py-2.5 transition-all',
              selected
                ? 'border-brand-600 bg-brand-600 text-white shadow-sm'
                : 'border-hairline bg-white text-ink hover:border-brand-300 hover:bg-brand-50',
            )}
          >
            <span
              className={cn(
                'text-xs font-semibold',
                selected ? 'text-brand-100' : 'text-ink-muted',
              )}
            >
              {date.toLocaleDateString('en-IN', { weekday: 'short' })}
            </span>
            <span className="text-lg font-bold">{date.getDate()}</span>
            <span
              className={cn('text-xs', selected ? 'text-brand-100' : 'text-ink-muted')}
            >
              {date.toLocaleDateString('en-IN', { month: 'short' })}
            </span>
          </button>
        );
      })}
    </div>
  );
}
