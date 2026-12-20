'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Building2, Crosshair, Loader2, Map as MapIcon } from 'lucide-react';
import { Container, SectionHeading } from '@/components/ui/Container';
import { Button, LinkButton } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { HOSPITAL_TYPE_LABEL, HOSPITAL_TYPES } from '@/config/constants';

/**
 * Entry point to the hospital locator.
 * No hospital is listed here until the user supplies a location - the locator
 * only ever shows records with real coordinates, never placeholder results.
 */
export function NearbyHospitals() {
  const router = useRouter();
  const [locating, setLocating] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  function findNearby() {
    setError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('This browser cannot detect location. Open the locator and search by city instead.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        router.push(`/hospitals?lat=${latitude.toFixed(6)}&lng=${longitude.toFixed(6)}`);
      },
      (err) => {
        setLocating(false);
        setError(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. Open the locator and search by city instead.'
            : 'Could not detect your location. Open the locator and search by city instead.',
        );
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  return (
    <section id="hospitals" className="border-y border-hairline bg-white py-16 sm:py-20">
      <Container size="wide">
        <div className="grid items-center gap-10 lg:grid-cols-2">
          <div>
            <SectionHeading
              align="left"
              eyebrow="Hospital locator"
              title="Nearby hospitals and clinics, mapped"
              description="See hospitals around you on an interactive map or as a list — with address, phone number, operating hours and facilities. Get directions in one tap."
            />

            <ul className="mt-6 flex flex-wrap gap-2">
              {HOSPITAL_TYPES.map((t) => (
                <li key={t}>
                  <Badge tone="brand">{HOSPITAL_TYPE_LABEL[t]}</Badge>
                </li>
              ))}
              <li>
                <Badge tone="danger">Emergency facilities</Badge>
              </li>
            </ul>

            <div className="mt-7 flex flex-wrap gap-3">
              <Button onClick={findNearby} disabled={locating}>
                {locating ? (
                  <Loader2 className="size-4.5 animate-spin" aria-hidden />
                ) : (
                  <Crosshair className="size-4.5" aria-hidden />
                )}
                {locating ? 'Finding hospitals…' : 'Find hospitals near me'}
              </Button>
              <LinkButton href="/hospitals" variant="outline">
                <MapIcon className="size-4.5" aria-hidden />
                Open the locator
              </LinkButton>
            </div>

            {error && (
              <p className="mt-3 text-sm text-amber-700" role="status">
                {error}
              </p>
            )}

            <p className="mt-5 max-w-lg text-xs leading-relaxed text-ink-muted">
              Emergency department details are shown only for records whose emergency services have
              been confirmed against a verifiable source. Everything else is listed without an
              emergency claim.
            </p>
          </div>

          {/* Decorative map panel - not a data display */}
          <div
            className="relative aspect-[4/3] overflow-hidden rounded-2xl border border-hairline bg-brand-50"
            aria-hidden
          >
            <div className="bg-grid absolute inset-0" />
            <div className="absolute inset-0 bg-gradient-to-br from-brand-100/50 to-teal-100/40" />
            {[
              { top: '22%', left: '28%' },
              { top: '45%', left: '62%' },
              { top: '65%', left: '35%' },
              { top: '33%', left: '78%' },
            ].map((p, i) => (
              <span
                key={i}
                style={p}
                className="absolute flex size-9 -translate-x-1/2 -translate-y-full items-center justify-center rounded-full rounded-bl-none bg-white shadow-md ring-1 ring-brand-200"
              >
                <Building2 className="size-4 text-brand-600" />
              </span>
            ))}
            <span className="absolute top-1/2 left-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-teal-500 ring-4 ring-teal-200" />
          </div>
        </div>
      </Container>
    </section>
  );
}
