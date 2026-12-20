import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertTriangle, Building2, Phone, Stethoscope } from 'lucide-react';
import { Container } from '@/components/ui/Container';
import { EMERGENCY_NUMBER } from '@/config/constants';

export const metadata: Metadata = {
  title: 'Emergency help',
  description:
    'In a medical emergency in India, call 112. MediReach is not an emergency service.',
};

/**
 * Emergency page.
 *
 * The one job of this page is to get someone to emergency services fast. The
 * call button is the first thing on it, it is not behind a scroll, and nothing
 * above it competes for attention. Everything else is secondary and says so.
 *
 * It deliberately does NOT ask about symptoms, offer a triage questionnaire,
 * or suggest booking anything. MediReach cannot assess a medical emergency,
 * and a page that appeared to would delay the only call that matters.
 */
export default function EmergencyPage() {
  return (
    <div className="py-8 sm:py-12">
      <Container>
        <div className="rounded-2xl border-2 border-red-300 bg-red-50 p-6 sm:p-8">
          <h1 className="flex items-center gap-3 text-2xl font-bold text-emergency sm:text-3xl">
            <AlertTriangle className="size-8 shrink-0" aria-hidden />
            Medical emergency
          </h1>

          <p className="mt-3 text-lg leading-relaxed text-ink">
            Call <strong>{EMERGENCY_NUMBER}</strong> now. It is the single national emergency
            number in India and reaches ambulance, police and fire services.
          </p>

          <a
            href={`tel:${EMERGENCY_NUMBER}`}
            className="mt-5 inline-flex h-14 w-full items-center justify-center gap-3 rounded-xl bg-emergency px-8 text-xl font-bold text-white shadow-lg transition-colors hover:bg-red-700 focus-visible:ring-4 focus-visible:ring-red-300 focus-visible:outline-none sm:w-auto"
          >
            <Phone className="size-6" aria-hidden />
            Call {EMERGENCY_NUMBER}
          </a>

          <p className="mt-5 text-sm leading-relaxed text-ink-soft">
            <strong className="text-ink">Do not wait for an appointment or a video
            consultation.</strong>{' '}
            MediReach is a doctor-discovery and appointment service. It is not an emergency
            service, it cannot dispatch an ambulance, and no one here is monitoring this page for
            calls for help.
          </p>
        </div>

        {/* Deliberately below the call to action. */}
        <section className="mt-8" aria-labelledby="when-to-call">
          <h2 id="when-to-call" className="text-lg font-bold text-ink">
            Call {EMERGENCY_NUMBER} immediately for
          </h2>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {[
              'Chest pain or pressure, or pain spreading to the arm or jaw',
              'Difficulty breathing or choking',
              'Sudden weakness or numbness on one side, drooping face, slurred speech',
              'Severe bleeding that will not stop',
              'Unconsciousness, or someone who cannot be woken',
              'A seizure, especially a first one or one lasting over five minutes',
              'Severe burns, a serious fall, or a road accident',
              'Poisoning or overdose',
              'Sudden severe abdominal pain',
              'Thoughts of harming yourself or someone else',
            ].map((item) => (
              <li
                key={item}
                className="flex items-start gap-2.5 rounded-lg border border-hairline bg-white px-3 py-2.5 text-sm text-ink-soft"
              >
                <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-emergency" aria-hidden />
                {item}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted">
            This list is a prompt, not a diagnosis, and it is not complete. If you are unsure
            whether something is an emergency, treat it as one and call.
          </p>
        </section>

        <section className="mt-8 grid gap-4 sm:grid-cols-2" aria-labelledby="other-help">
          <h2 id="other-help" className="sr-only">
            Other ways MediReach can help
          </h2>

          <Link
            href="/hospitals"
            className="group rounded-xl border border-hairline bg-white p-5 transition-all hover:border-brand-200 hover:shadow-md"
          >
            <Building2 className="size-6 text-brand-600" aria-hidden />
            <p className="mt-2 font-semibold text-ink group-hover:text-brand-700">
              Find a nearby hospital
            </p>
            <p className="mt-1 text-sm leading-relaxed text-ink-soft">
              Addresses, phone numbers and directions. Only facilities whose emergency department
              we have confirmed are marked as such.
            </p>
          </Link>

          <Link
            href="/doctors"
            className="group rounded-xl border border-hairline bg-white p-5 transition-all hover:border-brand-200 hover:shadow-md"
          >
            <Stethoscope className="size-6 text-brand-600" aria-hidden />
            <p className="mt-2 font-semibold text-ink group-hover:text-brand-700">
              Book a doctor for later
            </p>
            <p className="mt-1 text-sm leading-relaxed text-ink-soft">
              For something that is not urgent — a follow-up, a second opinion, or a persistent
              problem.
            </p>
          </Link>
        </section>
      </Container>
    </div>
  );
}
