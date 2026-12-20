import type { Metadata } from 'next';
import { Hero } from '@/components/landing/Hero';
import { SpecialtiesSection } from '@/components/landing/SpecialtiesSection';
import { FindDoctorSection } from '@/components/landing/FindDoctorSection';
import { NearbyHospitals } from '@/components/landing/NearbyHospitals';
import { HowItWorks } from '@/components/landing/HowItWorks';
import { WhyChoose } from '@/components/landing/WhyChoose';
import { EmergencySection } from '@/components/landing/EmergencySection';
import { APP_DESCRIPTION } from '@/config/constants';

export const metadata: Metadata = {
  description: APP_DESCRIPTION,
  alternates: { canonical: '/' },
};

export default function LandingPage() {
  return (
    <>
      <Hero />
      <SpecialtiesSection />
      <FindDoctorSection />
      <NearbyHospitals />
      <HowItWorks />
      <WhyChoose />
      <EmergencySection />
    </>
  );
}
