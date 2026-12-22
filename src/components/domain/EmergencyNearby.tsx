'use client';

import { useCallback, useState } from 'react';
import { Building2, Clock, ExternalLink, LocateFixed, Phone } from 'lucide-react';
import { useGeolocation } from '@/lib/hooks/useGeolocation';
import { findNearbyHospitalsAction, type NearbyResult } from '@/services/places.actions';
import { formatDistance, formatHospitalAddress } from '@/lib/utils';
import { Alert } from '@/components/ui/Alert';

/**
 * Hospitals near the patient, looked up when they ask.
 *
 * THIS SITS BELOW THE CALL BUTTON, DELIBERATELY
 *   The emergency page has one job: get someone to call 112. This section is
 *   secondary and must never compete with that. It does not auto-run, it does
 *   not ask for a location on page load, and it opens with the reminder that
 *   an ambulance is still the faster answer. A list of hospitals that tempts
 *   someone to drive themselves instead of calling would make this page worse,
 *   not better.
 *
 * WHAT "LIVE" MEANS HERE
 *   When Google Places is configured the list is fetched at the moment the
 *   button is pressed and says which hospitals are open now. When it is not,
 *   the stored OpenStreetMap directory answers instead and the panel says so
 *   plainly, because a stored list cannot know what is open and must not look
 *   as though it does.
 */
export function EmergencyNearby() {
  const { locate, locating, error: locError } = useGeolocation();
  const [result, setResult] = useState<NearbyResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  const search = useCallback(() => {
    setFailed(null);
    locate(async ({ latitude, longitude }) => {
      setLoading(true);
      const res = await findNearbyHospitalsAction(latitude, longitude);
      setLoading(false);
      if (res.ok) setResult(res.data);
      else setFailed(res.error);
    });
  }, [locate]);

  const busy = locating || loading;

  return (
    <section className="mt-8" aria-labelledby="nearby-hospitals">
      <h2 id="nearby-hospitals" className="text-lg font-bold text-ink">
        Hospitals near you
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-ink-soft">
        An ambulance on {''}
        <strong className="text-ink">112</strong> will usually reach you faster than you can
        reach a hospital, and it can begin treatment on the way. Use this only if you have
        already called, or if you have been told to make your own way.
      </p>

      {!result && (
        <button
          type="button"
          onClick={search}
          disabled={busy}
          className="mt-4 inline-flex h-11 items-center gap-2 rounded-xl border border-hairline bg-white px-5 font-semibold text-ink transition-colors hover:border-brand-200 hover:text-brand-700 disabled:opacity-60"
        >
          <LocateFixed className="size-4" aria-hidden />
          {busy ? 'Looking…' : 'Find hospitals near me'}
        </button>
      )}

      {(locError || failed) && (
        <Alert tone="error" title="Could not find hospitals near you" className="mt-4">
          {locError ?? failed}
        </Alert>
      )}

      {result && (
        <div className="mt-4">
          <SourceNote result={result} />

          <ul className="mt-3 grid gap-3">
            {result.live.map((h) => (
              <li
                key={h.id}
                className="rounded-xl border border-hairline bg-white p-4 transition-shadow hover:shadow-md"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="font-semibold text-ink">{h.name}</p>
                  <OpenBadge openNow={h.openNow} />
                </div>
                {h.address && (
                  <p className="mt-1 text-sm leading-relaxed text-ink-soft">{h.address}</p>
                )}
                <p className="mt-1 text-sm text-ink-muted">{formatDistance(h.distanceKm)} away</p>
                <Actions
                  phone={h.phone}
                  mapsUri={
                    h.googleMapsUri ??
                    `https://www.google.com/maps/dir/?api=1&destination=${h.latitude},${h.longitude}`
                  }
                />
              </li>
            ))}

            {result.stored.map((h) => (
              <li
                key={h.id}
                className="rounded-xl border border-hairline bg-white p-4 transition-shadow hover:shadow-md"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="font-semibold text-ink">{h.name}</p>
                  <EmergencyStatus
                    verified={h.emergencyVerified}
                    claimed={h.hasEmergency}
                  />
                </div>
                <p className="mt-1 text-sm leading-relaxed text-ink-soft">
                  {formatHospitalAddress(h)}
                </p>
                {typeof h.distanceKm === 'number' && (
                  <p className="mt-1 text-sm text-ink-muted">{formatDistance(h.distanceKm)} away</p>
                )}
                <Actions
                  phone={h.phone}
                  mapsUri={`https://www.google.com/maps/dir/?api=1&destination=${h.latitude},${h.longitude}`}
                />
              </li>
            ))}
          </ul>

          {result.live.length === 0 && result.stored.length === 0 && (
            <Alert tone="warning" title="No hospitals found near you" className="mt-3">
              Nothing came back within 25 km. Call 112 — they will know what is near you.
            </Alert>
          )}
        </div>
      )}
    </section>
  );
}

/** Says where the list came from, and what that source cannot tell you. */
function SourceNote({ result }: { result: NearbyResult }) {
  if (result.source === 'google-live') {
    return (
      <p className="flex items-start gap-2 text-xs leading-relaxed text-ink-muted">
        <Clock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <span>
          Looked up from Google Maps just now, nearest first. Opening status is Google&rsquo;s and
          can be wrong — phone ahead if you can. Powered by Google.
        </span>
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {result.liveFailure && (
        <Alert tone="warning" title="Live lookup unavailable">
          {result.liveFailure} Showing the stored directory instead.
        </Alert>
      )}
      <p className="flex items-start gap-2 text-xs leading-relaxed text-ink-muted">
        <Building2 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <span>
          Nearest hospitals from MediReach&rsquo;s stored directory, built from OpenStreetMap —
          not a live lookup. It cannot tell you what is open right now, and it has not confirmed
          which of these run an emergency department. Phone ahead, or call 112.
        </span>
      </p>
    </div>
  );
}

/**
 * Three states, and the middle one is the honest reason this page exists.
 *
 * `has_emergency` comes from an OpenStreetMap tag — a volunteer's assertion,
 * never phoned through. `emergency_verified` is set only by an administrator
 * who checked. Today 38 hospitals claim one and none are confirmed, so almost
 * every card shows the middle state. Showing a confident red badge off the
 * unverified tag is the single most dangerous thing this component could do.
 */
function EmergencyStatus({ verified, claimed }: { verified: boolean; claimed: boolean }) {
  if (verified) {
    return (
      <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-emergency">
        Emergency dept confirmed
      </span>
    );
  }
  if (claimed) {
    return (
      <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
        Emergency dept listed, not confirmed
      </span>
    );
  }
  return (
    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-ink-muted">
      No emergency dept on record
    </span>
  );
}

function OpenBadge({ openNow }: { openNow: boolean | null }) {
  // Three states, not two. "We don't know" is the commonest answer for a
  // hospital and must not be shown as "closed".
  if (openNow === null) {
    return (
      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-ink-muted">
        Hours unknown
      </span>
    );
  }
  return openNow ? (
    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
      Open now
    </span>
  ) : (
    <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
      Closed now
    </span>
  );
}

function Actions({ phone, mapsUri }: { phone: string | null; mapsUri: string }) {
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {phone && (
        <a
          href={`tel:${phone.replace(/\s+/g, '')}`}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
        >
          <Phone className="size-3.5" aria-hidden />
          Call
        </a>
      )}
      <a
        href={mapsUri}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-hairline px-3.5 text-sm font-semibold text-ink transition-colors hover:border-brand-200 hover:text-brand-700"
      >
        Directions
        <ExternalLink className="size-3.5" aria-hidden />
      </a>
    </div>
  );
}
