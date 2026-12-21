import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Merge conditional class names, resolving conflicting Tailwind utilities. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Format a fee in Indian rupees, e.g. 500 -> "₹500". */
export function formatFee(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return 'Not specified';
  if (amount === 0) return 'Free';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

/** Format a distance in km with sensible precision: 0.4 km / 3.2 km / 24 km. */
export function formatDistance(km: number | null | undefined): string {
  if (km === null || km === undefined || Number.isNaN(km)) return '';
  if (km < 1) return `${Math.round(km * 1000)} m`;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}

/** Initials for avatar fallbacks: "Anita Rao" -> "AR". */
export function initials(name: string | null | undefined): string {
  if (!name) return '?';
  return name
    .trim()
    .split(/\s+/)
    .filter((p) => !/^dr\.?$/i.test(p))
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

/** Pluralise a count: pluralise(1,'review') -> "1 review". */
export function pluralise(n: number, singular: string, plural = `${singular}s`) {
  return `${n} ${n === 1 ? singular : plural}`;
}

/**
 * A hospital's address as one readable line.
 *
 * Volunteer-entered addresses repeat themselves. OpenStreetMap's
 * `addr:suburb` is frequently just the city, so a naive join produces
 * "Periyamet, Chennai, Chennai, Tamil Nadu" — and the importer's honest
 * "Address not recorded" placeholder reads as part of the street when it is
 * glued to a city the same way.
 *
 * Segments are therefore compared case-insensitively and the later, more
 * specific ones win. Done here rather than in the importer so that the
 * 600-odd rows already in the database read correctly without a re-import,
 * and so the card and the map popup cannot drift apart.
 */
export function formatHospitalAddress(hospital: {
  addressLine: string | null;
  city: string | null;
  state: string | null;
  pincode?: string | null;
}): string {
  const tail = [hospital.city, hospital.state].filter(
    (part): part is string => Boolean(part?.trim()),
  );

  const seen = new Set(tail.map((part) => part.trim().toLowerCase()));

  const head = (hospital.addressLine ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter((part) => {
      if (!part) return false;
      // The placeholder is honest in a field, but noise in a sentence.
      if (part.toLowerCase() === 'address not recorded') return false;
      const key = part.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

  const line = [...head, ...tail].join(', ');
  const pincode = hospital.pincode?.trim();

  if (!line) return pincode ? `Chennai ${pincode}` : 'Address not recorded';
  return pincode ? `${line} ${pincode}` : line;
}
