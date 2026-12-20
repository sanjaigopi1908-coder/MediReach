'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getSessionUser } from '@/lib/auth/session';
import { messageSchema } from '@/lib/validation/schemas';
import type { ServiceResult } from '@/types/domain';

/**
 * Messaging mutations.
 *
 * Creating a conversation goes through `ensure_conversation`, which refuses
 * unless the pair have an appointment together — that rule cannot be bypassed
 * by guessing a doctor id. Sending is a plain insert because the
 * `guard_message_sender` trigger rejects any sender who is not one of the two
 * participants, so RLS plus the trigger already say everything the server
 * would otherwise have to re-check.
 */

export async function startConversationAction(
  doctorId: string,
): Promise<ServiceResult<{ conversationId: string }>> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: 'Sign in first.' };
  if (user.role !== 'patient') {
    return { ok: false, error: 'Only a patient can start a conversation.' };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('ensure_conversation', {
    p_doctor_id: doctorId,
  });

  if (error) {
    return {
      ok: false,
      error: error.message.split('\nCONTEXT:')[0].trim(),
      code: error.code,
    };
  }
  if (!data) return { ok: false, error: 'Could not open that conversation.' };

  revalidatePath('/messages');
  return { ok: true, data: { conversationId: data.id } };
}

export async function sendMessageAction(
  input: unknown,
): Promise<ServiceResult<{ messageId: string }>> {
  const parsed = messageSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Write a message first.' };
  }

  const user = await getSessionUser();
  if (!user) return { ok: false, error: 'Sign in first.' };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('messages')
    .insert({
      conversation_id: parsed.data.conversationId,
      sender_id: user.userId,
      body: parsed.data.body.trim(),
    })
    .select('id')
    .single();

  if (error) {
    if (error.code === '42501') {
      return { ok: false, error: 'You are not part of this conversation.' };
    }
    return { ok: false, error: 'Your message could not be sent. Please try again.' };
  }

  revalidatePath(`/messages/${parsed.data.conversationId}`);
  revalidatePath('/messages');

  return { ok: true, data: { messageId: data.id } };
}

/** Mark the other party's messages in this conversation as read. */
export async function markConversationReadAction(
  conversationId: string,
): Promise<ServiceResult<null>> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: 'Sign in first.' };

  const supabase = await createClient();
  const { error } = await supabase
    .from('messages')
    .update({ read_at: new Date().toISOString() })
    .eq('conversation_id', conversationId)
    // Never mark your own messages read: "read" means the recipient saw it.
    .neq('sender_id', user.userId)
    .is('read_at', null);

  if (error) return { ok: false, error: 'Could not update the conversation.' };

  revalidatePath('/messages');
  return { ok: true, data: null };
}
