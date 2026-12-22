'use client';

import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Crosshair, Loader2, Search } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Field';
import {
  ANY_DISTANCE,
  HOSPITAL_TYPES,
  HOSPITAL_TYPE_LABEL,
  SEARCH_RADII_KM,
} from '@/config/constants';
import { cn } from '@/lib/utils';

export interface CareTypeOption {
  slug: string;
  label: string;
  facilityCount: number;
}

/**
 * URL-driven controls for the hospital locator.
 *
 * `careTypes` is counted on the server against what is actually in range, so
 * the dropdown offers no dead ends — a kind of care with nothing nearby is
 * not listed at all. The counts are shown because "Dentist (86)" tells a
 * patient something that "Dentist" does not.
 */
export function HospitalFilters({ careTypes = [] }: { careTypes?: CareTypeOption[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [locating, setLocating] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState(params.get('q') ?? '');

  const hasOrigin = params.has('lat') && params.has('lng');
  const selectedTypes = (params.get('types') ?? '').split(',').filter(Boolean);

  const update = React.useCallback(
    (changes: Record<string, string | null>) => {
      const next = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(changes)) {
        if (v === null || v === '') next.delete(k);
        else next.set(k, v);
      }
      router.push(`${pathname}?${next.toString()}`);
    },
    [params, pathname, router],
  );

  function detect() {
    setError(null);
    if (!navigator.geolocation) {
      setError('This browser cannot detect your location. Search by city instead.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        update({
          lat: pos.coords.latitude.toFixed(6),
          lng: pos.coords.longitude.toFixed(6),
          radius: params.get('radius') ?? '10',
        });
      },
      (err) => {
        setLocating(false);
        setError(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. Search by hospital or city name instead.'
            : 'Could not detect your location. Search by name instead.',
        );
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  function toggleType(type: string) {
    const next = selectedTypes.includes(type)
      ? selectedTypes.filter((t) => t !== type)
      : [...selectedTypes, type];
    update({ types: next.join(',') });
  }

  return (
    <div className="rounded-xl border border-hairline bg-white p-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          update({ q: query });
        }}
        className="flex flex-col gap-2 sm:flex-row"
        role="search"
      >
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Hospital or city name"
          aria-label="Search hospitals"
          leading={<Search className="size-4.5" aria-hidden />}
        />
        <Button type="submit">Search</Button>
        <Button type="button" variant="outline" onClick={detect} disabled={locating}>
          {locating ? (
            <Loader2 className="size-4.5 animate-spin" aria-hidden />
          ) : (
            <Crosshair className="size-4.5" aria-hidden />
          )}
          {hasOrigin ? 'Update location' : 'Near me'}
        </Button>
      </form>

      {error && (
        <p className="mt-2 text-sm text-amber-700" role="status">
          {error}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-hairline pt-4">
        {HOSPITAL_TYPES.map((t) => {
          const active = selectedTypes.includes(t);
          return (
            <button
              key={t}
              type="button"
              onClick={() => toggleType(t)}
              aria-pressed={active}
              className={cn(
                'rounded-full px-3 py-1.5 text-sm font-semibold ring-1 transition-colors',
                active
                  ? 'bg-brand-600 text-white ring-brand-600'
                  : 'bg-white text-ink-soft ring-hairline hover:bg-brand-50 hover:text-brand-700',
              )}
            >
              {HOSPITAL_TYPE_LABEL[t]}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => update({ emergency: params.get('emergency') === 'true' ? null : 'true' })}
          aria-pressed={params.get('emergency') === 'true'}
          className={cn(
            'rounded-full px-3 py-1.5 text-sm font-semibold ring-1 transition-colors',
            params.get('emergency') === 'true'
              ? 'bg-emergency text-white ring-emergency'
              : 'bg-white text-emergency ring-red-200 hover:bg-red-50',
          )}
        >
          Verified emergency only
        </button>

        {careTypes.length > 0 && (
          <Select
            value={params.get('care') ?? ''}
            onChange={(e) => update({ care: e.target.value || null })}
            aria-label="Kind of care"
            className="h-9 w-auto text-sm"
          >
            <option value="">Any kind of care</option>
            {careTypes.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.label} ({c.facilityCount})
              </option>
            ))}
          </Select>
        )}

        {hasOrigin && (
          <Select
            value={params.get('radius') ?? '10'}
            onChange={(e) => update({ radius: e.target.value })}
            aria-label="Search radius"
            className="ml-auto h-9 w-auto text-sm"
          >
            {SEARCH_RADII_KM.map((r) => (
              <option key={r} value={r}>
                Within {r} km
              </option>
            ))}
            <option value={ANY_DISTANCE}>Any distance</option>
          </Select>
        )}
      </div>
    </div>
  );
}
