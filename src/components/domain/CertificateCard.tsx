import Link from 'next/link';
import { CalendarRange, FileCheck2, Hash } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import {
  CERTIFICATE_KIND_LABELS,
  CERTIFICATE_STATUS_LABEL,
  CERTIFICATE_STATUS_TONE,
} from '@/config/constants';
import type { MedicalCertificate } from '@/types/domain';

/** "14 Mar 2026", or a range written without repeating the year twice. */
export function formatPeriod(start: string, end: string): string {
  const fmt = (iso: string, withYear: boolean) =>
    new Date(`${iso}T12:00:00`).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      ...(withYear ? { year: 'numeric' } : {}),
    });

  if (start === end) return fmt(start, true);
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  return `${fmt(start, !sameYear)} – ${fmt(end, true)}`;
}

export function certificateDays(start: string, end: string): number {
  return (
    Math.round(
      (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000,
    ) + 1
  );
}

/**
 * One certificate or open request, as the patient sees it.
 *
 * The number is shown only when the status is `issued`, because the database
 * only allocates one then — a number on a declined request would be the single
 * most misleading thing this card could display.
 */
export function CertificateCard({
  certificate,
  actions,
}: {
  certificate: MedicalCertificate;
  actions?: React.ReactNode;
}) {
  const days = certificateDays(certificate.periodStart, certificate.periodEnd);

  return (
    <article className="rounded-xl border border-hairline bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-ink">
            {CERTIFICATE_KIND_LABELS[certificate.kind]}
          </h3>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-soft">
            <CalendarRange className="size-4" aria-hidden />
            {formatPeriod(certificate.periodStart, certificate.periodEnd)}
            <span aria-hidden>·</span>
            {days} {days === 1 ? 'day' : 'days'}
          </p>
        </div>
        <Badge tone={CERTIFICATE_STATUS_TONE[certificate.status]}>
          {CERTIFICATE_STATUS_LABEL[certificate.status]}
        </Badge>
      </div>

      {certificate.status === 'issued' && certificate.clinicalStatement && (
        <p className="mt-3 border-l-2 border-emerald-300 pl-3 text-sm text-ink">
          {certificate.clinicalStatement}
        </p>
      )}

      {certificate.status === 'rejected' && certificate.doctorNote && (
        <p className="mt-3 border-l-2 border-red-300 pl-3 text-sm text-ink">
          <span className="font-semibold">Your doctor said: </span>
          {certificate.doctorNote}
        </p>
      )}

      {certificate.status === 'requested' && (
        <p className="mt-3 text-sm text-ink-soft">
          <span className="font-semibold">You asked for: </span>
          {certificate.reason}
        </p>
      )}

      {certificate.certificateNumber && (
        <p className="mt-3 flex items-center gap-1.5 font-mono text-xs text-ink-soft">
          <Hash className="size-3.5" aria-hidden />
          {certificate.certificateNumber}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {certificate.status === 'issued' && (
          <Link
            href={`/certificates/${certificate.id}`}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline"
          >
            <FileCheck2 className="size-4" aria-hidden />
            Open the certificate
          </Link>
        )}
        {actions}
      </div>
    </article>
  );
}
