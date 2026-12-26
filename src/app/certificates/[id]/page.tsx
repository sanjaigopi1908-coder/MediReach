import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { getCertificate } from '@/services/certificate.service';
import { requireUser } from '@/lib/auth/session';
import { APP_NAME, CERTIFICATE_KIND_LABELS } from '@/config/constants';
import { env } from '@/config/env';
import { certificateDays, formatPeriod } from '@/components/domain/CertificateCard';
import { PrintButton } from '@/components/domain/PrintButton';

export const metadata: Metadata = {
  title: 'Medical certificate',
  // Never indexable. The page is behind a login, but a certificate is also not
  // something that should appear in a search result if that ever changes.
  robots: { index: false, follow: false },
};

type Params = Promise<{ id: string }>;

/*
 * There is nothing on this page worth prerendering: it is one signed-in
 * patient's document, read under their own session, and a static shell would
 * be an empty sheet of paper. Same declaration, for the same reason, as the
 * dashboard layouts.
 */
export const instant = false;

/**
 * The certificate itself, laid out to be printed or saved as a PDF.
 *
 * WHY THERE IS NO PDF GENERATOR
 *   Rendering a PDF server-side means either a headless browser in the
 *   container (which triples the image and the cold start) or a drawing
 *   library whose output has to be kept in step with this page by hand. The
 *   browser already has a correct, accessible, zero-dependency PDF writer in
 *   its print dialog, and "Save as PDF" produces a file the patient can
 *   attach anywhere. If a generated file is needed later — emailed
 *   automatically, say — that is the point to add one, and the print stylesheet
 *   below is what it should match.
 *
 *   Everything that makes the document checkable is in the document itself:
 *   the number, the issuing doctor's registration, and the address an employer
 *   can verify it at. A screenshot of this page is not more trustworthy than
 *   the verification endpoint, and nothing here pretends otherwise.
 */
export default async function CertificatePage({ params }: { params: Params }) {
  const { id } = await params;

  // requireUser, then the row: certificates_read_own is the authorisation, so
  // a stranger with the id gets `null` from the service and a 404 from here.
  await requireUser(`/certificates/${id}`);

  const certificate = await getCertificate(id);
  if (!certificate || certificate.status !== 'issued') notFound();

  const period = formatPeriod(certificate.periodStart, certificate.periodEnd);
  const days = certificateDays(certificate.periodStart, certificate.periodEnd);
  const issued = new Date(certificate.issuedAt ?? certificate.createdAt);
  const verifyUrl = `${env.NEXT_PUBLIC_SITE_URL}/verify`;

  return (
    <div className="min-h-dvh bg-slate-100 py-8 print:bg-white print:py-0">
      <div className="mx-auto max-w-3xl px-4 print:max-w-none print:px-0">
        <div className="mb-4 flex items-center justify-between gap-3 print:hidden">
          <Link
            href="/patient/certificates"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft hover:text-ink"
          >
            <ArrowLeft className="size-4" aria-hidden />
            Back
          </Link>
          <PrintButton />
        </div>

        <article className="rounded-xl bg-white p-8 shadow-sm ring-1 ring-hairline print:rounded-none print:p-0 print:shadow-none print:ring-0">
          <header className="flex items-start justify-between gap-4 border-b border-hairline pb-5">
            <div>
              <p className="text-lg font-bold tracking-tight text-brand-700">{APP_NAME}</p>
              <h1 className="mt-1 text-2xl font-bold text-ink">
                {CERTIFICATE_KIND_LABELS[certificate.kind]} certificate
              </h1>
            </div>
            <dl className="text-right text-xs">
              <dt className="text-ink-soft">Certificate number</dt>
              <dd className="font-mono text-sm font-semibold text-ink">
                {certificate.certificateNumber}
              </dd>
              <dt className="mt-2 text-ink-soft">Issued</dt>
              <dd className="text-sm text-ink">
                {issued.toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}
              </dd>
            </dl>
          </header>

          <dl className="mt-6 grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
                Patient
              </dt>
              <dd className="mt-0.5 text-base font-semibold text-ink">
                {certificate.patientName}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
                Period certified
              </dt>
              <dd className="mt-0.5 text-base font-semibold text-ink">
                {period}{' '}
                <span className="font-normal text-ink-soft">
                  ({days} {days === 1 ? 'day' : 'days'})
                </span>
              </dd>
            </div>
          </dl>

          <section className="mt-6 border-l-4 border-brand-200 pl-4">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
              Medical opinion
            </h2>
            <p className="mt-1.5 whitespace-pre-line text-base leading-relaxed text-ink">
              {certificate.clinicalStatement}
            </p>
          </section>

          <section className="mt-8 border-t border-hairline pt-5">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
              Issued by
            </h2>
            <p className="mt-1 text-base font-semibold text-ink">{certificate.doctorName}</p>
            <p className="text-sm text-ink-soft">
              {[certificate.doctorQualifications, certificate.doctorSpecialty]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <p className="mt-1 text-sm text-ink-soft">
              Registration number {certificate.doctorRegistrationNumber}
            </p>
          </section>

          <footer className="mt-8 flex items-start gap-2 border-t border-hairline pt-4 text-xs leading-relaxed text-ink-soft">
            <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
            <p>
              This certificate was issued electronically through {APP_NAME} and carries no
              handwritten signature. Anyone relying on it can confirm it is genuine at{' '}
              <span className="font-semibold text-ink">{verifyUrl}</span> using certificate number{' '}
              <span className="font-mono font-semibold text-ink">
                {certificate.certificateNumber}
              </span>
              . The check confirms who issued it, to whom, and for what period; it does not disclose
              the medical opinion above.
            </p>
          </footer>
        </article>
      </div>
    </div>
  );
}
