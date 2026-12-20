/**
 * ============================================================================
 * ALGORITHMS 4, 5, 6 — Availability checking, slot allocation, conflict
 *                      detection
 * ============================================================================
 *
 * These three cooperate to answer one question a patient asks constantly:
 * "when can I actually see this doctor?"
 *
 * The functions here are deliberately pure (no I/O, no clock access except via
 * an injected `now`) so they can be unit-tested exhaustively and reused
 * unchanged on the server. The authoritative conflict check still happens
 * inside PostgreSQL — see database/migrations/0004_appointments.sql, where an
 * exclusion constraint makes double booking impossible even under concurrent
 * requests. The logic here exists to give fast, accurate feedback in the UI.
 */

import type {
  Appointment,
  AvailabilityException,
  DoctorAvailability,
  TimeSlot,
} from '@/types/domain';
import type { ConsultationType } from '@/config/constants';

/* -------------------------------------------------------------------------- */
/* Time helpers                                                               */
/* -------------------------------------------------------------------------- */

/** Parse 'HH:MM' or 'HH:MM:SS' into minutes since midnight. */
export function parseTimeToMinutes(time: string): number {
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(time.trim());
  if (!match) throw new RangeError(`parseTimeToMinutes: invalid time "${time}"`);
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) {
    throw new RangeError(`parseTimeToMinutes: out-of-range time "${time}"`);
  }
  return hours * 60 + minutes;
}

