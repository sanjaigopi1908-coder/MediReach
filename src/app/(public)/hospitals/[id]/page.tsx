import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  AlertTriangle,
  BedDouble,
  Clock,
  ExternalLink,
  Globe,
  MapPin,
  Phone,
  Stethoscope,
} from 'lucide-react';
import { Container } from '@/components/ui/Container';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Rating } from '@/components/ui/Rating';
import { Alert } from '@/components/ui/Alert';
import { LoadingBlock } from '@/components/ui/Spinner';
import { HospitalRouteMap } from '@/components/domain/HospitalRouteMap';
import { getHospital } from '@/services/hospital.service';
import { formatHospitalAddress } from '@/lib/utils';
import { HOSPITAL_TYPE_LABEL } from '@/config/constants';
import type { Hospital } from '@/types/domain';

type Params = Promise<{ id: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params;
  const hospital = await getHospital(id);

  if (!hospital) return { title: 'Hospital not found' };

  return {
    title: `${hospital.name} — ${hospital.city}`,
    description: `Address, contact details, facilities and directions for ${hospital.name} in ${hospital.city}, ${hospital.state}.`,
  };
}

/** A labelled fact, or an honest blank. Never an invented value. */
function Fact({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 border-t border-hairline py-3 first:border-t-0 first:pt-0">
      <span className="mt-0.5 shrink-0 text-ink-muted" aria-hidden>
        {icon}
      </span>
      <div className="min-w-0">
        <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</dt>
        <dd className="mt-0.5 text-sm text-ink">{children}</dd>
      </div>
    </div>
  );
}

/**
 * Bed capacity, shown only with the evidence for it.
 *
 * The number and its source are stored together and rendered together (see
 * migration 0021). A hospital with no sourced figure says so plainly: "not
 * recorded" is information, an unattributed number is a liability.
 */
