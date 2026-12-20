import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/layout/DashboardShell';
import { LoadingBlock } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';
import { PatientProfileForm } from '@/components/domain/PatientProfileForm';
import { createClient } from '@/lib/supabase/server';
import { requireRole } from '@/lib/auth/session';

export const metadata: Metadata = {
  title: 'My profile',
  robots: { index: false },
};

async function ProfileForm() {
  const user = await requireRole('patient');
  if (!user) return null;

  const supabase = await createClient();

  const [{ data: profile }, { data: patient }] = await Promise.all([
    supabase.from('profiles').select('full_name, phone').eq('id', user.userId).maybeSingle(),
    supabase
      .from('patients')
      .select('date_of_birth, gender, blood_group, address_line, city, state, pincode')
      .eq('id', user.userId)
      .maybeSingle(),
  ]);

  if (!profile) {
    return (
      <Alert tone="error" title="Profile not found">
        Your profile record could not be loaded. Sign out and back in, and if it persists the
        account may not have finished setting up.
      </Alert>
    );
  }

  return (
    <PatientProfileForm
      initial={{
        fullName: profile.full_name,
        phone: profile.phone ?? '',
        dateOfBirth: patient?.date_of_birth ?? '',
        gender: patient?.gender ?? '',
        bloodGroup: patient?.blood_group ?? '',
        addressLine: patient?.address_line ?? '',
        city: patient?.city ?? '',
        state: patient?.state ?? '',
        pincode: patient?.pincode ?? '',
      }}
    />
  );
}

export default function PatientProfilePage() {
  return (
    <>
      <PageHeader
        title="My profile"
        description="Your details. A doctor sees your contact information only after accepting your appointment."
      />
      <Suspense fallback={<LoadingBlock label="Loading your profile…" />}>
        <ProfileForm />
      </Suspense>
    </>
  );
}
