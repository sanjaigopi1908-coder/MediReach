import { AlertTriangle, Clock, MapPin, Navigation, Phone } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Rating } from '@/components/ui/Rating';
import { formatDistance } from '@/lib/utils';
import { HOSPITAL_TYPE_LABEL } from '@/config/constants';
import type { Hospital } from '@/types/domain';

/**
 * Hospital result card.
 *
 * The emergency badge is shown ONLY for `emergencyVerified`. A hospital that
 * claims an emergency department we have not confirmed gets a muted,
 * explicitly-hedged line instead — never a badge someone in crisis might act on.
 */
export function HospitalCard({ hospital }: { hospital: Hospital }) {
  const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${hospital.latitude},${hospital.longitude}`;

  return (
    <article className="rounded-xl border border-hairline bg-white p-5 transition-all duration-150 hover:border-brand-200 hover:shadow-[0_8px_24px_rgba(14,23,38,0.08)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold text-ink">{hospital.name}</h3>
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
          {hospital.addressLine}, {hospital.city}, {hospital.state}
          {hospital.pincode ? ` ${hospital.pincode}` : ''}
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

        <div className="flex gap-2">
          {hospital.phone && (
            <a
              href={`tel:${hospital.phone}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-hairline px-3 text-sm font-semibold text-ink hover:bg-brand-50"
            >
              <Phone className="size-4" aria-hidden />
              Call
            </a>
          )}
          <a
            href={directionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand-600 px-3 text-sm font-semibold text-white hover:bg-brand-700"
          >
            <Navigation className="size-4" aria-hidden />
            Directions
          </a>
        </div>
      </div>
    </article>
  );
}
