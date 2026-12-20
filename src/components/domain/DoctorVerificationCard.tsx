'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  Ban,
  CheckCircle2,
  ExternalLink,
  FileText,
  MapPin,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field, Textarea } from '@/components/ui/Field';
import { Alert } from '@/components/ui/Alert';
import {
  getCredentialUrlAction,
  setAccountStatusAction,
  verifyDoctorAction,
} from '@/services/admin.actions';
import { formatFee } from '@/lib/utils';
import type { AdminDoctorRow } from '@/types/domain';

/**
 * One doctor awaiting a verification decision.
 *
 * Approving a doctor is what makes them publicly listable and lets them accept
 * appointments, so the card puts the evidence an administrator needs in front
 * of them: qualifications, experience, credential documents, and the account's
 * own status. Credential files open through a 60-second signed URL — they are
 * never served from a public bucket.
 */
export function DoctorVerificationCard({ doctor }: { doctor: AdminDoctorRow }) {
  const credentials = doctor.credentials;

  const router = useRouter();
  const [rejectOpen, setRejectOpen] = React.useState(false);
  const [reason, setReason] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  async function decide(approve: boolean) {
    if (!approve && reason.trim().length === 0) {
      setError('Give the doctor a reason so they can correct their application.');
      return;
    }

    setBusy(true);
    setError(null);

    const result = await verifyDoctorAction({
      doctorId: doctor.doctorId,
      approve,
      reason: approve ? undefined : reason.trim(),
    });

    setBusy(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    setRejectOpen(false);
    router.refresh();
  }

  async function openDocument(filePath: string) {
    setError(null);
    const result = await getCredentialUrlAction(filePath);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    window.open(result.data.url, '_blank', 'noopener,noreferrer');
  }

  async function toggleSuspension() {
    setBusy(true);
    setError(null);
    const next = doctor.accountStatus === 'suspended' ? 'active' : 'suspended';
    const result = await setAccountStatusAction(doctor.doctorId, next);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setNotice(next === 'suspended' ? 'Account suspended.' : 'Account reinstated.');
    router.refresh();
  }

  return (
    <article className="rounded-xl border border-hairline bg-white p-5">
      <div className="flex flex-wrap items-start gap-4">
        <Avatar src={doctor.avatarUrl} name={doctor.fullName} size="md" />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate font-semibold text-ink">{doctor.fullName}</h3>
              <p className="truncate text-sm text-ink-soft">
                {doctor.specialtyName ?? 'No specialty set'}
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {doctor.verificationStatus === 'verified' && (
                <Badge tone="success" icon={<ShieldCheck className="size-3" aria-hidden />}>
                  Verified
                </Badge>
              )}
              {doctor.verificationStatus === 'pending' && <Badge tone="warning">Pending</Badge>}
              {doctor.verificationStatus === 'rejected' && <Badge tone="danger">Rejected</Badge>}
              {doctor.accountStatus === 'suspended' && <Badge tone="danger">Suspended</Badge>}
            </div>
          </div>

          <dl className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
            <div className="flex gap-2">
              <dt className="text-ink-muted">Email</dt>
              <dd className="truncate text-ink-soft">{doctor.email}</dd>
            </div>
            {doctor.phone && (
              <div className="flex gap-2">
                <dt className="text-ink-muted">Phone</dt>
                <dd className="text-ink-soft">{doctor.phone}</dd>
              </div>
            )}
            <div className="flex gap-2">
              <dt className="text-ink-muted">Experience</dt>
              <dd className="text-ink-soft">
                {doctor.experienceYears} {doctor.experienceYears === 1 ? 'year' : 'years'}
              </dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-ink-muted">Fee</dt>
              <dd className="text-ink-soft">{formatFee(doctor.consultationFee)}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-ink-muted">Registered</dt>
              <dd className="text-ink-soft">
                {new Date(doctor.createdAt).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </dd>
            </div>
          </dl>

          {doctor.qualifications && (
            <p className="mt-3 rounded-md bg-slate-50 px-3 py-2 text-sm text-ink-soft">
              <span className="font-semibold text-ink">Qualifications: </span>
              {doctor.qualifications}
            </p>
          )}

          {(doctor.clinicName || doctor.city) && (
            <p className="mt-2 flex items-start gap-2 text-sm text-ink-soft">
              <MapPin className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden />
              {[doctor.clinicName, doctor.city, doctor.state].filter(Boolean).join(', ')}
            </p>
          )}

          {/* Credential documents */}
          <div className="mt-4">
            <p className="mb-2 text-sm font-semibold text-ink">
              Credential documents ({credentials.length})
            </p>
            {credentials.length === 0 ? (
              <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
                No documents were uploaded. Approving without evidence of a medical registration
                would put unverified practitioners in front of patients.
              </p>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {credentials.map((credential) => (
                  <li key={credential.id}>
                    <button
                      type="button"
                      onClick={() => openDocument(credential.storagePath)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-hairline px-3 py-1.5 text-sm font-medium text-ink-soft hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
                    >
                      <FileText className="size-4" aria-hidden />
                      {credential.documentType.replace(/_/g, ' ')}
                      <span className="sr-only"> — {credential.fileName}</span>
                      <ExternalLink className="size-3.5" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-xs text-ink-muted">
              Documents open in a new tab through a link that expires after 60 seconds.
            </p>
          </div>

          {doctor.rejectionReason && (
            <p className="mt-3 rounded-md bg-slate-100 px-3 py-2 text-sm text-ink-soft">
              <span className="font-semibold text-ink">Previous rejection reason: </span>
              {doctor.rejectionReason}
            </p>
          )}
        </div>
      </div>

      {error && (
        <Alert tone="error" className="mt-4">
          {error}
        </Alert>
      )}
      {notice && (
        <Alert tone="success" className="mt-4">
          {notice}
        </Alert>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-hairline pt-4">
        {doctor.verificationStatus !== 'verified' && (
          <Button size="sm" onClick={() => decide(true)} loading={busy}>
            <CheckCircle2 className="size-4" aria-hidden />
            Approve
          </Button>
        )}
        {doctor.verificationStatus !== 'rejected' && (
          <Button variant="outline" size="sm" onClick={() => setRejectOpen(true)}>
            <XCircle className="size-4" aria-hidden />
            Reject
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={toggleSuspension} disabled={busy}>
          <Ban className="size-4" aria-hidden />
          {doctor.accountStatus === 'suspended' ? 'Reinstate account' : 'Suspend account'}
        </Button>
      </div>

      <Dialog
        open={rejectOpen}
        onClose={() => setRejectOpen(false)}
        title={`Reject ${doctor.fullName}?`}
        description="They will see your reason and can correct their application."
        footer={
          <>
            <Button variant="outline" onClick={() => setRejectOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => decide(false)} loading={busy}>
              Reject application
            </Button>
          </>
        }
      >
        <Field label="Reason" htmlFor={`reject-${doctor.doctorId}`} required>
          <Textarea
            id={`reject-${doctor.doctorId}`}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={4}
            maxLength={500}
            placeholder="e.g. The registration certificate is illegible — please upload a clearer scan showing the council and registration number."
          />
        </Field>
      </Dialog>
    </article>
  );
}
