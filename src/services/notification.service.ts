import 'server-only';
import { createClient } from '@/lib/supabase/server';
import type { AppNotification } from '@/types/domain';

/**
 * Notification reads.
 *
 * Notifications are written by database triggers, never by the client: when an
 * appointment changes status, `notify_*` inserts the row inside the same
 * transaction. That is deliberate — a notification created by the browser
 * could be forged or simply lost if the request died after the write.
 */

export async function getNotifications(
  userId: string,
  options: { unreadOnly?: boolean; limit?: number } = {},
): Promise<AppNotification[]> {
  const supabase = await createClient();

  let query = supabase
    .from('notifications')
    .select('id, user_id, type, title, body, action_url, read_at, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(options.limit ?? 50);

  if (options.unreadOnly) query = query.is('read_at', null);

  const { data, error } = await query;
  if (error || !data) return [];

  return data.map((row) => ({
    id: row.id,
    userId: row.user_id,
    type: row.type,
    title: row.title,
    body: row.body,
    actionUrl: row.action_url,
    readAt: row.read_at,
    createdAt: row.created_at,
  }));
}
