import { describe, expect, it } from 'vitest';
import {
  AuthorizationError,
  assertAllowed,
  canAccessAppointment,
  canAccessConversation,
  canJoinConsultation,
  canReviewAppointment,
  requireAdmin,
  requireOwnership,
  requireRole,
  requireVerifiedDoctor,
  type Actor,
} from '@/lib/algorithms/authorization';

/**
 * TC-SEC-01 .. TC-SEC-22  —  ALGORITHM 8, role-based authorization.
 *
 * These assert the APPLICATION layer of a three-layer model. The authoritative
 * boundary is PostgreSQL Row Level Security; see tests/integration for the
 * policy-level checks that must be run against a live database.
 */

const patient: Actor = { userId: 'p1', role: 'patient', accountStatus: 'active' };
const otherPatient: Actor = { userId: 'p2', role: 'patient', accountStatus: 'active' };
const verifiedDoctor: Actor = {
  userId: 'd1',
  role: 'doctor',
  accountStatus: 'active',
  doctorVerified: true,
};
const pendingDoctor: Actor = {
  userId: 'd2',
  role: 'doctor',
  accountStatus: 'active',
  doctorVerified: false,
};
const admin: Actor = { userId: 'a1', role: 'admin', accountStatus: 'active' };
const suspended: Actor = { userId: 'p3', role: 'patient', accountStatus: 'suspended' };

const APPOINTMENT = { patientId: 'p1', doctorId: 'd1' };

/* -------------------------------------------------------------------------- */
describe('baseline checks', () => {
  it('TC-SEC-01: an anonymous request is rejected with 401', () => {
    const d = requireRole(null, 'patient');
    expect(d.allowed).toBe(false);
    expect(d.allowed === false && d.status).toBe(401);
  });

  it('TC-SEC-02: a suspended account is rejected with 403 for every action', () => {
    for (const decision of [
      requireRole(suspended, 'patient'),
      requireOwnership(suspended, 'p3'),
      canAccessAppointment(suspended, { patientId: 'p3', doctorId: 'd1' }),
      requireAdmin(suspended),
    ]) {
      expect(decision.allowed).toBe(false);
      expect(decision.allowed === false && decision.status).toBe(403);
    }
  });
});

describe('requireRole', () => {
  it('TC-SEC-03: allows the matching role and rejects others', () => {
    expect(requireRole(patient, 'patient').allowed).toBe(true);
    expect(requireRole(patient, 'doctor').allowed).toBe(false);
    expect(requireRole(verifiedDoctor, ['doctor', 'admin']).allowed).toBe(true);
  });

  it('TC-SEC-04: an admin does NOT automatically satisfy a patient-only role', () => {
    // Admins bypass ownership, not role semantics: an admin is not a patient
    // and must not be able to book an appointment as one.
    expect(requireRole(admin, 'patient').allowed).toBe(false);
  });
});

