'use client';

import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Crosshair, Loader2, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Field';
import { cn } from '@/lib/utils';
import {
  ANY_DISTANCE,
  DEFAULT_RADIUS_KM,
  SEARCH_RADII_KM,
  SORT_OPTIONS,
  SPECIALTIES,
} from '@/config/constants';

const FEE_BANDS = [
  { value: '', label: 'Any fee' },
  { value: '300', label: 'Up to ₹300' },
  { value: '500', label: 'Up to ₹500' },
  { value: '1000', label: 'Up to ₹1,000' },
  { value: '2000', label: 'Up to ₹2,000' },
];

const RATING_BANDS = [
  { value: '', label: 'Any rating' },
  { value: '3', label: '3★ and above' },
  { value: '4', label: '4★ and above' },
  { value: '4.5', label: '4.5★ and above' },
];

/**
 * Filter panel for doctor search.
 *
 * All state lives in the URL, so a filtered search is shareable, bookmarkable
 * and survives a refresh — and the server can render the results directly from
 * the query string without a client-side fetch.
 */
export function DoctorFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [open, setOpen] = React.useState(false);
  const [locating, setLocating] = React.useState(false);
  const [locError, setLocError] = React.useState<string | null>(null);

  const hasOrigin = params.has('lat') && params.has('lng');

  const update = React.useCallback(
    (changes: Record<string, string | null>) => {
      const next = new URLSearchParams(params.toString());
      for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === '') next.delete(key);
        else next.set(key, value);
      }
      // Any filter change resets to the first page.
      next.delete('page');
      router.push(`${pathname}?${next.toString()}`);
    },
    [params, pathname, router],
  );

  function detectLocation() {
    setLocError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocError('This browser cannot detect your location.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        update({
          lat: pos.coords.latitude.toFixed(6),
          lng: pos.coords.longitude.toFixed(6),
          radius: params.get('radius') ?? String(DEFAULT_RADIUS_KM),
        });
      },
      (err) => {
        setLocating(false);
        setLocError(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. You can still search by name or specialty.'
            : 'Could not detect your location.',
        );
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  const activeCount = [
    'specialty',
    'maxFee',
    'minRating',
    'video',
    'available',
    'lat',
  ].filter((k) => params.has(k)).length;

  return (
    <>
      {/* Mobile toggle */}
      <Button
        variant="outline"
        className="w-full lg:hidden"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="doctor-filters"
      >
        <SlidersHorizontal className="size-4.5" aria-hidden />
        Filters
        {activeCount > 0 && (
          <span className="ml-1 rounded-full bg-brand-600 px-1.5 text-xs font-bold text-white">
            {activeCount}
          </span>
        )}
      </Button>

      <aside
        id="doctor-filters"
        className={cn(
          'rounded-xl border border-hairline bg-white p-5',
          open ? 'block' : 'hidden lg:block',
        )}
        aria-label="Search filters"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-ink">Filters</h2>
          {activeCount > 0 && (
            <button
              type="button"
              onClick={() =>
                update({
                  specialty: null,
                  maxFee: null,
                  minRating: null,
                  video: null,
                  available: null,
                })
              }
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800"
            >
              <RotateCcw className="size-3" aria-hidden />
              Reset
            </button>
          )}
        </div>

        <div className="mt-4 space-y-4">
          {/* Location */}
          <div>
            <p className="mb-1.5 text-sm font-semibold text-ink-soft">Your location</p>
            {hasOrigin ? (
              <div className="flex items-center justify-between rounded-lg bg-teal-50 px-3 py-2 ring-1 ring-teal-200 ring-inset">
                <span className="text-sm font-medium text-teal-800">Location set</span>
                <button
                  type="button"
                  onClick={() => update({ lat: null, lng: null, radius: null })}
                  className="text-teal-700 hover:text-teal-900"
                  aria-label="Clear location"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>
            ) : (
              <Button
                variant="outline"
                size="sm"
                fullWidth
                onClick={detectLocation}
                disabled={locating}
              >
                {locating ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Crosshair className="size-4" aria-hidden />
                )}
                {locating ? 'Locating…' : 'Use my location'}
              </Button>
            )}
            {locError && (
              <p className="mt-1.5 text-xs text-amber-700" role="status">
                {locError}
              </p>
            )}
          </div>

          {/* Radius — only meaningful with an origin */}
          {hasOrigin && (
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-ink-soft">
                Search radius
              </span>
              <Select
                value={params.get('radius') ?? String(DEFAULT_RADIUS_KM)}
                onChange={(e) => update({ radius: e.target.value })}
              >
                {SEARCH_RADII_KM.map((r) => (
                  <option key={r} value={r}>
                    Within {r} km
                  </option>
                ))}
                <option value={ANY_DISTANCE}>Any distance — nearest first</option>
              </Select>
            </label>
          )}

          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-ink-soft">Specialty</span>
            <Select
              value={params.get('specialty') ?? ''}
              onChange={(e) => update({ specialty: e.target.value })}
            >
              <option value="">All specialties</option>
              {SPECIALTIES.map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.name}
                </option>
              ))}
            </Select>
          </label>

          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-ink-soft">
              Consultation fee
            </span>
            <Select
              value={params.get('maxFee') ?? ''}
              onChange={(e) => update({ maxFee: e.target.value })}
            >
              {FEE_BANDS.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.label}
                </option>
              ))}
            </Select>
          </label>

          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-ink-soft">Rating</span>
            <Select
              value={params.get('minRating') ?? ''}
              onChange={(e) => update({ minRating: e.target.value })}
            >
              {RATING_BANDS.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.label}
                </option>
              ))}
            </Select>
            <span className="mt-1 block text-xs text-ink-muted">
              Doctors with no reviews yet are excluded by this filter.
            </span>
          </label>

          <div className="space-y-2.5 border-t border-hairline pt-4">
            <label className="flex cursor-pointer items-center gap-2.5">
              <input
                type="checkbox"
                checked={params.get('video') === 'true'}
                onChange={(e) => update({ video: e.target.checked ? 'true' : null })}
                className="size-4.5 rounded border-hairline accent-brand-600"
              />
              <span className="text-sm text-ink-soft">Offers video consultation</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2.5">
              <input
                type="checkbox"
                checked={params.get('available') === 'true'}
                onChange={(e) => update({ available: e.target.checked ? 'true' : null })}
                className="size-4.5 rounded border-hairline accent-brand-600"
              />
              <span className="text-sm text-ink-soft">Accepting new patients</span>
            </label>
          </div>
        </div>
      </aside>
    </>
  );
}

/** Sort control, rendered above the result list. */
export function DoctorSort({ hasOrigin }: { hasOrigin: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const current = params.get('sort') ?? (hasOrigin ? 'distance' : 'rating');

  return (
    <label className="flex items-center gap-2">
      <span className="text-sm whitespace-nowrap text-ink-soft">Sort by</span>
      <Select
        value={current}
        onChange={(e) => {
          const next = new URLSearchParams(params.toString());
          next.set('sort', e.target.value);
          next.delete('page');
          router.push(`${pathname}?${next.toString()}`);
        }}
        className="h-10 w-auto text-sm"
        aria-label="Sort results"
      >
        {SORT_OPTIONS.map((o) => (
          <option
            key={o.value}
            value={o.value}
            // Sorting by distance is meaningless without an origin.
            disabled={o.value === 'distance' && !hasOrigin}
          >
            {o.label}
          </option>
        ))}
      </Select>
    </label>
  );
}
