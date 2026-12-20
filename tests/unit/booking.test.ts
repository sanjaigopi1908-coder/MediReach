import { describe, expect, it } from 'vitest';
import {
  availableSlots,
  findNextAvailableSlot,
  generateSlotsForDate,
  hasConflict,
  intervalsOverlap,
  toDateKey,
} from '@/lib/algorithms/scheduling';
import type { AvailabilityException, DoctorAvailability } from '@/types/domain';

/**
 * Phase 5 booking-flow tests.
 *
 * TC-BOOK-01..24. These cover the rules a patient actually runs into: lead
 * time, breaks, leave, and the overlap semantics that decide whether two
 * appointments collide. The half-open interval [start, end) is the contract —
 * SQL uses tstzrange(start, end, '[)') and these assertions must agree with
 * it, because a mismatch would let the database accept a booking the UI said
 * was free or the reverse.
 */

/** A doctor who works 09:00–17:00 with a 13:00–14:00 break, 30-minute slots. */
function weekdayRule(weekday: number, over: Partial<DoctorAvailability> = {}): DoctorAvailability {
  return {
    id: `rule-${weekday}`,
    doctorId: 'doc-1',
    weekday,
    startTime: '09:00',
    endTime: '17:00',
    slotDurationMinutes: 30,
    breakStartTime: '13:00',
    breakEndTime: '14:00',
    consultationType: 'both',
    isActive: true,
    ...over,
  };
}

/** Monday 2 March 2026, local midnight. */
const MONDAY = new Date(2026, 2, 2);
/** Sunday 1 March 2026. */
const SUNDAY = new Date(2026, 2, 1);

/** A time well before the window, so lead time never interferes. */
const DAY_BEFORE = new Date(2026, 2, 1, 8, 0, 0);

