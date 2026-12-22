import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertTriangle, Building2, Phone, Stethoscope } from 'lucide-react';
import { Container } from '@/components/ui/Container';
import { EmergencyNearby } from '@/components/domain/EmergencyNearby';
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

        {/*
          Below the call button and below the symptom list, in that order, for
          the reason given in this file's header: nothing on this page may
          compete with calling {EMERGENCY_NUMBER}. It asks for a location only
          when pressed.
        */}
        <EmergencyNearby />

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

        {/*
          Placed last on purpose. Someone in a real emergency must reach the
          call button without reading a table, so the explanation of what
          MediReach can and cannot do sits below everything urgent.
        */}
        <section className="mt-10" aria-labelledby="how-to-use">
          <h2 id="how-to-use" className="text-lg font-bold text-ink">
            Which of these three is it?
          </h2>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-soft">
            Most harm comes from treating the first row as though it were the second. If you
            cannot tell which row you are in, act as though it is the first.
          </p>

          <div className="mt-4 overflow-hidden rounded-xl border border-hairline">
            <table className="w-full border-collapse text-left text-sm">
              <caption className="sr-only">
                What to do for a life-threatening emergency, an urgent problem, and a
                non-urgent problem
              </caption>
              <thead>
                <tr className="bg-slate-50">
                  <th scope="col" className="w-1/4 px-4 py-3 font-semibold text-ink">
                    Situation
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold text-ink">
                    For example
                  </th>
                  <th scope="col" className="w-1/3 px-4 py-3 font-semibold text-ink">
                    What to do
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-t-2 border-red-200 bg-red-50/60">
                  <th scope="row" className="px-4 py-3.5 align-top font-bold text-emergency">
                    Life-threatening
                  </th>
                  <td className="px-4 py-3.5 align-top leading-relaxed text-ink-soft">
                    Chest pain, trouble breathing, stroke signs, severe bleeding,
                    unconsciousness, a serious accident, poisoning
                  </td>
                  <td className="px-4 py-3.5 align-top leading-relaxed text-ink">
                    <strong>Call {EMERGENCY_NUMBER}.</strong> Do not open this app first.
                    MediReach cannot send an ambulance and nobody here is watching for calls
                    for help.
                  </td>
                </tr>

                <tr className="border-t border-hairline bg-white">
                  <th scope="row" className="px-4 py-3.5 align-top font-bold text-amber-700">
                    Urgent, but not life-threatening
                  </th>
                  <td className="px-4 py-3.5 align-top leading-relaxed text-ink-soft">
                    A fever that will not come down, a wound you are unsure about, a reaction
                    to a new medicine, a worrying symptom at 2 a.m.
                  </td>
                  <td className="px-4 py-3.5 align-top leading-relaxed text-ink">
                    <Link
                      href="/urgent-care"
                      className="font-semibold text-brand-700 hover:underline"
                    >
                      Talk to a doctor now
                    </Link>{' '}
                    — a video call with a verified doctor who is on call, starting
                    immediately. Or find the{' '}
                    <Link href="/hospitals" className="font-semibold text-brand-700 hover:underline">
                      nearest hospital
                    </Link>
                    .
                  </td>
                </tr>

                <tr className="border-t border-hairline bg-white">
                  <th scope="row" className="px-4 py-3.5 align-top font-bold text-ink">
                    Not urgent
                  </th>
                  <td className="px-4 py-3.5 align-top leading-relaxed text-ink-soft">
                    A follow-up, a second opinion, a persistent problem, a routine check
                  </td>
                  <td className="px-4 py-3.5 align-top leading-relaxed text-ink">
                    <Link href="/doctors" className="font-semibold text-brand-700 hover:underline">
                      Book an appointment
                    </Link>{' '}
                    with a doctor near you, in person or by video.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ink-muted">
            A video consultation is a conversation with a doctor, not a diagnosis at a
            distance. Quite often the answer will be &ldquo;go and be seen&rdquo; — getting
            that answer quickly, from someone qualified to give it, is the point.
          </p>
        </section>
      </Container>
    </div>
  );
}
