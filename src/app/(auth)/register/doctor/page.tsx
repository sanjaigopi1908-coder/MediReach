import type { Metadata } from 'next';
import { RegisterDoctorForm } from '@/components/auth/RegisterDoctorForm';

export const metadata: Metadata = {
  title: 'Register as a doctor',
  description:
    'Join MediReach as a verified doctor. Registration details are reviewed by an administrator before your profile goes live.',
};

export default function RegisterDoctorPage() {
  return <RegisterDoctorForm />;
}
