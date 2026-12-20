import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';

/**
 * Integration-test harness.
 *
 * Every test file calls {@link requireTestDatabase} in a `beforeAll`. When the
 * environment is not configured the suite SKIPS. It must never pass by
 * default: a green tick for a test that did not touch a database is worse than
 * no test at all, because it is believed.
 */

export const TEST_URL = process.env.TEST_SUPABASE_URL;
export const TEST_ANON_KEY = process.env.TEST_SUPABASE_ANON_KEY;
export const TEST_SERVICE_KEY = process.env.TEST_SUPABASE_SERVICE_ROLE_KEY;

/** True when all three variables are present. */
export const hasTestDatabase = Boolean(TEST_URL && TEST_ANON_KEY && TEST_SERVICE_KEY);

/** A client with the anon key, i.e. subject to RLS exactly as a browser is. */
export function anonClient(): SupabaseClient<Database> {
  if (!hasTestDatabase) throw new Error('Test database is not configured.');
  return createClient<Database>(TEST_URL!, TEST_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * A service-role client, used ONLY to arrange fixtures and to tear them down.
 * No assertion may be made through this client: it bypasses RLS, so proving
 * something with it proves nothing about what a real user can do.
 */
export function serviceClient(): SupabaseClient<Database> {
  if (!hasTestDatabase) throw new Error('Test database is not configured.');
  return createClient<Database>(TEST_URL!, TEST_SERVICE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Create a confirmed auth user and return a client signed in as them. */
export async function createUser(
  email: string,
  role: 'patient' | 'doctor' | 'admin',
  fullName: string,
): Promise<{ id: string; client: SupabaseClient<Database> }> {
  const admin = serviceClient();
  const password = 'Test-Password-1!';

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName, role },
  });

  if (error || !data.user) {
    throw new Error(`Could not create ${role} ${email}: ${error?.message}`);
  }

  const client = anonClient();
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) {
    throw new Error(`Could not sign in ${email}: ${signInError.message}`);
  }

  return { id: data.user.id, client };
}

/** Remove users created by a test run. */
export async function deleteUsers(ids: string[]) {
  const admin = serviceClient();
  for (const id of ids) {
    await admin.auth.admin.deleteUser(id).catch(() => {
      // Already gone, or deleted by cascade. Not worth failing teardown over.
    });
  }
}

/** A unique email per run so repeated runs do not collide. */
export const testEmail = (prefix: string) =>
  `${prefix}+${Date.now()}-${Math.random().toString(36).slice(2, 8)}@medireach.test`;
