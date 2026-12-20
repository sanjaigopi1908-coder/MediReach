import 'server-only';
import { createClient } from '@/lib/supabase/server';
import type { ConversationSummary, Message } from '@/types/domain';

/**
 * Messaging reads.
 *
 * A conversation exists only between a patient and a doctor who have had an
 * appointment together — `ensure_conversation` enforces that, and RLS limits
 * every read here to the two participants. Messaging is explicitly NOT a
 * clinical channel: the UI says so, because a patient treating it as one
 * during an emergency is the failure mode that matters.
 */

interface ConversationRow {
  id: string;
  patient_id: string;
  doctor_id: string;
  last_message_at: string | null;
  last_message_preview: string | null;
  created_at: string;
  patient: { profile: { full_name: string; avatar_url: string | null } | null } | null;
  doctor: {
    profile: { full_name: string; avatar_url: string | null } | null;
    specialty: { name: string } | null;
  } | null;
}

const CONVERSATION_SELECT = `
  id, patient_id, doctor_id, last_message_at, last_message_preview, created_at,
  patient:patients!conversations_patient_id_fkey (
    profile:profiles!patients_id_fkey ( full_name, avatar_url )
  ),
  doctor:doctors!conversations_doctor_id_fkey (
    profile:profiles!doctors_id_fkey ( full_name, avatar_url ),
    specialty:specialties ( name )
  )
`;

export async function getConversations(
  userId: string,
  role: 'patient' | 'doctor',
): Promise<ConversationSummary[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('conversations')
    .select(CONVERSATION_SELECT)
    .eq(role === 'patient' ? 'patient_id' : 'doctor_id', userId)
    .order('last_message_at', { ascending: false, nullsFirst: false });

  if (error || !data) return [];

  const rows = data as unknown as ConversationRow[];

  // Unread counts in one round trip rather than one per conversation: fetch
  // the unread messages for every conversation at once and tally locally.
  const ids = rows.map((r) => r.id);
  const unreadByConversation = new Map<string, number>();

  if (ids.length > 0) {
    const { data: unread } = await supabase
      .from('messages')
      .select('conversation_id')
      .in('conversation_id', ids)
      .neq('sender_id', userId)
      .is('read_at', null);

    for (const row of unread ?? []) {
      unreadByConversation.set(
        row.conversation_id,
        (unreadByConversation.get(row.conversation_id) ?? 0) + 1,
      );
    }
  }

  return rows.map((row) => {
    // Each side sees the OTHER party. Showing a doctor their own name in their
    // own inbox would be useless, and showing both is a privacy leak waiting
    // to happen.
    const counterpart = role === 'patient' ? row.doctor?.profile : row.patient?.profile;

    return {
      id: row.id,
      patientId: row.patient_id,
      doctorId: row.doctor_id,
      counterpartName: counterpart?.full_name ?? 'MediReach user',
      counterpartAvatarUrl: counterpart?.avatar_url ?? null,
      counterpartRole: role === 'patient' ? 'doctor' : 'patient',
      counterpartSubtitle:
        role === 'patient' ? (row.doctor?.specialty?.name ?? 'Doctor') : 'Patient',
      lastMessageAt: row.last_message_at,
      lastMessagePreview: row.last_message_preview,
      createdAt: row.created_at,
      unreadCount: unreadByConversation.get(row.id) ?? 0,
    };
  });
}

export async function getConversation(
  conversationId: string,
): Promise<ConversationSummary | null> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;

  const { data, error } = await supabase
    .from('conversations')
    .select(CONVERSATION_SELECT)
    .eq('id', conversationId)
    .maybeSingle();

  if (error || !data) return null;

  const row = data as unknown as ConversationRow;
  const role: 'patient' | 'doctor' = row.patient_id === auth.user.id ? 'patient' : 'doctor';
  const counterpart = role === 'patient' ? row.doctor?.profile : row.patient?.profile;

  return {
    id: row.id,
    patientId: row.patient_id,
    doctorId: row.doctor_id,
    counterpartName: counterpart?.full_name ?? 'MediReach user',
    counterpartAvatarUrl: counterpart?.avatar_url ?? null,
    counterpartRole: role === 'patient' ? 'doctor' : 'patient',
    counterpartSubtitle:
      role === 'patient' ? (row.doctor?.specialty?.name ?? 'Doctor') : 'Patient',
    lastMessageAt: row.last_message_at,
    lastMessagePreview: row.last_message_preview,
    createdAt: row.created_at,
    unreadCount: 0,
  };
}

export async function getMessages(
  conversationId: string,
  limit = 100,
): Promise<Message[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('messages')
    .select('id, conversation_id, sender_id, body, read_at, created_at')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error || !data) return [];

  // Fetched newest-first so LIMIT keeps the most recent, then reversed for
  // display: a thread reads oldest at the top.
  return data
    .map((row) => ({
      id: row.id,
      conversationId: row.conversation_id,
      senderId: row.sender_id,
      body: row.body,
      readAt: row.read_at,
      createdAt: row.created_at,
    }))
    .reverse();
}
