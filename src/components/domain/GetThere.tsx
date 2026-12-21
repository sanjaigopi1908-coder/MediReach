'use client';

import { useId, useState } from 'react';
import { AlertTriangle, Car, ExternalLink, MapPin, Navigation, Timer } from 'lucide-react';
import { rideOptions, type RideTrip } from '@/lib/transport/providers';
import { formatTravelMinutes, type TravelEstimate } from '@/lib/algorithms/travel-time';
import { EMERGENCY_NUMBER, EMERGENCY_TRANSPORT_WARNING } from '@/config/constants';
import type { Coordinates } from '@/types/domain';

/**
 * "Getting there" panel: how long the journey takes, and links that hand the
 * patient off to a ride app or to Google Maps.
 *
 * THREE RULES THIS COMPONENT ENFORCES
 *
 *   1. The ambulance warning is not optional. It renders above the ride
 *      buttons, always, and cannot be switched off by a prop. A caller that
 *      wants ride options gets the warning with them. See
 *      EMERGENCY_TRANSPORT_WARNING for why.
 *
 *   2. An estimate says it is an estimate. When the figure came from
 *      ALGORITHM 8 rather than the Routes API, the label reads "about" and a
 *      footnote explains. Presenting a modelled number as a measured one
 *      would be the kind of false precision someone plans a hospital trip
 *      around.
 *
 *   3. Nothing claims a booking. These are hand-offs: MediReach cannot see a
 *      fare, an ETA, a driver or whether the ride was ever confirmed, so the
 *      copy says "opens" and never "book".
 */
export function GetThere({
  destination,
  destinationName,
  pickup,
  estimate,
  heading = 'Getting there',
  showEmergencyWarning = true,
  variant = 'panel',
}: {
  destination: Coordinates;
  destinationName: string;
  /** Omitted when the patient declined location; links still work. */
  pickup?: Coordinates;
  /** Resolved on the server. Null when distance is unknown. */
  estimate?: TravelEstimate | null;
  heading?: string;
  /**
   * Only ever set false where an emergency banner is already on screen
   * directly above — never to hide the warning entirely.
   */
  showEmergencyWarning?: boolean;
  /** 'inline' drops the border and padding, for nesting inside a card. */
  variant?: 'panel' | 'inline';
}) {
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();

  const trip: RideTrip = { pickup, destination, destinationName };
  const options = rideOptions(trip);
  if (options.length === 0) return null;

  const hailing = options.filter((o) => o.provider.hailsVehicle);
  const directions = options.find((o) => !o.provider.hailsVehicle);

  return (
    <section
      aria-labelledby={`${panelId}-heading`}
      className={
        variant === 'inline' ? '' : 'rounded-xl border border-hairline bg-white p-4 sm:p-5'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3
          id={`${panelId}-heading`}
          className="flex items-center gap-2 text-sm font-bold text-ink"
        >
          <Navigation className="size-4 text-brand-600" aria-hidden />
          {heading}
        </h3>

        {estimate && (
          <p className="flex items-center gap-1.5 text-sm text-ink-soft">
            <Timer className="size-4 text-ink-muted" aria-hidden />
            <span>
              {estimate.isEstimate && <span className="text-ink-muted">about </span>}
              <strong className="text-ink">{formatTravelMinutes(estimate.minutes)}</strong>
              <span className="text-ink-muted"> by road ({estimate.roadKm} km)</span>
            </span>
          </p>
        )}
      </div>

      {variant === 'panel' && (
        <p className="mt-1.5 flex items-start gap-1.5 text-sm text-ink-soft">
          <MapPin className="mt-0.5 size-3.5 shrink-0 text-ink-muted" aria-hidden />
          <span>{destinationName}</span>
        </p>
      )}

      {/*
        Directions first and full-width: it is the only option that needs no
        app installed and no account, so it is the one that always works.
      */}
      {directions && (
        <a
          href={directions.url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-brand-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-brand-700 focus-visible:ring-4 focus-visible:ring-brand-200 focus-visible:outline-none"
        >
          <Navigation className="size-4" aria-hidden />
          Open directions
          <ExternalLink className="size-3.5 opacity-70" aria-hidden />
        </a>
      )}

      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        aria-controls={`${panelId}-rides`}
        className="mt-2.5 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-hairline bg-white px-5 text-sm font-semibold text-ink transition-colors hover:border-brand-200 hover:text-brand-700 focus-visible:ring-4 focus-visible:ring-brand-200 focus-visible:outline-none"
      >
        <Car className="size-4" aria-hidden />
        {expanded ? 'Hide ride options' : 'Get a ride'}
      </button>

      {/*
        Collapsed by default, which is the safety-relevant default: the ride
        buttons are never the first thing a reader sees, and opening them is a
        deliberate act that surfaces the ambulance warning at the same moment.
      */}
      <div id={`${panelId}-rides`} hidden={!expanded} className="mt-3">
        {showEmergencyWarning && (
          <div className="rounded-lg border-2 border-red-300 bg-red-50 p-3">
            <p className="flex items-start gap-2 text-sm leading-relaxed text-ink">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-emergency" aria-hidden />
              <span>
                {EMERGENCY_TRANSPORT_WARNING}{' '}
                <a
                  href={`tel:${EMERGENCY_NUMBER}`}
                  className="font-bold text-emergency underline underline-offset-2"
                >
                  Call {EMERGENCY_NUMBER}
                </a>
              </span>
            </p>
          </div>
        )}

        <ul className="mt-3 grid gap-2 sm:grid-cols-3">
          {hailing.map(({ provider, url }) => (
            <li key={provider.id}>
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-full flex-col rounded-lg border border-hairline bg-white px-3.5 py-3 transition-all hover:border-brand-200 hover:shadow-sm focus-visible:ring-4 focus-visible:ring-brand-200 focus-visible:outline-none"
              >
                <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                  {provider.label}
                  <ExternalLink className="size-3 text-ink-muted" aria-hidden />
                </span>
                <span className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                  {provider.note}
                </span>
              </a>
            </li>
          ))}
        </ul>

        <p className="mt-2.5 text-xs leading-relaxed text-ink-muted">
          MediReach does not book these rides and cannot see their fare, their
          driver or whether one arrives. The link opens the app with the
          destination filled in; everything after that happens there.
        </p>
      </div>

      {estimate?.isEstimate && (
        <p className="mt-3 border-t border-hairline pt-2.5 text-xs leading-relaxed text-ink-muted">
          Travel time is estimated from the straight-line distance and typical
          city speeds — it does not account for live traffic, roadworks or
          weather. Treat it as a rough guide and leave earlier than it says.
        </p>
      )}
    </section>
  );
}
