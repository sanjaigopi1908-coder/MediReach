import { ArrowRight, ClipboardList, Filter, Stethoscope, UserRoundCheck } from 'lucide-react';
import { Container } from '@/components/ui/Container';
import { LinkButton } from '@/components/ui/Button';

const PATIENT_POINTS = [
  'Filter by fee, rating, distance and video availability',
  'See qualifications, experience and verified registration',
  'Read reviews written only by patients who actually attended',
];

const DOCTOR_POINTS = [
  'Publish your working days, hours and break times',
  'Accept or decline requests with a reason',
  'Manage leave and blocked dates without phone calls',
];

export function FindDoctorSection() {
  return (
    <section id="find-a-doctor" className="py-16 sm:py-20">
      <Container size="wide">
        <div className="grid gap-5 lg:grid-cols-2">
          {/* Patients */}
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-brand-700 to-brand-900 p-8 text-white sm:p-10">
            <div className="bg-grid absolute inset-0 opacity-20" aria-hidden />
            <div className="relative">
              <span className="flex size-12 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25">
                <Stethoscope className="size-6" aria-hidden />
              </span>
              <h2 className="mt-5 text-2xl font-bold tracking-tight">Find a doctor</h2>
              <p className="mt-2 max-w-md leading-relaxed text-brand-100">
                Search by name, condition or specialty and see who is genuinely available near you
                today.
              </p>
              <ul className="mt-6 space-y-2.5">
                {PATIENT_POINTS.map((p) => (
                  <li key={p} className="flex items-start gap-2.5 text-sm text-brand-50">
                    <Filter className="mt-0.5 size-4 shrink-0 text-teal-300" aria-hidden />
                    {p}
                  </li>
                ))}
              </ul>
              <LinkButton href="/doctors" variant="secondary" className="mt-7">
                Browse doctors
                <ArrowRight className="size-4.5" aria-hidden />
              </LinkButton>
            </div>
          </div>

          {/* Doctors */}
          <div className="relative overflow-hidden rounded-2xl border border-hairline bg-white p-8 sm:p-10">
            <span className="flex size-12 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
              <UserRoundCheck className="size-6" aria-hidden />
            </span>
            <h2 className="mt-5 text-2xl font-bold tracking-tight text-ink">Are you a doctor?</h2>
            <p className="mt-2 max-w-md leading-relaxed text-ink-soft">
              Register with your medical registration number and credentials. Once an administrator
              verifies you, patients nearby can find and book you.
            </p>
            <ul className="mt-6 space-y-2.5">
              {DOCTOR_POINTS.map((p) => (
                <li key={p} className="flex items-start gap-2.5 text-sm text-ink-soft">
                  <ClipboardList className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />
                  {p}
                </li>
              ))}
            </ul>
            <div className="mt-7 flex flex-wrap gap-3">
              <LinkButton href="/register/doctor">
                Join as a doctor
                <ArrowRight className="size-4.5" aria-hidden />
              </LinkButton>
              <LinkButton href="/about#verification" variant="outline">
                How verification works
              </LinkButton>
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}
