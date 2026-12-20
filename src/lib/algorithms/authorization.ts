/**
 * ============================================================================
 * ALGORITHM 8 — Role-based authorization
 * ============================================================================
 *
 * PURPOSE
 *   Decide whether a given actor may perform a given action on a given
 *   resource.
 *
 * DEFENCE IN DEPTH — read this before changing anything here.
 *   This module is layer 2 of 3. It is NOT the security boundary.
 *
 *     Layer 1  PostgreSQL Row Level Security  (authoritative)
 *              Every table has RLS enabled; a patient physically cannot SELECT
 *              another patient's appointment, whatever the application code
 *              does. See database/migrations/0008_rls_policies.sql.
 *
 *     Layer 2  This module, called from Server Components, Server Actions and
 *              Route Handlers. It gives correct HTTP status codes and useful
 *              error messages, and it stops a request before it wastes a
 *              database round-trip.
 *
 *     Layer 3  Client-side route guards and conditional UI. Cosmetic only —
 *              it hides controls the user cannot use. It is trivially bypassed
 *              and is never relied upon.
 *
 *   The role is always read from the server-verified session (the `profiles`
 *   row keyed by `auth.uid()`), never from a form field, a cookie the client
 *   can write, or a `role` query parameter.
 *
 * INPUT   actor { userId, role, accountStatus }, action, resource
 * OUTPUT  { allowed: true } | { allowed: false, reason, status }
 *
 * PSEUDOCODE
 *   FUNCTION authorize(actor, action, resource):
 *       IF actor IS NULL                      THEN DENY 401 'Not signed in'
 *       IF actor.accountStatus ≠ 'active'     THEN DENY 403 'Account suspended'
 *       IF actor.role = 'admin'               THEN ALLOW        // admins bypass ownership
 *       IF action REQUIRES role ≠ actor.role  THEN DENY 403 'Wrong role'
 *       IF resource IS owned AND owner ≠ actor.userId THEN DENY 404 'Not found'
 *       RETURN ALLOW
 *
 *   Note the deliberate 404 on an ownership failure: replying 403 would
 *   confirm that a resource with that id exists, leaking information to an
 *   attacker enumerating UUIDs.
 *
 * COMPLEXITY  O(1).
 */

import type { AccountStatus, UserRole } from '@/config/constants';

export interface Actor {
  userId: string;
  role: UserRole;
  accountStatus: AccountStatus;
  /** Doctors may only act once an administrator has verified them. */
  doctorVerified?: boolean;
}

export type Decision =
  | { allowed: true }
  | { allowed: false; reason: string; status: 401 | 403 | 404 };

const DENY_UNAUTHENTICATED: Decision = {
  allowed: false,
  reason: 'You must be signed in to do this.',
  status: 401,
};

const DENY_SUSPENDED: Decision = {
  allowed: false,
  reason: 'This account has been suspended. Contact support for help.',
  status: 403,
};

/** Hides existence of the resource rather than confirming it. */
const DENY_NOT_FOUND: Decision = {
  allowed: false,
  reason: 'Not found.',
  status: 404,
};

const denyRole = (required: UserRole | UserRole[]): Decision => ({
  allowed: false,
  reason: `This action requires a ${[required].flat().join(' or ')} account.`,
  status: 403,
});

/** Baseline checks every authorization shares. Returns null when they pass. */
function baseline(actor: Actor | null | undefined): Decision | null {
  if (!actor) return DENY_UNAUTHENTICATED;
  if (actor.accountStatus !== 'active') return DENY_SUSPENDED;
  return null;
}

/** Does the actor hold one of the required roles? */
export function requireRole(
  actor: Actor | null | undefined,
  required: UserRole | UserRole[],
): Decision {
  const base = baseline(actor);
  if (base) return base;

  const allowedRoles = [required].flat();
  if (!allowedRoles.includes(actor!.role)) return denyRole(required);
  return { allowed: true };
}

/**
 * Does the actor own this resource, or is the actor an admin?
 * Admins are intentionally exempt: moderation and verification require it.
 */
export function requireOwnership(
  actor: Actor | null | undefined,
  ownerId: string | null | undefined,
): Decision {
  const base = baseline(actor);
  if (base) return base;
  if (actor!.role === 'admin') return { allowed: true };
  if (!ownerId || ownerId !== actor!.userId) return DENY_NOT_FOUND;
  return { allowed: true };
}

/**
 * Appointment access: the assigned patient, the assigned doctor, or an admin.
 * Used for appointment detail, messaging context and video rooms.
 */
export function canAccessAppointment(
  actor: Actor | null | undefined,
  appointment: { patientId: string; doctorId: string } | null | undefined,
): Decision {
  const base = baseline(actor);
  if (base) return base;
  if (!appointment) return DENY_NOT_FOUND;
  if (actor!.role === 'admin') return { allowed: true };
  if (actor!.userId === appointment.patientId || actor!.userId === appointment.doctorId) {
    return { allowed: true };
  }
  return DENY_NOT_FOUND;
}

