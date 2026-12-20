import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Container, SectionHeading } from '@/components/ui/Container';
import { SpecialtyIcon } from '@/components/domain/SpecialtyIcon';
import { SPECIALTIES } from '@/config/constants';

export const metadata: Metadata = {
  title: 'Medical specialties',
  description:
    'Browse every medical specialty available on MediReach and find a verified specialist near you.',
};

export default function SpecialtiesPage() {
  return (
    <div className="py-10 sm:py-14">
      <Container size="wide">
        <SectionHeading
          eyebrow="Medical specialties"
          title="What kind of doctor do you need?"
          description="Choose a specialty to see verified doctors near you, with real availability and transparent fees."
        />

        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SPECIALTIES.map((s) => (
            <li key={s.slug}>
              <Link
                href={`/doctors?specialty=${s.slug}`}
                className="group flex h-full items-start gap-4 rounded-xl border border-hairline bg-white p-5 transition-all duration-150 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-[0_8px_24px_rgba(14,23,38,0.08)]"
              >
                <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600 transition-colors group-hover:bg-brand-600 group-hover:text-white">
                  <SpecialtyIcon name={s.icon} className="size-6" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink">{s.name}</span>
                    <ArrowRight
                      className="size-4 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-brand-600"
                      aria-hidden
                    />
                  </span>
                  <span className="mt-1 block text-sm leading-relaxed text-ink-soft">
                    {s.description}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Container>
    </div>
  );
}
