'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Mic,
  MicOff,
  PhoneOff,
  Video as VideoIcon,
  VideoOff,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { Spinner } from '@/components/ui/Spinner';
import { recordJoinAction, recordLeaveAction } from '@/services/consultation.actions';
import { EMERGENCY_NUMBER } from '@/config/constants';
import { cn } from '@/lib/utils';
import type { VideoConsultation } from '@/types/domain';

type MediaState = 'idle' | 'requesting' | 'live' | 'denied' | 'unsupported' | 'error';

/**
 * Video consultation room.
 *
 * WHAT IS REAL HERE: the local media pipeline. getUserMedia acquires the
 * camera and microphone, the local preview is a live MediaStream, the
 * mute/camera toggles flip real MediaStreamTrack.enabled, leaving stops every
 * track, and join/leave timestamps are persisted.
 *
 * WHAT IS NOT: the remote participant. Carrying another person's audio and
 * video needs signalling and TURN relays from a provider (Agora, Daily, or a
 * self-hosted SFU). Until `provider` is something other than 'demo' there is
 * no remote peer, and this component says so plainly rather than rendering a
 * placeholder tile that could be mistaken for a doctor who has not actually
 * arrived. Showing a fake participant in a medical consultation would be the
 * worst kind of convincing lie.
 */
