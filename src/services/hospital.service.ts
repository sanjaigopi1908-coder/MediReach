import 'server-only';
import { createClient } from '@/lib/supabase/server';
import type { Hospital } from '@/types/domain';
import type { HospitalType } from '@/config/constants';

/**
 * Hospital locator data access.
 *
 * Note the deliberate separation of `hasEmergency` (the claim recorded against
 * the facility) from `emergencyVerified` (whether that claim was checked
 * against a citable source). The emergency filter uses the latter. A hospital
 * whose emergency department we have not confirmed is listed as an ordinary
 * hospital, never as an emergency facility.
 */

interface HospitalRowish {
  id: string;
  name: string;
  type: HospitalType;
  address_line: string;
  city: string;
  state: string;
  pincode: string | null;
  phone: string | null;
  /** Absent from the search_hospitals_nearby projection. */
  website?: string | null;
  latitude: number;
  longitude: number;
  has_emergency: boolean;
  emergency_verified: boolean;
  emergency_verified_source: string | null;
  operating_hours: string | null;
  facilities: string[];
  rating_average: number | null;
  is_demo_record: boolean;
  /** Detail query only; the search projection omits all five. */
  beds_total?: number | null;
  beds_source?: string | null;
  beds_source_url?: string | null;
  beds_quote?: string | null;
  beds_checked_at?: string | null;
  /** Absent from the search projection, which already filters to active rows. */
  is_active?: boolean;
  distance_km?: number | null;
}

function toHospital(row: HospitalRowish): Hospital {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    addressLine: row.address_line,
    city: row.city,
    state: row.state,
    pincode: row.pincode,
    phone: row.phone,
    website: row.website ?? null,
    latitude: row.latitude,
    longitude: row.longitude,
    hasEmergency: row.has_emergency,
    emergencyVerified: row.emergency_verified,
    emergencyVerifiedSource: row.emergency_verified_source,
    operatingHours: row.operating_hours,
    facilities: row.facilities ?? [],
    ratingAverage: row.rating_average === null ? null : Number(row.rating_average),
    bedsTotal: row.beds_total ?? null,
    bedsSource: row.beds_source ?? null,
    bedsSourceUrl: row.beds_source_url ?? null,
    bedsQuote: row.beds_quote ?? null,
    bedsCheckedAt: row.beds_checked_at ?? null,
    isDemoRecord: row.is_demo_record,
    // Search only ever returns listed hospitals, so an absent flag means true.
    isActive: row.is_active ?? true,
    distanceKm: row.distance_km ?? null,
  };
}

export interface HospitalQuery {
  q?: string;
  lat?: number;
  lng?: number;
  /** null means "rank by distance, exclude nobody". */
  radiusKm?: number | null;
  types?: HospitalType[];
  emergencyOnly?: boolean;
  limit?: number;
  /** A curated care-type slug from care_types_nearby, e.g. 'physiotherapy'. */
  careType?: string | null;
  /**
   * Put confirmed emergency departments above nearer facilities without one.
   * Ordering only — it does not filter, and it knows nothing about free beds.
   */
  emergencyFirst?: boolean;
}

export interface CareType {
  slug: string;
  label: string;
  facilityCount: number;
}

/**
 * The care-type dropdown, counted against what is actually within reach.
 *
 * Counts come from the database rather than a constant, so a label can never
 * promise more than clicking it delivers, and a type with nothing nearby is
 * omitted instead of leading to an empty page.
 */
export async function getCareTypesNearby(
  lat?: number,
  lng?: number,
  radiusKm: number | null = 25,
): Promise<CareType[]> {
  const supabase = await createClient();
  const hasOrigin = lat !== undefined && lng !== undefined;

  const { data, error } = await supabase.rpc('care_types_nearby', {
    p_latitude: hasOrigin ? lat! : null,
    p_longitude: hasOrigin ? lng! : null,
    p_radius_km: hasOrigin ? radiusKm : null,
  });

  if (error) {
    // An empty list hides the dropdown; it must never block the page.
    console.error('careTypesNearby failed:', error.message);
    return [];
  }

  return (data ?? []).map((row: { slug: string; label: string; facility_count: number }) => ({
    slug: row.slug,
    label: row.label,
    facilityCount: row.facility_count,
  }));
}

