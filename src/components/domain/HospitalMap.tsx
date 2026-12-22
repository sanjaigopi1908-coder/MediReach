'use client';

import { useEffect, useRef } from 'react';
import type { Map as LeafletMap, Marker } from 'leaflet';
import { env } from '@/config/env';
import { HOSPITAL_TYPE_LABEL } from '@/config/constants';
import { formatDistance, formatHospitalAddress } from '@/lib/utils';
import type { Hospital } from '@/types/domain';

/**
 * Hospitals on a map.
 *
 * WHY LEAFLET AND NOT THE GOOGLE MAPS SDK
 *   The Google Maps JavaScript API needs a billable browser key, and
 *   NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is empty. Leaflet needs neither, so the
 *   map works today, and the tile URL is configurable — see
 *   NEXT_PUBLIC_MAP_TILE_URL — so switching providers later is one variable
 *   rather than a rewrite.
 *
 * WHY LEAFLET IS LOADED AT RUNTIME
 *   It touches `window` on import, which crashes a server render. The dynamic
 *   import inside the effect keeps it out of the server bundle entirely, and
 *   out of the initial client bundle for everyone who never opens the map.
 *
 * WHY divIcon RATHER THAN THE DEFAULT PIN
 *   Leaflet's default marker loads three images by relative path, which
 *   bundlers rewrite and break — the classic "markers are invisible" bug.
 *   Markup-based icons avoid the problem and let a verified emergency
 *   department look different from an ordinary listing, which is the one
 *   visual distinction on this map that has to be unmistakable.
 */
export function HospitalMap({
  hospitals,
  origin,
  className,
}: {
  hospitals: Hospital[];
  origin?: { latitude: number; longitude: number };
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markersRef = useRef<Marker[]>([]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const L = (await import('leaflet')).default;
      await import('leaflet/dist/leaflet.css');

      // The effect can resolve after unmount, or after a second run in Strict
      // Mode; either way the container must still be free.
      if (cancelled || !containerRef.current) return;
      if (mapRef.current) return;

      const map = L.map(containerRef.current, {
        scrollWheelZoom: false, // Hijacking page scroll on a long list is hostile.
        attributionControl: true,
      });
      mapRef.current = map;

      L.tileLayer(env.NEXT_PUBLIC_MAP_TILE_URL, {
        attribution: env.NEXT_PUBLIC_MAP_TILE_ATTRIBUTION,
        maxZoom: 19,
      }).addTo(map);

      const points: Array<[number, number]> = [];

      if (origin) {
        points.push([origin.latitude, origin.longitude]);
        L.marker([origin.latitude, origin.longitude], {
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
      }

      for (const h of hospitals) {
        points.push([h.latitude, h.longitude]);

        const verified = h.emergencyVerified;
        const colour = verified ? '#dc2626' : '#0d9488';

        const marker = L.marker([h.latitude, h.longitude], {
          title: h.name,
          alt: h.name,
          icon: L.divIcon({
            className: '',
            html:
              `<span style="display:block;width:14px;height:14px;border-radius:9999px;` +
              `background:${colour};border:2.5px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)"></span>`,
            iconSize: [14, 14],
            iconAnchor: [7, 7],
          }),
        }).addTo(map);

        marker.bindPopup(popupHtml(h, origin), { minWidth: 230, maxWidth: 280 });
        markersRef.current.push(marker);
      }

      if (points.length === 0) {
        // Nothing to show. Centre on Chennai rather than the Atlantic, which
        // is where [0,0] would land.
        map.setView([13.0827, 80.2707], 11);
      } else if (points.length === 1) {
        map.setView(points[0], 14);
      } else {
        map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 15 });
      }
    })();

    return () => {
      cancelled = true;
      markersRef.current = [];
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [hospitals, origin]);

  return (
    <div
      ref={containerRef}
      className={className ?? 'h-[70vh] min-h-[420px] w-full rounded-xl border border-hairline'}
      role="application"
      aria-label="Map of nearby hospitals"
    />
  );
}

/** Escapes text before it goes into a Leaflet popup, which takes raw HTML. */
function esc(value: string | null | undefined): string {
  return (value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function popupHtml(
  h: Hospital,
  origin?: { latitude: number; longitude: number },
): string {
  const address = esc(formatHospitalAddress(h));

  // Carried through so the detail page can draw the route immediately.
  const detailHref = origin
    ? `/hospitals/${h.id}?lat=${origin.latitude.toFixed(6)}&lng=${origin.longitude.toFixed(6)}`
    : `/hospitals/${h.id}`;

  const distance =
    h.distanceKm !== null && h.distanceKm !== undefined
      ? `<div style="margin-top:2px;font-size:12px;color:#0f766e;font-weight:700">${esc(formatDistance(h.distanceKm))} away</div>`
      : '';

  /*
   * Same rule as the card: a badge only for a CONFIRMED emergency
   * department. An unverified claim gets a hedged line, never a badge
   * somebody might act on in a crisis.
   */
  const emergency = h.emergencyVerified
    ? '<div style="margin-top:6px;display:inline-block;background:#fee2e2;color:#b91c1c;' +
      'font-size:11px;font-weight:700;padding:2px 7px;border-radius:9999px">Emergency services</div>'
    : h.hasEmergency
      ? '<div style="margin-top:6px;font-size:11px;color:#b45309;line-height:1.45">' +
        'Lists an emergency department, unconfirmed — phone ahead, or call 112.</div>'
      : '';

  const phone = h.phone
    ? `<a href="tel:${esc(h.phone)}" style="display:inline-block;margin-top:8px;margin-right:6px;` +
      `border:1px solid #cbd5e1;color:#0f172a;font-size:12px;font-weight:700;padding:6px 11px;` +
      `border-radius:8px;text-decoration:none">Call ${esc(h.phone)}</a>`
    : '<div style="margin-top:8px;font-size:11px;color:#64748b">No phone number on record</div>';

  const details =
    `<a href="${esc(detailHref)}" style="display:inline-block;margin-top:8px;margin-right:6px;` +
    `background:#0f766e;color:#fff;font-size:12px;font-weight:700;padding:6px 11px;` +
    `border-radius:8px;text-decoration:none">Full details</a>`;

  const directions =
    `<a href="https://www.google.com/maps/dir/?api=1&destination=${h.latitude},${h.longitude}" ` +
    `target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:8px;` +
    `border:1px solid #cbd5e1;color:#0f172a;font-size:12px;font-weight:700;padding:6px 11px;` +
    `border-radius:8px;text-decoration:none">Directions</a>`;

  return [
    `<div style="font-family:inherit">`,
    `<a href="${esc(detailHref)}" style="font-weight:700;font-size:14px;color:#0f172a;` +
      `line-height:1.35;text-decoration:none">${esc(h.name)}</a>`,
    `<div style="margin-top:3px;font-size:12px;color:#64748b">${esc(HOSPITAL_TYPE_LABEL[h.type])}</div>`,
    distance,
    `<div style="margin-top:6px;font-size:12px;color:#475569;line-height:1.5">${address}</div>`,
    emergency,
    `<div>${details}${phone}${directions}</div>`,
    `</div>`,
  ].join('');
}
