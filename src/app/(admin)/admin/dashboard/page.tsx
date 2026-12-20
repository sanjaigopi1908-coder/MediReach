import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Building2,
  CalendarRange,
  ShieldCheck,
  Star,
  Tags,
  UserX,
  Users,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/DashboardShell';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card';
import { Alert } from '@/components/ui/Alert';
import { LoadingBlock } from '@/components/ui/Spinner';
import { StatusBadge } from '@/components/ui/Badge';
import { getPlatformStatistics } from '@/services/admin.service';
import { APPOINTMENT_STATUSES } from '@/config/constants';
import type { AppointmentStatus } from '@/config/constants';

export const metadata: Metadata = {
  title: 'Platform overview',
  robots: { index: false },
};

function Tile({
  label,
  value,
  icon,
  href,
  tone = 'brand',
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  href?: string;
  tone?: 'brand' | 'teal' | 'amber' | 'red';
}) {
  const toneClass = {
    brand: 'bg-brand-50 text-brand-600',
    teal: 'bg-teal-50 text-teal-600',
    amber: 'bg-amber-50 text-amber-600',
    red: 'bg-red-50 text-red-600',
  }[tone];

  const body = (
    <CardBody className="flex items-center gap-4">
      <span className={`flex size-11 shrink-0 items-center justify-center rounded-lg ${toneClass}`}>
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-2xl font-bold text-ink">{value}</span>
        <span className="block truncate text-sm text-ink-soft">{label}</span>
      </span>
    </CardBody>
  );

  return href ? (
    <Card className="transition-colors hover:border-brand-200">
      <Link href={href} className="block">
        {body}
      </Link>
    </Card>
  ) : (
    <Card>{body}</Card>
  );
}

async function Overview() {
  const stats = await getPlatformStatistics();

  if (!stats) {
    return (
      <Alert tone="error" title="Statistics unavailable">
        The platform statistics query failed. This usually means the database is unreachable or
        your account is not an administrator as the database sees it.
      </Alert>
    );
  }

  return (
    <>
      {stats.pendingDoctors > 0 && (
        <Alert tone="warning" title="Doctors awaiting verification" className="mb-6">
          <strong>{stats.pendingDoctors}</strong>{' '}
          {stats.pendingDoctors === 1 ? 'doctor is' : 'doctors are'} waiting for a decision. They
          cannot accept appointments until their credentials are approved.
          <span className="mt-3 block">
            <Link
              href="/admin/doctors"
              className="inline-flex h-9 items-center rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700"
            >
              Review now
            </Link>
          </span>
        </Alert>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile
          label="Patients"
          value={stats.totalPatients}
          icon={<Users className="size-5" aria-hidden />}
          href="/admin/patients"
        />
        <Tile
          label="Verified doctors"
          value={stats.verifiedDoctors}
          icon={<ShieldCheck className="size-5" aria-hidden />}
          href="/admin/doctors?status=verified"
          tone="teal"
        />
        <Tile
          label="Awaiting verification"
          value={stats.pendingDoctors}
          icon={<AlertTriangle className="size-5" aria-hidden />}
          href="/admin/doctors?status=pending"
          tone="amber"
        />
        <Tile
          label="Appointments"
          value={stats.totalAppointments}
          icon={<CalendarRange className="size-5" aria-hidden />}
          href="/admin/appointments"
        />
        <Tile
          label="Hospitals"
          value={stats.totalHospitals}
          icon={<Building2 className="size-5" aria-hidden />}
          href="/admin/hospitals"
        />
        <Tile
          label="Specialties"
          value={stats.totalSpecialties}
          icon={<Tags className="size-5" aria-hidden />}
          href="/admin/specialties"
        />
        <Tile
          label="Reviews"
          value={stats.totalReviews}
          icon={<Star className="size-5" aria-hidden />}
          href="/admin/reviews"
        />
        <Tile
          label="Suspended accounts"
          value={stats.suspendedAccounts}
          icon={<UserX className="size-5" aria-hidden />}
          tone={stats.suspendedAccounts > 0 ? 'red' : 'brand'}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Appointments by status</CardTitle>
          </CardHeader>
          <CardBody>
            {stats.totalAppointments === 0 ? (
              <p className="text-sm text-ink-muted">No appointments yet.</p>
            ) : (
              <ul className="space-y-2.5">
                {APPOINTMENT_STATUSES.map((status) => {
                  const count = stats.appointmentsByStatus[status] ?? 0;
                  const share =
                    stats.totalAppointments > 0
                      ? Math.round((count / stats.totalAppointments) * 100)
                      : 0;

                  return (
                    <li key={status}>
                      <div className="mb-1 flex items-center justify-between gap-3 text-sm">
                        <StatusBadge status={status as AppointmentStatus} />
                        <span className="text-ink-soft">
                          <strong className="text-ink">{count}</strong> · {share}%
                        </span>
                      </div>
                      {/* Plain proportional bar; the number above it is the real answer. */}
                      <div
                        className="h-1.5 overflow-hidden rounded-full bg-slate-100"
                        role="presentation"
                      >
                        <div
                          className="h-full rounded-full bg-brand-500"
                          style={{ width: `${share}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Activity</CardTitle>
          </CardHeader>
          <CardBody>
            <dl className="space-y-3 text-sm">
              {[
                { label: 'Appointments booked in the last 30 days', value: stats.appointmentsLast30Days },
                { label: 'Total doctors registered', value: stats.totalDoctors },
                { label: 'Reviews hidden by moderation', value: stats.hiddenReviews },
              ].map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-4 border-b border-hairline pb-3 last:border-0 last:pb-0"
                >
                  <dt className="text-ink-soft">{row.label}</dt>
                  <dd className="text-lg font-bold text-ink">{row.value}</dd>
                </div>
              ))}
            </dl>

            <p className="mt-4 text-xs leading-relaxed text-ink-muted">
              Every figure here is counted live from the database by
              <code className="mx-1 rounded bg-slate-100 px-1 py-0.5">platform_statistics()</code>.
              Nothing on this page is estimated or cached.
            </p>
          </CardBody>
        </Card>
      </div>
    </>
  );
}

export default function AdminDashboardPage() {
  return (
    <>
      <PageHeader
        title="Platform overview"
        description="Live counts across MediReach: accounts, verification queue, appointments and moderation."
      />
      <Suspense fallback={<LoadingBlock label="Counting…" />}>
        <Overview />
      </Suspense>
    </>
  );
}
