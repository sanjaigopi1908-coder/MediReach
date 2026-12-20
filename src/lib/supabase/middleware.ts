import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { env } from '@/config/env';
import { ROLE_HOME, type UserRole } from '@/config/constants';
import type { Database } from '@/types/database';

/**
 * Route protection and session refresh.
 *
 * Two jobs:
 *   1. Refresh the Supabase session cookie so a Server Component never sees a
 *      stale token.
 *   2. Keep signed-out users out of the dashboards, and keep each role inside
 *      its own area.
 *
 * This is a convenience boundary, not the security boundary — Row Level
 * Security is. Middleware gives a clean redirect instead of an empty page;
 * even if it were bypassed entirely, the database would still refuse the data.
 */

const ROLE_PREFIX: Record<string, UserRole> = {
  '/patient': 'patient',
  '/doctor': 'doctor',
  '/admin': 'admin',
};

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

  // getUser() revalidates the JWT with Supabase Auth. getSession() only decodes
  // the cookie, which a client could have tampered with — never use it here.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname, search } = request.nextUrl;
  const isProtected = PROTECTED_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );

  if (!user && isProtected) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    // Preserve where they were heading so login can return them there.
    url.searchParams.set('next', pathname + search);
    return NextResponse.redirect(url);
  }

  if (user) {
    // Role is read from the database, never from a JWT claim the client could
    // influence.
    const { data: profile } = await supabase
      .from('profiles')
      .select('role, account_status')
      .eq('id', user.id)
      .single();

    const role = profile?.role as UserRole | undefined;

    // A suspended or deleted account is signed out of every protected area.
    if (profile && profile.account_status !== 'active' && isProtected) {
      const url = request.nextUrl.clone();
      url.pathname = '/account-suspended';
      url.search = '';
      return NextResponse.redirect(url);
    }

    if (role) {
      // Wrong-area access: send them to their own dashboard rather than a 403.
      for (const [prefix, requiredRole] of Object.entries(ROLE_PREFIX)) {
        if ((pathname === prefix || pathname.startsWith(`${prefix}/`)) && role !== requiredRole) {
          const url = request.nextUrl.clone();
          url.pathname = ROLE_HOME[role];
          url.search = '';
          return NextResponse.redirect(url);
        }
      }

      // Already signed in: no reason to see the login or register pages.
      if (AUTH_ROUTES.includes(pathname)) {
        const url = request.nextUrl.clone();
        url.pathname = ROLE_HOME[role];
        url.search = '';
        return NextResponse.redirect(url);
      }
    }
  }

  return response;
}
