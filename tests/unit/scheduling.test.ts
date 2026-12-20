import { describe, expect, it } from 'vitest';
import {
  atMinutes,
  availableSlots,
  findNextAvailableSlot,
  generateSlotsForDate,
  getRulesForDate,
  hasConflict,
  intervalsOverlap,
  isDoctorWorkingOn,
  minutesToTime,
  parseTimeToMinutes,
  toDateKey,
} from '@/lib/algorithms/scheduling';
import type {
  Appointment,
  AvailabilityException,
  DoctorAvailability,
} from '@/types/domain';

/**
 * TC-ALG-20 .. TC-ALG-45
 * ALGORITHM 4 (availability), ALGORITHM 5 (slot allocation),
 * ALGORITHM 6 (conflict detection).
 */

const DOCTOR_ID = 'doc-1';

/** Monday 2026-01-05 09:00 local. */
const MONDAY = new Date(2026, 0, 5, 9, 0, 0, 0);
/** Tuesday 2026-01-06. */
const TUESDAY = new Date(2026, 0, 6, 9, 0, 0, 0);
/** Sunday 2026-01-04. */
const SUNDAY = new Date(2026, 0, 4, 9, 0, 0, 0);

function rule(overrides: Partial<DoctorAvailability> = {}): DoctorAvailability {
  return {
    id: 'rule-1',
    doctorId: DOCTOR_ID,
    weekday: 1, // Monday
    startTime: '09:00',
    endTime: '12:00',
    slotDurationMinutes: 30,
    breakStartTime: null,
    breakEndTime: null,
    consultationType: 'both',
    isActive: true,
    ...overrides,
  };
}

function appointment(
  startHour: number,
  startMinute: number,
  durationMinutes: number,
  status: Appointment['status'] = 'confirmed',
  day: Date = MONDAY,
): Pick<Appointment, 'id' | 'scheduledStart' | 'scheduledEnd' | 'status'> {
  const start = new Date(day);
  start.setHours(startHour, startMinute, 0, 0);
  const end = new Date(start.getTime() + durationMinutes * 60_000);
  return {
    id: `appt-${startHour}-${startMinute}`,
    scheduledStart: start.toISOString(),
    scheduledEnd: end.toISOString(),
    status,
  };
}

/** A fixed "now" well before the Monday under test, so nothing is in the past. */
const NOW_BEFORE = new Date(2026, 0, 5, 0, 0, 0, 0);

/* -------------------------------------------------------------------------- */
describe('time helpers', () => {
  it('TC-ALG-20: parses and formats times', () => {
    expect(parseTimeToMinutes('09:00')).toBe(540);
    expect(parseTimeToMinutes('09:05:00')).toBe(545);
    expect(parseTimeToMinutes('23:59')).toBe(1439);
    expect(parseTimeToMinutes('0:30')).toBe(30);
    expect(minutesToTime(545)).toBe('09:05');
    expect(minutesToTime(0)).toBe('00:00');
  });

  it('TC-ALG-21: rejects malformed or out-of-range times', () => {
    expect(() => parseTimeToMinutes('24:00')).toThrow(RangeError);
    expect(() => parseTimeToMinutes('09:60')).toThrow(RangeError);
    expect(() => parseTimeToMinutes('9am')).toThrow(RangeError);
    expect(() => parseTimeToMinutes('')).toThrow(RangeError);
  });

  it('builds date keys and times on a day', () => {
    expect(toDateKey(MONDAY)).toBe('2026-01-05');
    expect(atMinutes(MONDAY, 570).getHours()).toBe(9);
    expect(atMinutes(MONDAY, 570).getMinutes()).toBe(30);
  });
});

