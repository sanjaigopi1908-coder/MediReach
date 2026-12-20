import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { CalendarCheck, CalendarDays, CheckCircle2, Search, Stethoscope } from 'lucide-react';
import { PageHeader } from '@/components/layout/DashboardShell';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card';
import { LinkButton } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingBlock } from '@/components/ui/Spinner';
import { AppointmentCard } from '@/components/domain/AppointmentCard';
import { PatientAppointmentActions } from '@/components/domain/AppointmentActions';
import {
  getPatientAppointments,
  getPatientDashboardStats,
} from '@/services/appointment.service';
import { requireRole } from '@/lib/auth/session';
import { EMERGENCY_NUMBER } from '@/config/constants';

export const metadata: Metadata = {
  title: 'Patient dashboard',
  robots: { index: false },
};

function StatTile({
  label,
  value,
  icon,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
}) {
  return (
    <Card>
      <CardBody className="flex items-center gap-4">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
          {icon}
        </span>
        <span>
          <span className="block text-2xl font-bold text-ink">{value}</span>
          <span className="block text-sm text-ink-soft">{label}</span>
        </span>
      </CardBody>
    </Card>
  );
}

async function DashboardContent() {
  const user = await requireRole('patient');
  if (!user) return null;

  const [stats, upcoming] = await Promise.all([
    getPatientDashboardStats(user.userId),
    getPatientAppointments(user.userId, { scope: 'upcoming', limit: 3 }),
  ]);

  return (
    <>
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatTile
          label="Upcoming appointments"
          value={stats.upcomingAppointments}
          icon={<CalendarDays className="size-5" aria-hidden />}
        />
        <StatTile
          label="Completed consultations"
          value={stats.completedAppointments}
          icon={<CheckCircle2 className="size-5" aria-hidden />}
        />
        <StatTile
          label="Total appointments"
          value={stats.totalAppointments}
          icon={<Stethoscope className="size-5" aria-hidden />}
        />
      </div>

      <Card className="mb-6">
        <CardHeader
          action={
            <Link
              href="/patient/appointments"
              className="text-sm font-semibold text-brand-700 hover:underline"
            >
              View all
            </Link>
          }
        >
          <CardTitle>Next appointments</CardTitle>
        </CardHeader>
        <CardBody>
          {upcoming.length === 0 ? (
            <EmptyState
              icon={<CalendarCheck className="size-6" aria-hidden />}
              title="Nothing booked"
              description="When you book an appointment it will appear here."
              action={
                <LinkButton href="/doctors">
                  <Search className="size-4.5" aria-hidden />
                  Find a doctor
                </LinkButton>
              }
            />
          ) : (
            <div className="space-y-4">
              {upcoming.map((appointment) => (
                <AppointmentCard
                  key={appointment.id}
                  appointment={appointment}
                  perspective="patient"
                  actions={<PatientAppointmentActions appointment={appointment} />}
                />
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      <div className="rounded-xl border border-red-200 bg-red-50 p-5">
        <h2 className="font-bold text-emergency">In an emergency</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">
          Booking an appointment or waiting for a video consultation is not emergency care. If
          someone is seriously unwell, call {EMERGENCY_NUMBER} immediately.
        </p>
        <a
          href={`tel:${EMERGENCY_NUMBER}`}
          className="mt-3 inline-flex h-10 items-center rounded-lg bg-emergency px-5 text-sm font-bold text-white hover:bg-red-700"
        >
          Call {EMERGENCY_NUMBER}
        </a>
      </div>
    </>
  );
}

export default function PatientDashboardPage() {
  return (
    <>
      <PageHeader
        title="Your dashboard"
        description="Your appointments, consultations and health records in one place."
        action={
          <LinkButton href="/doctors">
            <Search className="size-4.5" aria-hidden />
            Find a doctor
          </LinkButton>
        }
      />
      <Suspense fallback={<LoadingBlock label="Loading your dashboard…" />}>
        <DashboardContent />
      </Suspense>
    </>
  );
}
