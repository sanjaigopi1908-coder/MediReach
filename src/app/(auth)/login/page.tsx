import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoginForm } from '@/components/auth/LoginForm';
import { LoadingBlock } from '@/components/ui/Spinner';

export const metadata: Metadata = {
  title: 'Sign in',
  description: 'Sign in to your MediReach account to manage appointments and consultations.',
};

export default function LoginPage() {
  return (
    // useSearchParams needs a Suspense boundary during prerender.
    <Suspense fallback={<LoadingBlock label="Loading sign-in…" />}>
      <LoginForm />
    </Suspense>
  );
}