export function VideoConsultationRoom({
  consultation,
  appointment,
  role,
}: {
  consultation: VideoConsultation;
  appointment: {
    id: string;
    counterpartName: string;
    scheduledStart: string;
    scheduledEnd: string;
  };
  role: 'patient' | 'doctor';
}) {
  const router = useRouter();
  const localVideoRef = React.useRef<HTMLVideoElement>(null);
  const streamRef = React.useRef<MediaStream | null>(null);

  const [mediaState, setMediaState] = React.useState<MediaState>('idle');
  const [mediaError, setMediaError] = React.useState<string | null>(null);
  const [micOn, setMicOn] = React.useState(true);
  const [cameraOn, setCameraOn] = React.useState(true);
  const [leaving, setLeaving] = React.useState(false);
  const [elapsed, setElapsed] = React.useState(0);

  const isDemoProvider = consultation.provider === 'demo';

  /** Stop every track. Called on leave and on unmount. */
  const stopMedia = React.useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
  }, []);

  // Release the camera when the component goes away, however it goes away.
  // Without this the camera light stays on after navigating off the page,
  // which is both alarming and a genuine privacy problem.
  React.useEffect(() => stopMedia, [stopMedia]);

  async function startMedia() {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMediaState('unsupported');
      setMediaError(
        'This browser cannot access a camera. Use a recent version of Chrome, Edge, Firefox or Safari over HTTPS.',
      );
      return;
    }

    setMediaState('requesting');
    setMediaError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
        audio: { echoCancellation: true, noiseSuppression: true },
      });

      streamRef.current = stream;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      setMediaState('live');

      await recordJoinAction(consultation.id);
    } catch (cause) {
      const name = cause instanceof DOMException ? cause.name : '';

      if (name === 'NotAllowedError' || name === 'SecurityError') {
        setMediaState('denied');
        setMediaError(
          'Camera and microphone permission was denied. Allow access in your browser’s site settings, then try again.',
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setMediaState('error');
        setMediaError('No camera or microphone was found on this device.');
      } else if (name === 'NotReadableError') {
        setMediaState('error');
        setMediaError(
          'Your camera is already in use by another application. Close it and try again.',
        );
      } else {
        setMediaState('error');
        setMediaError('Could not start your camera. Check your device and try again.');
      }
    }
  }

  // Session timer, started once media is live.
  React.useEffect(() => {
    if (mediaState !== 'live') return;
    const id = setInterval(() => setElapsed((v) => v + 1), 1000);
    return () => clearInterval(id);
  }, [mediaState]);

  function toggleMic() {
    const tracks = streamRef.current?.getAudioTracks() ?? [];
    const next = !micOn;
    tracks.forEach((track) => {
      track.enabled = next;
    });
    setMicOn(next);
  }

  function toggleCamera() {
    const tracks = streamRef.current?.getVideoTracks() ?? [];
    const next = !cameraOn;
    tracks.forEach((track) => {
      track.enabled = next;
    });
    setCameraOn(next);
  }

  async function leave() {
    setLeaving(true);
    stopMedia();
    await recordLeaveAction(consultation.id);
    const home = role === 'doctor' ? '/doctor/appointments' : '/patient/appointments';
    router.push(`${home}`);
  }

  const minutes = String(Math.floor(elapsed / 60)).padStart(2, '0');
  const seconds = String(elapsed % 60).padStart(2, '0');

  return (
    <div className="space-y-4">
      {/* Stage */}
      <div className="overflow-hidden rounded-xl bg-slate-900">
        <div className="relative aspect-video">
          {/*
            The remote tile. With no signalling provider configured there is
            genuinely nobody to show, and this states that instead of
            pretending to connect.
          */}
          <div className="absolute inset-0 flex items-center justify-center p-6 text-center">
            {isDemoProvider ? (
              <div className="max-w-md">
                <p className="text-sm font-semibold text-slate-200">
                  Demonstration mode — no remote connection
                </p>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">
                  Your own camera and microphone are working below, and your attendance is being
                  recorded. Carrying {appointment.counterpartName}&apos;s audio and video needs a
                  signalling service and TURN relay (Agora, Daily or a self-hosted SFU), which is
                  not configured on this deployment, so no remote stream exists to show you.
                </p>
              </div>
            ) : (
              <div className="flex items-center gap-3 text-slate-300">
                <Spinner />
                <span className="text-sm">Waiting for {appointment.counterpartName} to join…</span>
              </div>
            )}
          </div>

          {/* Local preview */}
          <div className="absolute right-4 bottom-4 w-36 overflow-hidden rounded-lg border-2 border-slate-700 bg-slate-800 shadow-lg sm:w-48">
            <div className="relative aspect-video">
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className={cn(
                  'size-full object-cover',
                  // Mirrored: people expect their own preview to behave like
                  // a mirror. The transmitted stream is unaffected.
                  '-scale-x-100',
                  (!cameraOn || mediaState !== 'live') && 'invisible',
                )}
              />
              {(!cameraOn || mediaState !== 'live') && (
                <div className="absolute inset-0 flex items-center justify-center">
                  <VideoOff className="size-6 text-slate-500" aria-hidden />
                </div>
              )}
              <span className="absolute bottom-1 left-1.5 text-[0.625rem] font-semibold text-white/80">
                You
              </span>
            </div>
          </div>

          {mediaState === 'live' && (
            <span className="absolute top-4 left-4 flex items-center gap-1.5 rounded-full bg-black/50 px-2.5 py-1 text-xs font-semibold text-white">
              <span className="size-2 animate-pulse rounded-full bg-red-500" aria-hidden />
              {minutes}:{seconds}
            </span>
          )}
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center justify-center gap-3 border-t border-slate-800 px-4 py-4">
          {mediaState !== 'live' ? (
            <Button
              onClick={startMedia}
              loading={mediaState === 'requesting'}
              size="lg"
              disabled={mediaState === 'unsupported'}
            >
              <VideoIcon className="size-5" aria-hidden />
              {mediaState === 'denied' || mediaState === 'error'
                ? 'Try again'
                : 'Start camera and join'}
            </Button>
          ) : (
            <>
              <button
                type="button"
                onClick={toggleMic}
                aria-pressed={!micOn}
                aria-label={micOn ? 'Mute microphone' : 'Unmute microphone'}
                className={cn(
                  'flex size-12 items-center justify-center rounded-full transition-colors',
                  micOn
                    ? 'bg-slate-700 text-white hover:bg-slate-600'
                    : 'bg-red-600 text-white hover:bg-red-700',
                )}
              >
                {micOn ? (
                  <Mic className="size-5" aria-hidden />
                ) : (
                  <MicOff className="size-5" aria-hidden />
                )}
              </button>

              <button
                type="button"
                onClick={toggleCamera}
                aria-pressed={!cameraOn}
                aria-label={cameraOn ? 'Turn camera off' : 'Turn camera on'}
                className={cn(
                  'flex size-12 items-center justify-center rounded-full transition-colors',
                  cameraOn
                    ? 'bg-slate-700 text-white hover:bg-slate-600'
                    : 'bg-red-600 text-white hover:bg-red-700',
                )}
              >
                {cameraOn ? (
                  <VideoIcon className="size-5" aria-hidden />
                ) : (
                  <VideoOff className="size-5" aria-hidden />
                )}
              </button>

              <button
                type="button"
                onClick={leave}
                disabled={leaving}
                aria-label="Leave the consultation"
                className="flex h-12 items-center gap-2 rounded-full bg-red-600 px-6 font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
              >
                <PhoneOff className="size-5" aria-hidden />
                Leave
              </button>
            </>
          )}
        </div>
      </div>

      {mediaError && (
        <Alert tone={mediaState === 'denied' ? 'warning' : 'error'} title="Camera unavailable">
          {mediaError}
        </Alert>
      )}

      {/* Clinical safety notice — not dismissible. */}
      <div className="rounded-xl border border-red-200 bg-red-50 p-4">
        <p className="flex items-start gap-2.5 text-sm leading-relaxed text-ink-soft">
          <AlertTriangle className="mt-0.5 size-4.5 shrink-0 text-emergency" aria-hidden />
          <span>
            <strong className="text-emergency">
              A video consultation is not emergency care.
            </strong>{' '}
            If this becomes an emergency, end the call and dial {EMERGENCY_NUMBER}. A remote
            consultation cannot replace a physical examination, and your doctor may ask you to be
            seen in person.
          </span>
        </p>
      </div>
    </div>
  );
}
