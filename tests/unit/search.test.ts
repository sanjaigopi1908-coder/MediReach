import { describe, expect, it } from 'vitest';
import { paginate, searchDoctors, searchHospitals, sortDoctors } from '@/lib/algorithms/nearby';
import type { DoctorListing, Hospital } from '@/types/domain';

/**
 * TC-ALG-50 .. TC-ALG-68
 * ALGORITHM 2 (nearby doctors), ALGORITHM 3 (nearby hospitals),
 * ALGORITHM 7 (result sorting).
 */

const BENGALURU = { latitude: 12.9716, longitude: 77.5946 };

function doctor(overrides: Partial<DoctorListing> = {}): DoctorListing {
  return {
    doctorId: 'd1',
    fullName: 'Dr Asha Menon',
    avatarUrl: null,
    specialtyName: 'Cardiologist',
    specialtySlug: 'cardiologist',
    qualifications: 'MBBS, MD (Cardiology)',
    experienceYears: 10,
    consultationFee: 500,
    videoConsultationFee: 400,
    offersVideo: true,
    clinicName: 'Lakeview Clinic',
    city: 'Bengaluru',
    latitude: 12.9716,
    longitude: 77.5946,
    ratingAverage: 4.5,
    ratingCount: 20,
    verificationStatus: 'verified',
    isAcceptingPatients: true,
    ...overrides,
  };
}

/** ~2.2 km north of the origin. */
const NEAR = { latitude: 12.9916, longitude: 77.5946 };
/** ~22 km north of the origin. */
const FAR = { latitude: 13.1716, longitude: 77.5946 };

function hospital(overrides: Partial<Hospital> = {}): Hospital {
  return {
    id: 'h1',
    name: 'City General Hospital',
    type: 'government',
    addressLine: '1 Main Road',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincode: '560001',
    website: null,
    isActive: true,
    phone: '+911234567890',
    latitude: 12.9716,
    longitude: 77.5946,
    hasEmergency: true,
    emergencyVerified: true,
    emergencyVerifiedSource: 'State health directory',
    operatingHours: '24x7',
    facilities: ['ICU', 'Pharmacy'],
    ratingAverage: 4.1,
    isDemoRecord: true,
    ...overrides,
  };
}

