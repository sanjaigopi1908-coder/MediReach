import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/layout/DashboardShell';
import { LoadingBlock } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';
import { AvailabilityManager } from '@/components/domain/AvailabilityManager';
import {
  getAvailabilityExceptions,
  getAvailabilityRules,
} from '@/services/availability.service';
import { getDoctorProfile } from '@/services/doctor.service';
import { requireRole } from '@/lib/auth/session';
import { MAX_BOOKING_DAYS_AHEAD } from '@/config/constants';

export const metadata: Metadata = {
  title: 'Manage availability',
  robots: { index: false },
};

/** Today in local time; toISOString() would shift the date in some zones. */
function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

async function AvailabilityContent() {
  const user = await requireRole('doctor');
  if (!user) return null;

  const [rules, exceptions, profile] = await Promise.all([
    getAvailabilityRules(user.userId),
    getAvailabilityExceptions(user.userId, todayKey()),
    getDoctorProfile(user.userId),
  ]);

  return (
    <>
      {rules.length === 0 && (
        <Alert tone="info" title="No consultation hours yet" className="mb-5">
          Patients cannot book until you add at least one working window. Add the days and times
          you see patients, and MediReach will generate bookable slots for the next{' '}
          {MAX_BOOKING_DAYS_AHEAD} days.
        </Alert>
      )}

      <AvailabilityManager
        rules={rules}
        exceptions={exceptions}
        isAcceptingPatients={profile?.is_accepting_patients ?? true}
      />
    </>
  );
}

export default function DoctorAvailabilityPage() {
  return (
    <>
      <PageHeader
        title="Availability"
        description="Your weekly consultation hours and any time off. Patients can only book inside these."
      />
      <Suspense fallback={<LoadingBlock label="Loading your schedule…" />}>
        <AvailabilityContent />
      </Suspense>
    </>
  );
}
