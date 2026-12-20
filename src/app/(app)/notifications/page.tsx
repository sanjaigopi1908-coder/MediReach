import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { BellOff } from 'lucide-react';
import { PageHeader } from '@/components/layout/DashboardShell';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingBlock } from '@/components/ui/Spinner';
import { MarkAllReadButton } from '@/components/domain/NotificationList';
import { getNotifications } from '@/services/notification.service';
import { getSessionUser } from '@/lib/auth/session';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Notifications',
  robots: { index: false },
};

function relativeTime(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(diff / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} d ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

async function NotificationFeed() {
  const user = await getSessionUser();
  if (!user) return null;

  const notifications = await getNotifications(user.userId, { limit: 50 });
  const unreadCount = notifications.filter((n) => n.readAt === null).length;

  if (notifications.length === 0) {
    return (
      <EmptyState
        icon={<BellOff className="size-6" aria-hidden />}
        title="No notifications"
        description="Appointment confirmations, messages and reminders will appear here."
      />
    );
  }

  return (
    <>
      {unreadCount > 0 && (
        <div className="mb-4 flex items-center justify-between gap-3">
          <p className="text-sm text-ink-soft">
            <strong className="text-ink">{unreadCount}</strong> unread
          </p>
          <MarkAllReadButton />
        </div>
      )}

      <ul className="space-y-2">
        {notifications.map((notification) => {
          const unread = notification.readAt === null;

          const content = (
            <>
              <span className="flex items-start justify-between gap-3">
                <span className={cn('font-semibold', unread ? 'text-ink' : 'text-ink-soft')}>
                  {notification.title}
                </span>
                <span className="shrink-0 text-xs text-ink-muted">
                  {relativeTime(notification.createdAt)}
                </span>
              </span>
              <span className="mt-1 block text-sm leading-relaxed text-ink-soft">
                {notification.body}
              </span>
            </>
          );

          return (
            <li key={notification.id}>
              {/*
                action_url is constrained in the database to a relative in-app
                path (`^/[A-Za-z0-9/_-]*$`), so a notification cannot be used to
                plant an external link in front of a patient.
              */}
              {notification.actionUrl ? (
                <Link
                  href={notification.actionUrl}
                  className={cn(
                    'block rounded-lg border p-4 transition-colors',
                    unread
                      ? 'border-brand-200 bg-brand-50/60 hover:bg-brand-50'
                      : 'border-hairline bg-white hover:bg-slate-50',
                  )}
                >
                  {content}
                </Link>
              ) : (
                <div
                  className={cn(
                    'rounded-lg border p-4',
                    unread ? 'border-brand-200 bg-brand-50/60' : 'border-hairline bg-white',
                  )}
                >
                  {content}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

export default function NotificationsPage() {
  return (
    <>
      <PageHeader title="Notifications" description="Everything MediReach has told you about." />
      <Suspense fallback={<LoadingBlock label="Loading notifications…" />}>
        <NotificationFeed />
      </Suspense>
    </>
  );
}
