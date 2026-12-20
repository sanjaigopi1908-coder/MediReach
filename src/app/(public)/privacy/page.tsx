import type { Metadata } from 'next';
import Link from 'next/link';
import { Container, SectionHeading } from '@/components/ui/Container';

export const metadata: Metadata = {
  title: 'Privacy policy',
  description:
    'What MediReach collects, why, who can see it, and how to have your data erased.',
};

const SECTIONS = [
  {
    heading: 'What we collect, and why',
    body: [
      'When you register we collect your name, email address, phone number and role. Patients may add a date of birth, gender, blood group, address and emergency contacts; doctors add their specialty, qualifications, medical registration number and practice details. Each of these exists because some part of booking or verification needs it — nothing is collected speculatively.',
      'When you book, we store the appointment time, consultation type, fee and the reason for the visit if you give one. When you message a doctor, we store the messages. When you use a video consultation, we record when each party joined and how long the call lasted — not the call itself, which is never recorded.',
      'If you share your location, it is used in your browser to calculate distances and is sent to the server only as the coordinates for that one search. We do not keep a history of where you have been.',
    ],
  },
  {
    heading: 'Who can see your data',
    body: [
      'Access is enforced by the database itself through row-level security, not merely by the application. A patient can read their own profile and their own appointments. A doctor can read the appointments they are party to, and the contact details of patients whose appointments they have accepted — not before.',
      'Your medical registration documents are stored in a private bucket with no public address. An administrator opens them through a link that expires after sixty seconds.',
      'Administrators can see that an appointment exists and its status, for operational oversight. They cannot see the reason you gave for a visit, your doctor’s clinical notes, or the contents of your messages.',
      'We do not sell your data, and we do not share it with advertisers.',
    ],
  },
  {
    heading: 'Reviews',
    body: [
      'A review can only be left after an appointment has been completed, and only once. Reviews are published with your rating and comment but without your name — other patients see "Verified patient".',
      'A review can be hidden by moderation if it is abusive, identifies a third party, or contains medical misinformation. It is never edited, and it is not hidden merely for being critical.',
    ],
  },
  {
    heading: 'Deleting your account',
    body: [
      'You can delete your account from Settings. Your name, email, phone number, address and date of birth are erased and your account is locked.',
      'Appointment and review records are retained in de-identified form. This is deliberate: an appointment is part of a doctor’s clinical and professional record, and destroying it would remove evidence that care was given. The retained rows are no longer linked to your identity.',
    ],
  },
  {
    heading: 'Security',
    body: [
      'Passwords are hashed by Supabase Auth and are never visible to MediReach. Sessions are held in HTTP-only cookies. Traffic is encrypted in transit.',
      'All data access runs through row-level security policies evaluated by PostgreSQL, so a mistake in the application cannot expose rows the database would refuse to return.',
    ],
  },
  {
    heading: 'This is a student project',
    body: [
      'MediReach is built as an academic Software Engineering project. It is a working system, but it is not operated as a commercial healthcare service and carries no service-level guarantee. Do not enter sensitive medical information you would not want held in a demonstration deployment.',
    ],
  },
];

export default function PrivacyPage() {
  return (
    <div className="py-10 sm:py-14">
      <Container size="narrow">
        <SectionHeading
          eyebrow="Privacy"
          title="Privacy policy"
          description="Plain language, because a policy nobody can read protects nobody."
        />

        <div className="mt-8 space-y-8">
          {SECTIONS.map((section) => (
            <section key={section.heading} aria-labelledby={section.heading}>
              <h2 id={section.heading} className="text-lg font-bold text-ink">
                {section.heading}
              </h2>
              {section.body.map((paragraph, index) => (
                <p key={index} className="mt-2 leading-relaxed text-ink-soft">
                  {paragraph}
                </p>
              ))}
            </section>
          ))}
        </div>

        <p className="mt-10 border-t border-hairline pt-6 text-sm text-ink-muted">
          See also the{' '}
          <Link href="/terms" className="font-semibold text-brand-700 hover:underline">
            terms of service
          </Link>
          .
        </p>
      </Container>
    </div>
  );
}
