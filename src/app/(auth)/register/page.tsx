import type { Metadata } from 'next';
import { RegisterPatientForm } from '@/components/auth/RegisterPatientForm';

export const metadata: Metadata = {
  title: 'Create a patient account',
  description: 'Register with MediReach to find nearby doctors and book appointments.',
};

export default function RegisterPage() {
  return <RegisterPatientForm />;
}
