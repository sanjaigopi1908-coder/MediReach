import type { Hospital } from '@/types/domain';

/**
 * Outward links for a hospital: the hand-offs that let someone reach the
 * hospital itself rather than stopping at our record of it.
 *
 * WHY THIS EXISTS
 *   Only 122 of 2,413 imported hospitals carry a website tag in
 *   OpenStreetMap. The page used to tell the other 95% "no website on
 *   record, so there is nothing for us to send you to", which is true about
 *   our data and useless to the person reading it — the hospital has a phone
 *   and a front door regardless of what OSM knows.
 *
 *   Every function here produces a link that needs NO API key and no billing
 *   account. A Google Maps place listing carries the hospital's own phone
 *   number, opening hours, website and reviews, and Google maintains it
 *   whether or not a volunteer ever tagged it in OSM. Linking out to it costs
 *   nothing, cannot go stale, and is honest about where the information comes
 *   from.
 *
 * WHAT THESE ARE NOT
 *   They are not the Places API. Nothing here reads data back, so nothing is
 *   cached, and the Maps Platform caching restriction that keeps
 *   places.service.ts from writing to the database does not apply: a link is
 *   not a copy.
 */

/** The hospital's own site, if the record has a usable one. */
export function websiteUrl(hospital: Pick<Hospital, 'website'>): string | null {
  const raw = hospital.website?.trim();
  if (!raw) return null;

  try {
    const url = new URL(raw);
    // Anything but http(s) is either a mistake or a javascript: payload.
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** "apollohospitals.com" — what to show on the link, rather than the raw URL. */
export function websiteHost(hospital: Pick<Hospital, 'website'>): string | null {
  const url = websiteUrl(hospital);
  if (!url) return null;

  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return null;
  }
}

/** A tel: link, or null. The stored format is already constrained by CHECK. */
export function telUrl(hospital: Pick<Hospital, 'phone'>): string | null {
  const raw = hospital.phone?.trim();
  if (!raw) return null;
  // Strip the spaces and brackets a dialler does not want; keep a leading +.
  const dialable = raw.replace(/[^\d+]/g, '');
  return dialable.length >= 8 ? `tel:${dialable}` : null;
}

/**
 * The hospital's listing on Google Maps.
 *
 * Available for EVERY row, because it is built from the name and address we
 * already hold. This is the link that rescues the 95% with no website: the
 * listing it opens usually carries the hospital's phone number, opening
 * hours, department list and their own site — all maintained by someone else,
 * at no cost to us, and more current than an OSM snapshot.
 *
 * Coordinates are deliberately NOT used as the query. `query=13.08,80.27`
 * drops a pin at a point, which is a different thing from opening a named
 * business's listing, and a pin cannot show opening hours. Name plus locality
 * is what resolves to the listing.
 */
export function googleMapsPlaceUrl(
  hospital: Pick<Hospital, 'name' | 'addressLine' | 'city' | 'state'>,
): string {
  const query = [hospital.name, hospital.addressLine, hospital.city, hospital.state]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part) && part !== 'Address not recorded')
    // The name often already contains the locality; repeating it narrows the
    // search to nothing on Google's side.
    .filter((part, index, all) => all.indexOf(part) === index)
    .join(', ');

  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/** Turn-by-turn directions, from the patient's position when we have it. */
export function googleMapsDirectionsUrl(
  hospital: Pick<Hospital, 'name' | 'latitude' | 'longitude'>,
  origin?: { latitude: number; longitude: number },
): string {
  const params = new URLSearchParams({
    api: '1',
    // Coordinates ARE right here: the destination is a point to drive to, and
    // a precise one beats a name Google has to resolve first.
    destination: `${hospital.latitude},${hospital.longitude}`,
  });

  if (origin) params.set('origin', `${origin.latitude},${origin.longitude}`);

  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export interface HospitalAction {
  key: 'website' | 'maps' | 'call';
  href: string;
  label: string;
  /** One line under the button. Says what will happen, never promises more. */
  hint: string;
  external: boolean;
}

/**
 * The ordered list of ways to reach this hospital, best first.
 *
 * Always returns at least one action. That is the contract: a page that can
 * offer nothing is the bug this module was written to remove.
 */
export function hospitalActions(
  hospital: Pick<Hospital, 'name' | 'website' | 'phone' | 'addressLine' | 'city' | 'state'>,
): HospitalAction[] {
  const actions: HospitalAction[] = [];

  const site = websiteUrl(hospital);
  const host = websiteHost(hospital);

  if (site && host) {
    actions.push({
      key: 'website',
      href: site,
      label: 'Visit the official website',
      // Never "book": we cannot see whether they take appointments online.
      hint: `Opens ${host}. Booking and enquiries are handled by the hospital, not by MediReach.`,
      external: true,
    });
  }

  actions.push({
    key: 'maps',
    href: googleMapsPlaceUrl(hospital),
    label: site ? 'Find them on Google Maps' : 'Find their details on Google Maps',
    hint: site
      ? 'Reviews, photos and current opening hours.'
      : 'We hold no website for them. Their Google listing usually carries their phone number, opening hours and their own site.',
    external: true,
  });

  const tel = telUrl(hospital);
  if (tel) {
    actions.push({
      key: 'call',
      href: tel,
      label: 'Call the hospital',
      hint: 'The most reliable way to ask about a department or an appointment.',
      external: false,
    });
  }

  return actions;
}
