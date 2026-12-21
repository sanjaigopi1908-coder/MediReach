import { describe, expect, it } from 'vitest';
import { formatHospitalAddress } from '@/lib/utils';

/**
 * Cases taken from the real imported rows, not invented. OpenStreetMap's
 * Chennai data repeats the city constantly, and the first version of the
 * hospital card showed "Periyamet, Chennai, Chennai, Tamil Nadu 600003" on
 * a live page.
 */
describe('formatHospitalAddress', () => {
  it('TC-ADR-01 keeps a full address intact', () => {
    expect(
      formatHospitalAddress({
        addressLine: '21, Greams Lane, Thousand Lights',
        city: 'Chennai',
        state: 'Tamil Nadu',
        pincode: '600006',
      }),
    ).toBe('21, Greams Lane, Thousand Lights, Chennai, Tamil Nadu 600006');
  });

  it('TC-ADR-02 drops a suburb that merely repeats the city', () => {
    expect(
      formatHospitalAddress({
        addressLine: 'Periyamet, Chennai',
        city: 'Chennai',
        state: 'Tamil Nadu',
        pincode: '600003',
      }),
    ).toBe('Periyamet, Chennai, Tamil Nadu 600003');
  });

  it('TC-ADR-03 drops an address line that is only the city', () => {
    expect(
      formatHospitalAddress({
        addressLine: 'Chennai',
        city: 'Chennai',
        state: 'Tamil Nadu',
        pincode: '600003',
      }),
    ).toBe('Chennai, Tamil Nadu 600003');
  });

  it('TC-ADR-04 ignores case and padding when comparing', () => {
    expect(
      formatHospitalAddress({
        addressLine: ' CHENNAI ',
        city: 'Chennai',
        state: 'Tamil Nadu',
        pincode: null,
      }),
    ).toBe('Chennai, Tamil Nadu');
  });

  it('TC-ADR-05 hides the importer placeholder rather than printing it', () => {
    expect(
      formatHospitalAddress({
        addressLine: 'Address not recorded',
        city: 'Chennai',
        state: 'Tamil Nadu',
        pincode: '600003',
      }),
    ).toBe('Chennai, Tamil Nadu 600003');
  });

  it('TC-ADR-06 survives a row with nothing but a pincode', () => {
    expect(
      formatHospitalAddress({
        addressLine: null,
        city: null,
        state: null,
        pincode: '600003',
      }),
    ).toBe('Chennai 600003');
  });

  it('TC-ADR-07 never returns an empty string', () => {
    expect(
      formatHospitalAddress({
        addressLine: null,
        city: null,
        state: null,
        pincode: null,
      }),
    ).toBe('Address not recorded');
  });

  it('TC-ADR-08 collapses a line that repeats itself', () => {
    expect(
      formatHospitalAddress({
        addressLine: 'Egmore, Egmore',
        city: 'Chennai',
        state: 'Tamil Nadu',
        pincode: null,
      }),
    ).toBe('Egmore, Chennai, Tamil Nadu');
  });

  it('TC-ADR-09 drops a line repeating the state', () => {
    expect(
      formatHospitalAddress({
        addressLine: 'Tamil Nadu',
        city: 'Chennai',
        state: 'Tamil Nadu',
        pincode: null,
      }),
    ).toBe('Chennai, Tamil Nadu');
  });
});
