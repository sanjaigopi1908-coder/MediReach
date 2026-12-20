'use client';

import { createBrowserClient } from '@supabase/ssr';
import { env } from '@/config/env';
import type { Database } from '@/types/database';

/**
 * Supabase client for Client Components.
 *
 * Uses the anon key, so every query runs as the signed-in user and is subject
 * to Row Level Security. There is no privileged path from the browser.
 */
export function createClient() {
  return createBrowserClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}
