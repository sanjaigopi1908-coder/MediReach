'use client';

import dynamic from 'next/dynamic';
import { useCallback, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { List, LocateFixed, MapPin } from 'lucide-react';
import { DoctorCard } from '@/components/domain/DoctorCard';
import { useGeolocation } from '@/lib/hooks/useGeolocation';
import { ANY_DISTANCE } from '@/config/constants';
import type { Coordinates, DoctorListing } from '@/types/domain';

/*
 * Leaflet reads `window` as it loads, so the map cannot be server-rendered.
 * Loading it here rather than at the top of the module also keeps it out of
 * the bundle for anyone who never switches away from the list.
 */
const DoctorMap = dynamic(
  () => import('@/components/domain/DoctorMap').then((m) => m.DoctorMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[70vh] min-h-[420px] w-full items-center justify-center rounded-xl border border-hairline bg-slate-50">
        <p className="text-sm text-ink-muted">Loading map…</p>
      </div>
    ),
  },
);

/**
 * The results of a doctor search, as a list or on a map.
 *
 * List stays the default, for the same reasons it does on the hospitals page:
 * it is readable on a slow connection, it works with a screen reader, and it
 * needs no third-party tiles. The map is one tap away for the question a list
 * answers badly — which of these is near me, and where is "near me".
 *
 * WHY LOCATING FROM THE MAP DOES NOT APPLY A RADIUS
 *   The filter panel's "Use my location" sets a 10 km bound, which is right
 *   when you are narrowing a list. Doing that here would make markers vanish
 *   the instant you pressed the button that was supposed to show you where you
 *   are. So this control ranks by distance and excludes nobody, unless a
 *   radius was already chosen deliberately, in which case it is respected.
 */
export function DoctorResults({
  doctors,
  origin,
}: {
  doctors: DoctorListing[];
  origin?: Coordinates;
}) {
  const [view, setView] = useState<'list' | 'map'>('list');
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { locate, locating, error } = useGeolocation();

  const plottable = doctors.filter(
    (d) => Number.isFinite(d.latitude) && Number.isFinite(d.longitude),
  );
  const missing = doctors.length - plottable.length;

  const useMyLocation = useCallback(() => {
    locate(({ latitude, longitude }) => {
      const next = new URLSearchParams(params.toString());
      next.set('lat', latitude.toFixed(6));
      next.set('lng', longitude.toFixed(6));
      if (!next.has('radius')) next.set('radius', ANY_DISTANCE);
      next.delete('page'); // Page 3 of the old ordering means nothing now.
      router.push(`${pathname}?${next.toString()}`);
    });
  }, [locate, params, pathname, router]);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div
          role="group"
          aria-label="Result view"
          className="inline-flex rounded-lg border border-hairline bg-white p-1"
        >
          {(
            [
              { key: 'list', label: 'List', icon: List },
              { key: 'map', label: 'Map', icon: MapPin },
            ] as const
          ).map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => setView(key)}
              aria-pressed={view === key}
              className={`inline-flex h-9 items-center gap-1.5 rounded-md px-4 text-sm font-semibold transition-colors ${
                view === key ? 'bg-brand-600 text-white' : 'text-ink-soft hover:text-brand-700'
              }`}
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </button>
          ))}
        </div>

        {!origin && (
          <button
            type="button"
            onClick={useMyLocation}
            disabled={locating}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-hairline bg-white px-3.5 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-50 disabled:opacity-60"
          >
            <LocateFixed className="size-4" aria-hidden />
            {locating ? 'Finding you…' : 'Show my location'}
          </button>
        )}
      </div>

      {error && (
        <p role="status" className="mb-3 text-sm text-amber-700">
          {error}
        </p>
      )}

      {view === 'map' ? (
        <>
          <DoctorMap doctors={plottable} origin={origin} />

          <p className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-teal-700" aria-hidden />
              Taking new patients
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-slate-400" aria-hidden />
              Not taking new patients
            </span>
            {origin && (
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-blue-600" aria-hidden />
                You
              </span>
            )}
            <span>Tap a marker for the fee, rating and directions.</span>
          </p>

          {!origin && (
            <p className="mt-1.5 text-xs text-ink-muted">
              Share your location to put yourself on this map and measure the distance to each
              doctor.
            </p>
          )}

          {missing > 0 && (
            <p className="mt-1.5 text-xs text-ink-muted">
              {missing} {missing === 1 ? 'doctor has' : 'doctors have'} no practice address on
              record and {missing === 1 ? 'is' : 'are'} missing from the map.{' '}
              {missing === 1 ? 'It is' : 'They are'} still in the list.
            </p>
          )}
        </>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {doctors.map((doctor) => (
            <div key={doctor.doctorId} className="relative">
              <DoctorCard doctor={doctor} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
