import Link from 'next/link';
import { CalendarDays, Clock, MapPin, Stethoscope, Video } from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { StatusBadge } from '@/components/ui/Badge';
import { formatFee } from '@/lib/utils';
import type { AppointmentDetail } from '@/types/domain';

/** "Mon, 3 Mar 2026" */
export function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** "10:30 – 11:00" */
export function formatTimeRange(startIso: string, endIso: string) {
  const opts: Intl.DateTimeFormatOptions = {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  };
  return `${new Date(startIso).toLocaleTimeString('en-IN', opts)} – ${new Date(
    endIso,
  ).toLocaleTimeString('en-IN', opts)}`;
}

/**
 * One appointment, from whichever side is looking at it.
 *
 * `perspective` decides whose name and avatar are shown: a patient needs to
 * see the doctor, a doctor needs to see the patient. Rendering both would put
 * one party's details in front of a list they do not belong in.
 */
export function AppointmentCard({
  appointment,
  perspective,
  actions,
}: {
  appointment: AppointmentDetail;
  perspective: 'patient' | 'doctor';
  actions?: React.ReactNode;
}) {
  const isPatientView = perspective === 'patient';

  const name = isPatientView ? appointment.doctorName : appointment.patientName;
  const avatar = isPatientView ? appointment.doctorAvatarUrl : appointment.patientAvatarUrl;
  const subtitle = isPatientView
    ? (appointment.doctorSpecialty ?? 'General practice')
    : 'Patient';

  const href = isPatientView
    ? `/patient/appointments/${appointment.id}`
    : `/doctor/appointments/${appointment.id}`;

  return (
    <article className="rounded-xl border border-hairline bg-white p-5">
      <div className="flex items-start gap-4">
        <Avatar src={avatar} name={name} size="md" />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate font-semibold text-ink">
                <Link href={href} className="hover:text-brand-700">
                  {name}
                </Link>
              </h3>
              <p className="truncate text-sm text-ink-soft">{subtitle}</p>
            </div>
            <StatusBadge status={appointment.status} />
          </div>

          <dl className="mt-3 grid gap-x-5 gap-y-1.5 text-sm sm:grid-cols-2">
            <div className="flex items-center gap-2 text-ink-soft">
              <CalendarDays className="size-4 shrink-0 text-ink-muted" aria-hidden />
              <dd>{formatDate(appointment.scheduledStart)}</dd>
            </div>
            <div className="flex items-center gap-2 text-ink-soft">
              <Clock className="size-4 shrink-0 text-ink-muted" aria-hidden />
              <dd>{formatTimeRange(appointment.scheduledStart, appointment.scheduledEnd)}</dd>
            </div>
            <div className="flex items-center gap-2 text-ink-soft">
              {appointment.consultationType === 'video' ? (
                <>
                  <Video className="size-4 shrink-0 text-teal-600" aria-hidden />
                  <dd>Video consultation</dd>
                </>
              ) : (
                <>
                  <Stethoscope className="size-4 shrink-0 text-ink-muted" aria-hidden />
                  <dd>In-person visit</dd>
                </>
              )}
            </div>
            <div className="flex items-center gap-2 text-ink-soft">
              <span className="text-ink-muted" aria-hidden>
                ₹
              </span>
              <dd>{formatFee(appointment.feeAmount)}</dd>
            </div>
          </dl>

          {isPatientView && appointment.doctorClinic && (
            <p className="mt-2 flex items-start gap-2 text-sm text-ink-soft">
              <MapPin className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden />
              {appointment.doctorClinic}
            </p>
          )}

          {appointment.reasonForVisit && (
            <p className="mt-3 rounded-md bg-slate-50 px-3 py-2 text-sm text-ink-soft">
              <span className="font-semibold text-ink">Reason: </span>
              {appointment.reasonForVisit}
            </p>
          )}

          {/* Terminal states explain themselves, so nobody has to guess. */}
          {appointment.status === 'rejected' && appointment.rejectionReason && (
            <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
              <span className="font-semibold">Declined: </span>
              {appointment.rejectionReason}
            </p>
          )}
          {appointment.status === 'cancelled' && appointment.cancellationReason && (
            <p className="mt-3 rounded-md bg-slate-100 px-3 py-2 text-sm text-ink-soft">
              <span className="font-semibold text-ink">Cancelled: </span>
              {appointment.cancellationReason}
            </p>
          )}
          {appointment.status === 'completed' && appointment.doctorNote && (
            <p className="mt-3 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
              <span className="font-semibold">Doctor&apos;s note: </span>
              {appointment.doctorNote}
            </p>
          )}
        </div>
      </div>

      {actions && (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-hairline pt-4">
          {actions}
        </div>
      )}
    </article>
  );
}
