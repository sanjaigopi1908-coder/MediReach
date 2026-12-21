'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { List, MapPin } from 'lucide-react';
import { HospitalCard } from '@/components/domain/HospitalCard';
import type { TravelEstimate } from '@/lib/algorithms/travel-time';
import type { Coordinates, Hospital } from '@/types/domain';

/*
 * Leaflet reads `window` as it loads, so the map cannot be server-rendered.
 * Loading it here rather than at the top of the module also keeps it out of
 * the bundle for anyone who never switches away from the list.
 */
const HospitalMap = dynamic(
  () => import('@/components/domain/HospitalMap').then((m) => m.HospitalMap),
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
 * The results of a hospital search, as a list or on a map.
 *
 * List stays the default. It is readable on a slow connection, it works with
 * a screen reader, and it needs no third-party tiles — so the page is useful
 * before a single map tile has loaded. The map is one tap away for the
 * question the list answers badly: which of these is actually near me.
 */
export function HospitalResults({
  hospitals,
  origin,
  travel,
}: {
  hospitals: Hospital[];
  origin?: Coordinates;
  /** Keyed by hospital id; the Map from the server does not serialise. */
  travel?: Record<string, TravelEstimate | null>;
}) {
  const [view, setView] = useState<'list' | 'map'>('list');

  const plottable = hospitals.filter(
    (h) => Number.isFinite(h.latitude) && Number.isFinite(h.longitude),
  );

  return (
    <div>
      <div
        role="group"
        aria-label="Result view"
        className="mb-4 inline-flex rounded-lg border border-hairline bg-white p-1"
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
              view === key
                ? 'bg-brand-600 text-white'
                : 'text-ink-soft hover:text-brand-700'
            }`}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </button>
        ))}
      </div>

      {view === 'map' ? (
        <>
          <HospitalMap hospitals={plottable} origin={origin} />
          <p className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-red-600" aria-hidden />
              Confirmed emergency department
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-teal-600" aria-hidden />
              Hospital or clinic
            </span>
            {origin && (
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-blue-600" aria-hidden />
                You
              </span>
            )}
            <span>Tap a marker for the address, phone number and directions.</span>
          </p>
          {plottable.length < hospitals.length && (
            <p className="mt-1.5 text-xs text-ink-muted">
              {hospitals.length - plottable.length} result
              {hospitals.length - plottable.length === 1 ? '' : 's'} had no usable
              coordinates and {hospitals.length - plottable.length === 1 ? 'is' : 'are'} missing
              from the map. {hospitals.length - plottable.length === 1 ? 'It is' : 'They are'}{' '}
              still in the list.
            </p>
          )}
        </>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {hospitals.map((h) => (
            <HospitalCard
              key={h.id}
              hospital={h}
              origin={origin}
              travel={travel?.[h.id] ?? null}
            />
          ))}
        </div>
      )}
    </div>
  );
}
