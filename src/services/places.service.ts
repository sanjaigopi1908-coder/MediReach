import 'server-only';

/**
 * Live hospital lookup against Google Places, for the emergency page.
 *
 * WHY THIS IS A LOOKUP AND NOT AN IMPORT
 *   The Google Maps Platform terms permit caching latitude and longitude for
 *   30 days and nothing else: names, addresses, phone numbers, ratings and
 *   opening hours carry no caching exception and must be fetched fresh on
 *   each use. Copying them into public.hospitals is exactly what that
 *   forbids, which is why the stored directory comes from OpenStreetMap (see
 *   scripts/import-hospitals.mjs) and why nothing in this file writes to the
 *   database. Results are fetched, returned, rendered and forgotten.
 *
 *   The restriction also happens to produce the better product. An import is
 *   a snapshot that starts rotting the moment it finishes. A lookup made when
 *   someone is actually in trouble can answer the question an emergency
 *   turns on — is this place OPEN RIGHT NOW — which no stored copy can.
 *
 * WHY THE SERVER KEY, AGAIN
 *   Same reasoning as transport.service.ts: Places is billed per request, and
 *   a browser key is readable by anyone who opens devtools. Nearby Search is
 *   not a cheap SKU, so a public key here is someone else's bill waiting to
 *   happen. `import 'server-only'` makes leaking it a build error.
 *
 * WHEN IT IS NOT CONFIGURED
 *   Without GOOGLE_MAPS_SERVER_API_KEY this returns `configured: false` and
 *   the caller falls back to the stored OpenStreetMap directory, saying so on
 *   screen. The same stance the rest of MediReach takes to unconfigured
 *   providers — a useful answer beats an empty panel, as long as the page is
 *   honest about which one it gave.
 */

import { serverEnv } from '@/config/env.server';
import { haversineDistanceKm } from '@/lib/algorithms/haversine';
import type { Coordinates } from '@/types/domain';

const NEARBY_ENDPOINT = 'https://places.googleapis.com/v1/places:searchNearby';

/*
 * Places bills by the fields returned, so this asks for what the emergency
 * card actually shows and nothing else. `currentOpeningHours.openNow` is the
 * field the whole feature exists for.
 */
const FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.location',
  'places.nationalPhoneNumber',
  'places.currentOpeningHours.openNow',
  'places.websiteUri',
  'places.googleMapsUri',
  'places.businessStatus',
].join(',');

/**
 * Someone having a heart attack does not benefit from a complete list. Ten
 * is more than anyone will read, and a smaller page costs less and returns
 * sooner.
 */
const MAX_RESULTS = 10;

/** A stalled lookup is worse than no lookup on this page of all pages. */
const TIMEOUT_MS = 6_000;

export interface LiveHospital {
  /** Google's place id. Not stored; used as a render key and for the link. */
  id: string;
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
  phone: string | null;
  /** True/false from Google right now; null when Google did not say. */
  openNow: boolean | null;
  website: string | null;
  googleMapsUri: string | null;
  distanceKm: number;
}

export type LiveLookup =
  | { configured: false }
  | { configured: true; ok: true; hospitals: LiveHospital[] }
  | { configured: true; ok: false; error: string };

export const hasLivePlaces = Boolean(serverEnv.GOOGLE_MAPS_SERVER_API_KEY);

interface PlacesResponse {
  places?: Array<{
    id?: string;
    displayName?: { text?: string };
    formattedAddress?: string;
    location?: { latitude?: number; longitude?: number };
    nationalPhoneNumber?: string;
    currentOpeningHours?: { openNow?: boolean };
    websiteUri?: string;
    googleMapsUri?: string;
    businessStatus?: string;
  }>;
}

/**
 * Hospitals near a point, live from Google, nearest first.
 *
 * Nothing here is written anywhere. The returned objects are rendered and
 * dropped.
 */
export async function findLiveHospitalsNearby(
  origin: Coordinates,
  radiusKm = 10,
): Promise<LiveLookup> {
  const key = serverEnv.GOOGLE_MAPS_SERVER_API_KEY;
  if (!key) return { configured: false };

  let response: Response;
  try {
    response = await fetch(NEARBY_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': key,
        'X-Goog-FieldMask': FIELD_MASK,
      },
      body: JSON.stringify({
        includedTypes: ['hospital'],
        maxResultCount: MAX_RESULTS,
        rankPreference: 'DISTANCE',
        locationRestriction: {
          circle: {
            center: { latitude: origin.latitude, longitude: origin.longitude },
            radius: Math.min(Math.max(radiusKm, 1), 50) * 1000,
          },
        },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      // Google's terms forbid storing this content; Next must not cache it
      // into the Data Cache either.
      cache: 'no-store',
    });
  } catch (err) {
    const timedOut = err instanceof Error && err.name === 'TimeoutError';
    return {
      configured: true,
      ok: false,
      error: timedOut ? 'Google did not answer in time.' : 'Could not reach Google just now.',
    };
  }

  if (!response.ok) {
    // The body carries Google's own reason (billing disabled, API not
    // enabled, key restricted). Useful in the server log, never shown to a
    // patient, and never logged with the key.
    const detail = await response.text().catch(() => '');
    console.error(`Places searchNearby failed: HTTP ${response.status} ${detail.slice(0, 300)}`);
    return { configured: true, ok: false, error: 'Google refused the lookup.' };
  }

  const body = (await response.json()) as PlacesResponse;

  const hospitals: LiveHospital[] = [];
  for (const place of body.places ?? []) {
    const latitude = place.location?.latitude;
    const longitude = place.location?.longitude;
    const name = place.displayName?.text;

    // Without a name and a real position the card cannot be drawn honestly,
    // and a distance computed from a missing coordinate is an invented one.
    if (!name || !Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;

    // Google marks permanently closed places; sending someone to one during
    // an emergency is the worst failure this page could have.
    if (place.businessStatus === 'CLOSED_PERMANENTLY') continue;

    hospitals.push({
      id: place.id ?? `${latitude},${longitude}`,
      name,
      address: place.formattedAddress ?? null,
      latitude: latitude as number,
      longitude: longitude as number,
      phone: place.nationalPhoneNumber ?? null,
      openNow: place.currentOpeningHours?.openNow ?? null,
      website: place.websiteUri ?? null,
      googleMapsUri: place.googleMapsUri ?? null,
      distanceKm: haversineDistanceKm(origin, {
        latitude: latitude as number,
        longitude: longitude as number,
      }),
    });
  }

  hospitals.sort((a, b) => a.distanceKm - b.distanceKm);
  return { configured: true, ok: true, hospitals };
}
