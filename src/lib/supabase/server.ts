import 'server-only';
import { cookies } from 'next/headers';
import { io } from 'next/cache';
import { createServerClient } from '@supabase/ssr';
import { env } from '@/config/env';
import type { Database } from '@/types/database';

/**
 * Supabase client for Server Components, Server Actions and Route Handlers.
 *
 * Still the anon key: the session comes from the request cookies, so RLS
 * applies exactly as it does in the browser. Running server-side buys us
 * latency and the ability to keep data out of the client bundle — not extra
 * privilege.
 */
export async function createClient() {
  /*
   * Cache Components refuses to prerender an unstable value, and the Supabase
   * auth client reads Date.now() to decide whether the access token in the
   * cookie has expired. Awaiting cookies() is not enough to excuse that:
   * under partial prefetching request data can resolve during a runtime
   * prerender, so the clock read still lands in the prerender and fails the
   * route — which is what made /doctors and /patient/dashboard throw.
   *
   * io() marks everything after it as request-time work, so the prerender
   * stops here and the Suspense fallback ships in the shell instead. It is a
   * no-op inside a 'use cache' scope and during a real request, so Server
   * Actions and Route Handlers are unaffected.
   */
  await io();

  const cookieStore = await cookies();

  return createServerClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Called from a Server Component, where cookies are read-only.
            // The middleware refreshes the session instead, so this is safe
            // to ignore.
          }
        },
      },
    },
  );
}
