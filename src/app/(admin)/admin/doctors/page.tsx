import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { ShieldQuestion } from 'lucide-react';
import { PageHeader } from '@/components/layout/DashboardShell';
import { Alert } from '@/components/ui/Alert';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingBlock } from '@/components/ui/Spinner';
import { DoctorVerificationCard } from '@/components/domain/DoctorVerificationCard';
import { getDoctorsForReview } from '@/services/admin.service';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Doctor verification',
  robots: { index: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const TABS = [
  { key: 'pending', label: 'Awaiting review' },
  { key: 'verified', label: 'Verified' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'all', label: 'All' },
] as const;

async function VerificationQueue({ searchParams }: { searchParams: SearchParams }) {
  const search = await searchParams;
  const raw = typeof search.status === 'string' ? search.status : 'pending';
  const tab = TABS.find((t) => t.key === raw) ?? TABS[0];

  const doctors = await getDoctorsForReview(
    tab.key === 'all' ? undefined : (tab.key as 'pending' | 'verified' | 'rejected'),
  );

  return (
    <>
      <Alert tone="info" title="What approval means" className="mb-5">
        Approving a doctor makes their profile publicly listed and lets them accept appointments —
        the database checks <code>verification_status = &apos;verified&apos;</code> before it will
        confirm one. Check the registration documents against the issuing council before approving.
        MediReach does not verify registration numbers automatically.
      </Alert>

      <nav className="mb-5 flex gap-1 border-b border-hairline" aria-label="Verification filter">
        {TABS.map((t) => {
          const active = t.key === tab.key;
          return (
            <Link
              key={t.key}
              href={`/admin/doctors?status=${t.key}`}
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

      {doctors.length === 0 ? (
        <EmptyState
          icon={<ShieldQuestion className="size-6" aria-hidden />}
          title={tab.key === 'pending' ? 'Nothing to review' : 'No doctors in this list'}
          description={
            tab.key === 'pending'
              ? 'New doctor registrations will appear here for verification.'
              : 'No doctor accounts currently have this status.'
          }
        />
      ) : (
        <div className="space-y-4">
          {doctors.map((doctor) => (
            <DoctorVerificationCard key={doctor.doctorId} doctor={doctor} />
          ))}
        </div>
      )}
    </>
  );
}

export default function AdminDoctorsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <>
      <PageHeader
        title="Doctor verification"
        description="Review medical credentials before a doctor can be listed or accept patients."
      />
      <Suspense fallback={<LoadingBlock label="Loading the verification queue…" />}>
        <VerificationQueue searchParams={searchParams} />
      </Suspense>
    </>
  );
}
