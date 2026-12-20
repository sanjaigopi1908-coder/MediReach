import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import {
  Bell,
  CalendarDays,
  LayoutDashboard,
  MessageSquare,
  Search,
  Video,
} from 'lucide-react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { getSessionUser } from '@/lib/auth/session';
import { getUnreadNotificationCount } from '@/services/appointment.service';

/*
 * Signed-in and session-derived throughout, so there is nothing to prerender.
 * See the note in the patient layout.
 */
export const instant = false;

/**
 * Shell for the areas both patients and doctors share — messaging, video
 * consultations and notifications.
 *
 * The sidebar differs by role because the surrounding pages do, but the
 * features themselves are common, so they live in one route group rather than
 * being duplicated under /patient and /doctor.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect('/login?next=/messages');
  if (user.role === 'admin') redirect('/admin/dashboard');

  const unread = await getUnreadNotificationCount(user.userId);
  const home = user.role === 'doctor' ? '/doctor/dashboard' : '/patient/dashboard';

  const nav = [
    { href: home, label: 'Dashboard', icon: <LayoutDashboard className="size-5" aria-hidden /> },
    ...(user.role === 'patient'
      ? [{ href: '/doctors', label: 'Find a doctor', icon: <Search className="size-5" aria-hidden /> }]
      : []),
    {
      href: user.role === 'doctor' ? '/doctor/appointments' : '/patient/appointments',
      label: 'Appointments',
      icon: <CalendarDays className="size-5" aria-hidden />,
    },
    { href: '/consultation', label: 'Consultations', icon: <Video className="size-5" aria-hidden /> },
    { href: '/messages', label: 'Messages', icon: <MessageSquare className="size-5" aria-hidden /> },
    {
      href: '/notifications',
      label: 'Notifications',
      icon: <Bell className="size-5" aria-hidden />,
      badge: unread,
    },
  ];

  return (
    <DashboardShell
      items={nav}
      roleLabel={user.role === 'doctor' ? 'Doctor' : 'Patient'}
      unreadCount={unread}
      user={{ fullName: user.fullName, email: user.email, avatarUrl: user.avatarUrl }}
    >
      {children}
    </DashboardShell>
  );
}
