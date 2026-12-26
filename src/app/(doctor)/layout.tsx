import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import {
  CalendarClock,
  CalendarDays,
  FileText,
  Inbox,
  LayoutDashboard,
  MessageSquare,
  Settings,
  Star,
  User,
  Video,
} from 'lucide-react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { Alert } from '@/components/ui/Alert';
import { requireRole } from '@/lib/auth/session';
import {
  getDoctorDashboardStats,
  getUnreadNotificationCount,
} from '@/services/appointment.service';
import { countPendingCertificates } from '@/services/certificate.service';


/*
 * A signed-in dashboard has nothing worth prerendering: the sidebar, the
 * notification count and every page under it are derived from the session, so
 * a static shell would be an empty frame. Next.js Cache Components therefore
 * wants this declared rather than inferred — `instant = false` opts the
 * subtree into blocking render instead of failing the build.
 */
export const instant = false;

/**
 * Doctor area shell.
 *
 * An unverified doctor keeps access to their profile and credentials so they
 * can complete their application, but every page carries the banner below and
 * the database refuses to confirm their appointments — `respond_to_appointment`
 * checks `verification_status = 'verified'` itself, so hiding the button is
 * only the cosmetic half of that rule.
 */
export default async function DoctorLayout({ children }: { children: ReactNode }) {
  const user = await requireRole('doctor');
  if (!user) redirect('/login?next=/doctor/dashboard');

  const [unread, stats, pendingCertificates] = await Promise.all([
    getUnreadNotificationCount(user.userId),
    getDoctorDashboardStats(user.userId),
    countPendingCertificates(user.userId),
  ]);

  const nav = [
    { href: '/doctor/dashboard', label: 'Dashboard', icon: <LayoutDashboard className="size-5" aria-hidden /> },
    {
      href: '/doctor/appointments',
      label: 'Requests',
      icon: <Inbox className="size-5" aria-hidden />,
      badge: stats.pendingRequests,
    },
    { href: '/doctor/calendar', label: 'Calendar', icon: <CalendarDays className="size-5" aria-hidden /> },
    { href: '/doctor/availability', label: 'Availability', icon: <CalendarClock className="size-5" aria-hidden /> },
    { href: '/consultation', label: 'Consultations', icon: <Video className="size-5" aria-hidden /> },
    { href: '/messages', label: 'Messages', icon: <MessageSquare className="size-5" aria-hidden /> },
    {
      href: '/doctor/certificates',
      label: 'Certificates',
      icon: <FileText className="size-5" aria-hidden />,
      badge: pendingCertificates,
    },
    { href: '/doctor/reviews', label: 'Reviews', icon: <Star className="size-5" aria-hidden /> },
    { href: '/doctor/profile', label: 'Profile', icon: <User className="size-5" aria-hidden /> },
    { href: '/doctor/settings', label: 'Settings', icon: <Settings className="size-5" aria-hidden /> },
  ];

  return (
    <DashboardShell
      items={nav}
      roleLabel="Doctor"
      unreadCount={unread}
      user={{ fullName: user.fullName, email: user.email, avatarUrl: user.avatarUrl }}
    >
      {!user.doctorVerified && (
        <Alert tone="warning" title="Your account is awaiting verification" className="mb-6">
          A MediReach administrator is reviewing your medical registration and credentials. Until
          that is complete your profile is not listed publicly and you cannot accept appointments.
          You can still finish your profile and set your availability.
        </Alert>
      )}
      {children}
    </DashboardShell>
  );
}
