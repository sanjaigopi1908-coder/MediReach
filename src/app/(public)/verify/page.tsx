import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CheckCircle2, SearchX, ShieldCheck } from 'lucide-react';
import { Container } from '@/components/ui/Container';
import { Alert } from '@/components/ui/Alert';
import { LoadingBlock } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { verifyCertificate } from '@/services/certificate.service';
import { certificateNumberSchema } from '@/lib/validation/schemas';
import { formatPeriod } from '@/components/domain/CertificateCard';
import { APP_NAME, CERTIFICATE_KIND_LABELS } from '@/config/constants';

export const metadata: Metadata = {
  title: 'Verify a medical certificate',
  description:
    'Confirm that a MediReach medical certificate is genuine: who issued it, to whom, and for what period.',
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * The public authenticity check, for an employer or a school office holding a
 * printout.
 *
 * A GET form with no client JavaScript, on purpose: the result is a shareable
 * URL that can be forwarded to whoever actually needs to see it, and the page
 * works for someone who has never signed in and never will.
 *
 * WHAT IT DOES NOT SHOW
 *   The medical opinion. Confirming a document is real does not require
 *   telling the person who typed the number in why it was issued, and an
 *   employer is not entitled to a diagnosis. verify_medical_certificate() does
 *   not return one, so this page could not leak it even if it tried.
 */
/**
 * The form and its answer together, because both need the number from the
 * query string and this route is prerendered: reading searchParams outside a
 * Suspense boundary makes the whole page blocking, which for a page that is
 * mostly static text would be a needless regression. The heading above renders
 * from the static shell; this part streams in.
 */
async function Lookup({ searchParams }: { searchParams: SearchParams }) {
  const search = await searchParams;
  const raw = typeof search.number === 'string' ? search.number : '';

  return (
    <>
      {/* GET, so the answer is a URL that can be forwarded to whoever needs it. */}
      <form method="get" className="mt-6 flex flex-wrap items-end gap-3">
        <div className="min-w-64 flex-1">
          <Field label="Certificate number" htmlFor="number">
            <Input
              id="number"
              name="number"
              defaultValue={raw}
              placeholder="MR-2026-4F7KQ2XB"
              autoComplete="off"
              spellCheck={false}
              className="font-mono uppercase"
            />
          </Field>
        </div>
        <Button type="submit">Check it</Button>
      </form>

      <Result raw={raw} />
    </>
  );
}

async function Result({ raw }: { raw: string }) {
  if (!raw.trim()) return null;

  const parsed = certificateNumberSchema.safeParse(raw);
  if (!parsed.success) {
    return (
      <Alert tone="warning" title="That does not look like a certificate number" className="mt-6">
        A {APP_NAME} certificate number looks like <span className="font-mono">MR-2026-4F7KQ2XB</span>
        . Check it against the printout, including the dashes.
      </Alert>
    );
  }

  const certificate = await verifyCertificate(parsed.data);

  if (!certificate) {
    return (
      <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold text-red-900">
          <SearchX className="size-5" aria-hidden />
          No certificate with that number
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-red-900">
          Nothing was issued under <span className="font-mono">{parsed.data}</span>. Either the
          number was typed incorrectly, or this document was not issued by {APP_NAME}. We do not
          tell you which — a number that was never issued and one that was declined look the same
          here, deliberately.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-6">
      <h2 className="flex items-center gap-2 text-lg font-bold text-emerald-900">
        <CheckCircle2 className="size-5" aria-hidden />
        This certificate is genuine
      </h2>

      <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
        <div>
          <dt className="font-semibold text-emerald-900/70">Certificate number</dt>
          <dd className="font-mono text-emerald-950">{certificate.certificateNumber}</dd>
        </div>
        <div>
          <dt className="font-semibold text-emerald-900/70">Type</dt>
          <dd className="text-emerald-950">{CERTIFICATE_KIND_LABELS[certificate.kind]}</dd>
        </div>
        <div>
          <dt className="font-semibold text-emerald-900/70">Issued to</dt>
          <dd className="font-semibold text-emerald-950">{certificate.patientName}</dd>
        </div>
        <div>
          <dt className="font-semibold text-emerald-900/70">Period certified</dt>
          <dd className="font-semibold text-emerald-950">
            {formatPeriod(certificate.periodStart, certificate.periodEnd)}
          </dd>
        </div>
        <div>
          <dt className="font-semibold text-emerald-900/70">Issued by</dt>
          <dd className="text-emerald-950">
            {certificate.doctorName}
            <span className="block text-emerald-900/70">
              Registration {certificate.doctorRegistration}
            </span>
          </dd>
        </div>
        <div>
          <dt className="font-semibold text-emerald-900/70">Issued on</dt>
          <dd className="text-emerald-950">
            {new Date(certificate.issuedAt).toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </dd>
        </div>
      </dl>

      <p className="mt-4 border-t border-emerald-200 pt-3 text-xs leading-relaxed text-emerald-900/80">
        The medical opinion on the certificate is not shown here and will not be disclosed. If the
        name or the period above does not match the document in front of you, the document has been
        altered.
      </p>
    </div>
  );
}

export default function VerifyPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Container className="py-12">
      <div className="mx-auto max-w-2xl">
        <h1 className="flex items-center gap-2 text-3xl font-bold tracking-tight text-ink">
          <ShieldCheck className="size-7 text-brand-600" aria-hidden />
          Verify a certificate
        </h1>
        <p className="mt-2 text-ink-soft">
          Been handed a {APP_NAME} medical certificate? Type its number below to confirm who issued
          it, to whom, and for what period. No account needed.
        </p>

        <Suspense fallback={<LoadingBlock label="Checking…" />}>
          <Lookup searchParams={searchParams} />
        </Suspense>

        <p className="mt-8 text-xs leading-relaxed text-ink-soft">
          {APP_NAME} certificates are issued only by doctors whose registration has been checked,
          and only to patients they have consulted. What a certificate says is the issuing doctor&apos;s
          clinical judgement; {APP_NAME} does not write, review or alter it, and an issued
          certificate cannot be edited afterwards by anyone.
        </p>
      </div>
    </Container>
  );
}
