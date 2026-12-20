import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { LoadingBlock } from '@/components/ui/Spinner';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card';
import { AppointmentCard } from '@/components/domain/AppointmentCard';
import { PatientAppointmentActions } from '@/components/domain/AppointmentActions';
import { getAppointment } from '@/services/appointment.service';
import { requireRole } from '@/lib/auth/session';
import { EMERGENCY_NUMBER } from '@/config/constants';

export const metadata: Metadata = {
  title: 'Appointment details',
  robots: { index: false },
};

type Params = Promise<{ id: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function Detail({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const [{ id }, search] = await Promise.all([params, searchParams]);

  const user = await requireRole('patient');
  if (!user) return null;

  const appointment = await getAppointment(id);

  // RLS already restricts the read to participants; a non-participant simply
  // gets no row, which arrives here as null and renders as "not found".
  if (!appointment || appointment.patientId !== user.userId) notFound();

  return (
    <>
      <Link
        href="/patient/appointments"
        className="mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft hover:text-brand-700"
      >
        <ArrowLeft className="size-4" aria-hidden />
        All appointments
      </Link>

      {search.booked === '1' && (
        <Alert tone="success" title="Appointment requested" className="mb-5">
          Your request has been sent to {appointment.doctorName}. You will be notified as soon as
          they accept or decline it.
        </Alert>
      )}

      <div className="space-y-5">
        <AppointmentCard
          appointment={appointment}
          perspective="patient"
          actions={<PatientAppointmentActions appointment={appointment} />}
        />

        {appointment.status === 'pending' && (
          <Alert tone="info" title="Waiting for the doctor">
            This appointment is not confirmed yet. The slot is held for you in the meantime, and
            you can cancel at any time.
          </Alert>
        )}

        {appointment.status === 'confirmed' &&
          appointment.consultationType === 'in_person' &&
          appointment.doctorClinic && (
            <Card>
              <CardHeader>
                <CardTitle>Where to go</CardTitle>
              </CardHeader>
              <CardBody className="text-sm text-ink-soft">
                <p className="font-semibold text-ink">{appointment.doctorClinic}</p>
                <p className="mt-2">
                  Arrive about 10 minutes early. Bring any previous prescriptions, reports or
                  scans relevant to your visit.
                </p>
              </CardBody>
            </Card>
          )}

        {appointment.status === 'confirmed' && appointment.consultationType === 'video' && (
          <Card>
            <CardHeader>
              <CardTitle>Before your video consultation</CardTitle>
            </CardHeader>
            <CardBody>
              <ul className="space-y-2 text-sm text-ink-soft">
                {[
                  'The room opens 10 minutes before your slot — the Join button appears then.',
                  'Use a quiet, well-lit, private space. Your browser will ask for camera and microphone permission.',
                  'Have your previous reports and current medicines to hand.',
                  'A video consultation cannot replace a physical examination. Your doctor may ask you to come in person.',
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-teal-600" aria-hidden />
                    {item}
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>
        )}

        <p className="rounded-lg bg-red-50 px-4 py-3 text-sm leading-relaxed text-ink-soft ring-1 ring-red-200 ring-inset">
          <strong className="text-emergency">
            If this becomes an emergency, call {EMERGENCY_NUMBER}.
          </strong>{' '}
          Do not wait for your appointment.
        </p>
      </div>
    </>
  );
}

export default function AppointmentDetailPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  return (
    <Suspense fallback={<LoadingBlock label="Loading appointment…" />}>
      <Detail params={params} searchParams={searchParams} />
    </Suspense>
  );
}
