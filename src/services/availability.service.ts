import 'server-only';
import { createClient } from '@/lib/supabase/server';
import { generateSlotsForDate, toDateKey } from '@/lib/algorithms/scheduling';
import type {
  AvailabilityException,
  DoctorAvailability,
  TimeSlot,
} from '@/types/domain';
import type { ConsultationType } from '@/config/constants';

/**
 * Availability data access.
 *
 * Reading slots goes through the database, because the materialised
 * `availability_slots` table is the same inventory the booking transaction
 * locks — showing the patient anything else would mean offering times that are
 * not actually reservable.
 *
 * {@link generateSlotsForDate} (the TypeScript twin, ALGORITHM 5) is still used
 * here to classify *why* a slot is unavailable, which the slot table alone does
 * not record.
 */

/** Minimum notice before a slot may be booked. */
export const BOOKING_LEAD_TIME_MINUTES = 30;

function toRule(row: {
  id: string;
  doctor_id: string;
  weekday: number;
  start_time: string;
  end_time: string;
  slot_duration_minutes: number;
  break_start_time: string | null;
  break_end_time: string | null;
  consultation_type: 'in_person' | 'video' | 'both';
  is_active: boolean;
}): DoctorAvailability {
  return {
    id: row.id,
    doctorId: row.doctor_id,
    weekday: row.weekday,
    // Postgres returns 'HH:MM:SS'; the UI and algorithms want 'HH:MM'.
    startTime: row.start_time.slice(0, 5),
    endTime: row.end_time.slice(0, 5),
    slotDurationMinutes: row.slot_duration_minutes,
    breakStartTime: row.break_start_time?.slice(0, 5) ?? null,
    breakEndTime: row.break_end_time?.slice(0, 5) ?? null,
    consultationType: row.consultation_type,
    isActive: row.is_active,
  };
}

function toException(row: {
  id: string;
  doctor_id: string;
  exception_date: string;
  reason: string | null;
  is_full_day: boolean;
  start_time: string | null;
  end_time: string | null;
}): AvailabilityException {
  return {
    id: row.id,
    doctorId: row.doctor_id,
    date: row.exception_date,
    reason: row.reason,
    isFullDay: row.is_full_day,
    startTime: row.start_time?.slice(0, 5) ?? null,
    endTime: row.end_time?.slice(0, 5) ?? null,
  };
}

export async function getAvailabilityRules(doctorId: string): Promise<DoctorAvailability[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('doctor_availability')
    .select('*')
    .eq('doctor_id', doctorId)
    .order('weekday')
    .order('start_time');

  if (error || !data) return [];
  return data.map(toRule);
}

export async function getAvailabilityExceptions(
  doctorId: string,
  fromDate?: string,
): Promise<AvailabilityException[]> {
  const supabase = await createClient();
  let query = supabase
    .from('availability_exceptions')
    .select('*')
    .eq('doctor_id', doctorId)
    .order('exception_date');

  if (fromDate) query = query.gte('exception_date', fromDate);

  const { data, error } = await query;
  if (error || !data) return [];
  return data.map(toException);
}

/**
 * Bookable slots for one doctor on one date.
 *
 * Materialises the inventory first (idempotent), then reads it back. Slots
 * already taken are returned marked `booked` rather than hidden, so the
 * patient can see the shape of the day instead of a suspiciously sparse list.
 */
export async function getSlotsForDate(
  doctorId: string,
  date: Date,
  consultationType?: ConsultationType,
): Promise<TimeSlot[]> {
  const supabase = await createClient();
  const dateKey = toDateKey(date);

  // Generate the day's inventory if it does not exist yet.
  const { error: ensureError } = await supabase.rpc('ensure_slots_for_date', {
    p_doctor_id: doctorId,
    p_date: dateKey,
  });
  if (ensureError) {
    console.error('ensure_slots_for_date failed:', ensureError.message);
  }

  const dayStart = new Date(date);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(dayStart);
  dayEnd.setDate(dayEnd.getDate() + 1);

  const { data, error } = await supabase
    .from('availability_slots')
    .select('starts_at, ends_at, status, consultation_type')
    .eq('doctor_id', doctorId)
    .gte('starts_at', dayStart.toISOString())
    .lt('starts_at', dayEnd.toISOString())
    .order('starts_at');

  if (error || !data) return [];

  const earliestBookable = Date.now() + BOOKING_LEAD_TIME_MINUTES * 60_000;

  return data
    .filter((slot) => {
      if (!consultationType) return true;
      return slot.consultation_type === 'both' || slot.consultation_type === consultationType;
    })
    .map((slot) => {
      const startsAtMs = new Date(slot.starts_at).getTime();

      let reason: TimeSlot['unavailableReason'] | undefined;
      if (slot.status === 'booked') reason = 'booked';
      else if (slot.status === 'blocked') reason = 'blocked';
      else if (startsAtMs < earliestBookable) reason = 'past';

      return {
        startsAt: slot.starts_at,
        endsAt: slot.ends_at,
        isAvailable: reason === undefined,
        ...(reason ? { unavailableReason: reason } : {}),
      };
    });
}

/**
 * Which of the next `days` dates the doctor works at all.
 * Drives the date strip on the booking page, so a patient is not invited to
 * pick a Sunday when the doctor never works Sundays.
 */
export async function getWorkingDates(
  doctorId: string,
  from: Date,
  days = 30,
  consultationType?: ConsultationType,
): Promise<string[]> {
  const [rules, exceptions] = await Promise.all([
    getAvailabilityRules(doctorId),
    getAvailabilityExceptions(doctorId, toDateKey(from)),
  ]);

  const active = rules.filter((r) => r.isActive);
  if (active.length === 0) return [];

  const working: string[] = [];

  for (let i = 0; i < days; i++) {
    const day = new Date(from);
    day.setDate(day.getDate() + i);

    // ALGORITHM 5, reused: a date counts as working only if it would actually
    // produce at least one slot after breaks and exceptions are applied.
    const slots = generateSlotsForDate(
      day,
      { rules: active, exceptions, appointments: [] },
      { now: from, consultationType, leadTimeMinutes: BOOKING_LEAD_TIME_MINUTES },
    );

    if (slots.some((s) => s.isAvailable)) working.push(toDateKey(day));
  }

  return working;
}
