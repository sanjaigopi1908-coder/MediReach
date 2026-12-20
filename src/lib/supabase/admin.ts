import 'server-only';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { env } from '@/config/env';
import { serverEnv } from '@/config/env.server';
import type { Database } from '@/types/database';

/**
 * Service-role client. **Bypasses Row Level Security entirely.**
 *
 * Reach for this only where there is genuinely no user session to act under —
 * currently just the seed script and the account-bootstrap path. Anything a
 * signed-in administrator does goes through a SECURITY DEFINER RPC
 * (`verify_doctor`, `set_account_status`, `moderate_review`, …) so the
 * authorization check lives in the database next to the data it protects.
 *
 * @throws when SUPABASE_SERVICE_ROLE_KEY is not configured.
 */
export function createAdminClient() {
  const key = serverEnv.SUPABASE_SERVICE_ROLE_KEY;

  if (!key) {
    throw new Error(
      'SUPABASE_SERVICE_ROLE_KEY is not set. This operation requires the ' +
        'service-role key; add it to .env.local (server-side only).',
    );
  }

  return createSupabaseClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
