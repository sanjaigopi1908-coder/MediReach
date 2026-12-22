import { LayoutDashboard } from 'lucide-react';
import { LinkButton } from '@/components/ui/Button';
import { getSessionUser } from '@/lib/auth/session';
import { ROLE_HOME } from '@/config/constants';

/**
 * The account corner of the public navbar.
 *
 * WHY THIS IS SEPARATE
 *   The navbar is a client component, because it tracks the current path and
 *   owns the mobile menu. The session is server state. Rather than ship the
 *   session to the browser or make the whole navbar dynamic, the account
 *   corner is its own server component, passed into the navbar as a slot and
 *   wrapped in its own Suspense boundary — so the rest of the header still
 *   prerenders and this streams in.
 *
 * WHAT IT FIXES
 *   Every public page — the home page, /doctors, /hospitals — showed
 *   "Sign in / Create account" to a signed-in user, because nothing in that
 *   navbar ever asked who they were. A patient who went from their dashboard
 *   to browse doctors, which is the ordinary path to a booking, appeared to
 *   have been signed out and had no link back.
 */
export async function NavbarAccount() {
  const user = await getSessionUser();

  if (!user) {
    return (
      <>
        <LinkButton href="/login" variant="outline" size="sm">
          Sign in
        </LinkButton>
        <LinkButton href="/register" size="sm">
          Create account
        </LinkButton>
      </>
    );
  }

  return (
    <LinkButton href={ROLE_HOME[user.role]} size="sm">
      <LayoutDashboard className="size-4" aria-hidden />
      My dashboard
    </LinkButton>
  );
}

/**
 * Shown while the session is being read. Deliberately not the signed-out
 * buttons: rendering those first would flash "Sign in" at someone who is
 * signed in, which is the very thing this is here to stop.
 */
export function NavbarAccountFallback() {
  return <div className="h-8 w-36" aria-hidden />;
}
