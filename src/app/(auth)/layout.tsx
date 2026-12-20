import type { ReactNode } from 'react';
import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { APP_TAGLINE } from '@/config/constants';

/**
 * Split layout for the authentication pages: the form on the left, a quiet
 * reassurance panel on the right that collapses away on small screens.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_minmax(0,38rem)]">
      {/* Form side */}
      <div className="flex flex-col px-5 py-8 sm:px-10">
        <header className="flex items-center justify-between">
          <Logo />
          <Link href="/" className="text-sm font-semibold text-ink-soft hover:text-brand-700">
            Back to site
          </Link>
        </header>

        <main id="main" className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-md">{children}</div>
        </main>

        <footer className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-muted">
          <Link href="/privacy" className="hover:text-brand-700">
            Privacy policy
          </Link>
          <Link href="/terms" className="hover:text-brand-700">
            Terms &amp; conditions
          </Link>
          <Link href="/contact" className="hover:text-brand-700">
            Contact
          </Link>
        </footer>
      </div>

      {/* Reassurance side */}
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-brand-700 to-brand-900 p-12 text-white lg:flex lg:flex-col lg:justify-center">
        <div className="bg-grid absolute inset-0 opacity-20" aria-hidden />
        <div
          className="absolute -right-20 -bottom-24 size-96 rounded-full bg-teal-400/20 blur-3xl"
          aria-hidden
        />
        <div className="relative max-w-sm">
          <ShieldCheck className="size-10 text-teal-300" aria-hidden />
          <h2 className="mt-6 text-3xl font-bold tracking-tight text-balance">{APP_TAGLINE}</h2>
          <p className="mt-4 leading-relaxed text-brand-100">
            Your medical information is protected by row-level security in the database itself —
            not just by the screens you see. One patient&apos;s records are unreadable to another
            account, by construction.
          </p>
          <ul className="mt-8 space-y-3 text-sm text-brand-50">
            {[
              'Doctors verified before they can take a single booking',
              'Private consultation rooms limited to the two participants',
              'Clear consent, and account deletion whenever you ask',
            ].map((point) => (
              <li key={point} className="flex items-start gap-2.5">
                <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-teal-300" aria-hidden />
                {point}
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
