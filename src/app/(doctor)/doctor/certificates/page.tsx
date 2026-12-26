import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { FileCheck2, Inbox } from 'lucide-react';
import { PageHeader } from '@/components/layout/DashboardShell';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingBlock } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';
import { CertificateDecision } from '@/components/domain/CertificateDecision';
import { certificateDays, formatPeriod } from '@/components/domain/CertificateCard';
import { getDoctorCertificates } from '@/services/certificate.service';
import { requireRole } from '@/lib/auth/session';
import {
  CERTIFICATE_KIND_LABELS,
  CERTIFICATE_STATUS_LABEL,
  CERTIFICATE_STATUS_TONE,
} from '@/config/constants';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Certificate requests',
  robots: { index: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const TABS = [
  { scope: 'pending', label: 'Waiting on you' },
  { scope: 'all', label: 'All' },
] as const;

/**
 * Starting wording for the clinical statement, offered as a placeholder the
 * doctor types over — never as a pre-filled value. The difference matters: a
 * default that only needs a click past is how a patient's own account of their
 * illness ends up printed as a clinical finding.
 */
function suggestedWording(kind: keyof typeof CERTIFICATE_KIND_LABELS, period: string): string {
  switch (kind) {
    case 'sick_leave':
      return `I examined this patient and, in my opinion, they were unfit for work for the period ${period}.`;
    case 'fitness_to_work':
      return 'I examined this patient and, in my opinion, they are fit to resume their normal duties.';
    case 'fitness_to_travel':
      return 'I examined this patient and, in my opinion, they are fit to travel by air.';
    case 'medical_condition':
      return 'I examined this patient and confirm the following condition, stated at their request:';
  }
}

async function Requests({ searchParams }: { searchParams: SearchParams }) {
  const search = await searchParams;
  const raw = typeof search.scope === 'string' ? search.scope : 'pending';
  const scope = TABS.find((t) => t.scope === raw)?.scope ?? 'pending';

  const user = await requireRole('doctor');
  const certificates = await getDoctorCertificates(user.userId, {
    pendingOnly: scope === 'pending',
  });

  return (
    <>
      <nav className="mb-5 flex gap-1 border-b border-hairline" aria-label="Request filter">
        {TABS.map((tab) => {
          const active = tab.scope === scope;
          return (
            <Link
              key={tab.scope}
              href={`/doctor/certificates?scope=${tab.scope}`}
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

      {!user.doctorVerified && (
        <Alert tone="warning" title="Your account is still awaiting verification" className="mb-5">
          You can read requests, but you cannot issue a certificate until an administrator has
          checked your credentials. A certificate carries your registration number, so this is the
          same bar as taking a booking.
        </Alert>
      )}

      {certificates.length === 0 ? (
        <EmptyState
          icon={<Inbox className="size-6" aria-hidden />}
          title={scope === 'pending' ? 'Nothing waiting' : 'No requests yet'}
          description={
            scope === 'pending'
              ? 'Certificate requests from patients you have consulted will appear here.'
              : 'Once a patient asks you for a certificate it will be listed here.'
          }
        />
      ) : (
        <div className="space-y-4">
          {certificates.map((certificate) => {
            const period = formatPeriod(certificate.periodStart, certificate.periodEnd);
            const days = certificateDays(certificate.periodStart, certificate.periodEnd);

            return (
              <article
                key={certificate.id}
                className="rounded-xl border border-hairline bg-white p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-ink">
                      {certificate.patientName}
                    </h3>
                    <p className="mt-0.5 text-sm text-ink-soft">
                      {CERTIFICATE_KIND_LABELS[certificate.kind]} · {period} · {days}{' '}
                      {days === 1 ? 'day' : 'days'}
                    </p>
                  </div>
                  <Badge tone={CERTIFICATE_STATUS_TONE[certificate.status]}>
                    {CERTIFICATE_STATUS_LABEL[certificate.status]}
                  </Badge>
                </div>

                <p className="mt-3 border-l-2 border-slate-200 pl-3 text-sm text-ink">
                  <span className="font-semibold">The patient wrote: </span>
                  {certificate.reason}
                </p>

                {certificate.status === 'issued' && (
                  <>
                    <p className="mt-3 border-l-2 border-emerald-300 pl-3 text-sm text-ink">
                      <span className="font-semibold">You certified: </span>
                      {certificate.clinicalStatement}
                    </p>
                    <p className="mt-3">
                      <Link
                        href={`/certificates/${certificate.id}`}
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline"
                      >
                        <FileCheck2 className="size-4" aria-hidden />
                        {certificate.certificateNumber}
                      </Link>
                    </p>
                  </>
                )}

                {certificate.status === 'rejected' && certificate.doctorNote && (
                  <p className="mt-3 border-l-2 border-red-300 pl-3 text-sm text-ink">
                    <span className="font-semibold">You declined: </span>
                    {certificate.doctorNote}
                  </p>
                )}

                {certificate.status === 'requested' && user.doctorVerified && (
                  <div className="mt-4">
                    <CertificateDecision
                      certificateId={certificate.id}
                      kind={certificate.kind}
                      patientName={certificate.patientName}
                      suggestedWording={suggestedWording(certificate.kind, period)}
                    />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}

export default function DoctorCertificatesPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <>
      <PageHeader
        title="Certificate requests"
        description="Patients you have consulted, asking for a sick-leave or fitness certificate."
      />
      <Suspense fallback={<LoadingBlock label="Loading requests…" />}>
        <Requests searchParams={searchParams} />
      </Suspense>
    </>
  );
}
