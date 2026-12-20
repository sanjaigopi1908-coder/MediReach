import 'server-only';
import { createClient } from '@/lib/supabase/server';
import type { ServiceResult, VideoConsultation } from '@/types/domain';

/**
 * Video consultation room access.
 *
 * `get_consultation_room` is the only way in, and it is the authority: it
 * verifies the caller is a participant, the appointment is a CONFIRMED video
 * appointment, and that now() falls inside the join window (from 10 minutes
 * before the start to 30 minutes after the end). The UI repeats those rules
 * only to explain itself — hiding the Join button is cosmetic, the RPC is what
 * actually refuses.
 */
export async function getConsultationRoom(
  appointmentId: string,
): Promise<ServiceResult<VideoConsultation>> {
  const supabase = await createClient();

  const { data, error } = await supabase.rpc('get_consultation_room', {
    p_appointment_id: appointmentId,
  });

  if (error) {
    return {
      ok: false,
      error: error.message.split('\nCONTEXT:')[0].trim(),
      code: error.code,
    };
  }
  if (!data) return { ok: false, error: 'That consultation room is not available.' };

  return {
    ok: true,
    data: {
      id: data.id,
      appointmentId: data.appointment_id,
      roomName: data.room_name,
      provider: data.provider,
      startedAt: data.started_at,
      endedAt: data.ended_at,
      durationSeconds: data.duration_seconds,
      patientJoinedAt: data.patient_joined_at,
      doctorJoinedAt: data.doctor_joined_at,
    },
  };
}
