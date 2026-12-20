import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Users } from 'lucide-react';
import { PageHeader } from '@/components/layout/DashboardShell';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingBlock } from '@/components/ui/Spinner';
import { AccountStatusControl } from '@/components/domain/AccountStatusControl';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { getPatientsForAdmin } from '@/services/admin.service';

export const metadata: Metadata = {
  title: 'Patient management',
  robots: { index: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function PatientTable({ searchParams }: { searchParams: SearchParams }) {
  const search = await searchParams;
  const query = typeof search.q === 'string' ? search.q : undefined;

  const patients = await getPatientsForAdmin(query);

  if (patients.length === 0) {
    return (
      <EmptyState
        icon={<Users className="size-6" aria-hidden />}
        title="No patients found"
        description={query ? 'No patient matches that search.' : 'No patients have registered yet.'}
      />
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-hairline bg-white">
      <table className="w-full text-sm">
        <caption className="sr-only">Registered patients</caption>
        <thead>
          <tr className="border-b border-hairline text-left">
            <th scope="col" className="px-4 py-3 font-semibold text-ink">Patient</th>
            <th scope="col" className="px-4 py-3 font-semibold text-ink">Contact</th>
            <th scope="col" className="px-4 py-3 font-semibold text-ink">Location</th>
            <th scope="col" className="px-4 py-3 font-semibold text-ink">Joined</th>
            <th scope="col" className="px-4 py-3 font-semibold text-ink">Status</th>
            <th scope="col" className="px-4 py-3 text-right font-semibold text-ink">Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-hairline">
          {patients.map((patient) => (
            <tr key={patient.patientId}>
              <td className="px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <Avatar src={patient.avatarUrl} name={patient.fullName} size="xs" />
                  <span className="font-medium text-ink">{patient.fullName}</span>
                </div>
              </td>
              <td className="px-4 py-3 text-ink-soft">
                <span className="block">{patient.email}</span>
                {patient.phone && (
                  <span className="block text-xs text-ink-muted">{patient.phone}</span>
                )}
              </td>
              <td className="px-4 py-3 text-ink-soft">
                {[patient.city, patient.state].filter(Boolean).join(', ') || '—'}
              </td>
              <td className="px-4 py-3 text-ink-soft">
                {new Date(patient.createdAt).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </td>
              <td className="px-4 py-3">
                {patient.accountStatus === 'active' ? (
                  <Badge tone="success">Active</Badge>
                ) : patient.accountStatus === 'suspended' ? (
                  <Badge tone="danger">Suspended</Badge>
                ) : (
                  <Badge tone="neutral">Deleted</Badge>
                )}
              </td>
              <td className="px-4 py-3 text-right">
                <AccountStatusControl
                  userId={patient.patientId}
                  name={patient.fullName}
                  status={patient.accountStatus}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function AdminPatientsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <>
      <PageHeader
        title="Patient management"
        description="Registered patient accounts. Suspension is reversible; deletion is not."
      />
      <Suspense fallback={<LoadingBlock label="Loading patients…" />}>
        <PatientTable searchParams={searchParams} />
      </Suspense>
    </>
  );
}
