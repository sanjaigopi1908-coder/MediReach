import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import {
  CalendarDays,
  FileText,
  LayoutDashboard,
  MessageSquare,
  Search,
  Settings,
  Siren,
  User,
  Video,
} from 'lucide-react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { requireRole } from '@/lib/auth/session';
import { getUnreadNotificationCount } from '@/services/appointment.service';

const NAV = [
  { href: '/patient/dashboard', label: 'Dashboard', icon: <LayoutDashboard className="size-5" aria-hidden /> },
  { href: '/doctors', label: 'Find a doctor', icon: <Search className="size-5" aria-hidden /> },
  { href: '/urgent-care', label: 'Talk to a doctor now', icon: <Siren className="size-5" aria-hidden /> },
  { href: '/patient/appointments', label: 'Appointments', icon: <CalendarDays className="size-5" aria-hidden /> },
  { href: '/consultation', label: 'Consultations', icon: <Video className="size-5" aria-hidden /> },
  { href: '/messages', label: 'Messages', icon: <MessageSquare className="size-5" aria-hidden /> },
  { href: '/patient/certificates', label: 'Certificates', icon: <FileText className="size-5" aria-hidden /> },
  { href: '/patient/profile', label: 'Profile', icon: <User className="size-5" aria-hidden /> },
  { href: '/patient/settings', label: 'Settings', icon: <Settings className="size-5" aria-hidden /> },
];


/*
 * A signed-in dashboard has nothing worth prerendering: the sidebar, the
 * notification count and every page under it are derived from the session, so
 * a static shell would be an empty frame. Next.js Cache Components therefore
 * wants this declared rather than inferred — `instant = false` opts the
 * subtree into blocking render instead of failing the build.
 */
export const instant = false;

/**
 * Patient area shell.
 *
 * The role check here is defence in depth, not the control: middleware
 * already redirects, and RLS is what actually stops a doctor reading a
 * patient's rows. This layer exists so a routing mistake shows an error
 * rather than a half-rendered page of someone else's data.
 */
export default async function PatientLayout({ children }: { children: ReactNode }) {
  const user = await requireRole('patient');
  if (!user) redirect('/login?next=/patient/dashboard');

  const unread = await getUnreadNotificationCount(user.userId);

  return (
    <DashboardShell
      items={NAV}
      roleLabel="Patient"
      unreadCount={unread}
      user={{ fullName: user.fullName, email: user.email, avatarUrl: user.avatarUrl }}
    >
      {children}
    </DashboardShell>
  );
}
