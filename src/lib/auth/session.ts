import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { ROLE_HOME, type UserRole } from '@/config/constants';
import type { Actor } from '@/lib/algorithms/authorization';

/**
 * Server-side session access.
 *
 * Identity comes from `supabase.auth.getClaims()`, which verifies the JWT's
 * signature against the project's published JWKS using WebCrypto — locally,
 * in about a millisecond. `getUser()` proves the same thing by asking the
 * auth server, which from here costs a ~300 ms round trip to Stockholm on
 * every single page. `getSession()` remains forbidden: it decodes the cookie
 * without verifying anything, and the client owns the cookie.
 *
 * Two properties make the swap safe rather than merely faster:
 *
 *   - If the project is ever switched back to a symmetric (HS*) signing
 *     secret, or WebCrypto is unavailable, getClaims() falls back to
 *     getUser() by itself. It degrades to slow, never to unverified.
 *   - A valid signature only proves the token was issued by this project.
 *     Whether the account still exists and is still active is read from the
 *     `profiles` row below on every request, so a suspension or deletion
 *     takes effect immediately rather than when the token expires.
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

  const { data: claims, error } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub;

  if (error || !userId) return null;

  /*
   * A doctor's verification state is part of their authorization context, so
   * it is embedded here rather than fetched in a second round trip. The
   * relationship has to be named: `doctors` references `profiles` twice,
   * once as the doctor themself and once as the administrator who verified
   * them, and PostgREST refuses to guess between them.
   */
  const { data: profile } = await supabase
    .from('profiles')
    .select(
      'id, role, full_name, email, phone, avatar_url, account_status, email_verified, doctors!doctors_id_fkey(verification_status)',
    )
    .eq('id', userId)
    .single();

  if (!profile) return null;

  // One-to-one on a shared primary key, but PostgREST may shape it either way.
  const doctorRow = Array.isArray(profile.doctors) ? profile.doctors[0] : profile.doctors;

  const doctorVerified =
    profile.role === 'doctor' ? doctorRow?.verification_status === 'verified' : undefined;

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
