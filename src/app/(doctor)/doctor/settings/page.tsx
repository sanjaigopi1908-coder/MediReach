import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/layout/DashboardShell';
import { LoadingBlock } from '@/components/ui/Spinner';
import { AccountSettings } from '@/components/domain/AccountSettings';
import { requireRole } from '@/lib/auth/session';

export const metadata: Metadata = {
  title: 'Settings',
  robots: { index: false },
};

async function Settings() {
  const user = await requireRole('doctor');
  if (!user) return null;
  return <AccountSettings email={user.email} role="doctor" />;
}

export default function DoctorSettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Your sign-in details and account controls." />
      <Suspense fallback={<LoadingBlock label="Loading settings…" />}>
        <Settings />
      </Suspense>
    </>
  );
}
