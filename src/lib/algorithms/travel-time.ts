/**
 * ============================================================================
 * ALGORITHM 8 — Road travel time from a straight-line distance
 * ============================================================================
 *
 * PURPOSE
 *   Turn the great-circle distance from ALGORITHM 1 into an honest estimate of
 *   how long the drive actually takes, so a patient choosing between hospitals
 *   compares minutes rather than kilometres.
 *
 * WHY DISTANCE ALONE MISLEADS
 *   Haversine measures the line a bird flies. A car follows roads, and in a
 *   dense Indian city the two diverge badly: a hospital 3 km away across a
 *   railway line can be a 25-minute drive, while 8 km down a ring road is ten.
 *   Ranking an emergency department by crow-flies distance can therefore send
 *   someone to the slower one. That is the failure this corrects.
 *
 * TWO SOURCES, ONE SHAPE
 *   When GOOGLE_MAPS_SERVER_API_KEY is configured, transport.service.ts asks
 *   the Google Routes API for a traffic-aware duration and the answer is
 *   measured. When it is not, this file estimates. Both return the same
 *   `TravelEstimate`, and `source` says which one spoke, so the UI can label
 *   an estimate as an estimate instead of quietly implying precision.
 *
 * THE MODEL
 *   Two corrections, applied in order.
 *
 *   1. CIRCUITY. Road distance exceeds straight-line distance by a factor
 *      that is well studied in transport geography and sits near 1.3 for
 *      gridded urban networks. Short hops suffer most, because a single
 *      one-way street or level crossing is a large share of a small trip.
 *
 *   2. EFFECTIVE SPEED, varying with distance. Average speed is NOT constant:
 *      a 2 km trip is almost entirely junctions, turns and stops, while a
 *      30 km trip spends most of its length on arterial roads. A single
 *      average would badly underestimate short trips and overestimate long
 *      ones, which is exactly backwards for a hospital search where short
 *      trips dominate.
 *
 * INPUT   straightLineKm (>= 0)
 * OUTPUT  TravelEstimate { minutes, roadKm, source: 'estimated', isEstimate }
 *
 * PSEUDOCODE
 *   FUNCTION estimateTravelTime(straightLineKm):
 *       IF straightLineKm is not finite OR < 0: RETURN null
 *       c, v    <- interpolate(straightLineKm) over the anchor table
 *       roadKm  <- straightLineKm x c
 *       minutes <- (roadKm / v) x 60
 *       RETURN { minutes: ceil(minutes), roadKm, source: 'estimated' }
 *
 * COMPLEXITY  O(1) time, O(1) space — a table lookup and two multiplications.
 *
 * HONESTY
 *   These constants are plausible urban-India defaults, not measurements of
 *   any particular city, and the model knows nothing of time of day, weather
 *   or the monsoon. It is strictly better than presenting crow-flies distance
 *   as though it were a journey, and strictly worse than the Routes API.
 *   Every value it produces is marked `isEstimate: true` so the interface can
 *   say so out loud.
 */

/** Where a travel figure came from. The UI labels these differently. */
export type TravelSource = 'routes_api' | 'estimated';

export interface TravelEstimate {
  /** Door-to-door driving time, whole minutes, always >= 1. */
  readonly minutes: number;
  /** Distance along roads in km, which exceeds the straight-line distance. */
  readonly roadKm: number;
  readonly source: TravelSource;
  /** True when modelled rather than measured. Drives the UI's hedging. */
  readonly isEstimate: boolean;
}

interface SpeedAnchor {
  /** Straight-line distance at which these values hold, in km. */
  readonly km: number;
  /** Road distance divided by straight-line distance. */
  readonly circuity: number;
  /** Effective door-to-door speed including stops, in km/h. */
  readonly speedKmph: number;
}

