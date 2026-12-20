'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, Phone, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Logo } from '@/components/ui/Logo';
import { Button, LinkButton } from '@/components/ui/Button';
import { EMERGENCY_NUMBER } from '@/config/constants';

const NAV_LINKS = [
  { href: '/doctors', label: 'Find a Doctor' },
  { href: '/urgent-care', label: 'Talk to a Doctor Now' },
  { href: '/specialties', label: 'Specialties' },
  { href: '/hospitals', label: 'Hospitals' },
  { href: '/about', label: 'About' },
  { href: '/contact', label: 'Contact' },
];

/**
 * Presentational navbar.
 *
 * `pathname` is a prop rather than a hook call so this can render during
 * prerendering: on a dynamic route such as /doctors/[id] the path is not known
 * at build time, and calling usePathname() here would make the whole route
 * un-prerenderable. The fallback passes null (no link highlighted) and the
 * real path streams in with {@link PublicNavbar}.
 */
export function NavbarView({ pathname }: { pathname: string | null }) {
  const [open, setOpen] = React.useState(false);

  // Close the mobile menu whenever the route changes.
  //
  // Done by comparing the previous path during render rather than in an
  // effect: React supports adjusting state this way when a prop changes, and
  // it avoids the extra commit (and the visible flash of an open menu over the
  // new page) that a post-paint effect would cause.
  const [lastPath, setLastPath] = React.useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  const isActive = (href: string) =>
    pathname !== null && (pathname === href || pathname.startsWith(`${href}/`));

  return (
    <header className="sticky top-0 z-40 border-b border-hairline bg-white/90 backdrop-blur-md">
      <nav
        aria-label="Primary"
        className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8"
      >
        <Logo />

        <ul className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map((link) => {
            const active = isActive(link.href);
            return (
              <li key={link.href}>
                <Link
                  href={link.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'rounded-lg px-3 py-2 text-sm font-semibold transition-colors',
                    active
                      ? 'bg-brand-50 text-brand-700'
                      : 'text-ink-soft hover:bg-slate-100 hover:text-ink',
                  )}
                >
                  {link.label}
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="hidden items-center gap-2 lg:flex">
          <Link
            href="/emergency"
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-bold text-emergency transition-colors hover:bg-red-50"
          >
            <Phone className="size-4" aria-hidden />
            Emergency {EMERGENCY_NUMBER}
          </Link>
          <LinkButton href="/login" variant="outline" size="sm">
            Sign in
          </LinkButton>
          <LinkButton href="/register" size="sm">
            Create account
          </LinkButton>
        </div>

        <Button
          variant="ghost"
          size="sm"
          className="lg:hidden"
          aria-expanded={open}
          aria-controls="mobile-nav"
          aria-label={open ? 'Close menu' : 'Open menu'}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
        </Button>
      </nav>

      {open && (
        <div id="mobile-nav" className="border-t border-hairline bg-white lg:hidden">
          <ul className="space-y-1 px-4 py-3">
            {NAV_LINKS.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="block rounded-lg px-3 py-2.5 text-sm font-semibold text-ink-soft hover:bg-slate-100 hover:text-ink"
                >
                  {link.label}
                </Link>
              </li>
            ))}
            <li>
              <Link
                href="/emergency"
                className="block rounded-lg px-3 py-2.5 text-sm font-bold text-emergency hover:bg-red-50"
              >
                Emergency — call {EMERGENCY_NUMBER}
              </Link>
            </li>
          </ul>
          <div className="flex gap-2 border-t border-hairline px-4 py-3">
            <LinkButton href="/login" variant="outline" fullWidth>
              Sign in
            </LinkButton>
            <LinkButton href="/register" fullWidth>
              Create account
            </LinkButton>
          </div>
        </div>
      )}
    </header>
  );
}

/** Reads the live path and highlights the current section. */
export function PublicNavbar() {
  return <NavbarView pathname={usePathname()} />;
}