/* -------------------------------------------------------------------------- */
describe('ALGORITHM 6 - conflict detection', () => {
  it('TC-ALG-22: treats intervals as half-open, so back-to-back slots do not clash', () => {
    const first = { start: new Date(2026, 0, 5, 10, 0), end: new Date(2026, 0, 5, 10, 30) };
    const second = { start: new Date(2026, 0, 5, 10, 30), end: new Date(2026, 0, 5, 11, 0) };
    expect(intervalsOverlap(first, second)).toBe(false);
    expect(intervalsOverlap(second, first)).toBe(false);
  });

  it('TC-ALG-23: detects partial overlap from either direction', () => {
    const a = { start: new Date(2026, 0, 5, 10, 0), end: new Date(2026, 0, 5, 10, 30) };
    const b = { start: new Date(2026, 0, 5, 10, 15), end: new Date(2026, 0, 5, 10, 45) };
    expect(intervalsOverlap(a, b)).toBe(true);
    expect(intervalsOverlap(b, a)).toBe(true);
  });

  it('TC-ALG-24: detects full containment', () => {
    const outer = { start: new Date(2026, 0, 5, 9, 0), end: new Date(2026, 0, 5, 12, 0) };
    const inner = { start: new Date(2026, 0, 5, 10, 0), end: new Date(2026, 0, 5, 10, 30) };
    expect(intervalsOverlap(outer, inner)).toBe(true);
    expect(intervalsOverlap(inner, outer)).toBe(true);
  });

  it('TC-ALG-25: a pending appointment blocks the slot', () => {
    const proposed = { start: new Date(2026, 0, 5, 10, 0), end: new Date(2026, 0, 5, 10, 30) };
    expect(hasConflict(proposed, [appointment(10, 0, 30, 'pending')])).toBe(true);
  });

  it('TC-ALG-26: cancelled, rejected, completed and no-show appointments release the slot', () => {
    const proposed = { start: new Date(2026, 0, 5, 10, 0), end: new Date(2026, 0, 5, 10, 30) };
    for (const status of ['cancelled', 'rejected', 'completed', 'no_show'] as const) {
      expect(hasConflict(proposed, [appointment(10, 0, 30, status)])).toBe(false);
    }
  });

  it('TC-ALG-27: ignores the appointment being rescheduled', () => {
    const existing = appointment(10, 0, 30, 'confirmed');
    const proposed = { start: new Date(2026, 0, 5, 10, 0), end: new Date(2026, 0, 5, 10, 30) };
    expect(hasConflict(proposed, [existing])).toBe(true);
    expect(hasConflict(proposed, [existing], { ignoreAppointmentId: existing.id })).toBe(false);
  });

  it('TC-ALG-28: no conflict against an empty schedule', () => {
    const proposed = { start: new Date(2026, 0, 5, 10, 0), end: new Date(2026, 0, 5, 10, 30) };
    expect(hasConflict(proposed, [])).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
describe('ALGORITHM 4 - availability checking', () => {
  it('TC-ALG-29: matches rules on the correct weekday only', () => {
    const ctx = { rules: [rule()], exceptions: [] };
    expect(isDoctorWorkingOn(MONDAY, ctx)).toBe(true);
    expect(isDoctorWorkingOn(TUESDAY, ctx)).toBe(false);
    expect(isDoctorWorkingOn(SUNDAY, ctx)).toBe(false);
  });

  it('TC-ALG-30: ignores inactive rules', () => {
    const ctx = { rules: [rule({ isActive: false })], exceptions: [] };
    expect(isDoctorWorkingOn(MONDAY, ctx)).toBe(false);
  });

  it('TC-ALG-31: a full-day leave exception removes the whole day', () => {
    const exception: AvailabilityException = {
      id: 'ex-1',
      doctorId: DOCTOR_ID,
      date: '2026-01-05',
      reason: 'Leave',
      isFullDay: true,
      startTime: null,
      endTime: null,
    };
    const ctx = { rules: [rule()], exceptions: [exception] };
    expect(isDoctorWorkingOn(MONDAY, ctx)).toBe(false);
    expect(getRulesForDate(MONDAY, ctx)).toHaveLength(0);
  });

  it('TC-ALG-32: filters rules by consultation type', () => {
    const ctx = { rules: [rule({ consultationType: 'in_person' })], exceptions: [] };
    expect(isDoctorWorkingOn(MONDAY, ctx, 'in_person')).toBe(true);
    expect(isDoctorWorkingOn(MONDAY, ctx, 'video')).toBe(false);
    // A "both" rule satisfies either type.
    const bothCtx = { rules: [rule({ consultationType: 'both' })], exceptions: [] };
    expect(isDoctorWorkingOn(MONDAY, bothCtx, 'video')).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
describe('ALGORITHM 5 - slot allocation', () => {
  const baseCtx = { rules: [rule()], exceptions: [], appointments: [] };

  it('TC-ALG-33: divides the working window into fixed-duration slots', () => {
    const slots = generateSlotsForDate(MONDAY, baseCtx, { now: NOW_BEFORE });
    // 09:00-12:00 in 30-minute steps = 6 slots.
    expect(slots).toHaveLength(6);
    expect(new Date(slots[0].startsAt).getHours()).toBe(9);
    expect(new Date(slots[0].startsAt).getMinutes()).toBe(0);
    expect(new Date(slots[5].startsAt).getHours()).toBe(11);
    expect(new Date(slots[5].startsAt).getMinutes()).toBe(30);
    expect(slots.every((s) => s.isAvailable)).toBe(true);
  });

  it('TC-ALG-34: never emits a trailing partial slot', () => {
    const ctx = {
      ...baseCtx,
      rules: [rule({ startTime: '09:00', endTime: '10:10', slotDurationMinutes: 30 })],
    };
    const slots = generateSlotsForDate(MONDAY, ctx, { now: NOW_BEFORE });
    // 09:00, 09:30 fit; 10:00-10:30 would run past 10:10, so it is dropped.
    expect(slots).toHaveLength(2);
    expect(new Date(slots[1].endsAt).getHours()).toBe(10);
    expect(new Date(slots[1].endsAt).getMinutes()).toBe(0);
  });

  it('TC-ALG-35: marks slots overlapping the break as unavailable', () => {
    const ctx = {
      ...baseCtx,
      rules: [rule({ breakStartTime: '10:00', breakEndTime: '10:30' })],
    };
    const slots = generateSlotsForDate(MONDAY, ctx, { now: NOW_BEFORE });
    const broken = slots.filter((s) => s.unavailableReason === 'break');
    expect(broken).toHaveLength(1);
    expect(new Date(broken[0].startsAt).getHours()).toBe(10);
    expect(availableSlots(MONDAY, ctx, { now: NOW_BEFORE })).toHaveLength(5);
  });

  it('TC-ALG-36: marks booked slots and keeps the rest bookable', () => {
    const ctx = { ...baseCtx, appointments: [appointment(10, 0, 30)] };
    const slots = generateSlotsForDate(MONDAY, ctx, { now: NOW_BEFORE });
    const booked = slots.filter((s) => s.unavailableReason === 'booked');
    expect(booked).toHaveLength(1);
    expect(new Date(booked[0].startsAt).getHours()).toBe(10);
    expect(availableSlots(MONDAY, ctx, { now: NOW_BEFORE })).toHaveLength(5);
  });

  it('TC-ALG-37: a booked slot cannot be booked again (no double booking)', () => {
    const ctx = { ...baseCtx, appointments: [appointment(10, 0, 30)] };
    const free = availableSlots(MONDAY, ctx, { now: NOW_BEFORE });
    const tenOClock = free.find((s) => {
      const d = new Date(s.startsAt);
      return d.getHours() === 10 && d.getMinutes() === 0;
    });
    expect(tenOClock).toBeUndefined();
    // 10:30 is a different slot and stays bookable.
    const tenThirty = free.find((s) => {
      const d = new Date(s.startsAt);
      return d.getHours() === 10 && d.getMinutes() === 30;
    });
    expect(tenThirty).toBeDefined();
  });

  it('TC-ALG-38: marks past slots relative to the injected clock', () => {
    const now = new Date(2026, 0, 5, 10, 15, 0, 0);
    const slots = generateSlotsForDate(MONDAY, baseCtx, { now });
    const past = slots.filter((s) => s.unavailableReason === 'past');
    // 09:00, 09:30, 10:00 have already started by 10:15.
    expect(past).toHaveLength(3);
    expect(availableSlots(MONDAY, baseCtx, { now })).toHaveLength(3);
  });

  it('TC-ALG-39: honours a minimum lead time', () => {
    const now = new Date(2026, 0, 5, 8, 50, 0, 0);
    // With 60 minutes' notice, 09:00 and 09:30 are too soon.
    const slots = availableSlots(MONDAY, baseCtx, { now, leadTimeMinutes: 60 });
    expect(new Date(slots[0].startsAt).getHours()).toBe(10);
    expect(slots).toHaveLength(4);
  });

  it('TC-ALG-40: a partial-day exception blocks only the affected slots', () => {
    const ctx = {
      ...baseCtx,
      exceptions: [
        {
          id: 'ex-2',
          doctorId: DOCTOR_ID,
          date: '2026-01-05',
          reason: 'Hospital rounds',
          isFullDay: false,
          startTime: '09:00',
          endTime: '10:00',
        } satisfies AvailabilityException,
      ],
    };
    const slots = generateSlotsForDate(MONDAY, ctx, { now: NOW_BEFORE });
    expect(slots.filter((s) => s.unavailableReason === 'blocked')).toHaveLength(2);
    expect(availableSlots(MONDAY, ctx, { now: NOW_BEFORE })).toHaveLength(4);
  });

  it('TC-ALG-41: returns no slots on a non-working day or a full-day leave', () => {
    expect(generateSlotsForDate(TUESDAY, baseCtx, { now: NOW_BEFORE })).toEqual([]);
    const onLeave = {
      ...baseCtx,
      exceptions: [
        {
          id: 'ex-3',
          doctorId: DOCTOR_ID,
          date: '2026-01-05',
          reason: 'Leave',
          isFullDay: true,
          startTime: null,
          endTime: null,
        } satisfies AvailabilityException,
      ],
    };
    expect(generateSlotsForDate(MONDAY, onLeave, { now: NOW_BEFORE })).toEqual([]);
  });

  it('TC-ALG-42: merges two sessions in one day without duplicates', () => {
    const ctx = {
      ...baseCtx,
      rules: [
        rule({ id: 'morning', startTime: '09:00', endTime: '11:00' }),
        rule({ id: 'evening', startTime: '17:00', endTime: '19:00' }),
      ],
    };
    const slots = generateSlotsForDate(MONDAY, ctx, { now: NOW_BEFORE });
    expect(slots).toHaveLength(8); // 4 morning + 4 evening
    const starts = slots.map((s) => s.startsAt);
    expect(new Set(starts).size).toBe(starts.length);
    // Sorted ascending.
    expect(starts).toEqual([...starts].sort());
  });

  it('TC-ALG-43: survives a misconfigured rule instead of looping forever', () => {
    const bad = {
      ...baseCtx,
      rules: [
        rule({ slotDurationMinutes: 0 }),
        rule({ id: 'r2', startTime: '12:00', endTime: '09:00' }),
      ],
    };
    expect(generateSlotsForDate(MONDAY, bad, { now: NOW_BEFORE })).toEqual([]);
  });
});

/* -------------------------------------------------------------------------- */
describe('findNextAvailableSlot', () => {
  it('TC-ALG-44: finds the first free slot across following days', () => {
    const ctx = {
      rules: [rule()], // Mondays only
      exceptions: [],
      appointments: [],
    };
    // Start on Tuesday: the next Monday is 6 days later.
    const next = findNextAvailableSlot(ctx, { from: TUESDAY, horizonDays: 14 });
    expect(next).not.toBeNull();
    const when = new Date(next!.startsAt);
    expect(when.getDay()).toBe(1);
    expect(when.getDate()).toBe(12); // Monday 2026-01-12
    expect(when.getHours()).toBe(9);
  });

  it('TC-ALG-45: returns null when nothing is free inside the horizon', () => {
    const ctx = { rules: [rule()], exceptions: [], appointments: [] };
    // Horizon of 3 days from Tuesday never reaches the next Monday.
    expect(findNextAvailableSlot(ctx, { from: TUESDAY, horizonDays: 3 })).toBeNull();
  });
});
