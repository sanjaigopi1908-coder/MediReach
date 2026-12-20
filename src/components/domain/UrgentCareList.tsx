'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Clock, Crosshair, Video } from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { Dialog } from '@/components/ui/Dialog';
import { Field, Textarea } from '@/components/ui/Field';
import { startUrgentConsultationAction } from '@/services/urgent.actions';
import { useNow } from '@/lib/hooks/useNow';
import { formatDistance } from '@/lib/utils';
import { URGENT_CONSULTATION_MINUTES } from '@/config/constants';
import type { UrgentCareDoctor } from '@/types/domain';

/** Minutes of on-call window left, floored at zero. */
function minutesLeft(iso: string, now: number) {
  return Math.max(0, Math.round((new Date(iso).getTime() - now) / 60_000));
}

/**
 * The list of doctors who can take a video call right now, and the button
 * that starts one.
 *
 * A client component because the remaining on-call time counts down, and
 * because starting a consultation must be a deliberate click rather than
 * something a link prefetch could trigger.
 */
export function UrgentCareList({
  doctors,
  signedInAsPatient,
}: {
  doctors: UrgentCareDoctor[];
  signedInAsPatient: boolean;
}) {
  const router = useRouter();
  const [chosen, setChosen] = React.useState<UrgentCareDoctor | null>(null);
  const [reason, setReason] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // null until mounted — see useNow: the server cannot render a clock.
  const now = useNow(30_000);

  async function start() {
    if (!chosen) return;
    setBusy(true);
    setError(null);

    const result = await startUrgentConsultationAction(chosen.doctorId, reason);

    if (!result.ok) {
      setError(result.error);
      setBusy(false);
      // The list is stale if the doctor went off call or got taken.
      router.refresh();
      return;
    }

    router.push(`/consultation/${result.data.appointmentId}`);
  }

  if (doctors.length === 0) {
    return (
      <Alert tone="info" title="No doctor is on call at the moment">
        Doctors mark themselves available for immediate consultations when they can take one,
        and none has right now. If this cannot wait, go to the nearest hospital — and if it is
        an emergency, call 112.
      </Alert>
    );
  }

  return (
    <>
      <ul className="grid gap-3">
        {doctors.map((doctor) => {
          const left = now === null ? null : minutesLeft(doctor.availableUntil, now);

          return (
            <li
              key={doctor.doctorId}
              className="flex flex-wrap items-center gap-4 rounded-xl border border-hairline bg-white p-4"
            >
              <Avatar src={doctor.avatarUrl} name={doctor.fullName} />

              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-ink">{doctor.fullName}</p>
                <p className="truncate text-sm text-ink-soft">
                  {doctor.specialtyName ?? 'General physician'}
                  {doctor.experienceYears > 0 && ` · ${doctor.experienceYears} yrs`}
                  {doctor.ratingCount > 0 &&
                    ` · ${doctor.ratingAverage.toFixed(1)}★ (${doctor.ratingCount})`}
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                  <span className="inline-flex items-center gap-1 font-semibold text-teal-700">
                    <span className="size-1.5 rounded-full bg-teal-500" aria-hidden />
                    Available now
                  </span>
                  {left !== null && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="size-3.5" aria-hidden />
                      for {left} more min
                    </span>
                  )}
                  {doctor.distanceKm !== null && (
                    <span className="inline-flex items-center gap-1">
                      <Crosshair className="size-3.5" aria-hidden />
                      {formatDistance(doctor.distanceKm)} away
                    </span>
                  )}
                  {doctor.city && <span>{doctor.city}</span>}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-3">
                <span className="text-sm font-semibold text-ink">
                  ₹{doctor.videoConsultationFee.toLocaleString('en-IN')}
                </span>
                <Button
                  size="sm"
                  onClick={() => {
                    setChosen(doctor);
                    setReason('');
                    setError(null);
                  }}
                  disabled={!signedInAsPatient}
                >
                  <Video className="size-4" aria-hidden />
                  Start call
                </Button>
              </div>
            </li>
          );
        })}
      </ul>

      {!signedInAsPatient && (
        <Alert tone="info" className="mt-4">
          Sign in with a patient account to start a consultation.
        </Alert>
      )}

      <Dialog
        open={chosen !== null}
        onClose={() => !busy && setChosen(null)}
        title={`Start a video consultation with ${chosen?.fullName ?? ''}?`}
        description={`The call begins straight away and is scheduled for ${URGENT_CONSULTATION_MINUTES} minutes.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setChosen(null)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={start} disabled={busy}>
              {busy ? 'Starting…' : 'Start now'}
            </Button>
          </>
        }
      >
        <Alert tone="warning" className="mb-4">
          If this is a medical emergency — chest pain, trouble breathing, severe bleeding,
          stroke signs, or someone who cannot be woken — <strong>hang up and call 112</strong>.
          A video call cannot send an ambulance.
        </Alert>

        <Field label="What is the problem?" htmlFor="urgent-reason">
          <Textarea
            id="urgent-reason"
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Briefly — it saves time once the call starts."
            maxLength={500}
          />
        </Field>

        {error && (
          <Alert tone="error" className="mt-3">
            {error}
          </Alert>
        )}
      </Dialog>
    </>
  );
}