export async function searchHospitals(query: HospitalQuery): Promise<Hospital[]> {
  const supabase = await createClient();
  const hasOrigin = query.lat !== undefined && query.lng !== undefined;

  const base = {
    p_latitude: hasOrigin ? query.lat! : null,
    p_longitude: hasOrigin ? query.lng! : null,
    p_radius_km: hasOrigin ? (query.radiusKm === undefined ? 10 : query.radiusKm) : null,
    p_query: query.q ?? null,
    p_types: query.types && query.types.length > 0 ? query.types : null,
    p_emergency_only: query.emergencyOnly ?? false,
    p_limit: query.limit ?? 50,
  };

  /*
   * The 0023 arguments are sent only when they are actually being used.
   *
   * PostgREST resolves an RPC by its exact argument set, so sending
   * p_care_type to a database where 0023 has not been applied is not
   * ignored — it is PGRST202, "no function matches", and this function
   * would return [] and render an EMPTY hospital locator. A deploy landing
   * before its migration is ordinary, so the code has to survive the gap
   * rather than assume it away.
   */
  const extended =
    query.careType || query.emergencyFirst
      ? { ...base, p_care_type: query.careType ?? null, p_emergency_first: query.emergencyFirst ?? false }
      : base;

  let { data, error } = await supabase.rpc('search_hospitals_nearby', extended);

  if (error?.code === 'PGRST202' && extended !== base) {
    console.warn(
      'search_hospitals_nearby has no care-type arguments yet — apply migration 0023. ' +
        'Retrying without them; results are unfiltered by care type and ordered by distance.',
    );
    ({ data, error } = await supabase.rpc('search_hospitals_nearby', base));
  }

  if (error) {
    console.error('searchHospitals failed:', error.message);
    return [];
  }

  return (data ?? []).map((row) => toHospital(row as unknown as HospitalRowish));
}

export async function getHospital(id: string): Promise<Hospital | null> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('hospitals')
    .select(
      'id, name, type, address_line, city, state, pincode, phone, website, ' +
        'latitude, longitude, has_emergency, emergency_verified, ' +
        'emergency_verified_source, operating_hours, facilities, rating_average, ' +
        'is_demo_record, is_active, ' +
        'beds_total, beds_source, beds_source_url, beds_quote, beds_checked_at',
    )
    .eq('id', id)
    // A withdrawn hospital must not be reachable by guessing its id either.
    .eq('is_active', true)
    .maybeSingle();

  if (error || !data) return null;
  return toHospital(data as unknown as HospitalRowish);
}

/**
 * Nearest VERIFIED emergency facilities, for the emergency page.
 *
 * Returns an empty list rather than falling back to unverified records: in an
 * emergency, an empty list that says "call 112" is safer than a confident
 * pointer to a facility that may not have an emergency department.
 */
/**
 * CAUTION: returns CONFIRMED emergency departments only.
 *
 * emergencyOnly resolves to `h.emergency_verified` in search_hospitals_nearby,
 * and no row has that flag set yet — 38 hospitals carry the unverified
 * OpenStreetMap `emergency=yes` tag, 0 are confirmed. So this currently
 * returns an empty list for every location in India.
 *
 * That is correct for "which hospitals can we promise have an A&E", and wrong
 * for "what is near this patient" — using it for the latter shows an empty
 * panel to someone in a crisis. places.actions.ts hit exactly that and now
 * calls searchHospitals directly, letting the card state per hospital whether
 * the emergency department is confirmed.
 */
export async function findEmergencyFacilities(
  lat: number,
  lng: number,
  radiusKm = 25,
): Promise<Hospital[]> {
  return searchHospitals({ lat, lng, radiusKm, emergencyOnly: true, limit: 10 });
}
