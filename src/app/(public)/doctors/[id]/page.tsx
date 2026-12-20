import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  BadgeCheck,
  Briefcase,
  Building2,
  CalendarDays,
  Languages,
  MapPin,
  MessageSquare,
  Video,
} from 'lucide-react';
import { Container } from '@/components/ui/Container';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Rating } from '@/components/ui/Rating';
import { Button, LinkButton } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingBlock } from '@/components/ui/Spinner';
import { getDoctorProfile, getDoctorReviews } from '@/services/doctor.service';
import { formatFee, pluralise } from '@/lib/utils';

type Params = Promise<{ id: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params;
  const doctor = await getDoctorProfile(id);

  if (!doctor) return { title: 'Doctor not found' };

  return {
    title: `${doctor.full_name} — ${doctor.specialty_name ?? 'Doctor'}`,
    description:
      doctor.bio?.slice(0, 160) ??
      `Book an appointment with ${doctor.full_name}, ${doctor.qualifications}.`,
  };
}

async function Reviews({ doctorId }: { doctorId: string }) {
  const reviews = await getDoctorReviews(doctorId);

  if (reviews.length === 0) {
    return (
      <EmptyState
        title="No reviews yet"
        description="Reviews can only be written by patients who actually attended an appointment, so a new doctor starts with none."
      />
    );
  }

  return (
    <ul className="divide-y divide-hairline">
      {reviews.map((review) => (
        <li key={review.id} className="px-5 py-4">
          <div className="flex items-center justify-between gap-3">
            <Rating value={review.rating} count={1} showCount={false} />
            <time className="text-xs text-ink-muted" dateTime={review.createdAt}>
              {new Date(review.createdAt).toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })}
            </time>
          </div>
          {review.comment && (
            <p className="mt-2 text-sm leading-relaxed text-ink-soft">{review.comment}</p>
          )}
          {/* Reviewer identity is not shown: it is health information by implication. */}
          <p className="mt-1.5 text-xs text-ink-muted">Verified patient</p>
        </li>
      ))}
    </ul>
  );
}

