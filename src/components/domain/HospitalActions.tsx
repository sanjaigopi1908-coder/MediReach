import Link from 'next/link';
import { ExternalLink, Globe, MapPinned, Phone, Stethoscope } from 'lucide-react';
import { hospitalActions, type HospitalAction } from '@/lib/hospital-links';
import type { Hospital } from '@/types/domain';

const ICONS: Record<HospitalAction['key'], React.ReactNode> = {
  website: <Globe className="size-4" aria-hidden />,
  maps: <MapPinned className="size-4" aria-hidden />,
  call: <Phone className="size-4" aria-hidden />,
};

/**
 * How to reach this hospital. Always offers at least one real route.
 *
 * The first action is the primary button and the rest are quiet links, so the
 * panel reads as one recommendation with alternatives rather than a row of
 * equally weighted choices. Which action comes first depends on what we hold:
 * the hospital's own site when we have it, their Google listing when we do
 * not.
 *
 * Hints sit under each link rather than in a paragraph at the bottom, so the
 * caveat is attached to the thing it qualifies.
 */
export function HospitalActions({ hospital }: { hospital: Hospital }) {
  const actions = hospitalActions(hospital);
  const [primary, ...rest] = actions;

  return (
    <div className="space-y-4">
      <div>
        <a
          href={primary.href}
          {...(primary.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          {ICONS[primary.key]}
          {primary.label}
          {primary.external && <ExternalLink className="size-3.5 opacity-80" aria-hidden />}
        </a>
        <p className="mt-2 text-xs leading-relaxed text-ink-muted">{primary.hint}</p>
      </div>

      {rest.length > 0 && (
        <ul className="space-y-3 border-t border-hairline pt-4">
          {rest.map((action) => (
            <li key={action.key}>
              <a
                href={action.href}
                {...(action.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                className="inline-flex items-center gap-2 text-sm font-semibold text-brand-700 hover:underline"
              >
                {ICONS[action.key]}
                {action.label}
                {action.external && <ExternalLink className="size-3.5 opacity-70" aria-hidden />}
              </a>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">{action.hint}</p>
            </li>
          ))}
        </ul>
      )}

      <div className="border-t border-hairline pt-4">
        <Link
          href="/doctors"
          className="inline-flex items-center gap-2 text-sm font-semibold text-brand-700 hover:underline"
        >
          <Stethoscope className="size-4" aria-hidden />
          Book a verified doctor through MediReach
        </Link>
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">
          Confirmed in the app, with a consultation room and messaging. Everything above hands you
          over to the hospital instead.
        </p>
      </div>
    </div>
  );
}
