import type { Metadata } from 'next';
import { AlertTriangle, Mail, MessageSquare, ShieldCheck } from 'lucide-react';
import { Container, SectionHeading } from '@/components/ui/Container';
import { Card, CardBody } from '@/components/ui/Card';
import { EMERGENCY_NUMBER } from '@/config/constants';

export const metadata: Metadata = {
  title: 'Contact MediReach',
  description: 'How to reach MediReach for support, doctor verification queries or privacy requests.',
};

/**
 * Contact page.
 *
 * There is no contact form here on purpose. A form implies someone is reading
 * what arrives, and on a demonstration deployment nobody is. Listing the real
 * routes — the in-app channels that do work, and the emergency number for
 * anything urgent — is more useful than a form that silently discards a
 * message from someone who needs help.
 */
export default function ContactPage() {
  return (
    <div className="py-10 sm:py-14">
      <Container size="narrow">
        <SectionHeading
          eyebrow="Contact"
          title="Get in touch"
          description="How to reach us, and what to do if your question cannot wait."
        />

        <div className="mt-8 rounded-xl border-2 border-red-200 bg-red-50 p-5">
          <p className="flex items-start gap-2.5 leading-relaxed text-ink-soft">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-emergency" aria-hidden />
            <span>
              <strong className="text-emergency">
                If this is a medical emergency, do not contact us.
              </strong>{' '}
              Call {EMERGENCY_NUMBER}. Nobody monitors these channels for emergencies, and a
              message sent here will not reach anyone in time.
            </span>
          </p>
          <a
            href={`tel:${EMERGENCY_NUMBER}`}
            className="mt-4 inline-flex h-11 items-center gap-2 rounded-lg bg-emergency px-6 font-bold text-white hover:bg-red-700"
          >
            Call {EMERGENCY_NUMBER}
          </a>
        </div>

        <div className="mt-6 space-y-4">
          {[
            {
              icon: <MessageSquare className="size-5" aria-hidden />,
              title: 'A question about your appointment',
              body: 'Message your doctor directly from the appointment in your dashboard. They see it alongside your booking, which is faster than anything we could relay.',
            },
            {
              icon: <ShieldCheck className="size-5" aria-hidden />,
              title: 'Doctor verification',
              body: 'If your verification is taking longer than expected, or was rejected and you have corrected the issue, re-upload your documents from your doctor profile. An administrator reviews the queue in order.',
            },
            {
              icon: <Mail className="size-5" aria-hidden />,
              title: 'Privacy, data access or account deletion',
              body: 'You can delete your account yourself from Settings. Under the Digital Personal Data Protection Act your identifying details are erased, while appointment records are retained as clinical history and unlinked from you.',
            },
          ].map((item) => (
            <Card key={item.title}>
              <CardBody className="flex gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                  {item.icon}
                </span>
                <span>
                  <span className="block font-semibold text-ink">{item.title}</span>
                  <span className="mt-1 block text-sm leading-relaxed text-ink-soft">
                    {item.body}
                  </span>
                </span>
              </CardBody>
            </Card>
          ))}
        </div>

        <p className="mt-6 text-sm leading-relaxed text-ink-muted">
          MediReach is an academic project. There is no commercial support desk, and response
          times are not guaranteed.
        </p>
      </Container>
    </div>
  );
}