function BedCapacity({ hospital }: { hospital: Hospital }) {
  const beds = hospital.bedsTotal ?? null;

  if (beds === null) {
    return (
      <Fact icon={<BedDouble className="size-4" />} label="Bed capacity">
        <span className="text-ink-soft">Not recorded.</span>
        <p className="mt-1 text-xs text-ink-muted">
          MediReach publishes a bed count only when it can cite where the figure came from and
          when it was checked. No such source is on file for this hospital.
        </p>
      </Fact>
    );
  }

  const checked = hospital.bedsCheckedAt
    ? new Date(hospital.bedsCheckedAt).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : null;

  return (
    <Fact icon={<BedDouble className="size-4" />} label="Bed capacity">
      <strong className="text-base">{beds.toLocaleString('en-IN')} beds</strong>
      {hospital.bedsQuote && (
        <p className="mt-1 border-l-2 border-hairline pl-2.5 text-xs italic text-ink-soft">
          “{hospital.bedsQuote}”
        </p>
      )}
      <p className="mt-1 text-xs text-ink-muted">
        {hospital.bedsSourceUrl ? (
          <>
            Source:{' '}
            <a
              href={hospital.bedsSourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-brand-700 underline"
            >
              the hospital&rsquo;s own website
            </a>
          </>
        ) : (
          <>Source: {hospital.bedsSource}</>
        )}
        {checked ? ` · checked ${checked}` : null}
      </p>
    </Fact>
  );
}

/**
 * The emergency department, under this codebase's standing rule: a badge only
 * for a CONFIRMED department, a hedged line for an unconfirmed claim, and
 * nothing at all when none is claimed.
 */
function EmergencyStatus({ hospital }: { hospital: Hospital }) {
  if (hospital.emergencyVerified) {
    return (
      <Alert tone="success" title="Emergency department confirmed">
        We checked this against {hospital.emergencyVerifiedSource ?? 'a citable source'}. In a
        life-threatening emergency call <strong>112</strong> rather than travelling unannounced.
      </Alert>
    );
  }

  if (hospital.hasEmergency) {
    return (
      <Alert tone="warning" title="Lists an emergency department — unconfirmed">
        This hospital is recorded as having an emergency department, but we have not confirmed
        it against a source we can cite. Phone ahead before relying on it, or call{' '}
        <strong>112</strong>.
      </Alert>
    );
  }

  return (
    <Alert tone="info" title="No emergency department on record">
      Nothing on file says this hospital runs an emergency department. For a life-threatening
      emergency call <strong>112</strong>, or see the{' '}
      <Link href="/emergency" className="font-semibold underline">
        emergency page
      </Link>
      .
    </Alert>
  );
}

async function HospitalDetail({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const { id } = await params;
  const hospital = await getHospital(id);

  if (!hospital) notFound();

  // The locator passes the patient's position through, so arriving from a
  // "near me" search draws the route without asking for permission twice.
  const raw = await searchParams;
  const lat = Number(Array.isArray(raw.lat) ? raw.lat[0] : raw.lat);
  const lng = Number(Array.isArray(raw.lng) ? raw.lng[0] : raw.lng);
  const origin =
    Number.isFinite(lat) && Number.isFinite(lng) ? { latitude: lat, longitude: lng } : undefined;

  let websiteHost: string | null = null;
  if (hospital.website) {
    try {
      websiteHost = new URL(hospital.website).host.replace(/^www\./, '');
    } catch {
      websiteHost = null;
    }
  }

  return (
    <>
      <nav className="mb-4 text-sm text-ink-muted" aria-label="Breadcrumb">
        <Link href="/hospitals" className="font-medium text-brand-700 hover:underline">
          Hospitals
        </Link>
        <span className="mx-2" aria-hidden>
          /
        </span>
        <span>{hospital.name}</span>
      </nav>

      <header className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          {hospital.name}
        </h1>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <Badge tone="brand">{HOSPITAL_TYPE_LABEL[hospital.type]}</Badge>
          {hospital.emergencyVerified && (
            <Badge tone="danger" icon={<AlertTriangle className="size-3" aria-hidden />}>
              Emergency services
            </Badge>
          )}
          {hospital.isDemoRecord && <Badge tone="warning">Demo record</Badge>}
          {hospital.ratingAverage !== null && (
            <Rating value={hospital.ratingAverage} count={0} showCount={false} />
          )}
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-6">
          <EmergencyStatus hospital={hospital} />

          <Card>
            <CardHeader>
              <CardTitle>Getting there</CardTitle>
            </CardHeader>
            <CardBody>
              <HospitalRouteMap
                hospital={{
                  name: hospital.name,
                  latitude: hospital.latitude,
                  longitude: hospital.longitude,
                }}
                origin={origin}
              />
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Facilities</CardTitle>
            </CardHeader>
            <CardBody>
              {hospital.facilities.length > 0 ? (
                <ul className="flex flex-wrap gap-2">
                  {hospital.facilities.map((f) => (
                    <li
                      key={f}
                      className="rounded-lg bg-brand-50 px-3 py-1.5 text-sm font-medium text-brand-800"
                    >
                      {f}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-soft">
                  No facility list on record. These hospitals were imported from OpenStreetMap,
                  which carries a department or speciality tag for only a small minority of
                  them — so an empty list here means nothing was recorded, not that the hospital
                  lacks facilities.
                </p>
              )}
            </CardBody>
          </Card>
        </div>

        <aside className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardBody>
              <dl>
                <Fact icon={<MapPin className="size-4" />} label="Address">
                  <address className="not-italic">{formatHospitalAddress(hospital)}</address>
                </Fact>

                <BedCapacity hospital={hospital} />

                <Fact icon={<Phone className="size-4" />} label="Phone">
                  {hospital.phone ? (
                    <a
                      href={`tel:${hospital.phone}`}
                      className="font-semibold text-brand-700 hover:underline"
                    >
                      {hospital.phone}
                    </a>
                  ) : (
                    <span className="text-ink-soft">No number on record.</span>
                  )}
                </Fact>

                <Fact icon={<Clock className="size-4" />} label="Opening hours">
                  {hospital.operatingHours ?? (
                    <span className="text-ink-soft">Not recorded.</span>
                  )}
                </Fact>

                <Fact icon={<Globe className="size-4" />} label="Website">
                  {hospital.website && websiteHost ? (
                    <a
                      href={hospital.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="break-all font-medium text-brand-700 hover:underline"
                    >
                      {websiteHost}
                    </a>
                  ) : (
                    <span className="text-ink-soft">No website on record.</span>
                  )}
                </Fact>
              </dl>
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Book an appointment</CardTitle>
            </CardHeader>
            <CardBody className="space-y-3">
              {hospital.website ? (
                <>
                  <a
                    href={hospital.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
                  >
                    Book on the hospital&rsquo;s website
                    <ExternalLink className="size-4" aria-hidden />
                  </a>
                  <p className="text-xs text-ink-muted">
                    Opens {websiteHost ?? 'their site'} in a new tab. Booking is handled by the
                    hospital, not by MediReach — we cannot confirm they take appointments
                    online, or what the site will ask you for.
                  </p>
                </>
              ) : (
                <p className="text-sm text-ink-soft">
                  This hospital has no website on record, so there is nothing for us to send you
                  to.{' '}
                  {hospital.phone
                    ? 'Phoning them is the reliable route.'
                    : 'We hold no phone number for them either.'}
                </p>
              )}

              <div className="border-t border-hairline pt-3">
                <Link
                  href="/doctors"
                  className="inline-flex items-center gap-2 text-sm font-semibold text-brand-700 hover:underline"
                >
                  <Stethoscope className="size-4" aria-hidden />
                  Or book a verified doctor through MediReach
                </Link>
                <p className="mt-1 text-xs text-ink-muted">
                  Appointments booked here are confirmed in the app, with a consultation room
                  and messaging. The hospital&rsquo;s own site is outside that.
                </p>
              </div>
            </CardBody>
          </Card>
        </aside>
      </div>

      <p className="mt-8 text-xs text-ink-muted">
        Hospital records imported from OpenStreetMap, © OpenStreetMap contributors, ODbL.
        Spotted something wrong?{' '}
        <Link href="/contact" className="font-medium underline">
          Tell us
        </Link>
        .
      </p>
    </>
  );
}

export default function HospitalDetailPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  return (
    <div className="py-8 sm:py-10">
      <Container size="wide">
        <Suspense fallback={<LoadingBlock label="Loading hospital…" />}>
          <HospitalDetail params={params} searchParams={searchParams} />
        </Suspense>
      </Container>
    </div>
  );
}
