import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { MessageSquareOff } from 'lucide-react';
import { PageHeader } from '@/components/layout/DashboardShell';
import { Avatar } from '@/components/ui/Avatar';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingBlock } from '@/components/ui/Spinner';
import { LinkButton } from '@/components/ui/Button';
import { getConversations } from '@/services/messaging.service';
import { startConversationAction } from '@/services/messaging.actions';
import { getSessionUser } from '@/lib/auth/session';

export const metadata: Metadata = {
  title: 'Messages',
  robots: { index: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function Inbox({ searchParams }: { searchParams: SearchParams }) {
  const search = await searchParams;
  const user = await getSessionUser();
  if (!user || user.role === 'admin') return null;

  // Arriving from "Message this doctor": open or create the thread, then
  // redirect so a refresh does not try to create it again.
  if (typeof search.doctor === 'string' && user.role === 'patient') {
    const result = await startConversationAction(search.doctor);
    if (result.ok) redirect(`/messages/${result.data.conversationId}`);
  }

  const conversations = await getConversations(
    user.userId,
    user.role === 'doctor' ? 'doctor' : 'patient',
  );

  if (conversations.length === 0) {
    return (
      <EmptyState
        icon={<MessageSquareOff className="size-6" aria-hidden />}
        title="No conversations"
        description={
          user.role === 'patient'
            ? 'You can message a doctor once you have booked an appointment with them.'
            : 'Patients you have seen can start a conversation with you here.'
        }
        action={
          user.role === 'patient' ? (
            <LinkButton href="/doctors">Find a doctor</LinkButton>
          ) : undefined
        }
      />
    );
  }

  return (
    <ul className="divide-y divide-hairline overflow-hidden rounded-xl border border-hairline bg-white">
      {conversations.map((conversation) => (
        <li key={conversation.id}>
          <Link
            href={`/messages/${conversation.id}`}
            className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-slate-50"
          >
            <Avatar
              src={conversation.counterpartAvatarUrl}
              name={conversation.counterpartName}
              size="sm"
            />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-3">
                <span className="truncate font-semibold text-ink">
                  {conversation.counterpartName}
                </span>
                {conversation.lastMessageAt && (
                  <span className="shrink-0 text-xs text-ink-muted">
                    {new Date(conversation.lastMessageAt).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                    })}
                  </span>
                )}
              </span>
              <span className="mt-0.5 flex items-center justify-between gap-3">
                <span className="truncate text-sm text-ink-soft">
                  {conversation.lastMessagePreview ?? conversation.counterpartSubtitle}
                </span>
                {conversation.unreadCount > 0 && (
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">
                    {conversation.unreadCount > 9 ? '9+' : conversation.unreadCount}
                  </span>
                )}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function MessagesPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <>
      <PageHeader
        title="Messages"
        description="Follow-up questions with doctors you have seen. Not for urgent care."
      />
      <Suspense fallback={<LoadingBlock label="Loading conversations…" />}>
        <Inbox searchParams={searchParams} />
      </Suspense>
    </>
  );
}
