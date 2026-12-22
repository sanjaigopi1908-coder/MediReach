'use client';

import { useCallback, useState } from 'react';
import type { Coordinates } from '@/types/domain';

/**
 * Browser geolocation, with the two failure modes a patient actually hits.
 *
 * WHY A HOOK AND NOT A COPY PER COMPONENT
 *   The same twenty lines had been written out in each place that asks for a
 *   location, which meant the wording of a denied-permission message depended
 *   on which control you pressed. The message matters: "denied" is a thing the
 *   user can fix in the address bar, "unavailable" is not, and conflating them
 *   sends people to the wrong place.
 *
 * The caller decides what to do with the fix — these components all write it
 * into the URL, so the result survives a reload and can be shared.
 */
export function useGeolocation() {
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clearError = useCallback(() => setError(null), []);

  const locate = useCallback((onLocated: (coords: Coordinates) => void) => {
    setError(null);

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('This browser cannot detect your location.');
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        onLocated({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
      },
      (err) => {
        setLocating(false);
        setError(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. Allow it from the icon in the address bar, or search by name or specialty instead.'
            : 'Could not detect your location. You can still search by name or specialty.',
        );
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }, []);

  return { locate, locating, error, clearError };
}
