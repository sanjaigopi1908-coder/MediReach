import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { CalendarX2, Search } from 'lucide-react';
import { PageHeader } from '@/components/layout/DashboardShell';
import { LinkButton } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingBlock } from '@/components/ui/Spinner';
import { AppointmentCard } from '@/components/domain/AppointmentCard';
import { PatientAppointmentActions } from '@/components/domain/AppointmentActions';
import { getPatientAppointments } from '@/services/appointment.service';
import { requireRole } from '@/lib/auth/session';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'My appointments',
  robots: { index: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const TABS = [
  { scope: 'upcoming', label: 'Upcoming' },
  { scope: 'past', label: 'Past' },
  { scope: 'all', label: 'All' },
] as const;

async function AppointmentList({ searchParams }: { searchParams: SearchParams }) {
  const search = await searchParams;
  const raw = typeof search.scope === 'string' ? search.scope : 'upcoming';
  const scope = (TABS.find((t) => t.scope === raw)?.scope ?? 'upcoming') as
    | 'upcoming'
    | 'past'
    | 'all';

  const user = await requireRole('patient');
  if (!user) return null;

  const appointments = await getPatientAppointments(user.userId, { scope });

  return (
    <>
      <nav className="mb-5 flex gap-1 border-b border-hairline" aria-label="Appointment filter">
        {TABS.map((tab) => {
          const active = tab.scope === scope;
          return (
            <Link
              key={tab.scope}
              href={`/patient/appointments?scope=${tab.scope}`}
              aria-current={active ? 'page' : undefined}
              className={cn(
                '-mb-px border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors',
                active
                  ? 'border-brand-600 text-brand-700'
                  : 'border-transparent text-ink-soft hover:border-slate-300 hover:text-ink',
              )}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>

      {appointments.length === 0 ? (
        <EmptyState
          icon={<CalendarX2 className="size-6" aria-hidden />}
          title={scope === 'upcoming' ? 'No upcoming appointments' : 'Nothing here yet'}
          description={
            scope === 'upcoming'
              ? 'Book a consultation and it will show up here.'
              : 'Past appointments will be listed here once you have had one.'
          }
          action={
            <LinkButton href="/doctors">
              <Search className="size-4.5" aria-hidden />
              Find a doctor
            </LinkButton>
          }
        />
      ) : (
        <div className="space-y-4">
          {appointments.map((appointment) => (
            <AppointmentCard
              key={appointment.id}
              appointment={appointment}
              perspective="patient"
              actions={<PatientAppointmentActions appointment={appointment} />}
            />
          ))}
        </div>
      )}
    </>
  );
}

export default function PatientAppointmentsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <>
      <PageHeader
        title="My appointments"
        description="Everything you have booked, past and upcoming."
      />
      <Suspense fallback={<LoadingBlock label="Loading appointments…" />}>
        <AppointmentList searchParams={searchParams} />
      </Suspense>
    </>
  );
}