describe('generateSlotsForDate — ALGORITHM 5', () => {
  it('TC-BOOK-01 generates no slots on a day with no rule', () => {
    const slots = generateSlotsForDate(
      SUNDAY,
      { rules: [weekdayRule(1)], exceptions: [], appointments: [] },
      { now: DAY_BEFORE },
    );
    expect(slots).toHaveLength(0);
  });

  it('TC-BOOK-02 emits every slot in the window and marks the break unavailable', () => {
    const slots = generateSlotsForDate(
      MONDAY,
      { rules: [weekdayRule(1)], exceptions: [], appointments: [] },
      { now: DAY_BEFORE },
    );

    // 8 hours at 30 minutes = 16 slots. All 16 are RETURNED — the two inside
    // the break come back marked rather than omitted, so the UI can show the
    // shape of the day instead of an unexplained gap.
    expect(slots).toHaveLength(16);
    expect(slots.filter((s) => s.isAvailable)).toHaveLength(14);
    expect(slots.filter((s) => s.unavailableReason === 'break')).toHaveLength(2);
  });

  it('TC-BOOK-03 closes exactly the slots inside the break, and no neighbours', () => {
    const slots = generateSlotsForDate(
      MONDAY,
      { rules: [weekdayRule(1)], exceptions: [], appointments: [] },
      { now: DAY_BEFORE },
    );

    const at = (hhmm: string) =>
      slots.find((s) => {
        const d = new Date(s.startsAt);
        return (
          `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` ===
          hhmm
        );
      });

    expect(at('13:00')?.unavailableReason).toBe('break');
    expect(at('13:30')?.unavailableReason).toBe('break');

    // The slot ending exactly AT the break start stays open: [12:30, 13:00)
    // does not overlap [13:00, 14:00) under half-open semantics.
    expect(at('12:30')?.isAvailable).toBe(true);
    // And the one starting exactly at the break end stays open too.
    expect(at('14:00')?.isAvailable).toBe(true);
  });

  it('TC-BOOK-04 ends the day so the last slot finishes on the window boundary', () => {
    const slots = generateSlotsForDate(
      MONDAY,
      { rules: [weekdayRule(1)], exceptions: [], appointments: [] },
      { now: DAY_BEFORE },
    );
    const last = slots[slots.length - 1];
    const end = new Date(last.endsAt);
    expect(end.getHours()).toBe(17);
    expect(end.getMinutes()).toBe(0);
  });

  it('TC-BOOK-05 drops a trailing partial slot that would overrun the window', () => {
    // 09:00-09:50 with 30-minute slots fits ONE slot, not one and a bit.
    const slots = generateSlotsForDate(
      MONDAY,
      {
        rules: [weekdayRule(1, { startTime: '09:00', endTime: '09:50', breakStartTime: null, breakEndTime: null })],
        exceptions: [],
        appointments: [],
      },
      { now: DAY_BEFORE },
    );
    expect(slots).toHaveLength(1);
    expect(new Date(slots[0].endsAt).getMinutes()).toBe(30);
  });

  it('TC-BOOK-06 marks a full-day exception as leave and offers nothing', () => {
    const exception: AvailabilityException = {
      id: 'ex-1',
      doctorId: 'doc-1',
      date: toDateKey(MONDAY),
      reason: 'Conference',
      isFullDay: true,
      startTime: null,
      endTime: null,
    };

    const slots = generateSlotsForDate(
      MONDAY,
      { rules: [weekdayRule(1)], exceptions: [exception], appointments: [] },
      { now: DAY_BEFORE },
    );

    expect(slots.every((s) => !s.isAvailable)).toBe(true);
    expect(slots.every((s) => s.unavailableReason === 'leave')).toBe(true);
  });

  it('TC-BOOK-07 applies a partial-day exception only to the hours it covers', () => {
    const exception: AvailabilityException = {
      id: 'ex-2',
      doctorId: 'doc-1',
      date: toDateKey(MONDAY),
      reason: 'Hospital rounds',
      isFullDay: false,
      startTime: '09:00',
      endTime: '12:00',
    };

    const slots = generateSlotsForDate(
      MONDAY,
      { rules: [weekdayRule(1)], exceptions: [exception], appointments: [] },
      { now: DAY_BEFORE },
    );

    const morning = slots.filter((s) => new Date(s.startsAt).getHours() < 12);
    const afternoon = slots.filter((s) => new Date(s.startsAt).getHours() >= 14);

    // A PARTIAL exception reports 'blocked'; a full-day one reports 'leave'
    // (TC-BOOK-06). The two are deliberately distinct so the slot picker can
    // say "doctor on leave" rather than the vaguer "blocked".
    expect(morning.length).toBeGreaterThan(0);
    expect(morning.every((s) => s.unavailableReason === 'blocked')).toBe(true);
    expect(afternoon.length).toBeGreaterThan(0);
    expect(afternoon.every((s) => s.isAvailable)).toBe(true);
  });

  it('TC-BOOK-08 marks slots taken by an existing appointment as booked', () => {
    const slots = generateSlotsForDate(
      MONDAY,
      {
        rules: [weekdayRule(1)],
        exceptions: [],
        appointments: [
          {
            id: 'appt-1',
            scheduledStart: new Date(2026, 2, 2, 10, 0).toISOString(),
            scheduledEnd: new Date(2026, 2, 2, 10, 30).toISOString(),
            status: 'confirmed',
          },
        ],
      },
      { now: DAY_BEFORE },
    );

    const ten = slots.find((s) => {
      const d = new Date(s.startsAt);
      return d.getHours() === 10 && d.getMinutes() === 0;
    });
    const tenThirty = slots.find((s) => {
      const d = new Date(s.startsAt);
      return d.getHours() === 10 && d.getMinutes() === 30;
    });

    expect(ten?.isAvailable).toBe(false);
    expect(ten?.unavailableReason).toBe('booked');
    // The adjacent slot must stay open: [10:30, 11:00) does not overlap
    // [10:00, 10:30) under half-open semantics.
    expect(tenThirty?.isAvailable).toBe(true);
  });

  it('TC-BOOK-09 honours the lead time on the current day', () => {
    // 10:15 on the Monday itself, with a 30-minute lead time: the 10:30 slot
    // is only 15 minutes away and must be closed.
    const slots = generateSlotsForDate(
      MONDAY,
      { rules: [weekdayRule(1)], exceptions: [], appointments: [] },
      { now: new Date(2026, 2, 2, 10, 15), leadTimeMinutes: 30 },
    );

    const tenThirty = slots.find((s) => {
      const d = new Date(s.startsAt);
      return d.getHours() === 10 && d.getMinutes() === 30;
    });
    const eleven = slots.find((s) => {
      const d = new Date(s.startsAt);
      return d.getHours() === 11 && d.getMinutes() === 0;
    });

    expect(tenThirty?.isAvailable).toBe(false);
    expect(tenThirty?.unavailableReason).toBe('past');
    expect(eleven?.isAvailable).toBe(true);
  });

  it('TC-BOOK-10 ignores inactive rules', () => {
    const slots = generateSlotsForDate(
      MONDAY,
      { rules: [weekdayRule(1, { isActive: false })], exceptions: [], appointments: [] },
      { now: DAY_BEFORE },
    );
    expect(slots).toHaveLength(0);
  });

  it('TC-BOOK-11 filters by consultation type', () => {
    const videoOnly = generateSlotsForDate(
      MONDAY,
      {
        rules: [weekdayRule(1, { consultationType: 'video' })],
        exceptions: [],
        appointments: [],
      },
      { now: DAY_BEFORE, consultationType: 'in_person' },
    );
    expect(videoOnly).toHaveLength(0);

    const both = generateSlotsForDate(
      MONDAY,
      { rules: [weekdayRule(1, { consultationType: 'both' })], exceptions: [], appointments: [] },
      { now: DAY_BEFORE, consultationType: 'in_person' },
    );
    expect(both.length).toBeGreaterThan(0);
  });

  it('TC-BOOK-12 merges two windows on the same weekday without duplicates', () => {
    const slots = generateSlotsForDate(
      MONDAY,
      {
        rules: [
          weekdayRule(1, {
            id: 'morning',
            startTime: '09:00',
            endTime: '11:00',
            breakStartTime: null,
            breakEndTime: null,
          }),
          weekdayRule(1, {
            id: 'evening',
            startTime: '18:00',
            endTime: '20:00',
            breakStartTime: null,
            breakEndTime: null,
          }),
        ],
        exceptions: [],
        appointments: [],
      },
      { now: DAY_BEFORE },
    );

    expect(slots).toHaveLength(8); // 4 + 4
    const starts = slots.map((s) => s.startsAt);
    expect(new Set(starts).size).toBe(starts.length);
    // And they come back in chronological order.
    expect([...starts].sort()).toEqual(starts);
  });

  it('TC-BOOK-13 does not loop forever on a window that reaches midnight', () => {
    // 23:00-23:59 once wrapped past midnight in the SQL twin; the TypeScript
    // implementation must terminate too.
    const slots = generateSlotsForDate(
      MONDAY,
      {
        rules: [
          weekdayRule(1, {
            startTime: '23:00',
            endTime: '23:59',
            slotDurationMinutes: 30,
            breakStartTime: null,
            breakEndTime: null,
          }),
        ],
        exceptions: [],
        appointments: [],
      },
      { now: DAY_BEFORE },
    );
    expect(slots).toHaveLength(1);
  });
});

