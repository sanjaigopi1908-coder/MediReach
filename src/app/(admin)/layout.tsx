import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import {
  Building2,
  CalendarRange,
  LayoutDashboard,
  ShieldCheck,
  Star,
  Stethoscope,
  Tags,
  Users,
} from 'lucide-react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { requireRole } from '@/lib/auth/session';
import { getPlatformStatistics } from '@/services/admin.service';

export const instant = false;

/**
 * Administrator area.
 *
 * `requireRole('admin')` reads the role from the `profiles` table through the
 * session helper — never from a client-supplied value. It is still only the
 * second line of defence: every admin RPC calls `public.is_admin()` itself, so
 * even if this layout were bypassed entirely the database would refuse.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await requireRole('admin');
  if (!user) redirect('/login?next=/admin/dashboard');

  const stats = await getPlatformStatistics();

  const nav = [
    { href: '/admin/dashboard', label: 'Overview', icon: <LayoutDashboard className="size-5" aria-hidden /> },
    {
      href: '/admin/doctors',
      label: 'Doctor verification',
      icon: <ShieldCheck className="size-5" aria-hidden />,
      badge: stats?.pendingDoctors ?? 0,
    },
    { href: '/admin/patients', label: 'Patients', icon: <Users className="size-5" aria-hidden /> },
    { href: '/admin/hospitals', label: 'Hospitals', icon: <Building2 className="size-5" aria-hidden /> },
    { href: '/admin/specialties', label: 'Specialties', icon: <Tags className="size-5" aria-hidden /> },
    { href: '/admin/appointments', label: 'Appointments', icon: <CalendarRange className="size-5" aria-hidden /> },
    { href: '/admin/reviews', label: 'Reviews', icon: <Star className="size-5" aria-hidden /> },
    { href: '/doctors', label: 'Public site', icon: <Stethoscope className="size-5" aria-hidden /> },
  ];

  return (
    <DashboardShell
      items={nav}
      roleLabel="Administrator"
      user={{ fullName: user.fullName, email: user.email, avatarUrl: user.avatarUrl }}
    >
      {children}
    </DashboardShell>
  );
}