/**
 * Anchor points, interpolated between — NOT bands with hard edges.
 *
 * An earlier version of this used step bands and produced a visible defect: a
 * 5.0 km trip reported 23 min while a 5.5 km trip reported 20 min, because
 * the longer one crossed into a faster band. In a list sorted by distance
 * that reads as nonsense, and it undermines the whole point of showing
 * minutes instead of kilometres.
 *
 * Interpolating removes the discontinuity: both circuity and speed now vary
 * smoothly with distance, so travel time rises monotonically. The values
 * still encode the same physical claim — short urban trips are slower per km
 * because junctions and turns dominate, long trips are faster because
 * arterial roads do.
 */
const SPEED_ANCHORS: readonly SpeedAnchor[] = [
  { km: 0, circuity: 1.45, speedKmph: 12 },
  { km: 2, circuity: 1.45, speedKmph: 14 },
  { km: 5, circuity: 1.38, speedKmph: 18 },
  { km: 10, circuity: 1.32, speedKmph: 22 },
  { km: 25, circuity: 1.28, speedKmph: 28 },
  { km: 100, circuity: 1.22, speedKmph: 38 },
];

/** Linear interpolation, with both ends clamped to the nearest anchor. */
function interpolate(straightLineKm: number): { circuity: number; speedKmph: number } {
  const first = SPEED_ANCHORS[0];
  const last = SPEED_ANCHORS[SPEED_ANCHORS.length - 1];

  if (straightLineKm <= first.km) return { circuity: first.circuity, speedKmph: first.speedKmph };
  if (straightLineKm >= last.km) return { circuity: last.circuity, speedKmph: last.speedKmph };

  for (let i = 1; i < SPEED_ANCHORS.length; i += 1) {
    const hi = SPEED_ANCHORS[i];
    if (straightLineKm > hi.km) continue;

    const lo = SPEED_ANCHORS[i - 1];
    const t = (straightLineKm - lo.km) / (hi.km - lo.km);
    return {
      circuity: lo.circuity + t * (hi.circuity - lo.circuity),
      speedKmph: lo.speedKmph + t * (hi.speedKmph - lo.speedKmph),
    };
  }

  // Unreachable: the loop above covers every value below `last.km`.
  return { circuity: last.circuity, speedKmph: last.speedKmph };
}

/**
 * Estimate driving time from a straight-line distance.
 *
 * Returns `null` rather than a fabricated number when the input is unusable,
 * so callers must decide what to show instead of silently rendering "0 min".
 */
export function estimateTravelTime(straightLineKm: number | null | undefined): TravelEstimate | null {
  if (straightLineKm === null || straightLineKm === undefined) return null;
  if (!Number.isFinite(straightLineKm) || straightLineKm < 0) return null;

  const { circuity, speedKmph } = interpolate(straightLineKm);
  const roadKm = straightLineKm * circuity;
  const minutes = (roadKm / speedKmph) * 60;

  return {
    // Round up, never down: arriving early is harmless, arriving late is not.
    // Floor at 1 so an adjacent destination never reads as "0 min".
    minutes: Math.max(1, Math.ceil(minutes)),
    roadKm: Math.round(roadKm * 10) / 10,
    source: 'estimated',
    isEstimate: true,
  };
}

/**
 * Format a duration for display: "8 min", "1 h 05 min".
 *
 * Minutes are zero-padded past the hour so "1 h 05 min" cannot be misread as
 * "1 h 5 min" at a glance in a list of times.
 */
export function formatTravelMinutes(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes < 0) return '—';
  const whole = Math.round(minutes);
  if (whole < 60) return `${whole} min`;
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, '0')} min`;
}

/**
 * Latest safe departure time for an appointment.
 *
 * `bufferMinutes` covers parking, finding the department and checking in —
 * the part of a hospital visit no routing API models. Subtracting it from the
 * appointment rather than adding it to the journey keeps the arithmetic
 * obvious when this is read back in the UI.
 */
export function leaveByTime(
  appointmentAt: Date,
  travelMinutes: number,
  bufferMinutes = 15,
): Date | null {
  if (!Number.isFinite(travelMinutes) || travelMinutes < 0) return null;
  const at = appointmentAt.getTime();
  if (!Number.isFinite(at)) return null;
  return new Date(at - (travelMinutes + bufferMinutes) * 60_000);
}
