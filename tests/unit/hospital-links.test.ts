import { describe, expect, it } from 'vitest';
import {
  googleMapsDirectionsUrl,
  googleMapsPlaceUrl,
  hospitalActions,
  telUrl,
  websiteHost,
  websiteUrl,
} from '@/lib/hospital-links';
import type { Hospital } from '@/types/domain';

/**
 * These links are the only way a patient gets from our record of a hospital
 * to the hospital itself. 2,291 of 2,413 imported hospitals have no website
 * tag, so the property that matters most is the last one tested here:
 * hospitalActions never returns an empty list.
 */
const BASE = {
  name: 'Apollo Hospitals',
  addressLine: '21, Greams Lane, Off Greams Road',
  city: 'Chennai',
  state: 'Tamil Nadu',
  latitude: 13.0634,
  longitude: 80.2512,
  website: null,
  phone: null,
} as unknown as Hospital;

describe('websiteUrl / websiteHost', () => {
  it('TC-LINK-01 returns the site and a tidy host', () => {
    const h = { ...BASE, website: 'https://www.apollohospitals.com/locations/chennai' };
    expect(websiteUrl(h)).toBe('https://www.apollohospitals.com/locations/chennai');
    expect(websiteHost(h)).toBe('apollohospitals.com');
  });

  it('TC-LINK-02 treats a missing or blank website as absent', () => {
    expect(websiteUrl({ ...BASE, website: null })).toBeNull();
    expect(websiteUrl({ ...BASE, website: '   ' })).toBeNull();
    expect(websiteHost({ ...BASE, website: null })).toBeNull();
  });

  it('TC-LINK-03 rejects a non-http scheme', () => {
    // OSM is a public wiki. A `javascript:` value in a website tag reaching an
    // href would be a stored XSS, so the scheme is checked, not assumed.
    expect(websiteUrl({ ...BASE, website: 'javascript:alert(1)' })).toBeNull();
    expect(websiteUrl({ ...BASE, website: 'data:text/html,<script>' })).toBeNull();
    expect(websiteUrl({ ...BASE, website: 'ftp://files.example.com' })).toBeNull();
  });

  it('TC-LINK-04 rejects a value that is not a URL at all', () => {
    expect(websiteUrl({ ...BASE, website: 'ask at reception' })).toBeNull();
  });
});

describe('telUrl', () => {
  it('TC-LINK-10 strips what a dialler does not want, keeping the +', () => {
    expect(telUrl({ ...BASE, phone: '+91 (44) 2829-3333' })).toBe('tel:+914428293333');
  });

  it('TC-LINK-11 returns null when there is no number', () => {
    expect(telUrl({ ...BASE, phone: null })).toBeNull();
    expect(telUrl({ ...BASE, phone: '  ' })).toBeNull();
  });
});

describe('googleMapsPlaceUrl', () => {
  it('TC-LINK-20 builds a search for the named place', () => {
    const url = new URL(googleMapsPlaceUrl(BASE));
    expect(url.origin + url.pathname).toBe('https://www.google.com/maps/search/');
    expect(url.searchParams.get('query')).toBe(
      'Apollo Hospitals, 21, Greams Lane, Off Greams Road, Chennai, Tamil Nadu',
    );
  });

  it('TC-LINK-21 leaves out the importer’s "Address not recorded" placeholder', () => {
    // That string is a sentinel the importer writes, not an address. Sending
    // it to Google as part of the query is how a search returns nothing.
    const url = new URL(
      googleMapsPlaceUrl({ ...BASE, addressLine: 'Address not recorded' } as Hospital),
    );
    expect(url.searchParams.get('query')).toBe('Apollo Hospitals, Chennai, Tamil Nadu');
  });

  it('TC-LINK-22 does not repeat a locality the name already carries', () => {
    const url = new URL(
      googleMapsPlaceUrl({ ...BASE, name: 'Chennai', addressLine: 'Chennai' } as Hospital),
    );
    expect(url.searchParams.get('query')).toBe('Chennai, Tamil Nadu');
  });

  it('TC-LINK-23 escapes a name that would otherwise break the query', () => {
    const url = new URL(
      googleMapsPlaceUrl({ ...BASE, name: 'St. Mary & Co #2 Clinic' } as Hospital),
    );
    expect(url.searchParams.get('query')).toContain('St. Mary & Co #2 Clinic');
  });
});

describe('googleMapsDirectionsUrl', () => {
  it('TC-LINK-30 uses coordinates for the destination', () => {
    const url = new URL(googleMapsDirectionsUrl(BASE));
    expect(url.searchParams.get('destination')).toBe('13.0634,80.2512');
    expect(url.searchParams.get('origin')).toBeNull();
  });

  it('TC-LINK-31 includes the origin when the patient shared one', () => {
    const url = new URL(googleMapsDirectionsUrl(BASE, { latitude: 13.08, longitude: 80.27 }));
    expect(url.searchParams.get('origin')).toBe('13.08,80.27');
  });
});

describe('hospitalActions', () => {
  it('TC-LINK-40 ALWAYS offers at least one way through', () => {
    // The whole point of the module. A hospital with no website and no phone
    // is the common case, not the edge case: it is 2,291 of 2,413 rows.
    const actions = hospitalActions(BASE);
    expect(actions.length).toBeGreaterThan(0);
    expect(actions[0].key).toBe('maps');
  });

  it('TC-LINK-41 leads with the official website when there is one', () => {
    const actions = hospitalActions({ ...BASE, website: 'https://example-hospital.in' });
    expect(actions[0].key).toBe('website');
    expect(actions.map((a) => a.key)).toContain('maps');
  });

  it('TC-LINK-42 explains the Maps link differently when we have no website', () => {
    const without = hospitalActions(BASE).find((a) => a.key === 'maps')!;
    const withSite = hospitalActions({ ...BASE, website: 'https://example-hospital.in' }).find(
      (a) => a.key === 'maps',
    )!;

    expect(without.hint).toMatch(/no website/i);
    expect(withSite.hint).not.toMatch(/no website/i);
  });

  it('TC-LINK-43 offers a call only when a number is on record', () => {
    expect(hospitalActions(BASE).map((a) => a.key)).not.toContain('call');
    expect(
      hospitalActions({ ...BASE, phone: '+91 44 2829 3333' }).map((a) => a.key),
    ).toContain('call');
  });

  it('TC-LINK-44 never puts a booking promise on a button', () => {
    // MediReach cannot tell whether a hospital takes appointments online.
    // A button reading "Book" is a promise the next page may not keep, and
    // that is how someone drives to a hospital believing they have an
    // appointment. The LABEL is the promise, so the label is what is
    // constrained; a hint may discuss booking in order to disclaim it.
    const actions = hospitalActions({
      ...BASE,
      website: 'https://example-hospital.in',
      phone: '+91 44 2829 3333',
    });

    expect(actions).toHaveLength(3);
    for (const action of actions) {
      expect(action.label.toLowerCase()).not.toContain('book');
    }
  });

  it('TC-LINK-45 says plainly who handles a booking made on their site', () => {
    // The counterpart to the rule above: having removed the promise, the
    // hand-off has to be named, or the patient assumes MediReach saw it.
    const website = hospitalActions({
      ...BASE,
      website: 'https://example-hospital.in',
    }).find((a) => a.key === 'website')!;

    expect(website.hint).toMatch(/not by MediReach/i);
  });
});
