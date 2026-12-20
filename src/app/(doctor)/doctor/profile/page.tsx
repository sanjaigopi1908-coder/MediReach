import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import { PageHeader } from '@/components/layout/DashboardShell';
import { LoadingBlock } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';
import { DoctorProfileForm } from '@/components/domain/DoctorProfileForm';
import { createClient } from '@/lib/supabase/server';
import { requireRole } from '@/lib/auth/session';

export const metadata: Metadata = {
  title: 'My profile',
  robots: { index: false },
};

async function ProfileForm() {
  const user = await requireRole('doctor');
  if (!user) return null;

  const supabase = await createClient();

  const [{ data: profile }, { data: doctor }, { data: specialties }] = await Promise.all([
    supabase.from('profiles').select('full_name, phone').eq('id', user.userId).maybeSingle(),
    supabase
      .from('doctors')
      .select('*, specialty:specialties ( slug )')
      .eq('id', user.userId)
      .maybeSingle(),
    supabase.from('specialties').select('slug, name').eq('is_active', true).order('name'),
  ]);

  if (!profile || !doctor) {
    return (
      <Alert tone="error" title="Profile not found">
        Your doctor record could not be loaded. Sign out and back in; if it persists, the account
        may not have finished setting up.
      </Alert>
    );
  }

  const specialtySlug =
    (doctor as unknown as { specialty: { slug: string } | null }).specialty?.slug ?? '';

  return (
    <>
      {doctor.verification_status === 'rejected' && doctor.rejection_reason && (
        <Alert tone="warning" title="Your application was not approved" className="mb-5">
          {doctor.rejection_reason}
          <span className="mt-2 block">
            Correct the issue and re-upload your documents; an administrator will review it again.
          </span>
        </Alert>
      )}

      {doctor.verification_status === 'verified' && (
        <p className="mb-5 text-sm text-ink-soft">
          Your profile is live.{' '}
          <Link
            href={`/doctors/${user.userId}`}
            className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline"
          >
            View it as a patient sees it
            <ExternalLink className="size-3.5" aria-hidden />
          </Link>
        </p>
      )}

      <DoctorProfileForm
        registrationNumber={doctor.registration_number}
        verificationStatus={doctor.verification_status}
        specialties={specialties ?? []}
        initial={{
          fullName: profile.full_name,
          phone: profile.phone ?? '',
          specialtySlug,
          qualifications: doctor.qualifications ?? '',
          experienceYears: doctor.experience_years,
          consultationFee: Number(doctor.consultation_fee),
          offersVideo: doctor.offers_video,
          videoConsultationFee:
            doctor.video_consultation_fee === null
              ? Number(doctor.consultation_fee)
              : Number(doctor.video_consultation_fee),
          bio: doctor.bio ?? '',
          clinicName: doctor.clinic_name ?? '',
          clinicAddress: doctor.clinic_address ?? '',
          city: doctor.city ?? '',
          state: doctor.state ?? '',
          pincode: doctor.pincode ?? '',
          latitude: doctor.latitude,
          longitude: doctor.longitude,
          languages: doctor.languages ?? [],
          isAcceptingPatients: doctor.is_accepting_patients,
        }}
      />
    </>
  );
}

export default function DoctorProfilePage() {
  return (
    <>
      <PageHeader
        title="My profile"
        description="What patients see when they find you. Your registration number stays private."
      />
      <Suspense fallback={<LoadingBlock label="Loading your profile…" />}>
        <ProfileForm />
      </Suspense>
    </>
  );
}
