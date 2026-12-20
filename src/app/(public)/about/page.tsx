import type { Metadata } from 'next';
import Link from 'next/link';
import { CheckCircle2, MapPin, ShieldCheck, Video } from 'lucide-react';
import { Container, SectionHeading } from '@/components/ui/Container';
import { EMERGENCY_NUMBER } from '@/config/constants';

export const metadata: Metadata = {
  title: 'About MediReach',
  description:
    'MediReach connects patients with verified doctors nearby — discovery, booking, video consultations and hospital search in one place.',
};

export default function AboutPage() {
  return (
    <div className="py-10 sm:py-14">
      <Container>
        <SectionHeading
          eyebrow="About"
          title="Healthcare, just a reach away"
          description="MediReach exists to close the distance between someone who needs care and a doctor who can give it."
        />

        <div className="mt-10 space-y-8">
          <section aria-labelledby="problem">
            <h2 id="problem" className="text-xl font-bold text-ink">
              The problem
            </h2>
            <p className="mt-2 leading-relaxed text-ink-soft">
              Finding the right doctor is harder than it should be. Patients ask friends, search
              for phone numbers that no longer work, and call clinics to learn that the doctor
              they wanted does not work on Tuesdays. Doctors, meanwhile, lose hours to
              appointment calls and no-shows. The information needed to match the two —
              who practises nearby, in what specialty, with what availability — exists, but it is
              scattered.
            </p>
          </section>

          <section aria-labelledby="approach">
            <h2 id="approach" className="text-xl font-bold text-ink">
              How MediReach works
            </h2>
            <ul className="mt-3 space-y-3">
              {[
                {
                  icon: <ShieldCheck className="size-5" aria-hidden />,
                  title: 'Every doctor is verified before being listed',
                  body: 'A doctor uploads their medical registration and qualifications, and an administrator checks them before the profile goes live. An unverified doctor cannot be found in search and cannot accept an appointment — the database refuses to confirm one.',
                },
                {
                  icon: <MapPin className="size-5" aria-hidden />,
                  title: 'Distances are calculated, never estimated',
                  body: 'With your permission, MediReach uses your browser location and the great-circle distance to each doctor and hospital. Where a precise location is not known, no distance is shown at all rather than a plausible-looking guess.',
                },
                {
                  icon: <CheckCircle2 className="size-5" aria-hidden />,
                  title: 'Availability comes from the doctor',
                  body: 'Doctors publish their own consultation hours, breaks and time off. You can only book a slot that genuinely exists, and the slot is reserved the moment you confirm so two patients can never hold the same time.',
                },
                {
                  icon: <Video className="size-5" aria-hidden />,
                  title: 'Consult in person or by video',
                  body: 'Where a doctor offers it, a video consultation room opens ten minutes before your appointment. It is not a replacement for a physical examination, and your doctor may ask to see you in person.',
                },
              ].map((item) => (
                <li
                  key={item.title}
                  className="flex gap-4 rounded-xl border border-hairline bg-white p-5"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                    {item.icon}
                  </span>
                  <span>
                    <span className="block font-semibold text-ink">{item.title}</span>
                    <span className="mt-1 block text-sm leading-relaxed text-ink-soft">
                      {item.body}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="limits">
            <h2 id="limits" className="text-xl font-bold text-ink">
              What MediReach is not
            </h2>
            <div className="mt-3 rounded-xl border border-red-200 bg-red-50 p-5">
              <ul className="space-y-2 text-sm leading-relaxed text-ink-soft">
                <li>
                  <strong className="text-emergency">It is not an emergency service.</strong> It
                  cannot dispatch an ambulance. In an emergency, call {EMERGENCY_NUMBER}.
                </li>
                <li>
                  <strong className="text-ink">It does not give medical advice.</strong> MediReach
                  makes no diagnosis and does not assess symptoms. Only your doctor does that.
                </li>
                <li>
                  <strong className="text-ink">It does not rank doctors by payment.</strong>{' '}
                  Search results are ordered by distance, rating, fee or experience — whichever
                  you choose. There is no paid placement.
                </li>
              </ul>
            </div>
          </section>

          <section aria-labelledby="project">
            <h2 id="project" className="text-xl font-bold text-ink">
              About this project
            </h2>
            <p className="mt-2 leading-relaxed text-ink-soft">
              MediReach is built as an academic Software Engineering project: a full-stack web
              application with a documented requirements specification, architecture, relational
              design and test suite. It is a working system rather than a mock-up, but it is not a
              commercial healthcare service, and the doctor and hospital records in any
              demonstration deployment are clearly marked as such.
            </p>
            <p className="mt-3 leading-relaxed text-ink-soft">
              Questions?{' '}
              <Link href="/contact" className="font-semibold text-brand-700 hover:underline">
                Get in touch
              </Link>
              .
            </p>
          </section>
        </div>
      </Container>
    </div>
  );
}
