import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CalendarRange } from 'lucide-react';
import { PageHeader } from '@/components/layout/DashboardShell';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingBlock } from '@/components/ui/Spinner';
import { StatusBadge } from '@/components/ui/Badge';
import { getAppointmentsForAdmin } from '@/services/admin.service';
import { formatFee } from '@/lib/utils';
import type { AppointmentStatus } from '@/config/constants';

export const metadata: Metadata = {
  title: 'Appointment monitoring',
  robots: { index: false },
};

async function AppointmentTable() {
  const appointments = await getAppointmentsForAdmin(100);

  if (appointments.length === 0) {
    return (
      <EmptyState
        icon={<CalendarRange className="size-6" aria-hidden />}
        title="No appointments yet"
        description="Bookings across the whole platform will be listed here."
      />
    );
  }

  return (
    <>
      <p className="mb-3 text-sm text-ink-soft">
        The 100 most recent appointments, newest first.
      </p>

      <div className="overflow-x-auto rounded-xl border border-hairline bg-white">
        <table className="w-full text-sm">
          <caption className="sr-only">Recent appointments across the platform</caption>
          <thead>
            <tr className="border-b border-hairline text-left">
              <th scope="col" className="px-4 py-3 font-semibold text-ink">When</th>
              <th scope="col" className="px-4 py-3 font-semibold text-ink">Patient</th>
              <th scope="col" className="px-4 py-3 font-semibold text-ink">Doctor</th>
              <th scope="col" className="px-4 py-3 font-semibold text-ink">Type</th>
              <th scope="col" className="px-4 py-3 font-semibold text-ink">Fee</th>
              <th scope="col" className="px-4 py-3 font-semibold text-ink">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {appointments.map((appointment) => (
              <tr key={appointment.id}>
                <td className="px-4 py-3 whitespace-nowrap text-ink-soft">
                  {new Date(appointment.scheduledStart).toLocaleString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: false,
                  })}
                </td>
                <td className="px-4 py-3 text-ink">{appointment.patientName}</td>
                <td className="px-4 py-3 text-ink">{appointment.doctorName}</td>
                <td className="px-4 py-3 text-ink-soft">
                  {appointment.consultationType === 'video' ? 'Video' : 'In person'}
                </td>
                <td className="px-4 py-3 text-ink-soft">{formatFee(appointment.feeAmount)}</td>
                <td className="px-4 py-3">
                  <StatusBadge status={appointment.status as AppointmentStatus} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-xs leading-relaxed text-ink-muted">
        Administrators can see that an appointment exists and its status. The reason for a visit
        and any clinical notes are not shown here — they are between the patient and their doctor.
      </p>
    </>
  );
}

export default function AdminAppointmentsPage() {
  return (
    <>
      <PageHeader
        title="Appointment monitoring"
        description="Platform-wide booking activity, for operational oversight."
      />
      <Suspense fallback={<LoadingBlock label="Loading appointments…" />}>
        <AppointmentTable />
      </Suspense>
    </>
  );
}