async function DoctorProfile({ params }: { params: Params }) {
  const { id } = await params;
  const doctor = await getDoctorProfile(id);

  if (!doctor) notFound();

  const hasLocation = doctor.latitude !== null && doctor.longitude !== null;

  return (
    <>
      <nav className="mb-5 text-sm text-ink-soft" aria-label="Breadcrumb">
          <Link href="/doctors" className="hover:text-brand-700">
            Find a doctor
          </Link>
          <span className="mx-2 text-ink-muted" aria-hidden>
            /
          </span>
          <span className="text-ink">{doctor.full_name}</span>
        </nav>

        <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
          <div className="space-y-5">
            {/* Identity */}
            <Card>
              <CardBody className="sm:flex sm:gap-6">
                <Avatar
                  src={doctor.avatar_url}
                  name={doctor.full_name}
                  size="xl"
                  className="mb-4 sm:mb-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-2xl font-bold tracking-tight text-ink">
                      {doctor.full_name}
                    </h1>
                    {doctor.is_verified && (
                      <Badge tone="teal" icon={<BadgeCheck className="size-3.5" aria-hidden />}>
                        Verified
                      </Badge>
                    )}
                  </div>

                  <p className="mt-1 font-semibold text-brand-700">
                    {doctor.specialty_name ?? 'General practice'}
                  </p>
                  <p className="mt-1 text-ink-soft">{doctor.qualifications}</p>

                  <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink-soft">
                    <Rating value={doctor.rating_average} count={doctor.rating_count} />
                    <span className="flex items-center gap-1.5">
                      <Briefcase className="size-4 text-ink-muted" aria-hidden />
                      {pluralise(doctor.experience_years, 'year')} experience
                    </span>
                    {doctor.languages.length > 0 && (
                      <span className="flex items-center gap-1.5">
                        <Languages className="size-4 text-ink-muted" aria-hidden />
                        {doctor.languages.join(', ')}
                      </span>
                    )}
                  </div>

                  <p className="mt-3 text-xs text-ink-muted">
                    Medical registration checked by a MediReach administrator. The registration
                    number itself is not published.
                  </p>
                </div>
              </CardBody>
            </Card>

            {doctor.bio && (
              <Card>
                <CardHeader>
                  <CardTitle>About</CardTitle>
                </CardHeader>
                <CardBody>
                  <p className="leading-relaxed whitespace-pre-line text-ink-soft">{doctor.bio}</p>
                </CardBody>
              </Card>
            )}

            {/* Practice */}
            <Card>
              <CardHeader>
                <CardTitle>Where to find them</CardTitle>
              </CardHeader>
              <CardBody className="space-y-3 text-sm">
                {doctor.clinic_name && (
                  <p className="flex items-start gap-2.5 text-ink">
                    <Building2 className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />
                    <span className="font-semibold">{doctor.clinic_name}</span>
                  </p>
                )}
                <p className="flex items-start gap-2.5 text-ink-soft">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />
                  <span>
                    {doctor.clinic_address ? `${doctor.clinic_address}, ` : ''}
                    {[doctor.city, doctor.state].filter(Boolean).join(', ') ||
                      'Location not published'}
                  </span>
                </p>
                {!hasLocation && (
                  <p className="text-xs text-ink-muted">
                    This doctor has not set a precise map location, so they do not appear in
                    distance-based searches.
                  </p>
                )}
              </CardBody>
            </Card>

            {/* Reviews */}
            <Card>
              <CardHeader>
                <CardTitle>Patient reviews</CardTitle>
              </CardHeader>
              <Suspense fallback={<LoadingBlock label="Loading reviews…" />}>
                <Reviews doctorId={id} />
              </Suspense>
            </Card>
          </div>

          {/* Booking rail */}
          <aside className="lg:sticky lg:top-20 lg:self-start">
            <Card>
              <CardBody className="space-y-4">
                <div>
                  <p className="text-sm text-ink-soft">In-person consultation</p>
                  <p className="text-2xl font-bold text-ink">
                    {formatFee(doctor.consultation_fee)}
                  </p>
                </div>

                {doctor.offers_video && (
                  <div className="border-t border-hairline pt-4">
                    <p className="flex items-center gap-1.5 text-sm text-ink-soft">
                      <Video className="size-4 text-teal-600" aria-hidden />
                      Video consultation
                    </p>
                    <p className="text-2xl font-bold text-ink">
                      {formatFee(doctor.video_consultation_fee ?? doctor.consultation_fee)}
                    </p>
                  </div>
                )}

                <div className="space-y-2 border-t border-hairline pt-4">
                  {doctor.is_accepting_patients ? (
                    <>
                      <LinkButton href={`/book/${doctor.doctor_id}`} fullWidth size="lg">
                        <CalendarDays className="size-4.5" aria-hidden />
                        Book appointment
                      </LinkButton>
                      {doctor.offers_video && (
                        <LinkButton
                          href={`/book/${doctor.doctor_id}?type=video`}
                          variant="outline"
                          fullWidth
                        >
                          <Video className="size-4.5" aria-hidden />
                          Book video consultation
                        </LinkButton>
                      )}
                    </>
                  ) : (
                    <>
                      <Button fullWidth disabled>
                        Not accepting new patients
                      </Button>
                      <p className="text-center text-xs text-ink-muted">
                        This doctor has paused new bookings.
                      </p>
                    </>
                  )}
                </div>

                <p className="flex items-start gap-2 border-t border-hairline pt-4 text-xs text-ink-muted">
                  <MessageSquare className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  Messaging becomes available once you have an appointment with this doctor.
                </p>
              </CardBody>
            </Card>

            <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-xs leading-relaxed text-ink-soft ring-1 ring-red-200 ring-inset">
              <strong className="text-emergency">In an emergency, call 112.</strong> Do not wait
              for an appointment or an online consultation.
            </p>
          </aside>
      </div>
    </>
  );
}

/** Static shell: the profile itself streams in. */
export default function DoctorProfilePage({ params }: { params: Params }) {
  return (
    <div className="py-8 sm:py-10">
      <Container>
        <Suspense fallback={<LoadingBlock label="Loading doctor profile…" />}>
          <DoctorProfile params={params} />
        </Suspense>
      </Container>
    </div>
  );
}
