'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Logo } from '@/components/ui/Logo';

export interface NavItem {
  href: string;
  label: string;
  /** lucide icon, passed as an element so this file stays icon-agnostic. */
  icon: React.ReactNode;
  /** Optional count rendered as a pill, e.g. pending requests. */
  badge?: number;
}

/**
 * Sidebar navigation, presentational.
 *
 * `pathname` arrives as a prop for the same reason as the public navbar:
 * usePathname() is dynamic and would block prerendering of the dashboard
 * shell. {@link DashboardNav} supplies the live value inside a Suspense
 * boundary.
 */
export function DashboardNavView({
  items,
  pathname,
  roleLabel,
}: {
  items: NavItem[];
  pathname: string | null;
  roleLabel: string;
}) {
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

  const list = (
    <ul className="space-y-1">
      {items.map((item) => {
        const active = isActive(item.href);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors',
                active
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-ink-soft hover:bg-brand-50 hover:text-brand-700',
              )}
            >
              <span className={cn('shrink-0', active ? 'text-white' : 'text-ink-muted')}>
                {item.icon}
              </span>
              <span className="flex-1 truncate">{item.label}</span>
              {item.badge !== undefined && item.badge > 0 && (
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 text-xs font-bold',
                    active ? 'bg-white/20 text-white' : 'bg-brand-100 text-brand-700',
                  )}
                >
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );

  return (
    <>
      {/* Mobile bar */}
      <div className="flex items-center justify-between border-b border-hairline bg-white px-4 py-3 lg:hidden">
        <Logo />
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="dashboard-nav"
          aria-label={open ? 'Close navigation' : 'Open navigation'}
          className="rounded-lg p-2 text-ink-soft hover:bg-slate-100"
        >
          {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
        </button>
      </div>

      {open && (
        <nav
          id="dashboard-nav"
          aria-label={`${roleLabel} navigation`}
          className="border-b border-hairline bg-white px-4 py-3 lg:hidden"
        >
          {list}
        </nav>
      )}

      {/* Desktop sidebar */}
      <nav
        aria-label={`${roleLabel} navigation`}
        className="hidden w-60 shrink-0 border-r border-hairline bg-white lg:flex lg:flex-col"
      >
        <div className="border-b border-hairline px-5 py-4">
          <Logo />
          <p className="mt-1.5 text-xs font-bold tracking-wide text-teal-600 uppercase">
            {roleLabel}
          </p>
        </div>
        <div className="flex-1 overflow-y-auto p-3">{list}</div>
      </nav>
    </>
  );
}

export function DashboardNav(props: Omit<React.ComponentProps<typeof DashboardNavView>, 'pathname'>) {
  return <DashboardNavView {...props} pathname={usePathname()} />;
}
