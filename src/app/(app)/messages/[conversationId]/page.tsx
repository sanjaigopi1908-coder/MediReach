import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { LoadingBlock } from '@/components/ui/Spinner';
import { MessageThread } from '@/components/domain/MessageThread';
import { getConversation, getMessages } from '@/services/messaging.service';
import { getSessionUser } from '@/lib/auth/session';

export const metadata: Metadata = {
  title: 'Conversation',
  robots: { index: false },
};

type Params = Promise<{ conversationId: string }>;

async function Thread({ params }: { params: Params }) {
  const { conversationId } = await params;

  const user = await getSessionUser();
  if (!user) return null;

  const [conversation, messages] = await Promise.all([
    getConversation(conversationId),
    getMessages(conversationId),
  ]);

  // RLS returns no row to a non-participant, so this covers both "does not
  // exist" and "not yours" without distinguishing them.
  if (!conversation) notFound();
  if (conversation.patientId !== user.userId && conversation.doctorId !== user.userId) {
    notFound();
  }

  return (
    <>
      <Link
        href="/messages"
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft hover:text-brand-700"
      >
        <ArrowLeft className="size-4" aria-hidden />
        All conversations
      </Link>

      <MessageThread
        conversation={conversation}
        initialMessages={messages}
        currentUserId={user.userId}
      />
    </>
  );
}

export default function ConversationPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<LoadingBlock label="Loading conversation…" />}>
      <Thread params={params} />
    </Suspense>
  );
}
