import type { Metadata } from 'next';
import { Suspense } from 'react';
import { FileText } from 'lucide-react';
import { PageHeader } from '@/components/layout/DashboardShell';
import { Card, CardHeader, CardTitle, CardDescription, CardBody } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingBlock } from '@/components/ui/Spinner';
import { CertificateCard } from '@/components/domain/CertificateCard';
import { CertificateRequestForm } from '@/components/domain/CertificateRequestForm';
import { WithdrawCertificateButton } from '@/components/domain/CertificateDecision';
import {
  getCertificateEligibleDoctors,
  getMyCertificates,
} from '@/services/certificate.service';
import { requireRole } from '@/lib/auth/session';

export const metadata: Metadata = {
  title: 'Medical certificates',
  robots: { index: false },
};

async function Certificates() {
  const user = await requireRole('patient');

  const [certificates, doctors] = await Promise.all([
    getMyCertificates(user.userId),
    getCertificateEligibleDoctors(user.userId),
  ]);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Request a certificate</CardTitle>
          <CardDescription>
            From a doctor who has consulted you. They decide whether to issue it and what it says.
          </CardDescription>
        </CardHeader>
        <CardBody>
          <CertificateRequestForm doctors={doctors} />
        </CardBody>
      </Card>

      <section>
        <h2 className="mb-3 text-lg font-semibold text-ink">Your certificates</h2>

        {certificates.length === 0 ? (
          <EmptyState
            icon={<FileText className="size-6" aria-hidden />}
            title="Nothing yet"
            description="Certificates you request will be listed here, with their status."
          />
        ) : (
          <div className="space-y-4">
            {certificates.map((certificate) => (
              <CertificateCard
                key={certificate.id}
                certificate={certificate}
                actions={
                  certificate.status === 'requested' ? (
                    <WithdrawCertificateButton certificateId={certificate.id} />
                  ) : null
                }
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function PatientCertificatesPage() {
  return (
    <>
      <PageHeader
        title="Medical certificates"
        description="Sick leave and fitness certificates, signed by a doctor you have seen."
      />
      <Suspense fallback={<LoadingBlock label="Loading certificates…" />}>
        <Certificates />
      </Suspense>
    </>
  );
}
