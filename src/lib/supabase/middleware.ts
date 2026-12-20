import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { env } from '@/config/env';
import { ROLE_HOME, type UserRole } from '@/config/constants';
import type { Database } from '@/types/database';

/**
 * Route protection and session refresh.
 *
 * Three jobs, all of them cheap by design — this runs on every request:
 *   1. Refresh the Supabase session cookie so a Server Component never sees a
 *      stale token.
 *   2. Turn signed-out visitors away from the dashboards.
 *   3. Bounce an already signed-in user away from the login and register
 *      pages, which have no signed-in layout to do it for them.
 *
 * Which role may enter which area, and whether the account is still active,
 * is decided by requireUser()/requireRole() in the layout that owns the
 * route. It was once decided here as well; doing both meant two reads of the
 * same row on every signed-in page, for the same redirect.
 *
 * This is a convenience boundary, not the security boundary — Row Level
 * Security is. Middleware gives a clean redirect instead of an empty page;
 * even if it were bypassed entirely, the database would still refuse the data.
 */

/** Routes that require a session, whatever the role. */
const PROTECTED_PREFIXES = ['/patient', '/doctor', '/admin', '/messages', '/consultation', '/notifications'];

/** Auth pages a signed-in user should be bounced away from. */
const AUTH_ROUTES = ['/login', '/register', '/register/doctor', '/forgot-password'];

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  /*
   * getClaims() verifies the JWT signature against the project's JWKS with
   * WebCrypto, locally. getUser() proves the same thing by asking the auth
   * server, which costs a full round trip on every navigation — and this
   * runs on every matched request, including ones that need no session at
   * all. getSession() stays forbidden: it verifies nothing.
   *
   * See the longer note in src/lib/auth/session.ts, including why this is
   * not a weakening: getClaims() falls back to getUser() on its own if the
   * project uses a symmetric signing secret.
   */
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub;

  const { pathname, search } = request.nextUrl;
  const isProtected = PROTECTED_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );

  if (!userId && isProtected) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    // Preserve where they were heading so login can return them there.
    url.searchParams.set('next', pathname + search);
    return NextResponse.redirect(url);
  }

  /*
   * Reading the profile costs a round trip, so it is worth asking what the
   * answer can still change here.
   *
   * It used to drive two redirects on protected paths — suspended account,
   * and wrong role for the area. Both are enforced again a moment later by
   * requireUser()/requireRole() in the layout that owns the route, from the
   * same `profiles` row, with the same destinations. Doing it in both places
   * doubled the latency of every signed-in page to save a render that costs
   * far less than the query. So the check now lives in one place: the
   * layouts, which are also the ones that cannot be skipped.
   *
   * What is left here is the one decision no layout makes, because the route
   * in question has no signed-in layout: bouncing someone who is already
   * signed in away from /login and /register. Those pages are rare, so the
   * round trip is affordable exactly where it is still needed.
   */
  if (userId && AUTH_ROUTES.includes(pathname)) {
    // Role is read from the database, never from a JWT claim the client could
    // influence.
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .single();

    const role = profile?.role as UserRole | undefined;

    if (role) {
      const url = request.nextUrl.clone();
      url.pathname = ROLE_HOME[role];
      url.search = '';
      return NextResponse.redirect(url);
    }
  }

  return response;
}
