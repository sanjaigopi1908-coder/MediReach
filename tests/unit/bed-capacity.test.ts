import { describe, expect, it } from 'vitest';
import { hospitalSchema } from '@/lib/validation/schemas';

/**
 * Bed capacity is a number patients act on, so it may not be stored without
 * saying where it came from. That rule lives in three places on purpose:
 *
 *   1. the CHECK constraint hospitals_beds_have_a_source (migration 0021),
 *   2. hospitalSchema, tested here,
 *   3. saveHospitalAction, which clears the provenance when the count goes.
 *
 * The constraint is the one that cannot be bypassed, but it answers with a
 * Postgres error code. This layer is what turns the rule into a sentence an
 * administrator can act on, so it is worth its own tests.
 */

const VALID = {
  name: 'Aditya Hospital',
  type: 'private' as const,
  addressLine: '7, Barnaby Road, Kilpauk',
  city: 'Chennai',
  state: 'Tamil Nadu',
  latitude: 13.08068,
  longitude: 80.24862,
  hasEmergency: false,
  emergencyVerified: false,
  facilities: [],
  isActive: true,
};

describe('hospitalSchema — bed capacity', () => {
  it('TC-BED-01 accepts a hospital with no bed count at all', () => {
    // "Unknown" is a real answer. 626 of 628 imported hospitals are in this
    // state and the page says "not recorded" for them.
    const result = hospitalSchema.safeParse(VALID);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.bedsTotal).toBeUndefined();
  });

  it('TC-BED-02 treats an empty string from the form as unknown, not as zero', () => {
    const result = hospitalSchema.safeParse({ ...VALID, bedsTotal: '' });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.bedsTotal).toBeUndefined();
  });

  it('TC-BED-03 refuses a bed count with no source', () => {
    const result = hospitalSchema.safeParse({ ...VALID, bedsTotal: 35 });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(
        'Say where the bed count came from before recording it',
      );
    }
  });

  it('TC-BED-04 accepts a bed count that names its source', () => {
    const result = hospitalSchema.safeParse({
      ...VALID,
      bedsTotal: 35,
      bedsSource: 'official-website',
      bedsSourceUrl: 'https://adityahospital.co.in/about-us/',
      bedsQuote: 'Our 35-bedded hospital is equipped with modern diagnostic facilities',
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.bedsTotal).toBe(35);
  });

  it('TC-BED-05 coerces the string a number input actually submits', () => {
    const result = hospitalSchema.safeParse({
      ...VALID,
      bedsTotal: '51',
      bedsSource: 'official-website',
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.bedsTotal).toBe(51);
  });

  it('TC-BED-06 rejects a figure larger than any real hospital', () => {
    // Guards against a group-wide total being pasted in for one branch,
    // which is the single likeliest way a wrong number gets here.
    const result = hospitalSchema.safeParse({
      ...VALID,
      bedsTotal: 999999,
      bedsSource: 'manual',
    });
    expect(result.success).toBe(false);
  });

  it('TC-BED-07 rejects zero, a negative count and a fraction', () => {
    for (const beds of [0, -5, 12.5]) {
      const result = hospitalSchema.safeParse({ ...VALID, bedsTotal: beds, bedsSource: 'manual' });
      expect(result.success, `beds=${beds} should be refused`).toBe(false);
    }
  });

  it('TC-BED-08 rejects a source that is not one the database allows', () => {
    // Mirrors hospitals_beds_source_known. A value this schema let through
    // would fail at the database with a constraint error instead of a
    // readable message.
    const result = hospitalSchema.safeParse({
      ...VALID,
      bedsTotal: 35,
      bedsSource: 'someone-told-me',
    });
    expect(result.success).toBe(false);
  });

  it('TC-BED-09 rejects a source page that is not a full URL', () => {
    const result = hospitalSchema.safeParse({
      ...VALID,
      bedsTotal: 35,
      bedsSource: 'official-website',
      bedsSourceUrl: 'adityahospital.co.in',
    });
    expect(result.success).toBe(false);
  });

  it('TC-BED-10 still refuses an unsourced count when everything else is valid', () => {
    // The emergency rule and the beds rule are separate refinements; this
    // checks the beds one is not shadowed by a passing emergency block.
    const result = hospitalSchema.safeParse({
      ...VALID,
      hasEmergency: true,
      emergencyVerified: true,
      emergencyVerifiedSource: 'Phoned the hospital, 2026-12-20',
      bedsTotal: 220,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path.includes('bedsSource'))).toBe(true);
    }
  });
});