describe('requireOwnership', () => {
  it('TC-SEC-05: the owner is allowed', () => {
    expect(requireOwnership(patient, 'p1').allowed).toBe(true);
  });

  it('TC-SEC-06: a non-owner gets 404, not 403, so ids cannot be enumerated', () => {
    const d = requireOwnership(patient, 'p2');
    expect(d.allowed).toBe(false);
    expect(d.allowed === false && d.status).toBe(404);
    expect(d.allowed === false && d.reason).toBe('Not found.');
  });

  it('TC-SEC-07: an admin bypasses ownership', () => {
    expect(requireOwnership(admin, 'p1').allowed).toBe(true);
  });

  it('TC-SEC-08: a missing owner id is denied', () => {
    expect(requireOwnership(patient, null).allowed).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
describe('canAccessAppointment', () => {
  it('TC-SEC-09: the assigned patient and doctor may read it', () => {
    expect(canAccessAppointment(patient, APPOINTMENT).allowed).toBe(true);
    expect(canAccessAppointment(verifiedDoctor, APPOINTMENT).allowed).toBe(true);
  });

  it('TC-SEC-10: an unrelated patient is denied with 404', () => {
    const d = canAccessAppointment(otherPatient, APPOINTMENT);
    expect(d.allowed).toBe(false);
    expect(d.allowed === false && d.status).toBe(404);
  });

  it('TC-SEC-11: an unrelated doctor is denied', () => {
    expect(canAccessAppointment(pendingDoctor, APPOINTMENT).allowed).toBe(false);
  });

  it('TC-SEC-12: an admin may read it for monitoring', () => {
    expect(canAccessAppointment(admin, APPOINTMENT).allowed).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
describe('canJoinConsultation', () => {
  const start = new Date('2026-03-01T10:00:00.000Z');
  const end = new Date('2026-03-01T10:30:00.000Z');

  const videoAppt = {
    patientId: 'p1',
    doctorId: 'd1',
    status: 'confirmed',
    consultationType: 'video',
    scheduledStart: start.toISOString(),
    scheduledEnd: end.toISOString(),
  };

  it('TC-SEC-13: both participants may join inside the window', () => {
    const during = new Date('2026-03-01T10:05:00.000Z');
    expect(canJoinConsultation(patient, videoAppt, during).allowed).toBe(true);
    expect(canJoinConsultation(verifiedDoctor, videoAppt, during).allowed).toBe(true);
  });

  it('TC-SEC-14: an admin may NOT join a private consultation', () => {
    const during = new Date('2026-03-01T10:05:00.000Z');
    const d = canJoinConsultation(admin, videoAppt, during);
    expect(d.allowed).toBe(false);
    expect(d.allowed === false && d.status).toBe(404);
  });

  it('TC-SEC-15: a third party may not join', () => {
    const during = new Date('2026-03-01T10:05:00.000Z');
    expect(canJoinConsultation(otherPatient, videoAppt, during).allowed).toBe(false);
  });

  it('TC-SEC-16: the room opens 10 minutes early and not before', () => {
    expect(
      canJoinConsultation(patient, videoAppt, new Date('2026-03-01T09:49:00.000Z')).allowed,
    ).toBe(false);
    expect(
      canJoinConsultation(patient, videoAppt, new Date('2026-03-01T09:51:00.000Z')).allowed,
    ).toBe(true);
  });

  it('TC-SEC-17: the room closes after the grace period', () => {
    expect(
      canJoinConsultation(patient, videoAppt, new Date('2026-03-01T10:59:00.000Z')).allowed,
    ).toBe(true);
    const late = canJoinConsultation(patient, videoAppt, new Date('2026-03-01T11:01:00.000Z'));
    expect(late.allowed).toBe(false);
    expect(late.allowed === false && late.reason).toMatch(/ended/i);
  });

  it('TC-SEC-18: an unconfirmed or cancelled appointment cannot be joined', () => {
    const during = new Date('2026-03-01T10:05:00.000Z');
    const pending = canJoinConsultation(patient, { ...videoAppt, status: 'pending' }, during);
    expect(pending.allowed).toBe(false);
    expect(pending.allowed === false && pending.reason).toMatch(/not confirmed/i);
    expect(
      canJoinConsultation(patient, { ...videoAppt, status: 'cancelled' }, during).allowed,
    ).toBe(false);
  });

  it('TC-SEC-19: an in-person appointment has no consultation room', () => {
    const during = new Date('2026-03-01T10:05:00.000Z');
    const d = canJoinConsultation(patient, { ...videoAppt, consultationType: 'in_person' }, during);
    expect(d.allowed).toBe(false);
    expect(d.allowed === false && d.reason).toMatch(/in-person/i);
  });
});

/* -------------------------------------------------------------------------- */
describe('canAccessConversation', () => {
  it('TC-SEC-20: only the two participants may read messages - admins excluded', () => {
    const convo = { patientId: 'p1', doctorId: 'd1' };
    expect(canAccessConversation(patient, convo).allowed).toBe(true);
    expect(canAccessConversation(verifiedDoctor, convo).allowed).toBe(true);
    expect(canAccessConversation(otherPatient, convo).allowed).toBe(false);
    expect(canAccessConversation(admin, convo).allowed).toBe(false);
  });
});

describe('requireVerifiedDoctor', () => {
  it('TC-SEC-21: an unverified doctor cannot act until an admin approves them', () => {
    expect(requireVerifiedDoctor(verifiedDoctor).allowed).toBe(true);
    const d = requireVerifiedDoctor(pendingDoctor);
    expect(d.allowed).toBe(false);
    expect(d.allowed === false && d.reason).toMatch(/awaiting verification/i);
    expect(requireVerifiedDoctor(patient).allowed).toBe(false);
  });
});

describe('canReviewAppointment', () => {
  it('TC-SEC-22: only the patient, only after completion, and only once', () => {
    const completed = { patientId: 'p1', status: 'completed', hasReview: false };
    expect(canReviewAppointment(patient, completed).allowed).toBe(true);

    expect(canReviewAppointment(otherPatient, completed).allowed).toBe(false);
    expect(canReviewAppointment(verifiedDoctor, completed).allowed).toBe(false);

    const notDone = canReviewAppointment(patient, { ...completed, status: 'confirmed' });
    expect(notDone.allowed).toBe(false);
    expect(notDone.allowed === false && notDone.reason).toMatch(/after it has been completed/i);

    const duplicate = canReviewAppointment(patient, { ...completed, hasReview: true });
    expect(duplicate.allowed).toBe(false);
    expect(duplicate.allowed === false && duplicate.reason).toMatch(/already reviewed/i);
  });
});

describe('assertAllowed', () => {
  it('throws AuthorizationError carrying the HTTP status', () => {
    expect(() => assertAllowed({ allowed: true })).not.toThrow();
    try {
      assertAllowed(requireOwnership(patient, 'p2'));
      expect.unreachable('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(AuthorizationError);
      expect((error as AuthorizationError).status).toBe(404);
    }
  });
});
