import 'server-only';

/**
 * Reads of the signed-in patient's own record.
 *
 * Row Level Security does the authorisation: the select policy on
 * public.patients admits only the row whose id matches auth.uid(), so a
 * caller cannot read another patient by passing a different id.
 */

import { createClient } from '@/lib/supabase/server';
import type { Coordinates } from '@/types/domain';

/**
 * The patient's saved home coordinates, or null when they have not set one.
 *
 * Used as the journey origin when the browser has not offered a live
 * position. A saved address is coarser than GPS but it is stable, and for
 * "how far is this clinic" it is usually the more useful of the two anyway.
 *
 * Returns null rather than throwing: a missing location degrades the route
 * panel to destination-only links, which still work.
 */
export async function getPatientLocation(patientId: string): Promise<Coordinates | null> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('patients')
    .select('latitude, longitude')
    .eq('id', patientId)
    .maybeSingle();

  if (error || !data) return null;

  const { latitude, longitude } = data as { latitude: number | null; longitude: number | null };
  if (
    latitude === null ||
    longitude === null ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude)
  ) {
    return null;
  }

  return { latitude, longitude };
}
