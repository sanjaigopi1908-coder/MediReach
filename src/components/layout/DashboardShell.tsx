import { Suspense, type ReactNode } from 'react';
import Link from 'next/link';
import { Bell, LogOut } from 'lucide-react';
import { DashboardNav, DashboardNavView, type NavItem } from './DashboardNav';
import { Avatar } from '@/components/ui/Avatar';
import { signOutAction } from '@/services/auth.actions';

/**
 * Shared chrome for the patient, doctor and administrator dashboards:
 * sidebar on desktop, collapsible bar on smaller screens, and a top strip
 * with notifications and the account menu.
 */
export function DashboardShell({
  items,
  roleLabel,
  user,
  unreadCount = 0,
  children,
}: {
  items: NavItem[];
  roleLabel: string;
  user: { fullName: string; email: string; avatarUrl: string | null };
  unreadCount?: number;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas lg:flex-row">
      <Suspense fallback={<DashboardNavView items={items} pathname={null} roleLabel={roleLabel} />}>
        <DashboardNav items={items} roleLabel={roleLabel} />
      </Suspense>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="hidden items-center justify-end gap-3 border-b border-hairline bg-white px-6 py-3 lg:flex">
          <Link
            href="/notifications"
            className="relative rounded-lg p-2 text-ink-soft transition-colors hover:bg-slate-100 hover:text-ink"
            aria-label={
              unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'
            }
          >
            <Bell className="size-5" aria-hidden />
            {unreadCount > 0 && (
              <span className="absolute top-1 right-1 flex size-4 items-center justify-center rounded-full bg-red-600 text-[0.6rem] font-bold text-white">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </Link>

          <div className="flex items-center gap-2.5 border-l border-hairline pl-3">
            <Avatar src={user.avatarUrl} name={user.fullName} size="sm" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">{user.fullName}</p>
              <p className="truncate text-xs text-ink-muted">{user.email}</p>
            </div>
          </div>

          <form action={signOutAction}>
            <button
              type="submit"
              className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-ink-soft transition-colors hover:bg-red-50 hover:text-red-700"
            >
              <LogOut className="size-4" aria-hidden />
              Sign out
            </button>
          </form>
        </header>

        <main id="main" className="flex-1 p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}

/** Consistent page heading inside a dashboard. */
export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-ink-soft">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
