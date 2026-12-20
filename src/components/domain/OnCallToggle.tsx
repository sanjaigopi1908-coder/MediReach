'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { PhoneOff, Radio } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { Select } from '@/components/ui/Field';
import { useNow } from '@/lib/hooks/useNow';
import { setUrgentAvailabilityAction } from '@/services/urgent.actions';
import { URGENT_ON_CALL_OPTIONS } from '@/config/constants';

/**
 * Lets a doctor make themselves available for immediate video consultations
 * for a fixed stretch of time.
 *
 * It is a countdown, not a switch, and that is deliberate: a doctor who
 * closes their laptop without pressing anything stops being offered to
 * patients on their own. A plain on/off toggle would eventually leave
 * someone asleep at the top of a list of "available now" doctors, which is
 * the one failure this feature cannot afford.
 */
export function OnCallToggle({ availableUntil }: { availableUntil: string | null }) {
  const router = useRouter();
  const [minutes, setMinutes] = React.useState<number>(URGENT_ON_CALL_OPTIONS[1]);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // null until mounted — see useNow: the server cannot render a clock.
  const now = useNow(15_000);

  const until = availableUntil ? new Date(availableUntil).getTime() : null;

  /*
   * Trust the server first. getMyUrgentAvailability already compares the
   * deadline against the clock and returns null once it has passed, so a
   * non-null prop means "on call" at render time. Waiting for the browser
   * clock instead would render "Go on call" to a doctor who is on call, and
   * only correct itself after hydration.
   *
   * The browser clock then only has one job: noticing the window close while
   * the page sits open.
   */
  const live = until !== null && (now === null || until > now);
  const left = until !== null && now !== null ? Math.max(0, Math.round((until - now) / 60_000)) : null;

  // The window can elapse while this page is open; reflect it without a reload.
  React.useEffect(() => {
    if (until !== null && now !== null && until <= now && availableUntil) router.refresh();
  }, [until, now, availableUntil, router]);

  async function set(mins: number) {
    setBusy(true);
    setError(null);
    const result = await setUrgentAvailabilityAction(mins);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  }

  return (
    <div
      className={
        live
          ? 'rounded-xl border-2 border-teal-300 bg-teal-50 p-5'
          : 'rounded-xl border border-hairline bg-white p-5'
      }
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-semibold text-ink">
            <Radio
              className={live ? 'size-5 text-teal-600' : 'size-5 text-ink-muted'}
              aria-hidden
            />
            {live ? 'You are on call' : 'Urgent consultations'}
          </p>
          <p className="mt-1 max-w-prose text-sm leading-relaxed text-ink-soft">
            {live ? (
              <>
                Patients can start a video consultation with you immediately.{' '}
                {left === null ? (
                  'It ends automatically when your window is up.'
                ) : (
                  <>
                    This ends automatically in{' '}
                    <strong className="text-ink">{left} minutes</strong>.
                  </>
                )}
              </>
            ) : (
              <>
                Go on call and patients needing urgent advice can start a video consultation
                with you straight away. It switches itself off when the time is up, so you
                cannot be left listed as available by accident.
              </>
            )}
          </p>
        </div>

        {live ? (
          <Button variant="outline" onClick={() => set(0)} disabled={busy}>
            <PhoneOff className="size-4" aria-hidden />
            {busy ? 'Standing down…' : 'Go off call'}
          </Button>
        ) : (
          <div className="flex items-center gap-2">
            <Select
              value={String(minutes)}
              onChange={(e) => setMinutes(Number(e.target.value))}
              aria-label="How long to stay on call"
              className="h-10 w-auto text-sm"
            >
              {URGENT_ON_CALL_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m < 60 ? `${m} min` : `${m / 60} h`}
                </option>
              ))}
            </Select>
            <Button onClick={() => set(minutes)} disabled={busy}>
              {busy ? 'Starting…' : 'Go on call'}
            </Button>
          </div>
        )}
      </div>

      {error && (
        <Alert tone="error" className="mt-4">
          {error}
        </Alert>
      )}
    </div>
  );
}
