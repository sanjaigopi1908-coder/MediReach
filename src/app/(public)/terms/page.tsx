import type { Metadata } from 'next';
import Link from 'next/link';
import { Container, SectionHeading } from '@/components/ui/Container';
import { EMERGENCY_NUMBER } from '@/config/constants';

export const metadata: Metadata = {
  title: 'Terms of service',
  description: 'The terms on which MediReach may be used by patients and doctors.',
};

export default function TermsPage() {
  return (
    <div className="py-10 sm:py-14">
      <Container size="narrow">
        <SectionHeading eyebrow="Terms" title="Terms of service" />

        <div className="mt-8 space-y-8">
          <section aria-labelledby="t-service">
            <h2 id="t-service" className="text-lg font-bold text-ink">
              What MediReach provides
            </h2>
            <p className="mt-2 leading-relaxed text-ink-soft">
              MediReach is a platform for finding doctors and booking appointments with them. The
              medical care itself is provided by the doctor, not by MediReach. We are not a party
              to the clinical relationship between you and your doctor, and we do not practise
              medicine.
            </p>
          </section>

          <section aria-labelledby="t-emergency">
            <h2 id="t-emergency" className="text-lg font-bold text-ink">
              Not for emergencies
            </h2>
            <div className="mt-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3">
              <p className="leading-relaxed text-ink-soft">
                MediReach is not an emergency service and cannot dispatch an ambulance. In a
                medical emergency, call <strong className="text-emergency">{EMERGENCY_NUMBER}</strong>{' '}
                rather than booking an appointment or waiting for a video consultation.
              </p>
            </div>
          </section>

          <section aria-labelledby="t-patients">
            <h2 id="t-patients" className="text-lg font-bold text-ink">
              If you are a patient
            </h2>
            <ul className="mt-2 space-y-2 leading-relaxed text-ink-soft">
              <li>Give accurate information. A doctor relies on it to prepare for your visit.</li>
              <li>
                Cancel as early as you can if you cannot attend. A slot cancelled late usually
                cannot be offered to anyone else.
              </li>
              <li>
                Fees shown are set by the doctor and settled with them. MediReach does not collect
                payment and does not take a commission.
              </li>
              <li>Review honestly, and only an appointment you actually attended.</li>
            </ul>
          </section>

          <section aria-labelledby="t-doctors">
            <h2 id="t-doctors" className="text-lg font-bold text-ink">
              If you are a doctor
            </h2>
            <ul className="mt-2 space-y-2 leading-relaxed text-ink-soft">
              <li>
                You must hold a valid medical registration and be able to evidence it. Submitting
                false credentials is grounds for immediate and permanent removal.
              </li>
              <li>
                Keep your availability accurate. A published slot is a commitment a patient will
                plan around.
              </li>
              <li>
                Respond to appointment requests promptly, and give a reason when you decline so
                the patient can act on it.
              </li>
              <li>
                Patient information shown to you is confidential and may be used only for that
                patient&apos;s care.
              </li>
            </ul>
          </section>

          <section aria-labelledby="t-conduct">
            <h2 id="t-conduct" className="text-lg font-bold text-ink">
              Account suspension
            </h2>
            <p className="mt-2 leading-relaxed text-ink-soft">
              An account may be suspended for falsified credentials, abusive conduct, misuse of
              another person&apos;s data, or attempts to circumvent the platform&apos;s access
              controls. Suspension is reversible and preserves your records; you will be told the
              reason.
            </p>
          </section>

          <section aria-labelledby="t-academic">
            <h2 id="t-academic" className="text-lg font-bold text-ink">
              Academic project
            </h2>
            <p className="mt-2 leading-relaxed text-ink-soft">
              MediReach is built as an academic Software Engineering project. It is provided as-is,
              without warranty, and without any guarantee of availability, data retention or
              support. Demonstration records are clearly marked and must not be relied on as real
              healthcare provider information.
            </p>
          </section>
        </div>

        <p className="mt-10 border-t border-hairline pt-6 text-sm text-ink-muted">
          See also the{' '}
          <Link href="/privacy" className="font-semibold text-brand-700 hover:underline">
            privacy policy
          </Link>
          .
        </p>
      </Container>
    </div>
  );
}
