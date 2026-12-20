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
import { SPECIALTIES, PAGE_SIZE } from '@/config/constants';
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
  const { items, total, page, hasMore } = await searchDoctors(params);

  const specialtyName = params.specialty
    ? SPECIALTIES.find((s) => s.slug === params.specialty)?.name
    : undefined;

  function pageHref(n: number) {
    const next = new URLSearchParams(raw);
    next.set('page', String(n));
    return `/doctors?${next.toString()}`;
  }

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-soft" aria-live="polite">
          {total > 0 ? (
            <>
              <strong className="text-ink">{pluralise(total, 'doctor')}</strong>
              {specialtyName ? ` in ${specialtyName}` : ''}
              {hasOrigin ? ` within ${params.radius ?? 10} km` : ''}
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
      {hasOrigin && (
        <Alert tone="info" className="mb-5">
          Showing only doctors whose practice location is on record, so every distance here is
          measured rather than estimated.
        </Alert>
      )}

      {items.length === 0 ? (
        <EmptyState
          icon={<SearchX className="size-6" aria-hidden />}
          title="No doctors matched that search"
          description={
            hasOrigin
              ? 'Try widening the search radius, clearing a filter, or searching without a location.'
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
