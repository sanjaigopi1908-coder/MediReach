import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { LinkButton } from '@/components/ui/Button';
import { LoadingBlock } from '@/components/ui/Spinner';
import { VideoConsultationRoom } from '@/components/domain/VideoConsultationRoom';
import { getConsultationRoom } from '@/services/consultation.service';
import { getAppointment } from '@/services/appointment.service';
import { getSessionUser } from '@/lib/auth/session';

export const metadata: Metadata = {
  title: 'Video consultation',
  robots: { index: false },
};

type Params = Promise<{ appointmentId: string }>;

async function Room({ params }: { params: Params }) {
  const { appointmentId } = await params;

  const user = await getSessionUser();
  if (!user || user.role === 'admin') return null;

  const appointment = await getAppointment(appointmentId);
  if (!appointment) notFound();

  const isPatient = appointment.patientId === user.userId;
  const isDoctor = appointment.doctorId === user.userId;
  if (!isPatient && !isDoctor) notFound();

  // The RPC is the gate: it re-checks participation, that the appointment is
  // a confirmed video appointment, and that we are inside the join window. Its
  // refusal message is already written for the person reading it.
  const room = await getConsultationRoom(appointmentId);

  if (!room.ok) {
    return (
      <>
        <BackLink role={isDoctor ? 'doctor' : 'patient'} />
        <Alert tone="warning" title="This consultation room is not open">
          {room.error}
          <span className="mt-3 block">
            <LinkButton
              href={isDoctor ? '/doctor/appointments' : '/patient/appointments'}
              variant="outline"
              size="sm"
            >
              Back to appointments
            </LinkButton>
          </span>
        </Alert>
      </>
    );
  }

  return (
    <>
      <BackLink role={isDoctor ? 'doctor' : 'patient'} />
      <h1 className="mb-1 text-xl font-bold tracking-tight text-ink">
        Consultation with {isDoctor ? appointment.patientName : appointment.doctorName}
      </h1>
      <p className="mb-5 text-sm text-ink-soft">
        {new Date(appointment.scheduledStart).toLocaleString('en-IN', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        })}
      </p>

      <VideoConsultationRoom
        consultation={room.data}
        appointment={{
          id: appointment.id,
          counterpartName: isDoctor ? appointment.patientName : appointment.doctorName,
          scheduledStart: appointment.scheduledStart,
          scheduledEnd: appointment.scheduledEnd,
        }}
        role={isDoctor ? 'doctor' : 'patient'}
      />
    </>
  );
}

function BackLink({ role }: { role: 'patient' | 'doctor' }) {
  return (
    <Link
      href={role === 'doctor' ? '/doctor/appointments' : '/patient/appointments'}
      className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft hover:text-brand-700"
    >
      <ArrowLeft className="size-4" aria-hidden />
      Appointments
    </Link>
  );
}

export default function ConsultationPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<LoadingBlock label="Opening the consultation room…" />}>
      <Room params={params} />
    </Suspense>
  );
}
