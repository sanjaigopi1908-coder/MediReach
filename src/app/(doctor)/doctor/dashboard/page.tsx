import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { CalendarClock, CalendarDays, CheckCircle2, Inbox, Users } from 'lucide-react';
import { PageHeader } from '@/components/layout/DashboardShell';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card';
import { LinkButton } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingBlock } from '@/components/ui/Spinner';
import { AppointmentCard } from '@/components/domain/AppointmentCard';
import { DoctorAppointmentActions } from '@/components/domain/AppointmentActions';
import {
  getDoctorAppointments,
  getDoctorDashboardStats,
} from '@/services/appointment.service';
import { OnCallToggle } from '@/components/domain/OnCallToggle';
import { getMyUrgentAvailability } from '@/services/urgent.service';
import { requireRole } from '@/lib/auth/session';

export const metadata: Metadata = {
  title: 'Doctor dashboard',
  robots: { index: false },
};

function StatTile({
  label,
  value,
  icon,
  tone = 'brand',
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  tone?: 'brand' | 'teal' | 'amber';
}) {
  const toneClass = {
    brand: 'bg-brand-50 text-brand-600',
    teal: 'bg-teal-50 text-teal-600',
    amber: 'bg-amber-50 text-amber-600',
  }[tone];

  return (
    <Card>
      <CardBody className="flex items-center gap-4">
        <span
          className={`flex size-11 shrink-0 items-center justify-center rounded-lg ${toneClass}`}
        >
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
  const user = await requireRole('doctor');
  if (!user) return null;

  const [stats, pending, today, onCallUntil] = await Promise.all([
    getDoctorDashboardStats(user.userId),
    getDoctorAppointments(user.userId, { statuses: ['pending'], limit: 5 }),
    getDoctorAppointments(user.userId, { scope: 'upcoming', limit: 5 }),
    user.doctorVerified ? getMyUrgentAvailability(user.userId) : Promise.resolve(null),
  ]);

  return (
    <>
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Pending requests"
          value={stats.pendingRequests}
          icon={<Inbox className="size-5" aria-hidden />}
          tone="amber"
        />
        <StatTile
          label="Today's appointments"
          value={stats.todayAppointments}
          icon={<CalendarDays className="size-5" aria-hidden />}
        />
        <StatTile
          label="Consultations completed"
          value={stats.completedConsultations}
          icon={<CheckCircle2 className="size-5" aria-hidden />}
          tone="teal"
        />
        <StatTile
          label="Patients seen"
          value={stats.totalPatients}
          icon={<Users className="size-5" aria-hidden />}
        />
      </div>

      {/*
        Only offered to a verified doctor: set_urgent_availability refuses
        anyone else, so showing the control would be an invitation to an
        error message.
      */}
      {user.doctorVerified && (
        <div className="mb-6">
          <OnCallToggle availableUntil={onCallUntil} />
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader
            action={
              <Link
                href="/doctor/appointments"
                className="text-sm font-semibold text-brand-700 hover:underline"
              >
                View all
              </Link>
            }
          >
            <CardTitle>Awaiting your response</CardTitle>
          </CardHeader>
          <CardBody>
            {pending.length === 0 ? (
              <EmptyState
                icon={<Inbox className="size-6" aria-hidden />}
                title="No pending requests"
                description="New appointment requests will appear here."
              />
            ) : (
              <div className="space-y-4">
                {pending.map((appointment) => (
                  <AppointmentCard
                    key={appointment.id}
                    appointment={appointment}
                    perspective="doctor"
                    actions={<DoctorAppointmentActions appointment={appointment} />}
                  />
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Coming up</CardTitle>
          </CardHeader>
          <CardBody>
            {today.length === 0 ? (
              <EmptyState
                icon={<CalendarClock className="size-6" aria-hidden />}
                title="Nothing scheduled"
                description="Publish your consultation hours so patients can book."
                action={
                  <LinkButton href="/doctor/availability" variant="outline">
                    Set availability
                  </LinkButton>
                }
              />
            ) : (
              <div className="space-y-4">
                {today.map((appointment) => (
                  <AppointmentCard
                    key={appointment.id}
                    appointment={appointment}
                    perspective="doctor"
                    actions={<DoctorAppointmentActions appointment={appointment} />}
                  />
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}

export default function DoctorDashboardPage() {
  return (
    <>
      <PageHeader
        title="Your practice"
        description="Appointment requests, today's schedule and how your practice is doing."
        action={
          <LinkButton href="/doctor/availability" variant="outline">
            <CalendarClock className="size-4.5" aria-hidden />
            Manage availability
          </LinkButton>
        }
      />
      <Suspense fallback={<LoadingBlock label="Loading your practice…" />}>
        <DashboardContent />
      </Suspense>
    </>
  );
}
