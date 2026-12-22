import { Suspense } from 'react';
import type { ReactNode } from 'react';
import { NavbarView, PublicNavbar } from '@/components/layout/PublicNavbar';
import { NavbarAccount, NavbarAccountFallback } from '@/components/layout/NavbarAccount';
import { PublicFooter } from '@/components/layout/PublicFooter';

/** Shell for every publicly reachable page, signed in or not. */
export default function PublicLayout({ children }: { children: ReactNode }) {
  /*
   * Two independent dynamic reads, so they get two Suspense boundaries.
   *
   * The account corner needs the session, which is request data and cannot be
   * prerendered. Nesting it inside the navbar's own boundary would mean the
   * whole header waited on the database; as its own boundary, the navigation
   * paints from the static shell and only the corner streams in.
   */
  const account = (
    <Suspense fallback={<NavbarAccountFallback />}>
      <NavbarAccount />
    </Suspense>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      {/*
        usePathname() is dynamic, so on a route such as /doctors/[id] it cannot
        run during prerendering. The fallback renders the identical navbar with
        nothing highlighted; the active state streams in a moment later.
      */}
      <Suspense fallback={<NavbarView pathname={null} account={account} />}>
        <PublicNavbar account={account} />
      </Suspense>

      <main id="main" className="flex-1">
        {children}
      </main>
      <PublicFooter />
    </div>
  );
}
