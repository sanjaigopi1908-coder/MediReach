import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Phone } from 'lucide-react';
import { LoadingBlock } from '@/components/ui/Spinner';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card';
import { Alert } from '@/components/ui/Alert';
import { AppointmentCard } from '@/components/domain/AppointmentCard';
import { DoctorAppointmentActions } from '@/components/domain/AppointmentActions';
import { getAppointment } from '@/services/appointment.service';
import { requireRole } from '@/lib/auth/session';

export const metadata: Metadata = {
  title: 'Appointment details',
  robots: { index: false },
};

type Params = Promise<{ id: string }>;

async function Detail({ params }: { params: Params }) {
  const { id } = await params;

  const user = await requireRole('doctor');
  if (!user) return null;

  const appointment = await getAppointment(id);
  if (!appointment || appointment.doctorId !== user.userId) notFound();

  return (
    <>
      <Link
        href="/doctor/appointments"
        className="mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft hover:text-brand-700"
      >
        <ArrowLeft className="size-4" aria-hidden />
        All appointments
      </Link>

      <div className="space-y-5">
        <AppointmentCard
          appointment={appointment}
          perspective="doctor"
          actions={<DoctorAppointmentActions appointment={appointment} />}
        />

        {/*
          Contact details are released only once the doctor has accepted. A
          pending request should not hand out a patient's phone number to
          someone who may yet decline it.
        */}
        {['confirmed', 'completed'].includes(appointment.status) && appointment.patientPhone && (
          <Card>
            <CardHeader>
              <CardTitle>Patient contact</CardTitle>
            </CardHeader>
            <CardBody>
              <a
                href={`tel:${appointment.patientPhone}`}
                className="inline-flex items-center gap-2 font-semibold text-brand-700 hover:underline"
              >
                <Phone className="size-4" aria-hidden />
                {appointment.patientPhone}
              </a>
              <p className="mt-2 text-xs text-ink-muted">
                Shared with you for this consultation only. Keep it confidential.
              </p>
            </CardBody>
          </Card>
        )}

        {appointment.status === 'pending' && (
          <Alert tone="info" title="This slot is held">
            The time is reserved while the request is pending, so no one else can book it. Accept
            or decline so the patient knows where they stand.
          </Alert>
        )}
      </div>
    </>
  );
}

export default function DoctorAppointmentDetailPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<LoadingBlock label="Loading appointment…" />}>
      <Detail params={params} />
    </Suspense>
  );
}