/* -------------------------------------------------------------------------- */
describe('ALGORITHM 2 - nearby doctor search', () => {
  it('TC-ALG-50: excludes unverified and rejected doctors from results', () => {
    const rows = [
      doctor({ doctorId: 'verified' }),
      doctor({ doctorId: 'pending', verificationStatus: 'pending' }),
      doctor({ doctorId: 'rejected', verificationStatus: 'rejected' }),
    ];
    const results = searchDoctors(rows, {});
    expect(results.map((d) => d.doctorId)).toEqual(['verified']);
  });

  it('TC-ALG-51: annotates results with a real Haversine distance', () => {
    const rows = [doctor({ doctorId: 'near', ...NEAR })];
    const [result] = searchDoctors(rows, { origin: BENGALURU, radiusKm: 10 });
    expect(result.distanceKm).toBeGreaterThan(2.1);
    expect(result.distanceKm).toBeLessThan(2.3);
  });

  it('TC-ALG-52: applies the radius filter', () => {
    const rows = [doctor({ doctorId: 'near', ...NEAR }), doctor({ doctorId: 'far', ...FAR })];
    expect(searchDoctors(rows, { origin: BENGALURU, radiusKm: 5 }).map((d) => d.doctorId)).toEqual([
      'near',
    ]);
    expect(
      searchDoctors(rows, { origin: BENGALURU, radiusKm: 25 }).map((d) => d.doctorId),
    ).toEqual(['near', 'far']);
  });

  it('TC-ALG-53: excludes doctors without coordinates from a radius search', () => {
    // Critical: a doctor whose location is unknown must not be shown with a
    // fabricated distance, nor silently treated as nearby.
    const rows = [
      doctor({ doctorId: 'located', ...NEAR }),
      doctor({ doctorId: 'unlocated', latitude: null, longitude: null }),
    ];
    const results = searchDoctors(rows, { origin: BENGALURU, radiusKm: 50 });
    expect(results.map((d) => d.doctorId)).toEqual(['located']);
  });

  it('TC-ALG-54: keeps unlocated doctors when no origin is supplied', () => {
    const rows = [doctor({ doctorId: 'unlocated', latitude: null, longitude: null })];
    const results = searchDoctors(rows, {});
    expect(results).toHaveLength(1);
    expect(results[0].distanceKm).toBeNull();
  });

  it('TC-ALG-55: filters by specialty', () => {
    const rows = [
      doctor({ doctorId: 'cardio', specialtySlug: 'cardiologist' }),
      doctor({ doctorId: 'derm', specialtySlug: 'dermatologist' }),
    ];
    expect(searchDoctors(rows, { specialtySlug: 'dermatologist' }).map((d) => d.doctorId)).toEqual([
      'derm',
    ]);
  });

  it('TC-ALG-56: text query matches name, specialty, clinic and city with AND semantics', () => {
    const rows = [
      doctor({ doctorId: 'asha', fullName: 'Dr Asha Menon', city: 'Bengaluru' }),
      doctor({
        doctorId: 'ravi',
        fullName: 'Dr Ravi Kumar',
        city: 'Chennai',
        specialtyName: 'Dermatologist',
        specialtySlug: 'dermatologist',
      }),
    ];
    expect(searchDoctors(rows, { query: 'asha' }).map((d) => d.doctorId)).toEqual(['asha']);
    expect(searchDoctors(rows, { query: 'lakeview' }).map((d) => d.doctorId).sort()).toEqual([
      'asha',
      'ravi',
    ]);
    // Both terms must match the same record.
    expect(searchDoctors(rows, { query: 'ravi chennai' }).map((d) => d.doctorId)).toEqual(['ravi']);
    expect(searchDoctors(rows, { query: 'ravi bengaluru' })).toHaveLength(0);
  });

  it('TC-ALG-57: filters by maximum fee', () => {
    const rows = [
      doctor({ doctorId: 'cheap', consultationFee: 300 }),
      doctor({ doctorId: 'pricey', consultationFee: 1200 }),
    ];
    expect(searchDoctors(rows, { maxFee: 500 }).map((d) => d.doctorId)).toEqual(['cheap']);
  });

  it('TC-ALG-58: a doctor with no reviews fails a minimum-rating filter', () => {
    const rows = [
      doctor({ doctorId: 'rated', ratingAverage: 4.6, ratingCount: 12 }),
      doctor({ doctorId: 'unrated', ratingAverage: 0, ratingCount: 0 }),
    ];
    expect(searchDoctors(rows, { minRating: 4 }).map((d) => d.doctorId)).toEqual(['rated']);
  });

  it('TC-ALG-59: filters by video availability and accepting-patients', () => {
    const rows = [
      doctor({ doctorId: 'video', offersVideo: true }),
      doctor({ doctorId: 'novideo', offersVideo: false }),
      doctor({ doctorId: 'closed', isAcceptingPatients: false }),
    ];
    expect(searchDoctors(rows, { videoOnly: true }).map((d) => d.doctorId).sort()).toEqual([
      'closed',
      'video',
    ]);
    expect(searchDoctors(rows, { availableOnly: true }).map((d) => d.doctorId).sort()).toEqual([
      'novideo',
      'video',
    ]);
  });

  it('TC-ALG-60: defaults to distance ordering with an origin, rating without', () => {
    const rows = [
      doctor({ doctorId: 'far', ...FAR, ratingAverage: 5, ratingCount: 50 }),
      doctor({ doctorId: 'near', ...NEAR, ratingAverage: 3, ratingCount: 50 }),
    ];
    expect(searchDoctors(rows, { origin: BENGALURU }).map((d) => d.doctorId)).toEqual([
      'near',
      'far',
    ]);
    expect(searchDoctors(rows, {}).map((d) => d.doctorId)).toEqual(['far', 'near']);
  });

  it('TC-ALG-61: ignores an invalid origin rather than failing', () => {
    const rows = [doctor({ doctorId: 'd' })];
    const results = searchDoctors(rows, {
      origin: { latitude: 0, longitude: 0 },
      radiusKm: 5,
    });
    expect(results).toHaveLength(1);
    expect(results[0].distanceKm).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
describe('ALGORITHM 7 - result sorting', () => {
  it('TC-ALG-62: sorts by distance ascending, unknown distances last', () => {
    const rows: DoctorListing[] = [
      doctor({ doctorId: 'unknown', distanceKm: null }),
      doctor({ doctorId: 'far', distanceKm: 12 }),
      doctor({ doctorId: 'near', distanceKm: 1.5 }),
    ];
    expect(sortDoctors(rows, 'distance').map((d) => d.doctorId)).toEqual([
      'near',
      'far',
      'unknown',
    ]);
  });

  it('TC-ALG-63: review count breaks a rating tie', () => {
    const rows = [
      doctor({ doctorId: 'one-review', ratingAverage: 5, ratingCount: 1 }),
      doctor({ doctorId: 'many-reviews', ratingAverage: 5, ratingCount: 240 }),
    ];
    expect(sortDoctors(rows, 'rating').map((d) => d.doctorId)).toEqual([
      'many-reviews',
      'one-review',
    ]);
  });

  it('TC-ALG-64: sorts by fee in both directions and by experience', () => {
    const rows = [
      doctor({ doctorId: 'mid', consultationFee: 500, experienceYears: 5 }),
      doctor({ doctorId: 'low', consultationFee: 200, experienceYears: 20 }),
      doctor({ doctorId: 'high', consultationFee: 900, experienceYears: 12 }),
    ];
    expect(sortDoctors(rows, 'fee_asc').map((d) => d.doctorId)).toEqual(['low', 'mid', 'high']);
    expect(sortDoctors(rows, 'fee_desc').map((d) => d.doctorId)).toEqual(['high', 'mid', 'low']);
    expect(sortDoctors(rows, 'experience').map((d) => d.doctorId)).toEqual(['low', 'high', 'mid']);
  });

  it('TC-ALG-65: is non-mutating and deterministic', () => {
    const rows = [doctor({ doctorId: 'b', fullName: 'Dr B' }), doctor({ doctorId: 'a', fullName: 'Dr A' })];
    const snapshot = rows.map((r) => r.doctorId);
    const once = sortDoctors(rows, 'rating').map((d) => d.doctorId);
    const twice = sortDoctors(rows, 'rating').map((d) => d.doctorId);
    expect(rows.map((r) => r.doctorId)).toEqual(snapshot); // input untouched
    expect(once).toEqual(twice);
    expect(once).toEqual(['a', 'b']); // alphabetical tie-break
  });
});

/* -------------------------------------------------------------------------- */
describe('ALGORITHM 3 - nearby hospital search', () => {
  it('TC-ALG-66: emergency filter uses verified status, not the raw claim', () => {
    const rows = [
      hospital({ id: 'verified', hasEmergency: true, emergencyVerified: true }),
      hospital({ id: 'claimed', hasEmergency: true, emergencyVerified: false }),
      hospital({ id: 'none', hasEmergency: false, emergencyVerified: false }),
    ];
    expect(searchHospitals(rows, { emergencyOnly: true }).map((h) => h.id)).toEqual(['verified']);
  });

  it('TC-ALG-67: filters by type and orders by distance', () => {
    const rows = [
      hospital({ id: 'far-gov', type: 'government', ...FAR }),
      hospital({ id: 'near-gov', type: 'government', ...NEAR }),
      hospital({ id: 'near-clinic', type: 'clinic', ...NEAR }),
    ];
    const results = searchHospitals(rows, {
      origin: BENGALURU,
      radiusKm: 50,
      types: ['government'],
    });
    expect(results.map((h) => h.id)).toEqual(['near-gov', 'far-gov']);
    expect(results[0].distanceKm).toBeLessThan(results[1].distanceKm!);
  });

  it('TC-ALG-68: falls back to name ordering with no origin', () => {
    const rows = [hospital({ id: 'z', name: 'Zenith Clinic' }), hospital({ id: 'a', name: 'Apollo Centre' })];
    expect(searchHospitals(rows, {}).map((h) => h.id)).toEqual(['a', 'z']);
  });

  it('matches a hospital name query', () => {
    const rows = [hospital({ id: 'city', name: 'City General Hospital' }), hospital({ id: 'rural', name: 'Rural Health Centre' })];
    expect(searchHospitals(rows, { query: 'city general' }).map((h) => h.id)).toEqual(['city']);
  });
});

/* -------------------------------------------------------------------------- */
describe('paginate', () => {
  it('slices pages and reports hasMore correctly', () => {
    const items = Array.from({ length: 25 }, (_, i) => i);
    const p1 = paginate(items, 1, 10);
    expect(p1.items).toHaveLength(10);
    expect(p1.total).toBe(25);
    expect(p1.hasMore).toBe(true);

    const p3 = paginate(items, 3, 10);
    expect(p3.items).toEqual([20, 21, 22, 23, 24]);
    expect(p3.hasMore).toBe(false);

    // Out-of-range pages are clamped, never negative-indexed.
    expect(paginate(items, 0, 10).page).toBe(1);
    expect(paginate(items, 99, 10).items).toEqual([]);
  });
});
