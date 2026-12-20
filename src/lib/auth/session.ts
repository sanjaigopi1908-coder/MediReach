import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { ROLE_HOME, type UserRole } from '@/config/constants';
import type { Actor } from '@/lib/algorithms/authorization';

/**
 * Server-side session access.
 *
 * Every function here uses `supabase.auth.getUser()`, which revalidates the
 * JWT against Supabase Auth. `getSession()` merely decodes the cookie, which
 * the client controls — it must never be the basis of an authorization
 * decision.
 *
 * `cache()` deduplicates the lookup within a single render pass, so a layout
 * and three Server Components asking "who is this?" cost one round-trip.
 */

export interface SessionUser extends Actor {
  email: string;
  fullName: string;
  avatarUrl: string | null;
  phone: string | null;
  emailVerified: boolean;
}

/** The signed-in user, or null. Never throws. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await createClient();

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) return null;

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, role, full_name, email, phone, avatar_url, account_status, email_verified')
    .eq('id', user.id)
    .single();

  if (!profile) return null;

  // A doctor's verification state is part of their authorization context, so
  // it is fetched here rather than re-queried at every call site.
  let doctorVerified: boolean | undefined;
  if (profile.role === 'doctor') {
    const { data: doctor } = await supabase
      .from('doctors')
      .select('verification_status')
      .eq('id', user.id)
      .single();
    doctorVerified = doctor?.verification_status === 'verified';
  }

  return {
    userId: profile.id,
    role: profile.role,
    accountStatus: profile.account_status,
    doctorVerified,
    email: profile.email,
    fullName: profile.full_name,
    avatarUrl: profile.avatar_url,
    phone: profile.phone,
    emailVerified: profile.email_verified,
  };
});

/**
 * Require a signed-in user, redirecting to the login page otherwise.
 * `next` preserves where they were heading.
 */
export async function requireUser(next?: string): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) {
    redirect(next ? `/login?next=${encodeURIComponent(next)}` : '/login');
  }
  if (user.accountStatus !== 'active') {
    redirect('/account-suspended');
  }
  return user;
}

/**
 * Require a specific role. A user with the wrong role is sent to their own
 * dashboard rather than shown a 403 — they are not an attacker, just lost.
 */
export async function requireRole(role: UserRole, next?: string): Promise<SessionUser> {
  const user = await requireUser(next);
  if (user.role !== role) {
    redirect(ROLE_HOME[user.role]);
  }
  return user;
}

export const requirePatient = (next?: string) => requireRole('patient', next);
export const requireDoctor = (next?: string) => requireRole('doctor', next);
export const requireAdmin = (next?: string) => requireRole('admin', next);

/** A doctor who has been verified by an administrator. */
export async function requireVerifiedDoctor(next?: string): Promise<SessionUser> {
  const user = await requireDoctor(next);
  if (!user.doctorVerified) {
    redirect('/doctor/pending-verification');
  }
  return user;
}
