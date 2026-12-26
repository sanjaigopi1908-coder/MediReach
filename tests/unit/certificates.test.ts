import { describe, expect, it } from 'vitest';
import {
  certificateDecisionSchema,
  certificateNumberSchema,
  certificateRequestSchema,
} from '@/lib/validation/schemas';
import { CERTIFICATE_MAX_PERIOD_DAYS } from '@/config/constants';

/**
 * A medical certificate is a legal document, and the rules that keep this from
 * being a forgery service are spread deliberately:
 *
 *   1. certificates_request_own (migration 0025) refuses a request naming a
 *      doctor the patient has no COMPLETED appointment with. Not testable
 *      here — it is RLS, and tests/integration/rls.test.ts is its home.
 *   2. decide_medical_certificate refuses an unverified doctor and allocates
 *      the number itself.
 *   3. The schemas below, which turn the shape rules into sentences.
 *
 * These tests cover (3), and in particular the two asymmetries that are easy
 * to break in a refactor: issuing needs clinical wording, refusing needs a
 * reason, and neither substitutes for the other.
 */

const DOCTOR = '6f1b0e9e-6a2f-4b3a-9a4a-1c9f3c2b1a11';

const VALID_REQUEST = {
  doctorId: DOCTOR,
  kind: 'sick_leave' as const,
  reason: 'My employer needs a certificate for the three days I was off with a fever.',
  periodStart: '2026-03-10',
  periodEnd: '2026-03-12',
};

describe('certificateRequestSchema', () => {
  it('TC-CERT-01 accepts a well-formed request', () => {
    expect(certificateRequestSchema.safeParse(VALID_REQUEST).success).toBe(true);
  });

  it('TC-CERT-02 accepts a single-day certificate', () => {
    const result = certificateRequestSchema.safeParse({
      ...VALID_REQUEST,
      periodStart: '2026-03-10',
      periodEnd: '2026-03-10',
    });
    expect(result.success).toBe(true);
  });

  it('TC-CERT-03 rejects an end date before the start date', () => {
    const result = certificateRequestSchema.safeParse({
      ...VALID_REQUEST,
      periodStart: '2026-03-12',
      periodEnd: '2026-03-10',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(['periodEnd']);
    }
  });

  it(`TC-CERT-04 rejects a period longer than ${CERTIFICATE_MAX_PERIOD_DAYS} days`, () => {
    // Mirrors certificates_period_sane. The point of the cap is that a typo in
    // the year cannot certify somebody unfit for two decades.
    const result = certificateRequestSchema.safeParse({
      ...VALID_REQUEST,
      periodStart: '2026-01-01',
      periodEnd: '2027-01-01',
    });
    expect(result.success).toBe(false);
  });

  it(`TC-CERT-05 accepts exactly ${CERTIFICATE_MAX_PERIOD_DAYS} days`, () => {
    // The boundary itself is legal: the constraint is `<= 92`, and an
    // off-by-one here would reject a request the database would have accepted.
    const start = new Date(Date.UTC(2026, 0, 1));
    const end = new Date(start.getTime() + CERTIFICATE_MAX_PERIOD_DAYS * 86_400_000);
    const result = certificateRequestSchema.safeParse({
      ...VALID_REQUEST,
      periodStart: start.toISOString().slice(0, 10),
      periodEnd: end.toISOString().slice(0, 10),
    });
    expect(result.success).toBe(true);
  });

  it('TC-CERT-06 rejects a reason too short to tell a doctor anything', () => {
    const result = certificateRequestSchema.safeParse({ ...VALID_REQUEST, reason: 'sick' });
    expect(result.success).toBe(false);
  });

  it('TC-CERT-07 rejects a malformed date rather than coercing it', () => {
    const result = certificateRequestSchema.safeParse({
      ...VALID_REQUEST,
      periodStart: '10/03/2026',
    });
    expect(result.success).toBe(false);
  });

  it('TC-CERT-08 rejects a request that names no doctor', () => {
    const result = certificateRequestSchema.safeParse({ ...VALID_REQUEST, doctorId: 'me' });
    expect(result.success).toBe(false);
  });
});

describe('certificateDecisionSchema', () => {
  const ID = '0f3cb4ee-2b11-4a66-8a1d-9c0b7f5e3d22';

  it('TC-CERT-10 accepts an issue with clinical wording', () => {
    const result = certificateDecisionSchema.safeParse({
      certificateId: ID,
      issue: true,
      clinicalStatement: 'I examined this patient and they were unfit for work for the period.',
    });
    expect(result.success).toBe(true);
  });

  it('TC-CERT-11 refuses to issue with no clinical wording', () => {
    // Mirrors certificates_issued_is_complete. An issued certificate with no
    // text is a signed blank, which is the worst artefact this feature could
    // produce.
    const result = certificateDecisionSchema.safeParse({
      certificateId: ID,
      issue: true,
      clinicalStatement: '',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(['clinicalStatement']);
    }
  });

  it('TC-CERT-12 does not let a doctor note stand in for the certificate wording', () => {
    // The note is for the patient and is not printed. Accepting it here would
    // let a certificate be issued whose only text the document never shows.
    const result = certificateDecisionSchema.safeParse({
      certificateId: ID,
      issue: true,
      clinicalStatement: '',
      doctorNote: 'Issuing this as discussed on the call.',
    });
    expect(result.success).toBe(false);
  });

  it('TC-CERT-13 accepts a refusal with a reason', () => {
    const result = certificateDecisionSchema.safeParse({
      certificateId: ID,
      issue: false,
      doctorNote: 'This period is not covered by our consultation.',
    });
    expect(result.success).toBe(true);
  });

  it('TC-CERT-14 refuses a refusal with no reason', () => {
    // Mirrors certificates_rejection_has_note: a silent refusal leaves the
    // patient with nowhere to go.
    const result = certificateDecisionSchema.safeParse({
      certificateId: ID,
      issue: false,
      doctorNote: '',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(['doctorNote']);
    }
  });
});

describe('certificateNumberSchema', () => {
  it('TC-CERT-20 accepts a number as printed', () => {
    expect(certificateNumberSchema.safeParse('MR-2026-4F7KQ2XB').success).toBe(true);
  });

  it('TC-CERT-21 accepts it typed in lower case with stray spaces', () => {
    // It is copied off a printout by somebody in an HR office, not pasted.
    const result = certificateNumberSchema.safeParse('  mr-2026-4f7kq2xb ');
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toBe('MR-2026-4F7KQ2XB');
  });

  it('TC-CERT-22 rejects the letters the alphabet deliberately omits', () => {
    // I, L, O and U are not in the issuing alphabet, so a number containing
    // one was misread — most likely a 1 or a 0. Rejecting it is more useful
    // than looking it up and reporting "not found".
    for (const bad of ['MR-2026-4F7KQ2XI', 'MR-2026-4F7KQ2XO', 'MR-2026-4F7KQ2XL']) {
      expect(certificateNumberSchema.safeParse(bad).success).toBe(false);
    }
  });

  it('TC-CERT-23 rejects anything that is not a certificate number', () => {
    for (const bad of ['', 'MR-2026', '4F7KQ2XB', "MR-2026-' or 1=1--", 'MR-26-4F7KQ2XB']) {
      expect(certificateNumberSchema.safeParse(bad).success).toBe(false);
    }
  });
});
