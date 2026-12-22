import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { Building2, SearchX } from 'lucide-react';
import { Container } from '@/components/ui/Container';
import { Alert } from '@/components/ui/Alert';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingBlock } from '@/components/ui/Spinner';
import { HospitalResults } from '@/components/domain/HospitalResults';
import { HospitalFilters } from '@/components/domain/HospitalFilters';
import { searchHospitals, getCareTypesNearby } from '@/services/hospital.service';
import { getTravelEstimates } from '@/services/transport.service';
import { hospitalSearchParamsSchema } from '@/lib/validation/schemas';
import { ANY_DISTANCE, DEFAULT_RADIUS_KM, NEAREST_FALLBACK_COUNT } from '@/config/constants';
import { pluralise } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Nearby hospitals',
  description:
    'Find hospitals, clinics and emergency facilities near you, with addresses, phone numbers and directions.',
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function flatten(raw: Record<string, string | string[] | undefined>) {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'string') out[k] = v;
    else if (Array.isArray(v) && v[0] !== undefined) out[k] = v[0];
  }
  return out;
}

/**
 * The filter bar, with its care-type dropdown counted on the server.
 *
 * Its own Suspense boundary and its own await of searchParams: the counts
 * depend on where the patient is, and this must not hold up the results
 * below it.
 */
async function Filters({ searchParams }: { searchParams: SearchParams }) {
  const raw = flatten(await searchParams);
  const params = hospitalSearchParamsSchema.parse(raw);
  const radiusKm = params.radius === ANY_DISTANCE ? null : (params.radius ?? DEFAULT_RADIUS_KM);
  const careTypes = await getCareTypesNearby(params.lat, params.lng, radiusKm);
  return <HospitalFilters careTypes={careTypes} />;
}

async function Results({ searchParams }: { searchParams: SearchParams }) {
  const raw = flatten(await searchParams);
  const params = hospitalSearchParamsSchema.parse(raw);
  const hasOrigin = params.lat !== undefined && params.lng !== undefined;

  const bounded = hasOrigin && params.radius !== ANY_DISTANCE;
  const radiusKm = params.radius === ANY_DISTANCE ? null : (params.radius ?? DEFAULT_RADIUS_KM);

  const criteria = {
    q: params.q,
    lat: params.lat,
    lng: params.lng,
    types: params.types,
    emergencyOnly: params.emergency,
    careType: params.care,
  };

  const hospitals = await searchHospitals({ ...criteria, radiusKm });

  /*
   * Same reasoning as the doctor directory: an empty radius search is a dead
   * end, so offer the nearest few instead, clearly labelled as further away
   * than asked for. The emergency filter is carried through unchanged — a
   * hospital whose emergency department is unverified must not surface here
   * just because it happens to be close.
   */
  const nearest =
    bounded && hospitals.length === 0
      ? (await searchHospitals({ ...criteria, radiusKm: null })).slice(
          0,
          NEAREST_FALLBACK_COUNT,
        )
      : [];

  /*
   * Travel times for the cards we are about to render, resolved here so each
   * card stays a synchronous component.
   *
   * Only the shortlist is asked about. The database has already narrowed by
   * bounding box and ALGORITHM 1 has ranked what survived, so this asks about
   * results a human will actually see rather than the whole table -- which is
   * what keeps the Routes API bill proportional to use. With no Maps key
   * configured it never leaves the process at all and ALGORITHM 8 answers.
   */
  const origin = hasOrigin ? { latitude: params.lat!, longitude: params.lng! } : undefined;
  const shown = hospitals.length > 0 ? hospitals : nearest;
  const travelMap = origin ? await getTravelEstimates(origin, shown) : null;

  /*
   * A Map is not serialisable across the server/client boundary, so the
   * estimates are handed over keyed by hospital id.
   */
  const travel = travelMap
    ? Object.fromEntries([...travelMap].map(([h, t]) => [h.id, t]))
    : undefined;

  return (
    <>
      <p className="mb-4 text-sm text-ink-soft" aria-live="polite">
        {hospitals.length > 0 ? (
          <>
            <strong className="text-ink">{pluralise(hospitals.length, 'hospital')}</strong>
            {bounded ? ` within ${radiusKm} km` : ''}
            {hasOrigin && !bounded ? ', nearest first' : ''}
          </>
        ) : (
          'No matching hospitals'
        )}
      </p>

      {/*
        The emergency filter matches only records whose emergency department
        has been confirmed against a source. With demonstration data loaded
        that is deliberately none, and saying so is safer than silently
        returning an empty list.
      */}
      {params.emergency && hospitals.length === 0 && (
        <Alert tone="warning" title="No verified emergency facilities in range" className="mb-5">
          MediReach only lists an emergency department when it has been confirmed against a
          verifiable source, and none in this area have been. Do not wait —{' '}
          <strong>call 112 now</strong> and they will direct you to the nearest emergency care.
        </Alert>
      )}

      {hospitals.length === 0 && nearest.length > 0 ? (
        <section aria-labelledby="nearest-hospitals">
          <Alert
            tone="info"
            title={`No hospitals within ${radiusKm} km of your location`}
            className="mb-5"
          >
            These are the closest on record. Every distance is measured from where you are.
          </Alert>

          <h2 id="nearest-hospitals" className="mb-3 text-lg font-bold text-ink">
            Nearest hospitals
          </h2>

          <HospitalResults hospitals={nearest} origin={origin} travel={travel} />
        </section>
      ) : hospitals.length === 0 ? (
        <EmptyState
          icon={<SearchX className="size-6" aria-hidden />}
          title="No hospitals found"
          description={
            hasOrigin
              ? 'No hospital matches these filters at any distance. Try clearing the type filters.'
              : 'Share your location or search for a hospital or city by name.'
          }
        />
      ) : (
        <HospitalResults hospitals={hospitals} origin={origin} travel={travel} />
      )}
    </>
  );
}

export default function HospitalsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="py-8 sm:py-10">
      <Container size="wide">
        <header className="mb-6">
          <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            <Building2 className="size-7 text-brand-600" aria-hidden />
            Hospital locator
          </h1>
          <p className="mt-2 max-w-2xl text-ink-soft">
            Hospitals, clinics and emergency facilities near you — with address, phone number,
            opening hours and one-tap directions.
          </p>
        </header>

        <div className="mb-6">
          <Suspense fallback={<div className="h-32 animate-pulse rounded-xl bg-white" />}>
            <Filters searchParams={searchParams} />
          </Suspense>
        </div>

        <Suspense fallback={<LoadingBlock label="Finding hospitals…" />}>
          <Results searchParams={searchParams} />
        </Suspense>

        {/*
          Not a courtesy — a licence condition. Imported hospital records come
          from OpenStreetMap under the ODbL, which permits commercial use and
          storage provided the source is credited. Removing this line would
          put the import out of compliance, so it stays wherever those records
          are shown.
        */}
        <footer className="mt-10 border-t border-hairline pt-4">
          <p className="text-xs leading-relaxed text-ink-muted">
            Hospital locations and details are contributed by volunteers and sourced in part from{' '}
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-ink-soft underline underline-offset-2 hover:text-brand-700"
            >
              OpenStreetMap
            </a>{' '}
            contributors, available under the Open Database Licence. Details can be out of date or
            incomplete — phone ahead before travelling, and see our{' '}
            <Link href="/terms" className="font-semibold text-ink-soft underline underline-offset-2 hover:text-brand-700">
              terms
            </Link>
            .
          </p>
        </footer>
      </Container>
    </div>
  );
}
