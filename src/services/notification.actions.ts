'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getSessionUser } from '@/lib/auth/session';
import type { ServiceResult } from '@/types/domain';

/**
 * Notification mutations.
 *
 * A user may only ever mark their OWN notifications read. The `.eq('user_id',
 * …)` below is belt-and-braces: the RLS update policy on `notifications`
 * already restricts the row set to `user_id = auth.uid()`, so a forged id
 * silently matches nothing rather than touching someone else's row.
 */

export async function markNotificationReadAction(
  notificationId: string,
): Promise<ServiceResult<null>> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: 'Sign in first.' };

  const supabase = await createClient();
  const { error } = await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', notificationId)
    .eq('user_id', user.userId)
    .is('read_at', null);

  if (error) return { ok: false, error: 'Could not update that notification.' };

  revalidatePath('/notifications');
  return { ok: true, data: null };
}

export async function markAllNotificationsReadAction(): Promise<ServiceResult<null>> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: 'Sign in first.' };

  const supabase = await createClient();
  const { error } = await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('user_id', user.userId)
    .is('read_at', null);

  if (error) return { ok: false, error: 'Could not update your notifications.' };

  revalidatePath('/notifications');
  return { ok: true, data: null };
}
