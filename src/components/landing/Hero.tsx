import Link from 'next/link';
import { BadgeCheck, CalendarCheck, MapPin, Video } from 'lucide-react';
import { Container } from '@/components/ui/Container';
import { HeroSearch } from './HeroSearch';

const TRUST_POINTS = [
  { icon: BadgeCheck, label: 'Admin-verified doctors' },
  { icon: MapPin, label: 'GPS-based nearby search' },
  { icon: CalendarCheck, label: 'Real availability, no double booking' },
  { icon: Video, label: 'Video consultations' },
];

export function Hero() {
  return (
    <section className="relative overflow-hidden border-b border-hairline bg-white">
      <div className="bg-grid absolute inset-0 opacity-70" aria-hidden />
      <div
        className="absolute -top-32 -right-24 size-96 rounded-full bg-teal-200/30 blur-3xl"
        aria-hidden
      />
      <div
        className="absolute -bottom-40 -left-32 size-96 rounded-full bg-brand-200/40 blur-3xl"
        aria-hidden
      />

      <Container size="wide" className="relative py-16 sm:py-20 lg:py-24">
        <div className="mx-auto max-w-3xl text-center">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-teal-50 px-3 py-1 text-xs font-bold tracking-wide text-teal-700 uppercase ring-1 ring-teal-200 ring-inset">
            Healthcare, just a reach away
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-balance text-ink sm:text-4xl lg:text-5xl">
            Find the right doctor,{' '}
            <span className="bg-gradient-to-r from-brand-600 to-teal-500 bg-clip-text text-transparent">
              right near you
            </span>
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-pretty text-ink-soft sm:text-lg">
            Search verified specialists and clinics around your location, check genuine availability,
            and book an in-person visit or a video consultation — in under a minute.
          </p>
        </div>

        <div className="mx-auto mt-9 max-w-4xl">
          <HeroSearch />
        </div>

        <ul className="mx-auto mt-8 flex max-w-4xl flex-wrap items-center justify-center gap-x-6 gap-y-3">
          {TRUST_POINTS.map(({ icon: Icon, label }) => (
            <li key={label} className="flex items-center gap-2 text-sm font-medium text-ink-soft">
              <Icon className="size-4.5 text-teal-500" aria-hidden />
              {label}
            </li>
          ))}
        </ul>

        <p className="mt-8 text-center text-sm text-ink-muted">
          Having a medical emergency?{' '}
          <Link href="/emergency" className="font-bold text-emergency underline underline-offset-2">
            Get emergency help now
          </Link>
        </p>
      </Container>
    </section>
  );
}
