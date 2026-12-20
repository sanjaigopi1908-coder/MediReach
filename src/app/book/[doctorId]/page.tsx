import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { CalendarDays } from 'lucide-react';
import { Container } from '@/components/ui/Container';
import { Alert } from '@/components/ui/Alert';
import { LoadingBlock } from '@/components/ui/Spinner';
import { LinkButton } from '@/components/ui/Button';
import { BookingWizard } from '@/components/domain/BookingWizard';
import { getDoctorProfile } from '@/services/doctor.service';
import { getWorkingDates } from '@/services/availability.service';
import { getSessionUser } from '@/lib/auth/session';
import { MAX_BOOKING_DAYS_AHEAD } from '@/config/constants';
import type { ConsultationType } from '@/config/constants';

export const metadata: Metadata = {
  title: 'Book an appointment',
  robots: { index: false },
};

type Params = Promise<{ doctorId: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function Booking({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const [{ doctorId }, search] = await Promise.all([params, searchParams]);

  const user = await getSessionUser();

  // Not signed in: send them to login and bring them straight back here.
  if (!user) {
    redirect(`/login?next=${encodeURIComponent(`/book/${doctorId}`)}`);
  }

  if (user.role !== 'patient') {
    return (
      <Alert tone="warning" title="Only patients can book appointments">
        You are signed in as a {user.role}. Sign out and use a patient account to book.
      </Alert>
    );
  }

  const doctor = await getDoctorProfile(doctorId);
  if (!doctor) notFound();

  if (!doctor.is_accepting_patients) {
    return (
      <Alert tone="warning" title="Not accepting new appointments">
        {doctor.full_name} has paused new bookings.{' '}
        <Link href="/doctors" className="font-semibold underline">
          Find another doctor
        </Link>
        .
      </Alert>
    );
  }

  const requestedType: ConsultationType =
    search.type === 'video' && doctor.offers_video ? 'video' : 'in_person';

  const workingDates = await getWorkingDates(
    doctorId,
    new Date(),
    MAX_BOOKING_DAYS_AHEAD,
    requestedType,
  );

  if (workingDates.length === 0) {
    return (
      <Alert tone="info" title="No consultation hours published">
        {doctor.full_name} has not published any availability for the next{' '}
        {MAX_BOOKING_DAYS_AHEAD} days, so there is nothing to book yet.
        <span className="mt-3 block">
          <LinkButton href={`/doctors/${doctorId}`} variant="outline" size="sm">
            Back to profile
          </LinkButton>
        </span>
      </Alert>
    );
  }

  return (
    <BookingWizard
      doctor={{
        doctorId: doctor.doctor_id,
        fullName: doctor.full_name,
        specialtyName: doctor.specialty_name,
        clinicName: doctor.clinic_name,
        city: doctor.city,
        consultationFee: Number(doctor.consultation_fee),
        videoConsultationFee:
          doctor.video_consultation_fee === null ? null : Number(doctor.video_consultation_fee),
        offersVideo: doctor.offers_video,
      }}
      workingDates={workingDates}
      initialType={requestedType}
    />
  );
}

export default function BookingPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  return (
    <div className="min-h-dvh bg-canvas py-8 sm:py-10">
      <Container>
        <header className="mb-6">
          <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-ink">
            <CalendarDays className="size-6 text-brand-600" aria-hidden />
            Book an appointment
          </h1>
        </header>

        <Suspense fallback={<LoadingBlock label="Loading availability…" />}>
          <Booking params={params} searchParams={searchParams} />
        </Suspense>
      </Container>
    </div>
  );
}
