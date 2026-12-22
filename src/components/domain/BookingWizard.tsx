'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  CalendarCheck,
  CheckCircle2,
  Clock,
  MapPin,
  Stethoscope,
  Video,
} from 'lucide-react';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Field, Textarea } from '@/components/ui/Field';
import { Alert } from '@/components/ui/Alert';
import { Spinner } from '@/components/ui/Spinner';
import { DateStrip, SlotPicker } from './SlotPicker';
import { getSlotsAction } from '@/services/availability.actions';
import { bookAppointmentAction } from '@/services/appointment.actions';
import { formatFee, cn } from '@/lib/utils';
import { RED_FLAG_SYMPTOMS, EMERGENCY_NUMBER } from '@/config/constants';
import type { ConsultationType } from '@/config/constants';
import type { TimeSlot } from '@/types/domain';

interface DoctorSummary {
  doctorId: string;
  fullName: string;
  specialtyName: string | null;
  clinicName: string | null;
  city: string | null;
  consultationFee: number;
  videoConsultationFee: number | null;
  offersVideo: boolean;
}

type Step = 'type' | 'time' | 'review';

const STEPS: { id: Step; label: string }[] = [
  { id: 'type', label: 'Consultation type' },
  { id: 'time', label: 'Date & time' },
  { id: 'review', label: 'Review & confirm' },
];

/**
 * Detect wording that describes a medical emergency.
 *
 * This is NOT triage and makes no diagnosis — it is a routing safeguard. If a
 * patient types "chest pain" into the reason box, the right response is to
 * point at emergency services, not to quietly accept a booking for next
 * Tuesday.
 */
function mentionsRedFlag(text: string): boolean {
  const haystack = text.toLowerCase();
  return RED_FLAG_SYMPTOMS.some((symptom) => haystack.includes(symptom));
}

