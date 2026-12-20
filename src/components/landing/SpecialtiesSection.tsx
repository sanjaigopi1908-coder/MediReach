import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Container, SectionHeading } from '@/components/ui/Container';
import { SpecialtyIcon } from '@/components/domain/SpecialtyIcon';
import { SPECIALTIES } from '@/config/constants';

export function SpecialtiesSection() {
  return (
    <section id="specialties" className="py-16 sm:py-20">
      <Container size="wide">
        <SectionHeading
          eyebrow="Medical specialties"
          title="Browse care by specialty"
          description="Pick the kind of doctor you need and MediReach will show verified specialists closest to you."
        />

        <ul className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {SPECIALTIES.map((s) => (
            <li key={s.slug}>
              <Link
                href={`/doctors?specialty=${s.slug}`}
                className="group flex h-full flex-col gap-2.5 rounded-xl border border-hairline bg-white p-4 transition-all duration-150 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-[0_8px_24px_rgba(14,23,38,0.08)]"
              >
                <span className="flex size-10 items-center justify-center rounded-lg bg-brand-50 text-brand-600 transition-colors group-hover:bg-brand-600 group-hover:text-white">
                  <SpecialtyIcon name={s.icon} />
                </span>
                <span className="text-sm font-semibold text-ink">{s.name}</span>
                <span className="text-xs leading-relaxed text-ink-muted">{s.description}</span>
              </Link>
            </li>
          ))}
        </ul>

        <div className="mt-8 text-center">
          <Link
            href="/specialties"
            className="inline-flex items-center gap-1.5 text-sm font-bold text-brand-700 hover:text-brand-800"
          >
            View all specialties
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
      </Container>
    </section>
  );
}
