import Link from 'next/link';
import { Mail, MapPin, Phone } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { Container } from '@/components/ui/Container';
import { APP_TAGLINE, EMERGENCY_NUMBER, SPECIALTIES } from '@/config/constants';

const COLUMNS = [
  {
    title: 'Patients',
    links: [
      { href: '/doctors', label: 'Find a doctor' },
      { href: '/urgent-care', label: 'Talk to a doctor now' },
      { href: '/hospitals', label: 'Nearby hospitals' },
      { href: '/register', label: 'Create an account' },
      { href: '/emergency', label: 'Emergency help' },
      { href: '/verify', label: 'Verify a certificate' },
    ],
  },
  {
    title: 'Doctors',
    links: [
      { href: '/register/doctor', label: 'Join as a doctor' },
      { href: '/login', label: 'Doctor sign in' },
      { href: '/about#verification', label: 'Verification process' },
    ],
  },
  {
    title: 'Company',
    links: [
      { href: '/about', label: 'About MediReach' },
      { href: '/verify', label: 'Verify a certificate' },
      { href: '/contact', label: 'Contact us' },
      { href: '/privacy', label: 'Privacy policy' },
      { href: '/terms', label: 'Terms & conditions' },
    ],
  },
];

/**
 * The current year is read inside a cached segment: Next.js Cache Components
 * disallows reading unstable values such as `new Date()` during prerender.
 */
async function CopyrightYear() {
  'use cache';
  return <>{new Date().getFullYear()}</>;
}

export function PublicFooter() {
  return (
    <footer className="border-t border-hairline bg-white">
      <Container size="wide" className="py-12">
        <div className="grid gap-10 lg:grid-cols-[1.4fr_repeat(3,1fr)]">
          <div>
            <Logo />
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-ink-soft">
              {APP_TAGLINE} MediReach helps you find verified doctors and nearby hospitals, and book
              appointments in a few taps.
            </p>
            <ul className="mt-5 space-y-2 text-sm text-ink-soft">
              <li className="flex items-center gap-2">
                <Mail className="size-4 text-brand-600" aria-hidden />
                support@medireach.example
              </li>
              <li className="flex items-center gap-2">
                <Phone className="size-4 text-brand-600" aria-hidden />
                Emergency services: {EMERGENCY_NUMBER}
              </li>
              <li className="flex items-center gap-2">
                <MapPin className="size-4 text-brand-600" aria-hidden />
                India
              </li>
            </ul>
          </div>

          {COLUMNS.map((col) => (
            <div key={col.title}>
              <h3 className="text-sm font-bold text-ink">{col.title}</h3>
              <ul className="mt-3 space-y-2">
                {col.links.map((l) => (
                  <li key={l.href + l.label}>
                    <Link href={l.href} className="text-sm text-ink-soft transition-colors hover:text-brand-700">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-10 border-t border-hairline pt-6">
          <h3 className="text-xs font-bold tracking-wide text-ink-muted uppercase">
            Browse by specialty
          </h3>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
            {SPECIALTIES.map((s) => (
              <li key={s.slug}>
                <Link
                  href={`/doctors?specialty=${s.slug}`}
                  className="text-sm text-ink-soft transition-colors hover:text-brand-700"
                >
                  {s.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-8 flex flex-col gap-3 border-t border-hairline pt-6 text-xs text-ink-muted sm:flex-row sm:items-center sm:justify-between">
          <p>
            © <CopyrightYear /> MediReach. Academic project — not a live medical service.
          </p>
          <p className="max-w-xl">
            MediReach does not provide medical diagnosis. In a medical emergency, call{' '}
            <strong className="text-emergency">{EMERGENCY_NUMBER}</strong> immediately rather than
            waiting for an online consultation.
          </p>
        </div>
      </Container>
    </footer>
  );
}
