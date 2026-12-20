import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Building2, SearchX } from 'lucide-react';
import { Container } from '@/components/ui/Container';
import { Alert } from '@/components/ui/Alert';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingBlock } from '@/components/ui/Spinner';
import { HospitalCard } from '@/components/domain/HospitalCard';
import { HospitalFilters } from '@/components/domain/HospitalFilters';
import { searchHospitals } from '@/services/hospital.service';
import { hospitalSearchParamsSchema } from '@/lib/validation/schemas';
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

async function Results({ searchParams }: { searchParams: SearchParams }) {
  const raw = flatten(await searchParams);
  const params = hospitalSearchParamsSchema.parse(raw);
  const hasOrigin = params.lat !== undefined && params.lng !== undefined;

  const hospitals = await searchHospitals({
    q: params.q,
    lat: params.lat,
    lng: params.lng,
    radiusKm: params.radius,
    types: params.types,
    emergencyOnly: params.emergency,
  });

  return (
    <>
      <p className="mb-4 text-sm text-ink-soft" aria-live="polite">
        {hospitals.length > 0 ? (
          <>
            <strong className="text-ink">{pluralise(hospitals.length, 'hospital')}</strong>
            {hasOrigin ? ` within ${params.radius ?? 10} km` : ''}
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

      {hospitals.length === 0 ? (
        <EmptyState
          icon={<SearchX className="size-6" aria-hidden />}
          title="No hospitals found"
          description={
            hasOrigin
              ? 'Try a wider radius, or clear the type filters.'
              : 'Share your location or search for a hospital or city by name.'
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {hospitals.map((h) => (
            <HospitalCard key={h.id} hospital={h} />
          ))}
        </div>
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
            <HospitalFilters />
          </Suspense>
        </div>

        <Suspense fallback={<LoadingBlock label="Finding hospitals…" />}>
          <Results searchParams={searchParams} />
        </Suspense>
      </Container>
    </div>
  );
}
