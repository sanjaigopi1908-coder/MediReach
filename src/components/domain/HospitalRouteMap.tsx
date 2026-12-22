'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Map as LeafletMap, Polyline } from 'leaflet';
import { LocateFixed } from 'lucide-react';
import { env } from '@/config/env';
import { useGeolocation } from '@/lib/hooks/useGeolocation';
import { formatDistance } from '@/lib/utils';
import type { Coordinates } from '@/types/domain';

/**
 * One hospital on a map, with the road route from wherever the patient is.
 *
 * WHY THE ROUTE IS DRAWN CLIENT-SIDE AND NOT BY transport.service
 *   That service answers "how many minutes", and deliberately asks the Google
 *   Routes API for duration and distance only — the polyline is the expensive
 *   field and it is not needed for a minutes figure. Here the line itself is
 *   the point, so this asks OSRM, which is free and keyless, and which the
 *   project already depends on in spirit by using OpenStreetMap tiles.
 *
 * WHY IT IS OPT-IN
 *   Drawing the route means sending the patient's coordinates to a third-party
 *   router. Tiles already reveal roughly where they are looking, but a precise
 *   origin is a different thing, so nothing is sent until they press the
 *   button or have already shared a location with the search.
 *
 * WHEN ROUTING FAILS
 *   OSRM's public server is a community box with no uptime promise. A failure
 *   falls back to a dashed straight line and says so, rather than silently
 *   drawing a line that looks like a road. A straight line presented as a
 *   route is the "invented distance" failure this codebase avoids elsewhere.
 */
