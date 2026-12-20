import {
  Baby,
  Bone,
  Brain,
  BrainCircuit,
  Ear,
  Eye,
  HeartPulse,
  Ribbon,
  Smile,
  Sparkles,
  Stethoscope,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Maps the `icon` column of the `specialties` table to a lucide component.
 * Unknown names fall back to a stethoscope so a newly added specialty never
 * breaks the UI.
 */
const ICONS: Record<string, LucideIcon> = {
  Stethoscope,
  HeartPulse,
  Sparkles,
  Brain,
  Smile,
  Bone,
  Baby,
  Ribbon,
  Eye,
  Ear,
  BrainCircuit,
};

export function SpecialtyIcon({ name, className }: { name?: string | null; className?: string }) {
  const Icon = (name && ICONS[name]) || Stethoscope;
  return <Icon className={cn('size-5', className)} aria-hidden />;
}
