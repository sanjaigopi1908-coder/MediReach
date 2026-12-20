import type { Metadata } from 'next';
import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';
import { Container } from '@/components/ui/Container';
import { LinkButton } from '@/components/ui/Button';
import { EMERGENCY_NUMBER } from '@/config/constants';

export const metadata: Metadata = { title: 'Account suspended' };

export default function AccountSuspendedPage() {
  return (
    <Container
      size="narrow"
      className="flex min-h-dvh flex-col items-center justify-center py-16 text-center"
    >
      <span className="flex size-16 items-center justify-center rounded-full bg-red-50 text-red-600">
        <ShieldAlert className="size-8" aria-hidden />
      </span>
      <h1 className="mt-6 text-2xl font-bold tracking-tight text-ink">
        This account has been suspended
      </h1>
      <p className="mt-3 max-w-md leading-relaxed text-ink-soft">
        You cannot use the dashboards while the account is suspended. If you believe this is a
        mistake, contact us and we will look into it.
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <LinkButton href="/contact">Contact support</LinkButton>
        <LinkButton href="/" variant="outline">
          Back to the home page
        </LinkButton>
      </div>
      <p className="mt-8 text-sm text-ink-muted">
        In a medical emergency, call{' '}
        <Link href="/emergency" className="font-bold text-emergency underline">
          {EMERGENCY_NUMBER}
        </Link>{' '}
        — you do not need an account.
      </p>
    </Container>
  );
}