export function HospitalRouteMap({
  hospital,
  origin: initialOrigin,
  className,
}: {
  hospital: { name: string; latitude: number; longitude: number };
  origin?: Coordinates;
  className?: string;
}) {
  /*
   * Destructured once. The caller passes an object literal, so `hospital`
   * itself is a new value on every render -- depending on it would re-run the
   * effects (and re-fetch the route) forever. These three are primitives.
   */
  const { name: hospitalName, latitude: hospitalLat, longitude: hospitalLng } = hospital;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const routeRef = useRef<Polyline | null>(null);
  const originMarkerRef = useRef<{ remove: () => void } | null>(null);

  const [origin, setOrigin] = useState<Coordinates | undefined>(initialOrigin);
  /*
   * The map is built in an async effect, so it does not exist yet when the
   * route effect first runs. Without this gate the route effect found no map,
   * returned early, and left "Working out the route…" on screen for ever.
   */
  const [mapReady, setMapReady] = useState(false);
  const [route, setRoute] = useState<{
    km: number;
    minutes: number;
    straightLine: boolean;
  } | null>(null);
  const [routing, setRouting] = useState(false);
  const { locate, locating, error: locError } = useGeolocation();

  /* ---- the map itself, created once ---- */
  useEffect(() => {
    let cancelled = false;

    (async () => {
      const L = (await import('leaflet')).default;
      await import('leaflet/dist/leaflet.css');
      if (cancelled || !containerRef.current || mapRef.current) return;

      const map = L.map(containerRef.current, {
        scrollWheelZoom: false,
        attributionControl: true,
      });
      mapRef.current = map;

      L.tileLayer(env.NEXT_PUBLIC_MAP_TILE_URL, {
        attribution: env.NEXT_PUBLIC_MAP_TILE_ATTRIBUTION,
        maxZoom: 19,
      }).addTo(map);

      L.marker([hospitalLat, hospitalLng], {
        title: hospitalName,
        alt: hospitalName,
        icon: L.divIcon({
          className: '',
          html:
            '<span style="display:block;width:16px;height:16px;border-radius:9999px;' +
            'background:#0f766e;border:3px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.45)"></span>',
          iconSize: [16, 16],
          iconAnchor: [8, 8],
        }),
      })
        .addTo(map)
        .bindPopup(`<strong>${hospitalName.replace(/</g, '&lt;')}</strong>`);

      map.setView([hospitalLat, hospitalLng], 15);
      setMapReady(true);
    })();

    return () => {
      cancelled = true;
      setMapReady(false);
      routeRef.current = null;
      originMarkerRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [hospitalLat, hospitalLng, hospitalName]);

  /* ---- the route, redrawn whenever the origin changes ---- */
  useEffect(() => {
    if (!origin || !mapReady) return;
    let cancelled = false;

    (async () => {
      setRouting(true);
      const L = (await import('leaflet')).default;
      const map = mapRef.current;
      if (cancelled || !map) {
        setRouting(false);
        return;
      }

      let line: Array<[number, number]> = [
        [origin.latitude, origin.longitude],
        [hospitalLat, hospitalLng],
      ];
      let km: number | null = null;
      let minutes: number | null = null;
      let straightLine = true;

      try {
        // OSRM takes lon,lat — the opposite order to Leaflet, and getting it
        // backwards routes you through the Indian Ocean.
        const url =
          `https://router.project-osrm.org/route/v1/driving/` +
          `${origin.longitude},${origin.latitude};${hospitalLng},${hospitalLat}` +
          `?overview=full&geometries=geojson`;

        const res = await fetch(url, { signal: AbortSignal.timeout(12_000) });
        if (res.ok) {
          const json = await res.json();
          const leg = json?.routes?.[0];
          const coords: Array<[number, number]> | undefined = leg?.geometry?.coordinates;
          if (Array.isArray(coords) && coords.length > 1) {
            line = coords.map(([lng, lat]) => [lat, lng]);
            km = leg.distance / 1000;
            minutes = leg.duration / 60;
            straightLine = false;
          }
        }
      } catch {
        // Falls through to the straight line below, which says what it is.
      }

      if (cancelled || !mapRef.current) {
        setRouting(false);
        return;
      }

      routeRef.current?.remove();
      routeRef.current = L.polyline(line, {
        color: straightLine ? '#94a3b8' : '#2563eb',
        weight: straightLine ? 3 : 5,
        opacity: 0.85,
        dashArray: straightLine ? '7 7' : undefined,
      }).addTo(map);

      originMarkerRef.current?.remove();
      originMarkerRef.current = L.marker([origin.latitude, origin.longitude], {
        icon: L.divIcon({
          className: '',
          html:
            '<span style="display:block;width:16px;height:16px;border-radius:9999px;' +
            'background:#2563eb;border:3px solid #fff;box-shadow:0 0 0 2px rgba(37,99,235,.45)"></span>',
          iconSize: [16, 16],
          iconAnchor: [8, 8],
        }),
        keyboard: false,
      })
        .addTo(map)
        .bindPopup('<strong>You are here</strong>');

      map.fitBounds(L.latLngBounds(line), { padding: [40, 40], maxZoom: 16 });

      setRoute({
        km: km ?? haversineKm(origin, { latitude: hospitalLat, longitude: hospitalLng }),
        minutes: minutes ?? 0,
        straightLine,
      });
      setRouting(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [origin, mapReady, hospitalLat, hospitalLng]);

  const useMyLocation = useCallback(() => {
    locate((coords) => setOrigin(coords));
  }, [locate]);

  return (
    <div>
      <div
        ref={containerRef}
        className={className ?? 'h-[22rem] w-full rounded-xl border border-hairline'}
        role="application"
        aria-label={`Map showing ${hospitalName}`}
      />

      <div className="mt-3 flex flex-wrap items-center gap-3">
        {!origin && (
          <button
            type="button"
            onClick={useMyLocation}
            disabled={locating}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-700 disabled:opacity-60"
          >
            <LocateFixed className="size-4" aria-hidden />
            {locating ? 'Finding you…' : 'Show route from my location'}
          </button>
        )}

        <a
          href={`https://www.google.com/maps/dir/?api=1&destination=${hospitalLat},${hospitalLng}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-10 items-center rounded-lg border border-hairline bg-white px-4 text-sm font-semibold text-ink transition-colors hover:bg-brand-50"
        >
          Open in Google Maps
        </a>
      </div>

      {routing && <p className="mt-2 text-sm text-ink-muted">Working out the route…</p>}

      {locError && (
        <p role="status" className="mt-2 text-sm text-amber-700">
          {locError}
        </p>
      )}

      {route && !routing && (
        <p className="mt-2 text-sm text-ink-soft" aria-live="polite">
          {route.straightLine ? (
            <>
              <strong className="text-ink">{formatDistance(route.km)}</strong> in a straight
              line. The routing service did not answer, so this is the distance as the crow
              flies, not by road — the dashed line is not a route.
            </>
          ) : (
            <>
              <strong className="text-ink">{formatDistance(route.km)}</strong> by road, about{' '}
              <strong className="text-ink">{Math.round(route.minutes)} min</strong> driving in
              normal traffic. Routing by OSRM over OpenStreetMap data.
            </>
          )}
        </p>
      )}

      {!origin && (
        <p className="mt-2 text-xs text-ink-muted">
          Your location is sent to the routing service only when you press the button, and is
          not stored.
        </p>
      )}
    </div>
  );
}

/** Great-circle distance, for the fallback when the router does not answer. */
function haversineKm(a: Coordinates, b: { latitude: number; longitude: number }): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
