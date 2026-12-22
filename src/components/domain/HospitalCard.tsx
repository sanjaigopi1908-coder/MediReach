import Link from 'next/link';
import { AlertTriangle, Clock, MapPin, Phone } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Rating } from '@/components/ui/Rating';
import { GetThere } from '@/components/domain/GetThere';
import { formatDistance, formatHospitalAddress } from '@/lib/utils';
import { HOSPITAL_TYPE_LABEL } from '@/config/constants';
import type { TravelEstimate } from '@/lib/algorithms/travel-time';
import type { Coordinates, Hospital } from '@/types/domain';

/**
 * Hospital result card.
 *
 * The emergency badge is shown ONLY for `emergencyVerified`. A hospital that
 * claims an emergency department we have not confirmed gets a muted,
 * explicitly-hedged line instead — never a badge someone in crisis might act on.
 */
export function HospitalCard({
  hospital,
  origin,
  travel,
}: {
  hospital: Hospital;
  /** The patient's position, when they shared it. Enables pickup prefill. */
  origin?: Coordinates;
  /** Resolved on the server so the card itself stays synchronous. */
  travel?: TravelEstimate | null;
}) {
  /*
   * Carry the patient's position into the detail page, so arriving from a
   * "near me" search can draw the route straight away instead of asking for
   * the location a second time.
   */
  const href = origin
    ? `/hospitals/${hospital.id}?lat=${origin.latitude.toFixed(6)}&lng=${origin.longitude.toFixed(6)}`
    : `/hospitals/${hospital.id}`;

  return (
    <article className="rounded-xl border border-hairline bg-white p-5 transition-all duration-150 hover:border-brand-200 hover:shadow-[0_8px_24px_rgba(14,23,38,0.08)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold text-ink">
            <Link href={href} className="hover:text-brand-700 hover:underline">
              {hospital.name}
            </Link>
          </h3>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <Badge tone="brand">{HOSPITAL_TYPE_LABEL[hospital.type]}</Badge>
            {hospital.emergencyVerified && (
              <Badge tone="danger" icon={<AlertTriangle className="size-3" aria-hidden />}>
                Emergency services
              </Badge>
            )}
            {hospital.isDemoRecord && <Badge tone="warning">Demo record</Badge>}
          </div>
        </div>
        {hospital.distanceKm !== null && hospital.distanceKm !== undefined && (
          <span className="shrink-0 rounded-lg bg-teal-50 px-2.5 py-1 text-sm font-bold text-teal-700">
            {formatDistance(hospital.distanceKm)}
          </span>
        )}
      </div>

      <address className="mt-3 flex items-start gap-2 text-sm not-italic text-ink-soft">
        <MapPin className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden />
        <span>
          {formatHospitalAddress(hospital)}
        </span>
      </address>

      {hospital.operatingHours && (
        <p className="mt-2 flex items-center gap-2 text-sm text-ink-soft">
          <Clock className="size-4 shrink-0 text-ink-muted" aria-hidden />
          {hospital.operatingHours}
        </p>
      )}

      {hospital.facilities.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {hospital.facilities.slice(0, 5).map((f) => (
            <li
              key={f}
              className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-ink-soft"
            >
              {f}
            </li>
          ))}
        </ul>
      )}

      {/*
        An unconfirmed emergency claim is stated as exactly that. It must never
        read as a guarantee that the facility has an emergency department.
      */}
      {hospital.hasEmergency && !hospital.emergencyVerified && (
        <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
          This record lists an emergency department, but we have not confirmed it against a
          verifiable source. Phone ahead, or call 112.
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
        {hospital.ratingAverage !== null ? (
          <Rating value={hospital.ratingAverage} count={1} showCount={false} />
        ) : (
          <span className="text-sm text-ink-muted">Not rated</span>
        )}

        {hospital.phone && (
          <a
            href={`tel:${hospital.phone}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-hairline px-3 text-sm font-semibold text-ink hover:bg-brand-50"
          >
            <Phone className="size-4" aria-hidden />
            Call
          </a>
        )}
      </div>

      {/*
        Directions and ride hand-off. Replaces the former single Directions
        link: the same route is still one tap away, with travel time beside it
        and the ride options folded away behind a deliberate second tap.
      */}
      <div className="mt-3 border-t border-hairline pt-3">
        <GetThere
          variant="inline"
          heading="Getting there"
          destination={{ latitude: hospital.latitude, longitude: hospital.longitude }}
          destinationName={`${hospital.name}, ${hospital.addressLine}, ${hospital.city}`}
          pickup={origin}
          estimate={travel}
        />
      </div>
    </article>
  );
}