/** Inverse of parseTimeToMinutes: 545 -> '09:05'. */
export function minutesToTime(totalMinutes: number): string {
  const m = ((totalMinutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** 'YYYY-MM-DD' for a Date, in the host's local timezone. */
export function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate(),
  ).padStart(2, '0')}`;
}

/** Build a Date for a given calendar day plus minutes-since-midnight. */
export function atMinutes(day: Date, minutesSinceMidnight: number): Date {
  const d = new Date(day);
  d.setHours(0, 0, 0, 0);
  d.setMinutes(minutesSinceMidnight);
  return d;
}

/* -------------------------------------------------------------------------- */
/* ALGORITHM 6 — Appointment conflict detection                               */
/* -------------------------------------------------------------------------- */

export interface Interval {
  start: Date | string;
  end: Date | string;
}

const ms = (v: Date | string): number => (v instanceof Date ? v.getTime() : new Date(v).getTime());

/**
 * ALGORITHM 6 — Interval overlap test.
 *
 * PURPOSE  Decide whether two appointments collide.
 * INPUT    Two half-open intervals [start, end).
 * OUTPUT   true when they overlap.
 *
 * Intervals are HALF-OPEN: an appointment ending at 10:30 and the next
 * starting at 10:30 do NOT conflict. Getting this wrong is the classic
 * off-by-one in booking systems — it either blocks every back-to-back slot or
 * lets two patients share one minute.
 *
 *   overlap  ⇔  a.start < b.end  ∧  b.start < a.end
 *
 * COMPLEXITY  O(1).
 */
export function intervalsOverlap(a: Interval, b: Interval): boolean {
  return ms(a.start) < ms(b.end) && ms(b.start) < ms(a.end);
}

/**
 * ALGORITHM 6 (applied) — does a proposed appointment clash with existing ones?
 *
 * Only appointments that still hold the slot block it: `pending` and
 * `confirmed`. Cancelled, rejected, completed and no-show appointments release
 * their time.
 *
 * COMPLEXITY  O(n) over the doctor's appointments for the day.
 */
const BLOCKING_STATUSES = new Set(['pending', 'confirmed']);

export function hasConflict(
  proposed: Interval,
  existing: Pick<Appointment, 'id' | 'scheduledStart' | 'scheduledEnd' | 'status'>[],
  options: { ignoreAppointmentId?: string } = {},
): boolean {
  return existing.some((appt) => {
    if (options.ignoreAppointmentId && appt.id === options.ignoreAppointmentId) return false;
    if (!BLOCKING_STATUSES.has(appt.status)) return false;
    return intervalsOverlap(proposed, { start: appt.scheduledStart, end: appt.scheduledEnd });
  });
}

/* -------------------------------------------------------------------------- */
/* ALGORITHM 4 — Doctor availability checking                                 */
/* -------------------------------------------------------------------------- */

export interface AvailabilityContext {
  /** The doctor's recurring weekly rules. */
  rules: DoctorAvailability[];
  /** Specific dates blocked (leave, personal time). */
  exceptions: AvailabilityException[];
  /** Appointments already on the books for the day. */
  appointments: Pick<Appointment, 'id' | 'scheduledStart' | 'scheduledEnd' | 'status'>[];
}

/**
 * ALGORITHM 4 — Is the doctor working on this date at all?
 *
 * STEPS
 *   1. Reject dates in the past.
 *   2. Find active weekly rules matching the weekday (and consultation type).
 *   3. Reject if a full-day exception (leave / blocked date) covers the date.
 *   4. Otherwise the doctor has at least one working window that day.
 */
export function getRulesForDate(
  date: Date,
  ctx: Pick<AvailabilityContext, 'rules' | 'exceptions'>,
  consultationType?: ConsultationType,
): DoctorAvailability[] {
  const dateKey = toDateKey(date);

  const fullDayBlocked = ctx.exceptions.some((e) => e.date === dateKey && e.isFullDay);
  if (fullDayBlocked) return [];

  const weekday = date.getDay();
  return ctx.rules.filter((r) => {
    if (!r.isActive) return false;
    if (r.weekday !== weekday) return false;
    if (consultationType && r.consultationType !== 'both' && r.consultationType !== consultationType) {
      return false;
    }
    return true;
  });
}

export function isDoctorWorkingOn(
  date: Date,
  ctx: Pick<AvailabilityContext, 'rules' | 'exceptions'>,
  consultationType?: ConsultationType,
): boolean {
  return getRulesForDate(date, ctx, consultationType).length > 0;
}

/* -------------------------------------------------------------------------- */
/* ALGORITHM 5 — Appointment slot allocation                                  */
/* -------------------------------------------------------------------------- */

/**
 * ALGORITHM 5 — Generate the bookable slots for one doctor on one date.
 *
 * PURPOSE
 *   Turn a doctor's declared working rules into the concrete list of start
 *   times a patient can choose, with every unavailable slot explained.
 *
 * INPUT
 *   date               the calendar day to generate for
 *   ctx                weekly rules, date exceptions, existing appointments
 *   now                current time (injected, so tests are deterministic)
 *   consultationType   optional filter: only rules offering this type
 *   leadTimeMinutes    minimum notice before a slot may be booked
 *
 * OUTPUT
 *   TimeSlot[] ordered by start time. Every slot carries `isAvailable`, and
 *   when false an `unavailableReason` of 'past' | 'break' | 'booked' |
 *   'blocked' | 'leave'. We return unavailable slots rather than hiding them
 *   so the patient can see the shape of the day and pick another time.
 *
 * STEP-BY-STEP
 *   1. Resolve the weekly rules that apply to this date.
 *      If a full-day exception blocks it, return [] immediately.
 *   2. For each rule, walk from startTime to endTime in slotDurationMinutes
 *      steps. Discard a trailing partial slot that would run past endTime.
 *   3. Mark a slot unavailable when it:
 *        a. lies in the past or inside the lead-time window      -> 'past'
 *        b. overlaps the rule's break window                     -> 'break'
 *        c. overlaps a partial-day exception                     -> 'blocked'
 *        d. overlaps a pending/confirmed appointment             -> 'booked'
 *   4. Merge the per-rule lists, de-duplicate identical start times
 *      (overlapping rules), and sort ascending.
 *
 * PSEUDOCODE
 *   FUNCTION generateSlots(date, rules, exceptions, appointments, now):
 *       IF fullDayException(date) THEN RETURN []
 *       slots ← []
 *       FOR EACH rule IN rulesFor(date):
 *           cursor ← rule.startTime
 *           WHILE cursor + rule.slotDuration ≤ rule.endTime:
 *               slot ← [cursor, cursor + rule.slotDuration)
 *               IF slot.start < now + leadTime            THEN reason ← 'past'
 *               ELSE IF overlaps(slot, rule.break)        THEN reason ← 'break'
 *               ELSE IF overlaps(slot, partialException)  THEN reason ← 'blocked'
 *               ELSE IF overlaps(slot, bookedAppointment) THEN reason ← 'booked'
 *               ELSE reason ← NONE
 *               APPEND slot TO slots
 *               cursor ← cursor + rule.slotDuration
 *       RETURN sortByStart(deduplicate(slots))
 *
 * COMPLEXITY
 *   O(R · S + S · A) where R = rules for the day (≤ 3 in practice),
 *   S = slots generated, A = existing appointments. Effectively linear.
 */
export function generateSlotsForDate(
  date: Date,
  ctx: AvailabilityContext,
  options: {
    now?: Date;
    consultationType?: ConsultationType;
    leadTimeMinutes?: number;
  } = {},
): TimeSlot[] {
  const now = options.now ?? new Date();
  const leadTimeMinutes = options.leadTimeMinutes ?? 0;
  const earliestBookable = new Date(now.getTime() + leadTimeMinutes * 60_000);

  const rules = getRulesForDate(date, ctx, options.consultationType);
  if (rules.length === 0) return [];

  const dateKey = toDateKey(date);
  const partialExceptions = ctx.exceptions.filter(
    (e) => e.date === dateKey && !e.isFullDay && e.startTime && e.endTime,
  );

  const byStartTime = new Map<number, TimeSlot>();

  for (const rule of rules) {
    const startMin = parseTimeToMinutes(rule.startTime);
    const endMin = parseTimeToMinutes(rule.endTime);
    const step = rule.slotDurationMinutes;

    // Defensive: a misconfigured rule must not spin forever.
    if (step <= 0 || endMin <= startMin) continue;

    const breakStart = rule.breakStartTime ? parseTimeToMinutes(rule.breakStartTime) : null;
    const breakEnd = rule.breakEndTime ? parseTimeToMinutes(rule.breakEndTime) : null;

    for (let cursor = startMin; cursor + step <= endMin; cursor += step) {
      const slotStart = atMinutes(date, cursor);
      const slotEnd = atMinutes(date, cursor + step);
      const interval = { start: slotStart, end: slotEnd };

      let reason: TimeSlot['unavailableReason'] | undefined;

      if (slotStart.getTime() < earliestBookable.getTime()) {
        reason = 'past';
      } else if (
        breakStart !== null &&
        breakEnd !== null &&
        intervalsOverlap(interval, {
          start: atMinutes(date, breakStart),
          end: atMinutes(date, breakEnd),
        })
      ) {
        reason = 'break';
      } else if (
        partialExceptions.some((e) =>
          intervalsOverlap(interval, {
            start: atMinutes(date, parseTimeToMinutes(e.startTime!)),
            end: atMinutes(date, parseTimeToMinutes(e.endTime!)),
          }),
        )
      ) {
        reason = 'blocked';
      } else if (hasConflict(interval, ctx.appointments)) {
        reason = 'booked';
      }

      const slot: TimeSlot = {
        startsAt: slotStart.toISOString(),
        endsAt: slotEnd.toISOString(),
        isAvailable: reason === undefined,
        ...(reason ? { unavailableReason: reason } : {}),
      };

      // Overlapping rules can emit the same start time; keep the bookable one.
      const existing = byStartTime.get(cursor);
      if (!existing || (!existing.isAvailable && slot.isAvailable)) {
        byStartTime.set(cursor, slot);
      }
    }
  }

  return [...byStartTime.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, slot]) => slot);
}

/** Convenience: only the slots a patient can actually book. */
export function availableSlots(
  date: Date,
  ctx: AvailabilityContext,
  options?: Parameters<typeof generateSlotsForDate>[2],
): TimeSlot[] {
  return generateSlotsForDate(date, ctx, options).filter((s) => s.isAvailable);
}

/**
 * Earliest bookable slot within the next `horizonDays`, or null if none.
 * Powers the "Next available: Tomorrow, 10:30" line on doctor cards.
 */
export function findNextAvailableSlot(
  ctx: AvailabilityContext,
  options: {
    from?: Date;
    horizonDays?: number;
    consultationType?: ConsultationType;
    leadTimeMinutes?: number;
  } = {},
): TimeSlot | null {
  const from = options.from ?? new Date();
  const horizon = options.horizonDays ?? 14;

  for (let offset = 0; offset < horizon; offset++) {
    const day = new Date(from);
    day.setDate(day.getDate() + offset);

    const slots = availableSlots(day, ctx, {
      now: from,
      consultationType: options.consultationType,
      leadTimeMinutes: options.leadTimeMinutes,
    });
    if (slots.length > 0) return slots[0];
  }
  return null;
}
