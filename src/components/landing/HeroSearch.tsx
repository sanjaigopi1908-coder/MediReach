'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Crosshair, Loader2, MapPin, Search } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Field';
import { SPECIALTIES, SEARCH_RADII_KM, DEFAULT_RADIUS_KM } from '@/config/constants';

/**
 * Primary search control on the landing page.
 * Uses the browser Geolocation API; when permission is denied or unavailable
 * the user can type a location instead - search still works without GPS.
 */
export function HeroSearch() {
  const router = useRouter();
  const [query, setQuery] = React.useState('');
  const [specialty, setSpecialty] = React.useState('');
  const [radius, setRadius] = React.useState<number>(DEFAULT_RADIUS_KM);
  const [coords, setCoords] = React.useState<{ lat: number; lng: number } | null>(null);
  const [place, setPlace] = React.useState('');
  const [locating, setLocating] = React.useState(false);
  const [locError, setLocError] = React.useState<string | null>(null);

  function detectLocation() {
    setLocError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocError('This browser does not support location detection. Enter a location instead.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setPlace('Current location');
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        setLocError(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. Type a city or area instead.'
            : 'Could not detect your location. Type a city or area instead.',
        );
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (specialty) params.set('specialty', specialty);
    params.set('radius', String(radius));
    if (coords) {
      params.set('lat', coords.lat.toFixed(6));
      params.set('lng', coords.lng.toFixed(6));
    } else if (place.trim()) {
      params.set('place', place.trim());
    }
    router.push(`/doctors?${params.toString()}`);
  }

  return (
    <form
      onSubmit={submit}
      className="rounded-2xl border border-hairline bg-white p-3 shadow-[0_12px_40px_rgba(14,23,38,0.10)]"
      role="search"
      aria-label="Find a doctor"
    >
      <div className="grid gap-2 lg:grid-cols-[1.5fr_1fr_auto]">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Doctor name, condition or clinic"
          aria-label="Doctor name, condition or clinic"
          leading={<Search className="size-4.5" aria-hidden />}
          className="border-transparent bg-slate-50 focus:bg-white"
        />
        <Select
          value={specialty}
          onChange={(e) => setSpecialty(e.target.value)}
          aria-label="Medical specialty"
          className="border-transparent bg-slate-50 focus:bg-white"
        >
          <option value="">All specialties</option>
          {SPECIALTIES.map((s) => (
            <option key={s.slug} value={s.slug}>
              {s.name}
            </option>
          ))}
        </Select>
        <Button type="submit" size="md" className="lg:px-7">
          <Search className="size-4.5" aria-hidden />
          Search
        </Button>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-hairline px-1 pt-3">
        <div className="relative min-w-55 flex-1">
          <MapPin className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
          <input
            value={place}
            onChange={(e) => {
              setPlace(e.target.value);
              setCoords(null);
            }}
            placeholder="Enter your location"
            aria-label="Your location"
            className="h-10 w-full rounded-lg bg-slate-50 pr-3 pl-9 text-sm text-ink placeholder:text-ink-muted focus:bg-white focus:ring-4 focus:ring-brand-100 focus:outline-none"
          />
        </div>

        <Button type="button" variant="outline" size="sm" onClick={detectLocation} disabled={locating}>
          {locating ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <Crosshair className="size-4" aria-hidden />
          )}
          {locating ? 'Locating…' : 'Use my location'}
        </Button>

        <Select
          value={radius}
          onChange={(e) => setRadius(Number(e.target.value))}
          aria-label="Search radius"
          className="h-10 w-auto border-transparent bg-slate-50 text-sm"
        >
          {SEARCH_RADII_KM.map((r) => (
            <option key={r} value={r}>
              Within {r} km
            </option>
          ))}
        </Select>
      </div>

      {locError && (
        <p className="px-1 pt-2 text-sm text-amber-700" role="status">
          {locError}
        </p>
      )}
      {coords && (
        <p className="px-1 pt-2 text-sm text-teal-700" role="status">
          Location detected — showing doctors within {radius} km.
        </p>
      )}
    </form>
  );
}
