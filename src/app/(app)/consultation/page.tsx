import type { Metadata } from 'next';
import { Suspense } from 'react';
import { VideoOff } from 'lucide-react';
import { PageHeader } from '@/components/layout/DashboardShell';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingBlock } from '@/components/ui/Spinner';
import { AppointmentCard } from '@/components/domain/AppointmentCard';
import { PatientAppointmentActions, DoctorAppointmentActions } from '@/components/domain/AppointmentActions';
import {
  getDoctorAppointments,
  getPatientAppointments,
} from '@/services/appointment.service';
import { getSessionUser } from '@/lib/auth/session';

export const metadata: Metadata = {
  title: 'Video consultations',
  robots: { index: false },
};

async function ConsultationList() {
  const user = await getSessionUser();
  if (!user || user.role === 'admin') return null;

  const isDoctor = user.role === 'doctor';

  const appointments = isDoctor
    ? await getDoctorAppointments(user.userId, { scope: 'upcoming' })
    : await getPatientAppointments(user.userId, { scope: 'upcoming' });

  const video = appointments.filter((a) => a.consultationType === 'video');

  if (video.length === 0) {
    return (
      <EmptyState
        icon={<VideoOff className="size-6" aria-hidden />}
        title="No video consultations scheduled"
        description="Video appointments appear here. The room opens 10 minutes before the start time."
      />
    );
  }

  return (
    <div className="space-y-4">
      {video.map((appointment) => (
        <AppointmentCard
          key={appointment.id}
          appointment={appointment}
          perspective={isDoctor ? 'doctor' : 'patient'}
          actions={
            isDoctor ? (
              <DoctorAppointmentActions appointment={appointment} />
            ) : (
              <PatientAppointmentActions appointment={appointment} />
            )
          }
        />
      ))}
    </div>
  );
}

export default function ConsultationsPage() {
  return (
    <>
      <PageHeader
        title="Video consultations"
        description="Your scheduled video appointments. Each room opens 10 minutes before the start time."
      />
      <Suspense fallback={<LoadingBlock label="Loading consultations…" />}>
        <ConsultationList />
      </Suspense>
    </>
  );
}
