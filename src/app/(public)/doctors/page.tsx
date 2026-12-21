import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { SearchX, Stethoscope } from 'lucide-react';
import { Container } from '@/components/ui/Container';
import { EmptyState } from '@/components/ui/EmptyState';
import { Alert } from '@/components/ui/Alert';
import { DoctorCard, DoctorCardSkeleton } from '@/components/domain/DoctorCard';
import { DoctorFilters, DoctorSort } from '@/components/domain/DoctorFilters';
import { searchDoctors } from '@/services/doctor.service';
import { doctorSearchParamsSchema } from '@/lib/validation/schemas';
import {
  ANY_DISTANCE,
  DEFAULT_RADIUS_KM,
  NEAREST_FALLBACK_COUNT,
  PAGE_SIZE,
  SPECIALTIES,
} from '@/config/constants';
import { pluralise } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Find a doctor',
  description:
    'Search verified doctors and specialists near you. Filter by specialty, fee, rating, distance and video availability.',
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Flatten Next's `string | string[]` search params to plain strings. */
function flatten(raw: Record<string, string | string[] | undefined>) {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'string') out[k] = v;
    else if (Array.isArray(v) && v[0] !== undefined) out[k] = v[0];
  }
  return out;
}

async function Results({ searchParams }: { searchParams: SearchParams }) {
  // Awaited HERE, inside the Suspense boundary: Next.js Cache Components
  // refuses to prerender a route that touches searchParams outside one.
  const raw = flatten(await searchParams);
  const params = doctorSearchParamsSchema.parse(raw);
  const hasOrigin = params.lat !== undefined && params.lng !== undefined;

  // A bounded search excludes by distance; an unbounded one only ranks by it.
  const bounded = hasOrigin && params.radius !== ANY_DISTANCE;
  const radiusKm = params.radius === ANY_DISTANCE ? null : (params.radius ?? DEFAULT_RADIUS_KM);

  const { items, total, page, hasMore } = await searchDoctors(params);

  /*
   * "Nothing within 10 km" is a true answer but a useless one — most of India
   * is further than 10 km from any given clinic. Re-run the identical filters
   * with no distance bound and offer the nearest few, labelled as being
   * outside the chosen radius. The strict result is not quietly widened: the
   * heading says what happened, and these are presented as an alternative.
   */
  const unbounded =
    bounded && total === 0
      ? await searchDoctors({ ...params, radius: ANY_DISTANCE, sort: 'distance', page: 1 })
      : null;

  const nearest = unbounded?.items.slice(0, NEAREST_FALLBACK_COUNT) ?? [];

  /*
   * "No results" and "nothing to search" are different messages. A completely
   * unfiltered query that still returns nothing means the directory itself is
   * empty, which is the expected state while doctors are being onboarded.
   */
  const noDoctorsAtAll =
    total === 0 &&
    (unbounded?.total ?? 0) === 0 &&
    !params.q &&
    !params.specialty;

  const specialtyName = params.specialty
    ? SPECIALTIES.find((s) => s.slug === params.specialty)?.name
    : undefined;

  function hrefWith(changes: Record<string, string>) {
    const next = new URLSearchParams(raw);
    for (const [k, v] of Object.entries(changes)) next.set(k, v);
    return `/doctors?${next.toString()}`;
  }

  const pageHref = (n: number) => hrefWith({ page: String(n) });

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-soft" aria-live="polite">
          {total > 0 ? (
            <>
              <strong className="text-ink">{pluralise(total, 'doctor')}</strong>
              {specialtyName ? ` in ${specialtyName}` : ''}
              {bounded ? ` within ${radiusKm} km` : ''}
              {hasOrigin && !bounded ? ', nearest first' : ''}
            </>
          ) : (
            'No matching doctors'
          )}
        </p>
        <Suspense fallback={null}>
          <DoctorSort hasOrigin={hasOrigin} />
        </Suspense>
      </div>

      {/*
        A location-based search deliberately omits doctors whose coordinates
        are unknown, rather than guessing where they are. Say so, so an empty
        or short list is understandable.
      */}
      {bounded && items.length > 0 && (
        <Alert tone="info" className="mb-5">
          Showing only doctors whose practice location is on record, so every distance here is
          measured rather than estimated.
        </Alert>
      )}

      {items.length === 0 && nearest.length > 0 ? (
        <section aria-labelledby="nearest-heading">
          <Alert
            tone="info"
            title={`No doctors within ${radiusKm} km of your location`}
            className="mb-5"
          >
            Every distance below is measured from where you are, so these are genuinely the
            closest — they are just further out than the radius you chose.{' '}
            <Link href={hrefWith({ radius: ANY_DISTANCE })} className="font-semibold underline">
              See all {pluralise(unbounded?.total ?? nearest.length, 'doctor')} by distance
            </Link>
            .
          </Alert>

          <h2 id="nearest-heading" className="mb-3 text-lg font-bold text-ink">
            Nearest doctors available
          </h2>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {nearest.map((doctor) => (
              <div key={doctor.doctorId} className="relative">
                <DoctorCard doctor={doctor} />
              </div>
            ))}
          </div>
        </section>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<SearchX className="size-6" aria-hidden />}
          /*
           * Two different empty states, because they mean different things to
           * the reader. A search that filtered everything out is the user's to
           * fix. A directory with no doctors in it at all is ours, and saying
           * "no doctors matched that search" there would be misleading -- there
           * was nothing to match. While doctors are still being onboarded the
           * second case is the common one, so it says so plainly and points at
           * the part of the app that does work.
           */
          title={noDoctorsAtAll ? 'No doctors listed yet' : 'No doctors matched that search'}
          description={
            noDoctorsAtAll
              ? 'We are signing up doctors in your area now. Hospital listings below are live already, and doctors will appear here as they join.'
              : hasOrigin
                ? 'No doctor matches these filters at any distance. Try clearing a filter or two.'
                : 'Try a different specialty or clear some filters.'
          }
          action={
            <Link href="/doctors" className="text-sm font-semibold text-brand-700 hover:underline">
              Clear all filters
            </Link>
          }
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {items.map((doctor) => (
              <div key={doctor.doctorId} className="relative">
                <DoctorCard doctor={doctor} />
              </div>
            ))}
          </div>

          {(page > 1 || hasMore) && (
            <nav
              className="mt-8 flex items-center justify-center gap-3"
              aria-label="Search result pages"
            >
              {page > 1 ? (
                <Link
                  href={pageHref(page - 1)}
                  className="rounded-lg border border-hairline bg-white px-4 py-2 text-sm font-semibold text-ink hover:bg-brand-50"
                >
                  Previous
                </Link>
              ) : (
                <span className="rounded-lg border border-hairline px-4 py-2 text-sm text-ink-muted">
                  Previous
                </span>
              )}
              <span className="text-sm text-ink-soft">
                Page {page} of {Math.max(1, Math.ceil(total / PAGE_SIZE))}
              </span>
              {hasMore ? (
                <Link
                  href={pageHref(page + 1)}
                  className="rounded-lg border border-hairline bg-white px-4 py-2 text-sm font-semibold text-ink hover:bg-brand-50"
                >
                  Next
                </Link>
              ) : (
                <span className="rounded-lg border border-hairline px-4 py-2 text-sm text-ink-muted">
                  Next
                </span>
              )}
            </nav>
          )}
        </>
      )}
    </>
  );
}

function ResultsSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: 6 }, (_, i) => (
        <DoctorCardSkeleton key={i} />
      ))}
    </div>
  );
}

export default function DoctorsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="py-8 sm:py-10">
      <Container size="wide">
        <header className="mb-7">
          <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            <Stethoscope className="size-7 text-brand-600" aria-hidden />
            Find a doctor
          </h1>
          <p className="mt-2 max-w-2xl text-ink-soft">
            Every doctor listed here has had their medical registration checked by an
            administrator. Share your location to sort by real distance.
          </p>
        </header>

        <div className="grid gap-6 lg:grid-cols-[17rem_1fr]">
          <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-white" />}>
            <DoctorFilters />
          </Suspense>
          <div>
            <Suspense fallback={<ResultsSkeleton />}>
              <Results searchParams={searchParams} />
            </Suspense>
          </div>
        </div>
      </Container>
    </div>
  );
}
