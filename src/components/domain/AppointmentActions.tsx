'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Ban, CheckCircle2, MessageSquare, Star, Video, XCircle } from 'lucide-react';
import { Button, LinkButton } from '@/components/ui/Button';
import { Dialog, ConfirmDialog } from '@/components/ui/Dialog';
import { Field, Textarea } from '@/components/ui/Field';
import { Alert } from '@/components/ui/Alert';
import {
  cancelAppointmentAction,
  completeAppointmentAction,
  respondToAppointmentAction,
  submitReviewAction,
} from '@/services/appointment.actions';
import { CANCELLATION_WINDOW_MINUTES } from '@/config/constants';
import type { AppointmentDetail } from '@/types/domain';
import { cn } from '@/lib/utils';

/** Minutes until an appointment starts; negative once it has begun. */
function minutesUntil(iso: string) {
  return (new Date(iso).getTime() - Date.now()) / 60_000;
}

/* -------------------------------------------------------------------------- */
/* Patient actions                                                            */
/* -------------------------------------------------------------------------- */

export function PatientAppointmentActions({
  appointment,
}: {
  appointment: AppointmentDetail;
}) {
  const router = useRouter();
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [reviewOpen, setReviewOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [reason, setReason] = React.useState('');

  const canCancel = ['pending', 'confirmed'].includes(appointment.status);
  const minutesLeft = minutesUntil(appointment.scheduledStart);
  const lateCancellation = canCancel && minutesLeft < CANCELLATION_WINDOW_MINUTES;

  const canJoinVideo =
    appointment.status === 'confirmed' &&
    appointment.consultationType === 'video' &&
    minutesLeft <= 10 &&
    minutesUntil(appointment.scheduledEnd) > -30;

  const canReview = appointment.status === 'completed' && !appointment.hasReview;

  async function cancel() {
    setBusy(true);
    setError(null);
    const result = await cancelAppointmentAction({
      appointmentId: appointment.id,
      reason: reason.trim() || undefined,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setCancelOpen(false);
    router.refresh();
  }

  return (
    <>
      {error && (
        <Alert tone="error" className="w-full">
          {error}
        </Alert>
      )}

      {canJoinVideo && (
        <LinkButton href={`/consultation/${appointment.id}`} variant="secondary" size="sm">
          <Video className="size-4" aria-hidden />
          Join consultation
        </LinkButton>
      )}

      {appointment.status === 'confirmed' && (
        <LinkButton href={`/messages?doctor=${appointment.doctorId}`} variant="outline" size="sm">
          <MessageSquare className="size-4" aria-hidden />
          Message
        </LinkButton>
      )}

      {canReview && (
        <Button variant="outline" size="sm" onClick={() => setReviewOpen(true)}>
          <Star className="size-4" aria-hidden />
          Write a review
        </Button>
      )}

      {canCancel && (
        <Button variant="ghost" size="sm" onClick={() => setCancelOpen(true)}>
          <Ban className="size-4" aria-hidden />
          Cancel
        </Button>
      )}

      <Dialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="Cancel this appointment?"
        description="The doctor will be notified and the slot released."
        footer={
          <>
            <Button variant="outline" onClick={() => setCancelOpen(false)} disabled={busy}>
              Keep appointment
            </Button>
            <Button variant="danger" onClick={cancel} loading={busy}>
              Cancel appointment
            </Button>
          </>
        }
      >
        {lateCancellation && (
          <Alert tone="warning" className="mb-4">
            This appointment starts in under {CANCELLATION_WINDOW_MINUTES / 60} hours. Cancelling
            this late means the doctor may not be able to offer the slot to anyone else.
          </Alert>
        )}
        <Field label="Reason (optional)" htmlFor="cancel-reason">
          <Textarea
            id="cancel-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            maxLength={300}
            placeholder="Let the doctor know why, if you would like to"
          />
        </Field>
      </Dialog>

      <ReviewDialog
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        appointmentId={appointment.id}
        doctorName={appointment.doctorName}
      />
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Review dialog                                                              */
/* -------------------------------------------------------------------------- */

function ReviewDialog({
  open,
  onClose,
  appointmentId,
  doctorName,
}: {
  open: boolean;
  onClose: () => void;
  appointmentId: string;
  doctorName: string;
}) {
  const router = useRouter();
  const [rating, setRating] = React.useState(0);
  const [comment, setComment] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function submit() {
    if (rating < 1) {
      setError('Choose a rating from 1 to 5.');
      return;
    }
    setBusy(true);
    setError(null);
    const result = await submitReviewAction({
      appointmentId,
      rating,
      comment: comment.trim() || undefined,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onClose();
    router.refresh();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Review your consultation with ${doctorName}`}
      description="Only patients who attended can review, and only once."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} loading={busy}>
            Submit review
          </Button>
        </>
      }
    >
      {error && (
        <Alert tone="error" className="mb-4">
          {error}
        </Alert>
      )}

      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-ink-soft">Your rating</legend>
        <div className="flex gap-1" role="radiogroup" aria-label="Rating out of 5">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={`${n} out of 5`}
              onClick={() => setRating(n)}
              className="rounded p-1 transition-transform hover:scale-110"
            >
              <Star
                className={cn(
                  'size-7',
                  n <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300',
                )}
                aria-hidden
              />
            </button>
          ))}
        </div>
      </fieldset>

      <Field label="Your comments (optional)" htmlFor="review-comment" className="mt-4">
        <Textarea
          id="review-comment"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          rows={4}
          maxLength={2000}
          placeholder="How was the consultation?"
        />
      </Field>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/* Doctor actions                                                             */
/* -------------------------------------------------------------------------- */

export function DoctorAppointmentActions({
  appointment,
}: {
  appointment: AppointmentDetail;
}) {
  const router = useRouter();
  const [declineOpen, setDeclineOpen] = React.useState(false);
  const [completeOpen, setCompleteOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [reason, setReason] = React.useState('');
  const [note, setNote] = React.useState('');

  const isPending = appointment.status === 'pending';
  const isConfirmed = appointment.status === 'confirmed';
  const hasStarted = minutesUntil(appointment.scheduledStart) <= 0;

  const canJoinVideo =
    isConfirmed &&
    appointment.consultationType === 'video' &&
    minutesUntil(appointment.scheduledStart) <= 10 &&
    minutesUntil(appointment.scheduledEnd) > -30;

  async function respond(accept: boolean) {
    if (!accept && reason.trim().length === 0) {
      setError('Give the patient a reason for declining.');
      return;
    }
    setBusy(true);
    setError(null);
    const result = await respondToAppointmentAction({
      appointmentId: appointment.id,
      accept,
      reason: accept ? undefined : reason.trim(),
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setDeclineOpen(false);
    router.refresh();
  }

  async function complete() {
    setBusy(true);
    setError(null);
    const result = await completeAppointmentAction(appointment.id, note);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setCompleteOpen(false);
    router.refresh();
  }

  return (
    <>
      {error && (
        <Alert tone="error" className="w-full">
          {error}
        </Alert>
      )}

      {isPending && (
        <>
          <Button size="sm" onClick={() => respond(true)} loading={busy}>
            <CheckCircle2 className="size-4" aria-hidden />
            Accept
          </Button>
          <Button variant="outline" size="sm" onClick={() => setDeclineOpen(true)}>
            <XCircle className="size-4" aria-hidden />
            Decline
          </Button>
        </>
      )}

      {canJoinVideo && (
        <LinkButton href={`/consultation/${appointment.id}`} variant="secondary" size="sm">
          <Video className="size-4" aria-hidden />
          Start consultation
        </LinkButton>
      )}

      {isConfirmed && hasStarted && (
        <Button variant="secondary" size="sm" onClick={() => setCompleteOpen(true)}>
          <CheckCircle2 className="size-4" aria-hidden />
          Mark completed
        </Button>
      )}

      {isConfirmed && (
        <LinkButton
          href={`/messages?patient=${appointment.patientId}`}
          variant="outline"
          size="sm"
        >
          <MessageSquare className="size-4" aria-hidden />
          Message
        </LinkButton>
      )}

      <Dialog
        open={declineOpen}
        onClose={() => setDeclineOpen(false)}
        title="Decline this request?"
        description="The patient will see your reason, so make it something useful."
        footer={
          <>
            <Button variant="outline" onClick={() => setDeclineOpen(false)} disabled={busy}>
              Go back
            </Button>
            <Button variant="danger" onClick={() => respond(false)} loading={busy}>
              Decline request
            </Button>
          </>
        }
      >
        <Field label="Reason" htmlFor="decline-reason" required>
          <Textarea
            id="decline-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            maxLength={300}
            placeholder="e.g. I am away that week — please book from the 14th onwards"
          />
        </Field>
      </Dialog>

      <ConfirmDialog
        open={completeOpen}
        onClose={() => setCompleteOpen(false)}
        onConfirm={complete}
        title="Mark this appointment completed?"
        confirmLabel="Mark completed"
        tone="primary"
        loading={busy}
        message={
          <>
            <p className="mb-3">
              This finalises the appointment and lets the patient leave a review. It cannot be
              undone.
            </p>
            <Field label="Note for the patient (optional)" htmlFor="complete-note">
              <Textarea
                id="complete-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={3}
                placeholder="Follow-up advice, prescriptions discussed, next steps"
              />
            </Field>
          </>
        }
      />
    </>
  );
}
