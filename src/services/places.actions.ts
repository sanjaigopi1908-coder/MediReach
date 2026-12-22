'use server';

/**
 * The emergency page's "hospitals near me" lookup.
 *
 * It runs on the server for two reasons: the Places key must never reach a
 * browser, and the fallback reads the stored directory through the same
 * Supabase client every other page uses.
 *
 * Nothing is persisted. The patient's coordinates arrive, are used for one
 * lookup, and are not written to the database or to a log — a location is
 * the most sensitive thing this page handles, and the page asks for it only
 * when someone presses the button.
 */

import { findLiveHospitalsNearby, type LiveHospital } from '@/services/places.service';
import { searchHospitals } from '@/services/hospital.service';
import { latitudeSchema, longitudeSchema } from '@/lib/validation/schemas';
import type { Hospital, ServiceResult } from '@/types/domain';

export interface NearbyResult {
  /**
   * Which directory answered. The page says this out loud: a patient
   * deciding where to go deserves to know whether "open now" came from
   * Google a second ago or whether this is a stored list that cannot know.
   */
  source: 'google-live' | 'stored-directory';
  live: LiveHospital[];
  stored: Hospital[];
  /** Set when Google was configured but did not answer, so the page can say so. */
  liveFailure?: string;
}

export async function findNearbyHospitalsAction(
  lat: unknown,
  lng: unknown,
): Promise<ServiceResult<NearbyResult>> {
  const latitude = latitudeSchema.safeParse(lat);
  const longitude = longitudeSchema.safeParse(lng);
  if (!latitude.success || !longitude.success) {
    return { ok: false, error: 'That location does not look right.' };
  }

  const origin = { latitude: latitude.data, longitude: longitude.data };
  const lookup = await findLiveHospitalsNearby(origin);

  if (lookup.configured && lookup.ok && lookup.hospitals.length > 0) {
    return { ok: true, data: { source: 'google-live', live: lookup.hospitals, stored: [] } };
  }

  /*
   * Falling back rather than failing. Google being unconfigured, rate
   * limited or simply slow is not a reason to show someone in an emergency
   * an empty panel when 626 real hospitals are already on file. The stored
   * list cannot say what is open, and the page does not pretend it can.
   *
   * NOT findEmergencyFacilities(). That helper passes emergencyOnly, which
   * the SQL resolves to `h.emergency_verified` — and nothing in the database
   * is verified yet (38 hospitals CLAIM an emergency department, 0 are
   * confirmed). It therefore returns an empty list for every location in
   * India, which on this page of all pages is the worst possible answer.
   *
   * Verification still governs the BADGE, which is a claim about what a
   * hospital can do for you. It must not govern whether the hospital is
   * shown at all: a nearby hospital you can phone beats an empty panel, and
   * the card says plainly when the emergency department is unconfirmed.
   */
  let stored: Hospital[] = [];
  try {
    stored = await searchHospitals({
      lat: origin.latitude,
      lng: origin.longitude,
      radiusKm: 25,
      limit: 10,
      /*
       * Distance alone is the wrong order here. Since the clinic import the
       * nearest facilities are often day clinics and dental surgeries, so a
       * plain distance list can put four dentists above the confirmed A&E
       * down the road. Confirmed emergency departments band first, then the
       * ones that claim one, and distance decides inside each band.
       */
      emergencyFirst: true,
    });
  } catch {
    return { ok: false, error: 'Could not look up hospitals just now.' };
  }

  return {
    ok: true,
    data: {
      source: 'stored-directory',
      live: [],
      stored,
      liveFailure: lookup.configured && !lookup.ok ? lookup.error : undefined,
    },
  };
}
