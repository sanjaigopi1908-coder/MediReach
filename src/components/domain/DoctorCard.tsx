import Link from 'next/link';
import { BadgeCheck, Briefcase, Building2, MapPin, Video } from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Rating } from '@/components/ui/Rating';
import { LinkButton } from '@/components/ui/Button';
import { formatDistance, formatFee, pluralise } from '@/lib/utils';
import type { DoctorListing } from '@/types/domain';

/**
 * Search-result card for one doctor.
 *
 * Distance is rendered only when it is actually known. A doctor whose
 * coordinates are missing shows no distance line at all rather than "0 km" or
 * an estimate — an invented distance is worse than no distance.
 */
export function DoctorCard({ doctor }: { doctor: DoctorListing }) {
  const href = `/doctors/${doctor.doctorId}`;

  return (
    <article className="group flex flex-col rounded-xl border border-hairline bg-white p-5 transition-all duration-150 hover:border-brand-200 hover:shadow-[0_8px_24px_rgba(14,23,38,0.08)]">
      <div className="flex gap-4">
        <Avatar src={doctor.avatarUrl} name={doctor.fullName} size="lg" />

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="truncate text-base font-semibold text-ink">
                <Link href={href} className="after:absolute after:inset-0 hover:text-brand-700">
                  {doctor.fullName}
                </Link>
              </h3>
              <p className="mt-0.5 truncate text-sm font-medium text-brand-700">
                {doctor.specialtyName ?? 'General practice'}
              </p>
            </div>
            <BadgeCheck
              className="size-5 shrink-0 text-teal-500"
              aria-label="Verified by an administrator"
            />
          </div>

          <p className="mt-1 truncate text-sm text-ink-soft">{doctor.qualifications}</p>

          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-soft">
            <span className="flex items-center gap-1.5">
              <Briefcase className="size-3.5 text-ink-muted" aria-hidden />
              {pluralise(doctor.experienceYears, 'year')} experience
            </span>
            {doctor.clinicName && (
              <span className="flex min-w-0 items-center gap-1.5">
                <Building2 className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
                <span className="truncate">{doctor.clinicName}</span>
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Rating value={doctor.ratingAverage} count={doctor.ratingCount} />
        {doctor.offersVideo && (
          <Badge tone="teal" icon={<Video className="size-3" aria-hidden />}>
            Video consultation
          </Badge>
        )}
        {!doctor.isAcceptingPatients && <Badge tone="warning">Not accepting new patients</Badge>}
      </div>

      <div className="mt-4 flex items-end justify-between gap-4 border-t border-hairline pt-4">
        <div>
          <p className="text-lg font-bold text-ink">{formatFee(doctor.consultationFee)}</p>
          <p className="text-xs text-ink-muted">consultation fee</p>
          {/* Distance only when genuinely known. */}
          {doctor.distanceKm !== null && doctor.distanceKm !== undefined && (
            <p className="mt-1.5 flex items-center gap-1 text-sm font-medium text-teal-700">
              <MapPin className="size-3.5" aria-hidden />
              {formatDistance(doctor.distanceKm)} away
              {doctor.city ? ` · ${doctor.city}` : ''}
            </p>
          )}
          {(doctor.distanceKm === null || doctor.distanceKm === undefined) && doctor.city && (
            <p className="mt-1.5 flex items-center gap-1 text-sm text-ink-muted">
              <MapPin className="size-3.5" aria-hidden />
              {doctor.city}
            </p>
          )}
        </div>

        {/* relative z-10 keeps this clickable above the card-wide title link */}
        <LinkButton href={href} size="sm" className="relative z-10">
          View profile
        </LinkButton>
      </div>
    </article>
  );
}

/** Loading placeholder matching the card's dimensions, to avoid layout shift. */
export function DoctorCardSkeleton() {
  return (
    <div className="rounded-xl border border-hairline bg-white p-5">
      <div className="flex gap-4">
        <div className="size-14 shrink-0 animate-pulse rounded-full bg-slate-200/70" />
        <div className="flex-1 space-y-2">
          <div className="h-4 w-2/5 animate-pulse rounded bg-slate-200/70" />
          <div className="h-3 w-1/4 animate-pulse rounded bg-slate-200/70" />
          <div className="h-3 w-3/5 animate-pulse rounded bg-slate-200/70" />
        </div>
      </div>
      <div className="mt-4 h-3 w-1/3 animate-pulse rounded bg-slate-200/70" />
      <div className="mt-4 flex justify-between border-t border-hairline pt-4">
        <div className="h-8 w-24 animate-pulse rounded bg-slate-200/70" />
        <div className="h-9 w-28 animate-pulse rounded-lg bg-slate-200/70" />
      </div>
    </div>
  );
}
