import { CalendarCheck, MapPin, Search, Stethoscope } from 'lucide-react';
import { Container, SectionHeading } from '@/components/ui/Container';

const STEPS = [
  {
    icon: MapPin,
    title: 'Share your location',
    body: 'Allow location access or type your area. MediReach measures real distance to every doctor using the Haversine formula.',
  },
  {
    icon: Search,
    title: 'Search and filter',
    body: 'Narrow by specialty, consultation fee, rating, video availability and search radius — then sort by what matters to you.',
  },
  {
    icon: CalendarCheck,
    title: 'Pick a real slot',
    body: "Slots come from each doctor's own working hours and breaks. Booked slots disappear, so double booking cannot happen.",
  },
  {
    icon: Stethoscope,
    title: 'Visit or consult online',
    body: 'Attend in person, or join a private video room that only you and your doctor can enter.',
  },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" className="border-y border-hairline bg-white py-16 sm:py-20">
      <Container size="wide">
        <SectionHeading
          eyebrow="How MediReach works"
          title="Four steps from symptom to appointment"
          description="No phone queues, no guesswork about whether a doctor is actually free."
        />

        <ol className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step, i) => (
            <li key={step.title} className="relative">
              {/* Connector line between steps on wide screens */}
              {i < STEPS.length - 1 && (
                <span
                  className="absolute top-6 left-[calc(50%+2.5rem)] hidden h-px w-[calc(100%-5rem)] bg-gradient-to-r from-brand-200 to-transparent lg:block"
                  aria-hidden
                />
              )}
              <div className="relative flex flex-col items-start">
                <span className="flex size-12 items-center justify-center rounded-xl bg-gradient-to-br from-brand-600 to-teal-500 text-white shadow-sm">
                  <step.icon className="size-5.5" aria-hidden />
                </span>
                <span className="mt-4 text-xs font-bold tracking-wide text-teal-600 uppercase">
                  Step {i + 1}
                </span>
                <h3 className="mt-1 text-base font-semibold text-ink">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-soft">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </Container>
    </section>
  );
}
