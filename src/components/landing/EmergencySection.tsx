import Link from 'next/link';
import { AlertTriangle, Hospital, Navigation, PhoneCall } from 'lucide-react';
import { Container } from '@/components/ui/Container';
import { EMERGENCY_NUMBER } from '@/config/constants';

/**
 * Emergency assistance band.
 * Deliberately routes to calling emergency services FIRST - booking and video
 * consultation are never offered as an alternative in a life-threatening case.
 */
export function EmergencySection() {
  return (
    <section id="emergency" className="pb-16 sm:pb-20">
      <Container size="wide">
        <div className="overflow-hidden rounded-2xl border-2 border-red-200 bg-red-50">
          <div className="flex flex-col gap-6 p-7 sm:p-9 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl">
              <p className="flex items-center gap-2 text-sm font-bold tracking-wide text-emergency uppercase">
                <AlertTriangle className="size-4.5" aria-hidden />
                Emergency assistance
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
                In an emergency, call {EMERGENCY_NUMBER} first
              </h2>
              <p className="mt-3 leading-relaxed text-ink-soft">
                Chest pain, difficulty breathing, severe bleeding, loss of consciousness or signs of
                a stroke need immediate emergency services —{' '}
                <strong className="text-ink">do not wait for an online consultation.</strong>{' '}
                MediReach can show you the nearest hospitals and give you directions while help is on
                the way.
              </p>
            </div>

            <div className="flex shrink-0 flex-col gap-2.5 sm:flex-row lg:flex-col">
              <a
                href={`tel:${EMERGENCY_NUMBER}`}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-emergency px-6 text-base font-bold text-white shadow-sm transition-colors hover:bg-emergency-dark"
              >
                <PhoneCall className="size-5" aria-hidden />
                Call {EMERGENCY_NUMBER}
              </a>
              <Link
                href="/emergency"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-red-300 bg-white px-6 text-base font-semibold text-ink transition-colors hover:bg-red-50"
              >
                <Hospital className="size-5 text-emergency" aria-hidden />
                Nearest hospitals
              </Link>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-red-200 bg-white/70 px-7 py-3.5 text-xs text-ink-soft sm:px-9">
            <span className="flex items-center gap-1.5">
              <Navigation className="size-3.5 text-emergency" aria-hidden />
              Directions to the nearest emergency department
            </span>
            <span>MediReach does not diagnose conditions or provide emergency medical care.</span>
          </div>
        </div>
      </Container>
    </section>
  );
}
