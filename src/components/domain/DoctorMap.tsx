'use client';

import { useEffect, useRef } from 'react';
import type { Map as LeafletMap, Marker } from 'leaflet';
import { env } from '@/config/env';
import { formatDistance, formatFee } from '@/lib/utils';
import type { Coordinates, DoctorListing } from '@/types/domain';

/**
 * Doctors on a map, with the patient's own position when it is known.
 *
 * This is deliberately the same machinery as HospitalMap — Leaflet imported
 * inside the effect so it never reaches the server bundle, divIcon markers so
 * no image paths can break, OpenStreetMap tiles so no billable key is needed.
 * See HospitalMap for the reasoning behind each of those in full.
 *
 * WHAT IS DIFFERENT HERE
 *   A hospital marker answers "is this an emergency department". A doctor
 *   marker answers "can I actually get an appointment", so the colour encodes
 *   whether the doctor is taking new patients. A doctor who is closed to new
 *   patients still appears — knowing the nearest cardiologist exists but is
 *   full is useful — but it is visible at a glance, before the tap.
 */
export function DoctorMap({
  doctors,
  origin,
  className,
}: {
  doctors: DoctorListing[];
  origin?: Coordinates;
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

      for (const d of doctors) {
        // Narrowed by the caller, but the map must not trust it: a null here
        // would be plotted off the coast of Africa.
        if (!Number.isFinite(d.latitude) || !Number.isFinite(d.longitude)) continue;

        const lat = d.latitude as number;
        const lng = d.longitude as number;
        points.push([lat, lng]);

        const colour = d.isAcceptingPatients ? '#0f766e' : '#94a3b8';

        const marker = L.marker([lat, lng], {
          title: d.fullName,
          alt: d.fullName,
          icon: L.divIcon({
            className: '',
            html:
              `<span style="display:block;width:14px;height:14px;border-radius:9999px;` +
              `background:${colour};border:2.5px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)"></span>`,
            iconSize: [14, 14],
            iconAnchor: [7, 7],
          }),
        }).addTo(map);

        marker.bindPopup(popupHtml(d, lat, lng), { minWidth: 230, maxWidth: 290 });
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
  }, [doctors, origin]);

  return (
    <div
      ref={containerRef}
      className={className ?? 'h-[70vh] min-h-[420px] w-full rounded-xl border border-hairline'}
      role="application"
      aria-label="Map of doctors in these search results"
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

function popupHtml(d: DoctorListing, lat: number, lng: number): string {
  const distance =
    d.distanceKm !== null && d.distanceKm !== undefined
      ? `<div style="margin-top:2px;font-size:12px;color:#0f766e;font-weight:700">${esc(formatDistance(d.distanceKm))} away</div>`
      : '';

  const place = [d.clinicName, d.city].filter(Boolean).join(', ');
  const placeLine = place
    ? `<div style="margin-top:6px;font-size:12px;color:#475569;line-height:1.5">${esc(place)}</div>`
    : '';

  // An average over zero reviews is not a rating; say so rather than show 0.0.
  const rating =
    d.ratingCount > 0
      ? `<span>★ ${d.ratingAverage.toFixed(1)} (${d.ratingCount})</span>`
      : '<span style="color:#94a3b8">No reviews yet</span>';

  const facts =
    `<div style="margin-top:6px;display:flex;gap:10px;font-size:12px;color:#475569">` +
    `<span style="font-weight:700;color:#0f172a">${esc(formatFee(d.consultationFee))}</span>` +
    `${rating}</div>`;

  const closed = d.isAcceptingPatients
    ? ''
    : '<div style="margin-top:6px;display:inline-block;background:#f1f5f9;color:#475569;' +
      'font-size:11px;font-weight:700;padding:2px 7px;border-radius:9999px">' +
      'Not taking new patients</div>';

  const profile =
    `<a href="/doctors/${esc(d.doctorId)}" style="display:inline-block;margin-top:8px;` +
    `margin-right:6px;background:#0f766e;color:#fff;font-size:12px;font-weight:700;` +
    `padding:6px 11px;border-radius:8px;text-decoration:none">View profile</a>`;

  const directions =
    `<a href="https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}" ` +
    `target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:8px;` +
    `border:1px solid #cbd5e1;color:#0f172a;font-size:12px;font-weight:700;padding:6px 11px;` +
    `border-radius:8px;text-decoration:none">Directions</a>`;

  return [
    `<div style="font-family:inherit">`,
    `<div style="font-weight:700;font-size:14px;color:#0f172a;line-height:1.35">${esc(d.fullName)}</div>`,
    `<div style="margin-top:3px;font-size:12px;color:#0f766e;font-weight:600">${esc(d.specialtyName ?? 'General practice')}</div>`,
    distance,
    placeLine,
    facts,
    closed,
    `<div>${profile}${directions}</div>`,
    `</div>`,
  ].join('');
}