describe('availableSlots — only what a patient can actually book', () => {
  const context = {
    rules: [weekdayRule(1)],
    exceptions: [],
    appointments: [],
  };

  /** Is `startsAt` offered as a bookable slot? */
  const isBookable = (startsAt: string, now: Date) =>
    availableSlots(new Date(startsAt), context, { now }).some((s) => s.startsAt === startsAt);

  it('TC-BOOK-14 accepts a slot that exists in the generated grid', () => {
    const startsAt = new Date(2026, 2, 2, 10, 0).toISOString();
    expect(isBookable(startsAt, DAY_BEFORE)).toBe(true);
  });

  it('TC-BOOK-15 rejects a time that is not on a slot boundary', () => {
    // 10:07 falls inside working hours but is not a slot start, so no patient
    // can be offered it — the grid is the only source of bookable times.
    const startsAt = new Date(2026, 2, 2, 10, 7).toISOString();
    expect(isBookable(startsAt, DAY_BEFORE)).toBe(false);
  });

  it('TC-BOOK-16 rejects a slot inside the break', () => {
    const startsAt = new Date(2026, 2, 2, 13, 0).toISOString();
    expect(isBookable(startsAt, DAY_BEFORE)).toBe(false);
  });

  it('TC-BOOK-17 rejects a slot on a day the doctor does not work', () => {
    const startsAt = new Date(2026, 2, 1, 10, 0).toISOString();
    expect(isBookable(startsAt, DAY_BEFORE)).toBe(false);
  });

  it('TC-BOOK-18 returns only available slots, never a blocked one', () => {
    const withLeave = availableSlots(
      MONDAY,
      {
        rules: [weekdayRule(1)],
        exceptions: [
          {
            id: 'ex-3',
            doctorId: 'doc-1',
            date: toDateKey(MONDAY),
            reason: 'Leave',
            isFullDay: true,
            startTime: null,
            endTime: null,
          },
        ],
        appointments: [],
      },
      { now: DAY_BEFORE },
    );
    expect(withLeave).toHaveLength(0);
  });
});

