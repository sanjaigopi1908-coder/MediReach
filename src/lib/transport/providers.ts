/**
 * ============================================================================
 * Ride-hailing hand-off links
 * ============================================================================
 *
 * WHAT THIS IS
 *   Builders for URLs that open Uber, Ola or Rapido with the pickup and
 *   destination already filled in. The patient taps one, their ride app opens,
 *   and they confirm the booking there.
 *
 * WHAT THIS IS NOT
 *   An integration. MediReach does not book the ride, cannot see its price,
 *   its ETA, its driver or whether it was ever confirmed. Nothing here calls
 *   an API or needs a key.
 *
 * WHY IT HAS TO WORK THIS WAY
 *   None of the three sells ride booking to a developer who simply wants it:
 *
 *     Rapido   No public developer API at all. Partner channels only.
 *     Ola      Invite-only since November 2017. Access is a sandbox,
 *              a certification review, then production credentials.
 *     Uber     The old Ride Request API was deprecated on 10 December 2022.
 *              Its replacement, the 3P Demand Rides API, needs business
 *              development approval.
 *
 *   Uber's own deeplink documentation is blunt about the ceiling: a deeplink
 *   "cannot return estimates, so you would need the APIs for pricing".
 *
 *   So the honest options were a hand-off or nothing. A hand-off is useful;
 *   inventing fares and ETAs we cannot observe would not be.
 *
 * THE SHAPE THIS LEAVES BEHIND
 *   `RideProvider` is an interface, not a hardcoded URL. If a partnership ever
 *   lands, a real adapter implements the same shape and the callers do not
 *   change.
 *
 * SAFETY
 *   Every provider here is an ordinary taxi. None is an ambulance: no
 *   paramedic, no oxygen, no priority in traffic. `src/config/constants.ts`
 *   carries that warning as EMERGENCY_TRANSPORT_WARNING, and no caller may
 *   render these options without it. In a life-threatening emergency the only
 *   correct action is to call 112.
 */

import type { Coordinates } from '@/types/domain';

export const RIDE_PROVIDERS = ['uber', 'ola', 'rapido', 'maps'] as const;
export type RideProviderId = (typeof RIDE_PROVIDERS)[number];

export interface RideProvider {
  readonly id: RideProviderId;
  readonly label: string;
  /** Shown under the label so the hand-off is never mistaken for a booking. */
  readonly note: string;
  /** False for providers that only show the route rather than hail a vehicle. */
  readonly hailsVehicle: boolean;
  buildUrl(trip: RideTrip): string;
}

export interface RideTrip {
  /** Where the patient is now. Omitted when location was declined. */
  readonly pickup?: Coordinates;
  readonly destination: Coordinates;
  /** Shown inside the ride app so the patient can confirm the right place. */
  readonly destinationName: string;
}

/**
 * Coordinates are formatted to six decimals — about 11 cm, far finer than any
 * street address needs, and short enough to keep the URL well inside limits.
 */
function coord(value: number): string {
  return value.toFixed(6);
}

function isFinitePair(c: Coordinates | undefined): c is Coordinates {
  return (
    c !== undefined &&
    Number.isFinite(c.latitude) &&
    Number.isFinite(c.longitude) &&
    Math.abs(c.latitude) <= 90 &&
    Math.abs(c.longitude) <= 180
  );
}

/**
 * Uber universal link.
 *
 * `action=setPickup` with `pickup=my_location` lets the Uber app resolve the
 * patient's own position, which is more accurate than anything the browser
 * hands us and avoids sending a coordinate we do not need to send.
 */
const uber: RideProvider = {
  id: 'uber',
  label: 'Uber',
  note: 'Opens the Uber app',
  hailsVehicle: true,
  buildUrl({ pickup, destination, destinationName }) {
    const params = new URLSearchParams({ action: 'setPickup' });

    if (isFinitePair(pickup)) {
      params.set('pickup[latitude]', coord(pickup.latitude));
      params.set('pickup[longitude]', coord(pickup.longitude));
    } else {
      params.set('pickup', 'my_location');
    }

    params.set('dropoff[latitude]', coord(destination.latitude));
    params.set('dropoff[longitude]', coord(destination.longitude));
    params.set('dropoff[nickname]', destinationName);

    return `https://m.uber.com/ul/?${params.toString()}`;
  },
};

/**
 * Ola web hand-off.
 *
 * The `olacabs://` scheme exists but dead-ends on a device without the app
 * installed, which is the worst outcome for someone who needs to get moving.
 * The https link opens the app when present and the site when not.
 */
const ola: RideProvider = {
  id: 'ola',
  label: 'Ola',
  note: 'Opens Ola',
  hailsVehicle: true,
  buildUrl({ pickup, destination }) {
    const params = new URLSearchParams();
    if (isFinitePair(pickup)) {
      params.set('lat', coord(pickup.latitude));
      params.set('lng', coord(pickup.longitude));
    }
    params.set('drop_lat', coord(destination.latitude));
    params.set('drop_lng', coord(destination.longitude));
    return `https://book.olacabs.com/?${params.toString()}`;
  },
};

/**
 * Rapido.
 *
 * Rapido publishes no deeplink specification, so there is no documented
 * parameter set to fill in and a guessed one would fail silently. This opens
 * Rapido at its own entry point and the patient enters the destination there.
 * `note` says so plainly rather than implying a prefilled trip.
 */
const rapido: RideProvider = {
  id: 'rapido',
  label: 'Rapido',
  note: 'Opens Rapido — enter the destination there',
  hailsVehicle: true,
  buildUrl() {
    return 'https://www.rapido.bike/';
  },
};

/**
 * Google Maps directions.
 *
 * Not a ride, and listed last for that reason. It is the only option that
 * works with no app installed and no account, which makes it the dependable
 * floor under the other three — and the right choice for someone being driven
 * by a relative.
 */
const maps: RideProvider = {
  id: 'maps',
  label: 'Directions',
  note: 'Route in Google Maps',
  hailsVehicle: false,
  buildUrl({ pickup, destination }) {
    const params = new URLSearchParams({
      api: '1',
      destination: `${coord(destination.latitude)},${coord(destination.longitude)}`,
      travelmode: 'driving',
    });
    if (isFinitePair(pickup)) {
      params.set('origin', `${coord(pickup.latitude)},${coord(pickup.longitude)}`);
    }
    return `https://www.google.com/maps/dir/?${params.toString()}`;
  },
};

const BY_ID: Record<RideProviderId, RideProvider> = { uber, ola, rapido, maps };

export function getRideProvider(id: RideProviderId): RideProvider {
  return BY_ID[id];
}

/**
 * Providers in the order they should be offered.
 *
 * Directions comes last deliberately: the three hailing options are what the
 * patient asked for, and Maps is the fallback that always works.
 */
export function rideOptions(trip: RideTrip): Array<{ provider: RideProvider; url: string }> {
  if (!isFinitePair(trip.destination)) return [];
  return RIDE_PROVIDERS.map((id) => {
    const provider = BY_ID[id];
    return { provider, url: provider.buildUrl(trip) };
  });
}
