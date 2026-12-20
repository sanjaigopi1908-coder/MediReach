import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { Inbox } from 'lucide-react';
import { PageHeader } from '@/components/layout/DashboardShell';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingBlock } from '@/components/ui/Spinner';
import { AppointmentCard } from '@/components/domain/AppointmentCard';
import { DoctorAppointmentActions } from '@/components/domain/AppointmentActions';
import { getDoctorAppointments } from '@/services/appointment.service';
import { requireRole } from '@/lib/auth/session';
import { cn } from '@/lib/utils';
import type { AppointmentStatus } from '@/config/constants';

export const metadata: Metadata = {
  title: 'Appointment requests',
  robots: { index: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const TABS = [
  { key: 'pending', label: 'Requests', statuses: ['pending'] as AppointmentStatus[] },
  { key: 'confirmed', label: 'Confirmed', statuses: ['confirmed'] as AppointmentStatus[] },
  {
    key: 'past',
    label: 'Past',
    statuses: ['completed', 'cancelled', 'rejected', 'no_show'] as AppointmentStatus[],
  },
  { key: 'all', label: 'All', statuses: undefined },
] as const;

async function RequestList({ searchParams }: { searchParams: SearchParams }) {
  const search = await searchParams;
  const rawKey = typeof search.status === 'string' ? search.status : 'pending';
  const tab = TABS.find((t) => t.key === rawKey) ?? TABS[0];

  const user = await requireRole('doctor');
  if (!user) return null;

  const appointments = await getDoctorAppointments(user.userId, {
    statuses: tab.statuses ? [...tab.statuses] : undefined,
    scope: 'all',
  });

  return (
    <>
      <nav className="mb-5 flex gap-1 border-b border-hairline" aria-label="Status filter">
        {TABS.map((t) => {
          const active = t.key === tab.key;
          return (
            <Link
              key={t.key}
              href={`/doctor/appointments?status=${t.key}`}
              aria-current={active ? 'page' : undefined}
              className={cn(
                '-mb-px border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors',
                active
                  ? 'border-brand-600 text-brand-700'
                  : 'border-transparent text-ink-soft hover:border-slate-300 hover:text-ink',
              )}
            >
              {t.label}
            </Link>
          );
        })}
      </nav>

      {appointments.length === 0 ? (
        <EmptyState
          icon={<Inbox className="size-6" aria-hidden />}
          title="Nothing in this list"
          description={
            tab.key === 'pending'
              ? 'New appointment requests from patients will appear here.'
              : 'There is nothing with this status yet.'
          }
        />
      ) : (
        <div className="space-y-4">
          {appointments.map((appointment) => (
            <AppointmentCard
              key={appointment.id}
              appointment={appointment}
              perspective="doctor"
              actions={<DoctorAppointmentActions appointment={appointment} />}
            />
          ))}
        </div>
      )}
    </>
  );
}

export default function DoctorAppointmentsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <>
      <PageHeader
        title="Appointments"
        description="Accept or decline requests, and keep track of your confirmed consultations."
      />
      <Suspense fallback={<LoadingBlock label="Loading appointments…" />}>
        <RequestList searchParams={searchParams} />
      </Suspense>
    </>
  );
}
