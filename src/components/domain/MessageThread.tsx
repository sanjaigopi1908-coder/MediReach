'use client';

import * as React from 'react';
import { Send } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { sendMessageAction, markConversationReadAction } from '@/services/messaging.actions';
import { EMERGENCY_NUMBER } from '@/config/constants';
import { cn } from '@/lib/utils';
import type { ConversationSummary, Message } from '@/types/domain';

/** "14:05" for today, "Mon 14:05" within the week, else "3 Mar 14:05". */
function messageTime(iso: string) {
  const date = new Date(iso);
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  const withinWeek = now.getTime() - date.getTime() < 7 * 86_400_000;

  if (sameDay) {
    return date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  return date.toLocaleString('en-IN', {
    ...(withinWeek ? { weekday: 'short' } : { day: 'numeric', month: 'short' }),
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/**
 * A live message thread.
 *
 * New messages arrive over a Supabase Realtime subscription filtered to this
 * conversation. The filter is a convenience, not the security boundary — RLS
 * on `messages` is what prevents a subscription to someone else's thread from
 * ever delivering a row.
 */
export function MessageThread({
  conversation,
  initialMessages,
  currentUserId,
}: {
  conversation: ConversationSummary;
  initialMessages: Message[];
  currentUserId: string;
}) {
  const [messages, setMessages] = React.useState(initialMessages);
  const [draft, setDraft] = React.useState('');
  const [sending, setSending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const endRef = React.useRef<HTMLDivElement>(null);

  // Subscribe to inserts for this conversation.
  React.useEffect(() => {
    const supabase = createClient();

    const channel = supabase
      .channel(`messages:${conversation.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversation.id}`,
        },
        (payload) => {
          const row = payload.new as {
            id: string;
            conversation_id: string;
            sender_id: string;
            body: string;
            read_at: string | null;
            created_at: string;
          };

          setMessages((current) => {
            // The sender already appended this optimistically.
            if (current.some((m) => m.id === row.id)) return current;
            return [
              ...current,
              {
                id: row.id,
                conversationId: row.conversation_id,
                senderId: row.sender_id,
                body: row.body,
                readAt: row.read_at,
                createdAt: row.created_at,
              },
            ];
          });
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [conversation.id]);

  // Mark the counterpart's messages read once the thread is open.
  React.useEffect(() => {
    void markConversationReadAction(conversation.id);
  }, [conversation.id]);

  // Keep the newest message in view.
  React.useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    const body = draft.trim();
    if (body.length === 0) return;

    setSending(true);
    setError(null);

    const result = await sendMessageAction({ conversationId: conversation.id, body });

    setSending(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    // Clear only after the server accepted it, so a failed send does not lose
    // what the user typed.
    setDraft('');
  }

  return (
    <div className="flex h-[calc(100dvh-12rem)] flex-col rounded-xl border border-hairline bg-white">
      <header className="flex items-center gap-3 border-b border-hairline px-5 py-3">
        <Avatar
          src={conversation.counterpartAvatarUrl}
          name={conversation.counterpartName}
          size="sm"
        />
        <div className="min-w-0">
          <p className="truncate font-semibold text-ink">{conversation.counterpartName}</p>
          <p className="truncate text-xs text-ink-muted">{conversation.counterpartSubtitle}</p>
        </div>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
        <p className="mx-auto max-w-md rounded-lg bg-amber-50 px-3 py-2 text-center text-xs leading-relaxed text-amber-800">
          Messages are for follow-up questions, not urgent care. Your doctor may not see this
          immediately. In an emergency, call {EMERGENCY_NUMBER}.
        </p>

        {messages.length === 0 ? (
          <p className="py-10 text-center text-sm text-ink-muted">
            No messages yet. Say hello.
          </p>
        ) : (
          messages.map((message) => {
            const mine = message.senderId === currentUserId;
            return (
              <div
                key={message.id}
                className={cn('flex', mine ? 'justify-end' : 'justify-start')}
              >
                <div
                  className={cn(
                    'max-w-[85%] rounded-2xl px-4 py-2.5 sm:max-w-[70%]',
                    mine
                      ? 'rounded-br-md bg-brand-600 text-white'
                      : 'rounded-bl-md bg-slate-100 text-ink',
                  )}
                >
                  <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                    {message.body}
                  </p>
                  <p
                    className={cn(
                      'mt-1 text-right text-[0.6875rem]',
                      mine ? 'text-brand-100' : 'text-ink-muted',
                    )}
                  >
                    {messageTime(message.createdAt)}
                    {mine && message.readAt && ' · Read'}
                  </p>
                </div>
              </div>
            );
          })
        )}

        <div ref={endRef} />
      </div>

      {error && (
        <Alert tone="error" className="mx-5 mb-2">
          {error}
        </Alert>
      )}

      <form onSubmit={send} className="flex items-end gap-2 border-t border-hairline p-3">
        <label htmlFor="message-body" className="sr-only">
          Your message
        </label>
        <textarea
          id="message-body"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // Enter sends, Shift+Enter makes a new line.
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send(e);
            }
          }}
          rows={1}
          maxLength={5000}
          placeholder="Write a message…"
          className="max-h-32 min-h-10 flex-1 resize-y rounded-lg border border-hairline px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus-visible:border-brand-500 focus-visible:ring-2 focus-visible:ring-brand-200 focus-visible:outline-none"
        />
        <Button type="submit" loading={sending} disabled={draft.trim().length === 0}>
          <Send className="size-4" aria-hidden />
          <span className="sr-only sm:not-sr-only">Send</span>
        </Button>
      </form>
    </div>
  );
}