describe('findNextAvailableSlot', () => {
  it('TC-BOOK-19 finds the first slot on the next working day', () => {
    const next = findNextAvailableSlot(
      { rules: [weekdayRule(1)], exceptions: [], appointments: [] },
      { from: SUNDAY, horizonDays: 7 },
    );

    expect(next).not.toBeNull();
    const d = new Date(next!.startsAt);
    expect(d.getDay()).toBe(1); // Monday
    expect(d.getHours()).toBe(9);
    expect(d.getMinutes()).toBe(0);
  });

  it('TC-BOOK-20 returns null when nothing falls inside the horizon', () => {
    // Works Mondays only, but we look at a two-day window from Tuesday.
    const next = findNextAvailableSlot(
      { rules: [weekdayRule(1)], exceptions: [], appointments: [] },
      { from: new Date(2026, 2, 3), horizonDays: 2 },
    );
    expect(next).toBeNull();
  });
});

describe('intervalsOverlap and hasConflict — ALGORITHM 6', () => {
  const base = { start: '2026-03-02T10:00:00.000Z', end: '2026-03-02T10:30:00.000Z' };

  /** An existing appointment in the shape hasConflict expects. */
  const appt = (
    start: string,
    end: string,
    status = 'confirmed',
    id = 'a1',
  ) => ({ id, scheduledStart: start, scheduledEnd: end, status: status as never });

  it('TC-BOOK-21 reports no conflict against an empty schedule', () => {
    expect(hasConflict(base, [])).toBe(false);
  });

  it('TC-BOOK-22 reports a conflict for an identical interval', () => {
    expect(hasConflict(base, [appt(base.start, base.end)])).toBe(true);
  });

  it('TC-BOOK-23 treats a touching interval as free — [start, end) is half-open', () => {
    // The single most important assertion in this file: it must agree with
    // tstzrange(scheduled_start, scheduled_end, '[)') in the database's
    // exclusion constraint. If these ever disagree, the UI and the database
    // disagree about whether back-to-back appointments are legal.
    const before = appt('2026-03-02T09:30:00.000Z', '2026-03-02T10:00:00.000Z', 'confirmed', 'b');
    const after = appt('2026-03-02T10:30:00.000Z', '2026-03-02T11:00:00.000Z', 'confirmed', 'c');

    expect(intervalsOverlap(base, { start: before.scheduledStart, end: before.scheduledEnd })).toBe(
      false,
    );
    expect(hasConflict(base, [before, after])).toBe(false);
  });

  it('TC-BOOK-24 reports a conflict for a partial overlap at the front', () => {
    expect(
      hasConflict(base, [appt('2026-03-02T09:45:00.000Z', '2026-03-02T10:15:00.000Z')]),
    ).toBe(true);
  });

  it('TC-BOOK-25 reports a conflict for a partial overlap at the back', () => {
    expect(
      hasConflict(base, [appt('2026-03-02T10:15:00.000Z', '2026-03-02T10:45:00.000Z')]),
    ).toBe(true);
  });

  it('TC-BOOK-26 reports a conflict when an existing appointment encloses the new one', () => {
    expect(
      hasConflict(base, [appt('2026-03-02T09:00:00.000Z', '2026-03-02T12:00:00.000Z')]),
    ).toBe(true);
  });

  it('TC-BOOK-27 reports a conflict when the new appointment encloses an existing one', () => {
    const long = { start: '2026-03-02T09:00:00.000Z', end: '2026-03-02T12:00:00.000Z' };
    expect(hasConflict(long, [appt(base.start, base.end)])).toBe(true);
  });

  it('TC-BOOK-28 ignores appointments whose status has released the slot', () => {
    // Cancelled, rejected, completed and no-show appointments no longer hold
    // their time — only pending and confirmed do.
    for (const status of ['cancelled', 'rejected', 'completed', 'no_show']) {
      expect(hasConflict(base, [appt(base.start, base.end, status)])).toBe(false);
    }
    for (const status of ['pending', 'confirmed']) {
      expect(hasConflict(base, [appt(base.start, base.end, status)])).toBe(true);
    }
  });

  it('TC-BOOK-29 can ignore one appointment by id, as rescheduling requires', () => {
    // Moving an appointment must not find itself in its own way.
    const self = appt(base.start, base.end, 'confirmed', 'self');
    expect(hasConflict(base, [self])).toBe(true);
    expect(hasConflict(base, [self], { ignoreAppointmentId: 'self' })).toBe(false);
  });
});
