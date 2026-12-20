import { Suspense } from 'react';
import type { ReactNode } from 'react';
import { NavbarView, PublicNavbar } from '@/components/layout/PublicNavbar';
import { PublicFooter } from '@/components/layout/PublicFooter';

/** Shell for every unauthenticated, publicly reachable page. */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      {/*
        usePathname() is dynamic, so on a route such as /doctors/[id] it cannot
        run during prerendering. The fallback renders the identical navbar with
        nothing highlighted; the active state streams in a moment later.
      */}
      <Suspense fallback={<NavbarView pathname={null} />}>
        <PublicNavbar />
      </Suspense>

      <main id="main" className="flex-1">
        {children}
      </main>
      <PublicFooter />
    </div>
  );
}
