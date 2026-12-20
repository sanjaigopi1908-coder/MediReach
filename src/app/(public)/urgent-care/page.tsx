import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { AlertTriangle, Phone, Stethoscope, Video } from 'lucide-react';
import { Container } from '@/components/ui/Container';
import { Alert } from '@/components/ui/Alert';
import { LoadingBlock } from '@/components/ui/Spinner';
import { UrgentCareList } from '@/components/domain/UrgentCareList';
import { getUrgentCareDoctors } from '@/services/urgent.service';
import { getSessionUser } from '@/lib/auth/session';
import { EMERGENCY_NUMBER, URGENT_CONSULTATION_MINUTES } from '@/config/constants';

export const metadata: Metadata = {
  title: 'Talk to a doctor now',
  description:
    'Start a video consultation with a verified doctor who is on call right now. Not an emergency service — in an emergency call 112.',
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function OnCall({ searchParams }: { searchParams: SearchParams }) {
  const raw = await searchParams;

  const lat = Number(Array.isArray(raw.lat) ? raw.lat[0] : raw.lat);
  const lng = Number(Array.isArray(raw.lng) ? raw.lng[0] : raw.lng);
  const origin =
    Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
      ? { lat, lng }
      : undefined;

  const [doctors, user] = await Promise.all([getUrgentCareDoctors(origin), getSessionUser()]);

  return (
    <UrgentCareList doctors={doctors} signedInAsPatient={user?.role === 'patient'} />
  );
}

/**
 * "Talk to a doctor now".
 *
 * The emergency banner is first, above the list and not behind a scroll,
 * because the worst outcome this page could produce is someone having a
 * heart attack waiting politely for a doctor to pick up. Everything below it
 * is for the case where that banner does not apply.
 */
export default function UrgentCarePage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="py-8 sm:py-10">
      <Container>
        <div className="mb-7 rounded-xl border-2 border-red-300 bg-red-50 p-4 sm:p-5">
          <p className="flex items-start gap-2.5 text-sm leading-relaxed text-ink">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-emergency" aria-hidden />
            <span>
              <strong className="text-emergency">
                If this is an emergency, do not use this page.
              </strong>{' '}
              Chest pain, trouble breathing, severe bleeding, stroke signs, or someone who
              cannot be woken — call {EMERGENCY_NUMBER} now. A video call cannot send an
              ambulance.
            </span>
          </p>
          <a
            href={`tel:${EMERGENCY_NUMBER}`}
            className="mt-3 inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-emergency px-5 font-bold text-white transition-colors hover:bg-red-700 focus-visible:ring-4 focus-visible:ring-red-300 focus-visible:outline-none"
          >
            <Phone className="size-5" aria-hidden />
            Call {EMERGENCY_NUMBER}
          </a>
        </div>

        <header className="mb-6">
          <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            <Video className="size-7 text-brand-600" aria-hidden />
            Talk to a doctor now
          </h1>
          <p className="mt-2 max-w-2xl leading-relaxed text-ink-soft">
            For something that should not wait for an appointment but is not an emergency — a
            fever that will not come down, a wound you are unsure about, a reaction to a new
            medicine, a symptom at an hour when nothing is open. These doctors are verified and
            on call right now. The call starts immediately and is scheduled for{' '}
            {URGENT_CONSULTATION_MINUTES} minutes.
          </p>
        </header>

        <Suspense fallback={<LoadingBlock label="Finding doctors on call…" />}>
          <OnCall searchParams={searchParams} />
        </Suspense>

        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <Link
            href="/hospitals"
            className="group rounded-xl border border-hairline bg-white p-5 transition-all hover:border-brand-200 hover:shadow-md"
          >
            <p className="font-semibold text-ink group-hover:text-brand-700">
              Go to a hospital instead
            </p>
            <p className="mt-1 text-sm leading-relaxed text-ink-soft">
              Addresses, phone numbers and directions for facilities near you, nearest first.
            </p>
          </Link>

          <Link
            href="/doctors"
            className="group rounded-xl border border-hairline bg-white p-5 transition-all hover:border-brand-200 hover:shadow-md"
          >
            <p className="flex items-center gap-2 font-semibold text-ink group-hover:text-brand-700">
              <Stethoscope className="size-5 text-brand-600" aria-hidden />
              Book a normal appointment
            </p>
            <p className="mt-1 text-sm leading-relaxed text-ink-soft">
              For anything that can wait — a follow-up, a second opinion, a persistent problem.
            </p>
          </Link>
        </div>

        <Alert tone="info" className="mt-6">
          A consultation here is a conversation with a doctor, not a diagnosis at a distance.
          They may well tell you to be seen in person — that answer is the point of the call.
        </Alert>
      </Container>
    </div>
  );
}
