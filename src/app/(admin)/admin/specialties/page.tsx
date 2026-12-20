import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Tags } from 'lucide-react';
import { PageHeader } from '@/components/layout/DashboardShell';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingBlock } from '@/components/ui/Spinner';
import { SpecialtyManager } from '@/components/domain/SpecialtyManager';
import { createClient } from '@/lib/supabase/server';

export const metadata: Metadata = {
  title: 'Specialty management',
  robots: { index: false },
};

async function Specialties() {
  const supabase = await createClient();

  const { data } = await supabase
    .from('specialties')
    .select('id, slug, name, icon, description, is_active')
    .order('name');

  const specialties = (data ?? []).map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    icon: row.icon,
    description: row.description,
    isActive: row.is_active,
  }));

  if (specialties.length === 0) {
    return (
      <EmptyState
        icon={<Tags className="size-6" aria-hidden />}
        title="No specialties"
        description="Load database/seed/0001_reference_data.sql, or add specialties below."
      />
    );
  }

  return <SpecialtyManager specialties={specialties} />;
}

export default function AdminSpecialtiesPage() {
  return (
    <>
      <PageHeader
        title="Specialty management"
        description="The medical specialties patients can search by. Deactivating hides a specialty without deleting it."
      />
      <Suspense fallback={<LoadingBlock label="Loading specialties…" />}>
        <Specialties />
      </Suspense>
    </>
  );
}
