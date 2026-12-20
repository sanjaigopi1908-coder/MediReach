import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { CalendarDays, Clock, Video } from 'lucide-react';
import { PageHeader } from '@/components/layout/DashboardShell';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingBlock } from '@/components/ui/Spinner';
import { StatusBadge } from '@/components/ui/Badge';
import { LinkButton } from '@/components/ui/Button';
import { getDoctorAppointments } from '@/services/appointment.service';
import { requireRole } from '@/lib/auth/session';
import type { AppointmentDetail } from '@/types/domain';

export const metadata: Metadata = {
  title: 'Calendar',
  robots: { index: false },
};

/** 'YYYY-MM-DD' in local time. */
function dayKey(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

function dayLabel(key: string) {
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.round((date.getTime() - today.getTime()) / 86_400_000);

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Tomorrow';

  return date.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

async function Calendar() {
  const user = await requireRole('doctor');
  if (!user) return null;

  const appointments = await getDoctorAppointments(user.userId, { scope: 'upcoming' });

  if (appointments.length === 0) {
    return (
      <EmptyState
        icon={<CalendarDays className="size-6" aria-hidden />}
        title="Nothing scheduled"
        description="Confirmed and pending appointments appear here, grouped by day."
        action={
          <LinkButton href="/doctor/availability" variant="outline">
            Set your availability
          </LinkButton>
        }
      />
    );
  }

  // Group by day, preserving the chronological order the query returned.
  const byDay = new Map<string, AppointmentDetail[]>();
  for (const appointment of appointments) {
    const key = dayKey(appointment.scheduledStart);
    const list = byDay.get(key) ?? [];
    list.push(appointment);
    byDay.set(key, list);
  }

  return (
    <div className="space-y-5">
      {[...byDay.entries()].map(([key, dayAppointments]) => (
        <Card key={key}>
          <CardHeader
            action={
              <span className="text-sm text-ink-muted">
                {dayAppointments.length}{' '}
                {dayAppointments.length === 1 ? 'appointment' : 'appointments'}
              </span>
            }
          >
            <CardTitle>{dayLabel(key)}</CardTitle>
          </CardHeader>
          <CardBody className="p-0">
            <ul className="divide-y divide-hairline">
              {dayAppointments.map((appointment) => (
                <li key={appointment.id}>
                  <Link
                    href={`/doctor/appointments/${appointment.id}`}
                    className="flex flex-wrap items-center gap-3 px-5 py-3 transition-colors hover:bg-slate-50"
                  >
                    <span className="flex w-20 shrink-0 items-center gap-1.5 font-semibold text-ink">
                      <Clock className="size-4 text-ink-muted" aria-hidden />
                      {new Date(appointment.scheduledStart).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: false,
                      })}
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-ink">
                        {appointment.patientName}
                      </span>
                      {appointment.reasonForVisit && (
                        <span className="block truncate text-sm text-ink-soft">
                          {appointment.reasonForVisit}
                        </span>
                      )}
                    </span>

                    {appointment.consultationType === 'video' && (
                      <Video className="size-4 shrink-0 text-teal-600" aria-hidden />
                    )}
                    <StatusBadge status={appointment.status} />
                  </Link>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      ))}
    </div>
  );
}

export default function DoctorCalendarPage() {
  return (
    <>
      <PageHeader
        title="Calendar"
        description="Your upcoming appointments, grouped by day."
        action={
          <LinkButton href="/doctor/availability" variant="outline">
            Manage availability
          </LinkButton>
        }
      />
      <Suspense fallback={<LoadingBlock label="Loading your calendar…" />}>
        <Calendar />
      </Suspense>
    </>
  );
}