/**
 * Video consultation room access.
 *
 * Stricter than appointment access on purpose:
 *   - admins are NOT admitted to a live consultation; observing a private
 *     medical conversation is not a moderation power;
 *   - the appointment must be a video consultation that is still live
 *     (confirmed, not cancelled/completed);
 *   - the join window opens shortly before the slot and closes after it, so a
 *     stale link cannot reopen a finished consultation.
 */
export const VIDEO_JOIN_EARLY_MINUTES = 10;
export const VIDEO_JOIN_GRACE_MINUTES = 30;

export function canJoinConsultation(
  actor: Actor | null | undefined,
  appointment:
    | {
        patientId: string;
        doctorId: string;
        status: string;
        consultationType: string;
        scheduledStart: string;
        scheduledEnd: string;
      }
    | null
    | undefined,
  now: Date = new Date(),
): Decision {
  const base = baseline(actor);
  if (base) return base;
  if (!appointment) return DENY_NOT_FOUND;

  const isParticipant =
    actor!.userId === appointment.patientId || actor!.userId === appointment.doctorId;
  if (!isParticipant) return DENY_NOT_FOUND;

  if (appointment.consultationType !== 'video') {
    return {
      allowed: false,
      reason: 'This appointment is an in-person visit, not a video consultation.',
      status: 403,
    };
  }

  if (appointment.status !== 'confirmed') {
    return {
      allowed: false,
      reason:
        appointment.status === 'pending'
          ? 'The doctor has not confirmed this appointment yet.'
          : `This consultation is ${appointment.status.replace('_', ' ')} and cannot be joined.`,
      status: 403,
    };
  }

  const opensAt = new Date(
    new Date(appointment.scheduledStart).getTime() - VIDEO_JOIN_EARLY_MINUTES * 60_000,
  );
  const closesAt = new Date(
    new Date(appointment.scheduledEnd).getTime() + VIDEO_JOIN_GRACE_MINUTES * 60_000,
  );

  if (now < opensAt) {
    return {
      allowed: false,
      reason: `The consultation room opens ${VIDEO_JOIN_EARLY_MINUTES} minutes before your appointment.`,
      status: 403,
    };
  }
  if (now > closesAt) {
    return { allowed: false, reason: 'This consultation has ended.', status: 403 };
  }

  return { allowed: true };
}

/** Only the two participants may read or post in a conversation. */
export function canAccessConversation(
  actor: Actor | null | undefined,
  conversation: { patientId: string; doctorId: string } | null | undefined,
): Decision {
  const base = baseline(actor);
  if (base) return base;
  if (!conversation) return DENY_NOT_FOUND;
  // Admins are excluded: private clinical messages are not moderation material.
  if (actor!.userId === conversation.patientId || actor!.userId === conversation.doctorId) {
    return { allowed: true };
  }
  return DENY_NOT_FOUND;
}

/**
 * A doctor may only accept appointments and run consultations once verified.
 * This mirrors the `doctors_must_be_verified` database constraint.
 */
export function requireVerifiedDoctor(actor: Actor | null | undefined): Decision {
  const roleCheck = requireRole(actor, 'doctor');
  if (!roleCheck.allowed) return roleCheck;
  if (!actor!.doctorVerified) {
    return {
      allowed: false,
      reason:
        'Your account is awaiting verification. An administrator must approve your credentials before you can accept appointments.',
      status: 403,
    };
  }
  return { allowed: true };
}

/**
 * A patient may review an appointment only when all of the following hold:
 *   - they are the assigned patient,
 *   - the appointment is `completed`,
 *   - they have not already reviewed it (enforced by a UNIQUE constraint on
 *     reviews.appointment_id, so a race cannot create a duplicate).
 */
export function canReviewAppointment(
  actor: Actor | null | undefined,
  appointment:
    | { patientId: string; status: string; hasReview?: boolean }
    | null
    | undefined,
): Decision {
  const base = baseline(actor);
  if (base) return base;
  if (!appointment) return DENY_NOT_FOUND;
  if (actor!.userId !== appointment.patientId) return DENY_NOT_FOUND;
  if (appointment.status !== 'completed') {
    return {
      allowed: false,
      reason: 'You can only review an appointment after it has been completed.',
      status: 403,
    };
  }
  if (appointment.hasReview) {
    return { allowed: false, reason: 'You have already reviewed this appointment.', status: 403 };
  }
  return { allowed: true };
}

/** Admin-only actions: verification, suspension, moderation, platform stats. */
export function requireAdmin(actor: Actor | null | undefined): Decision {
  return requireRole(actor, 'admin');
}

/** Throwing wrapper for Server Actions, which surface the message to the user. */
export class AuthorizationError extends Error {
  constructor(
    message: string,
    public readonly status: 401 | 403 | 404,
  ) {
    super(message);
    this.name = 'AuthorizationError';
  }
}

export function assertAllowed(decision: Decision): asserts decision is { allowed: true } {
  if (!decision.allowed) {
    throw new AuthorizationError(decision.reason, decision.status);
  }
}
