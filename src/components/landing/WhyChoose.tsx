import { BadgeCheck, Clock, Lock, Navigation, ShieldCheck, Video } from 'lucide-react';
import { Container, SectionHeading } from '@/components/ui/Container';
import { Card, CardBody } from '@/components/ui/Card';

const REASONS = [
  {
    icon: BadgeCheck,
    title: 'Every doctor is verified',
    body: 'Registration numbers and credential documents are reviewed by an administrator before a doctor can accept a single appointment.',
  },
  {
    icon: Navigation,
    title: 'Distance you can trust',
    body: 'Distances are computed from actual coordinates, never estimated. If we cannot determine a location, we say so instead of guessing.',
  },
  {
    icon: Clock,
    title: 'Availability that is real',
    body: 'Slots are generated from each doctor’s working days, hours and breaks, and are reserved atomically in the database.',
  },
  {
    icon: Video,
    title: 'Private video consultations',
    body: 'Consultation rooms are scoped to one appointment. Only the assigned patient and doctor can join.',
  },
  {
    icon: Lock,
    title: 'Your records stay yours',
    body: 'Row Level Security is enforced on every table, so one patient’s medical information is never readable by another account.',
  },
  {
    icon: ShieldCheck,
    title: 'Consent and control',
    body: 'Clear consent at sign-up, a readable privacy notice, and account deletion whenever you ask for it.',
  },
];

export function WhyChoose() {
  return (
    <section id="why-medireach" className="py-16 sm:py-20">
      <Container size="wide">
        <SectionHeading
          eyebrow="Why choose MediReach"
          title="Built for trust, not just convenience"
          description="Healthcare software carries real consequences. These are the guarantees the system enforces in code, not just in copy."
        />

        <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {REASONS.map((r) => (
            <Card key={r.title} interactive>
              <CardBody>
                <span className="flex size-11 items-center justify-center rounded-lg bg-teal-50 text-teal-600">
                  <r.icon className="size-5" aria-hidden />
                </span>
                <h3 className="mt-4 text-base font-semibold text-ink">{r.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{r.body}</p>
              </CardBody>
            </Card>
          ))}
        </div>
      </Container>
    </section>
  );
}