export function BookingWizard({
  doctor,
  workingDates,
  initialType,
}: {
  doctor: DoctorSummary;
  workingDates: string[];
  initialType: ConsultationType;
}) {
  const router = useRouter();

  const [step, setStep] = React.useState<Step>('type');
  const [consultationType, setConsultationType] = React.useState<ConsultationType>(initialType);
  const [dateKey, setDateKey] = React.useState<string | null>(workingDates[0] ?? null);
  const [slots, setSlots] = React.useState<TimeSlot[]>([]);
  // Slot loading runs in a transition: `isLoadingSlots` comes from React
  // rather than a flag we set ourselves, so nothing mutates state
  // synchronously inside the effect below.
  const [isLoadingSlots, startLoadingSlots] = React.useTransition();
  const [selectedSlot, setSelectedSlot] = React.useState<string | null>(null);
  const [reason, setReason] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const fee =
    consultationType === 'video'
      ? (doctor.videoConsultationFee ?? doctor.consultationFee)
      : doctor.consultationFee;

  // Load slots whenever the date or consultation type changes.
  React.useEffect(() => {
    if (!dateKey || step !== 'time') return;

    let cancelled = false;

    startLoadingSlots(async () => {
      const result = await getSlotsAction(doctor.doctorId, dateKey, consultationType);
      // The patient may have changed date or type while this was in flight.
      if (cancelled) return;

      if (result.ok) {
        setError(null);
        setSlots(result.data);
        // A previously chosen time may no longer be offered.
        setSelectedSlot((current) =>
          current && result.data.some((s) => s.startsAt === current && s.isAvailable)
            ? current
            : null,
        );
      } else {
        setError(result.error);
        setSlots([]);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [dateKey, consultationType, doctor.doctorId, step, startLoadingSlots]);

  const redFlag = mentionsRedFlag(reason);

  async function confirm() {
    if (!selectedSlot) return;
    setSubmitting(true);
    setError(null);

    const result = await bookAppointmentAction({
      doctorId: doctor.doctorId,
      startsAt: selectedSlot,
      consultationType,
      reason: reason.trim() || undefined,
    });

    setSubmitting(false);

    if (!result.ok) {
      setError(result.error);
      // The slot was taken between render and submit: go back and refresh the
      // grid so the patient sees the current state rather than a stale one.
      if (result.code === '23505' || /just been taken|conflicts/i.test(result.error)) {
        setStep('time');
        setSelectedSlot(null);
        if (dateKey) {
          const refresh = await getSlotsAction(doctor.doctorId, dateKey, consultationType);
          if (refresh.ok) setSlots(refresh.data);
        }
      }
      return;
    }

    router.push(`/patient/appointments/${result.data.appointmentId}?booked=1`);
  }

  const stepIndex = STEPS.findIndex((s) => s.id === step);

  return (
    /*
     * minmax(0,1fr), not 1fr. A grid track sized `1fr` still has
     * `min-width: auto`, so it refuses to become narrower than its contents —
     * and the date strip's contents are a fortnight of day cards in a row.
     * The strip's own `overflow-x-auto` therefore never engaged: instead of
     * the strip scrolling inside the card, the track grew, the card grew, and
     * the whole page scrolled sideways, dragging the header and the slot grid
     * off screen with it. `min-w-0` on the column is the same fix for the
     * single-column layout below the lg breakpoint.
     */
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <div className="min-w-0">
        {/* Progress */}
        <ol className="mb-6 flex items-center gap-2" aria-label="Booking steps">
          {STEPS.map((s, i) => (
            <li key={s.id} className="flex flex-1 items-center gap-2">
              <span
                className={cn(
                  'flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                  i < stepIndex && 'bg-teal-500 text-white',
                  i === stepIndex && 'bg-brand-600 text-white',
                  i > stepIndex && 'bg-slate-200 text-ink-muted',
                )}
                aria-current={i === stepIndex ? 'step' : undefined}
              >
                {i < stepIndex ? <CheckCircle2 className="size-4" aria-hidden /> : i + 1}
              </span>
              <span
                className={cn(
                  'hidden text-sm font-semibold sm:block',
                  i === stepIndex ? 'text-ink' : 'text-ink-muted',
                )}
              >
                {s.label}
              </span>
              {i < STEPS.length - 1 && (
                <span className="h-px flex-1 bg-hairline" aria-hidden />
              )}
            </li>
          ))}
        </ol>

        {error && (
          <Alert tone="error" className="mb-5">
            {error}
          </Alert>
        )}

        {/* Step 1 — consultation type */}
        {step === 'type' && (
          <Card>
            <CardHeader>
              <CardTitle>How would you like to consult?</CardTitle>
            </CardHeader>
            <CardBody className="space-y-3">
              {(
                [
                  {
                    value: 'in_person' as const,
                    icon: <Stethoscope className="size-5" aria-hidden />,
                    title: 'In-person visit',
                    body: doctor.clinicName
                      ? `At ${doctor.clinicName}${doctor.city ? `, ${doctor.city}` : ''}`
                      : 'At the doctor’s clinic',
                    fee: doctor.consultationFee,
                    available: true,
                  },
                  {
                    value: 'video' as const,
                    icon: <Video className="size-5" aria-hidden />,
                    title: 'Video consultation',
                    body: doctor.offersVideo
                      ? 'A private room, joinable 10 minutes before your slot'
                      : 'This doctor does not offer video consultations',
                    fee: doctor.videoConsultationFee ?? doctor.consultationFee,
                    available: doctor.offersVideo,
                  },
                ]
              ).map((option) => (
                <button
                  key={option.value}
                  type="button"
                  disabled={!option.available}
                  onClick={() => setConsultationType(option.value)}
                  aria-pressed={consultationType === option.value}
                  className={cn(
                    'flex w-full items-start gap-4 rounded-lg border p-4 text-left transition-all',
                    consultationType === option.value
                      ? 'border-brand-600 bg-brand-50 ring-1 ring-brand-600'
                      : 'border-hairline bg-white hover:border-brand-300',
                    !option.available && 'cursor-not-allowed opacity-55',
                  )}
                >
                  <span
                    className={cn(
                      'flex size-10 shrink-0 items-center justify-center rounded-lg',
                      consultationType === option.value
                        ? 'bg-brand-600 text-white'
                        : 'bg-slate-100 text-ink-soft',
                    )}
                  >
                    {option.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-3">
                      <span className="font-semibold text-ink">{option.title}</span>
                      <span className="font-bold text-ink">{formatFee(option.fee)}</span>
                    </span>
                    <span className="mt-0.5 block text-sm text-ink-soft">{option.body}</span>
                  </span>
                </button>
              ))}
            </CardBody>
          </Card>
        )}

        {/* Step 2 — date & time */}
        {step === 'time' && (
          <Card>
            <CardHeader>
              <CardTitle>Choose a date and time</CardTitle>
            </CardHeader>
            <CardBody className="space-y-5">
              <DateStrip
                dates={workingDates}
                value={dateKey}
                onChange={(d) => {
                  setDateKey(d);
                  setSelectedSlot(null);
                }}
              />

              {isLoadingSlots ? (
                <div className="flex items-center justify-center gap-3 py-10">
                  <Spinner />
                  <span className="text-sm text-ink-soft">Checking availability…</span>
                </div>
              ) : (
                <SlotPicker
                  slots={slots}
                  value={selectedSlot}
                  onChange={setSelectedSlot}
                  disabled={submitting}
                />
              )}

              <p className="text-xs leading-relaxed text-ink-muted">
                Availability comes from the doctor&apos;s own published hours. A slot is only held
                once you confirm — if someone books it first, you will be told and can pick again.
              </p>
            </CardBody>
          </Card>
        )}

        {/* Step 3 — review */}
        {step === 'review' && selectedSlot && (
          <Card>
            <CardHeader>
              <CardTitle>Review your appointment</CardTitle>
            </CardHeader>
            <CardBody className="space-y-5">
              <dl className="divide-y divide-hairline rounded-lg bg-slate-50 px-4">
                {[
                  { label: 'Doctor', value: doctor.fullName },
                  { label: 'Specialty', value: doctor.specialtyName ?? 'General practice' },
                  {
                    label: 'Type',
                    value:
                      consultationType === 'video' ? 'Video consultation' : 'In-person visit',
                  },
                  {
                    label: 'When',
                    value: new Date(selectedSlot).toLocaleString('en-IN', {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: false,
                    }),
                  },
                  { label: 'Fee', value: formatFee(fee) },
                ].map((row) => (
                  <div key={row.label} className="flex justify-between gap-4 py-2.5 text-sm">
                    <dt className="text-ink-soft">{row.label}</dt>
                    <dd className="text-right font-semibold text-ink">{row.value}</dd>
                  </div>
                ))}
              </dl>

              <Field
                label="Reason for the consultation"
                htmlFor="reason"
                hint="Optional — it helps the doctor prepare"
              >
                <Textarea
                  id="reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={500}
                  rows={3}
                  placeholder="e.g. Persistent cough for two weeks"
                />
              </Field>

              {/*
                Routing safeguard, not triage: never let someone describing a
                life-threatening symptom sit in a booking queue.
              */}
              {redFlag && (
                <Alert tone="error" title="This may be a medical emergency">
                  What you have described can need immediate medical attention.{' '}
                  <strong>
                    Call {EMERGENCY_NUMBER} now rather than waiting for this appointment.
                  </strong>{' '}
                  MediReach cannot assess symptoms, and an appointment is not a substitute for
                  emergency care.
                  <span className="mt-2 block">
                    <a
                      href={`tel:${EMERGENCY_NUMBER}`}
                      className="inline-flex h-9 items-center rounded-lg bg-emergency px-4 text-sm font-bold text-white"
                    >
                      Call {EMERGENCY_NUMBER}
                    </a>
                  </span>
                </Alert>
              )}

              <Alert tone="info">
                The doctor must accept this request before it is confirmed. You will be notified
                either way, and you can cancel at any time before the appointment.
              </Alert>
            </CardBody>
          </Card>
        )}

        {/* Navigation */}
        <div className="mt-5 flex items-center justify-between gap-3">
          <Button
            variant="ghost"
            onClick={() => setStep(STEPS[Math.max(0, stepIndex - 1)].id)}
            disabled={stepIndex === 0 || submitting}
          >
            <ArrowLeft className="size-4.5" aria-hidden />
            Back
          </Button>

          {step !== 'review' ? (
            <Button
              onClick={() => setStep(STEPS[stepIndex + 1].id)}
              disabled={step === 'time' && !selectedSlot}
            >
              Continue
            </Button>
          ) : (
            <Button onClick={confirm} loading={submitting} size="lg">
              <CalendarCheck className="size-4.5" aria-hidden />
              Confirm appointment
            </Button>
          )}
        </div>
      </div>

      {/* Summary rail */}
      <aside className="lg:sticky lg:top-20 lg:self-start">
        <Card>
          <CardBody className="space-y-3 text-sm">
            <p className="font-semibold text-ink">{doctor.fullName}</p>
            <p className="text-brand-700">{doctor.specialtyName ?? 'General practice'}</p>

            {doctor.clinicName && (
              <p className="flex items-start gap-2 text-ink-soft">
                <MapPin className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden />
                {doctor.clinicName}
                {doctor.city ? `, ${doctor.city}` : ''}
              </p>
            )}

            {selectedSlot && (
              <p className="flex items-start gap-2 text-ink-soft">
                <Clock className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden />
                {new Date(selectedSlot).toLocaleString('en-IN', {
                  weekday: 'short',
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: false,
                })}
              </p>
            )}

            <div className="flex items-center justify-between border-t border-hairline pt-3">
              <span className="text-ink-soft">Total</span>
              <span className="text-lg font-bold text-ink">{formatFee(fee)}</span>
            </div>
            <p className="text-xs text-ink-muted">
              Payment is settled with the doctor. No card details are collected here.
            </p>
          </CardBody>
        </Card>
      </aside>
    </div>
  );
}
