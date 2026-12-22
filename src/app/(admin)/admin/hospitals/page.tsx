import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Building2 } from 'lucide-react';
import { PageHeader } from '@/components/layout/DashboardShell';
import { Alert } from '@/components/ui/Alert';
import { LoadingBlock } from '@/components/ui/Spinner';
import { HospitalManager } from '@/components/domain/HospitalManager';
import { createClient } from '@/lib/supabase/server';
import type { Hospital } from '@/types/domain';

export const metadata: Metadata = {
  title: 'Hospital management',
  robots: { index: false },
};

async function Hospitals() {
  const supabase = await createClient();

  // Administrators see withdrawn records too — the RLS read policy widens for
  // them (`using (is_active or public.is_admin())`).
  const { data, error } = await supabase
    .from('hospitals')
    .select('*')
    .order('name');

  if (error) {
    return (
      <Alert tone="error" title="Could not load hospitals">
        {error.message}
      </Alert>
    );
  }

  const hospitals: Hospital[] = (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    addressLine: row.address_line,
    city: row.city,
    state: row.state,
    pincode: row.pincode,
    phone: row.phone,
    website: row.website,
    latitude: row.latitude,
    longitude: row.longitude,
    hasEmergency: row.has_emergency,
    emergencyVerified: row.emergency_verified,
    emergencyVerifiedSource: row.emergency_verified_source,
    operatingHours: row.operating_hours,
    facilities: row.facilities ?? [],
    ratingAverage: row.rating_average === null ? null : Number(row.rating_average),
    isDemoRecord: row.is_demo_record,
    isActive: row.is_active,
    bedsTotal: row.beds_total ?? null,
    bedsSource: row.beds_source ?? null,
    bedsSourceUrl: row.beds_source_url ?? null,
    bedsQuote: row.beds_quote ?? null,
    bedsCheckedAt: row.beds_checked_at ?? null,
  }));

  const unverifiedEmergency = hospitals.filter(
    (h) => h.hasEmergency && !h.emergencyVerified,
  ).length;

  return (
    <>
      <Alert tone="warning" title="This data is shown to people looking for care" className="mb-5">
        Coordinates decide the distances patients see, and the emergency flag decides what
        MediReach offers someone during a crisis. Enter only what you have checked.{' '}
        <strong>Never estimate a location or assume an emergency department exists.</strong>
        {unverifiedEmergency > 0 && (
          <span className="mt-2 block">
            {unverifiedEmergency}{' '}
            {unverifiedEmergency === 1 ? 'record lists' : 'records list'} an emergency department
            that has not been verified. Those are excluded from emergency searches until a source
            is recorded.
          </span>
        )}
      </Alert>

      {hospitals.length === 0 ? (
        <Alert tone="info" title="No hospitals yet">
          <Building2 className="mb-2 size-5" aria-hidden />
          Load <code>database/seed/0002_demo_hospitals.sql</code> for clearly-marked
          demonstration records, or add real verified hospitals below.
        </Alert>
      ) : null}

      <HospitalManager hospitals={hospitals} />
    </>
  );
}

export default function AdminHospitalsPage() {
  return (
    <>
      <PageHeader
        title="Hospital management"
        description="The hospital directory patients search. Withdrawing a record hides it without deleting it."
      />
      <Suspense fallback={<LoadingBlock label="Loading hospitals…" />}>
        <Hospitals />
      </Suspense>
    </>
  );
}
