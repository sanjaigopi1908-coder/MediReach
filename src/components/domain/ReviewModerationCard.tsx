'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Star } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field, Textarea } from '@/components/ui/Field';
import { Alert } from '@/components/ui/Alert';
import { moderateReviewAction } from '@/services/admin.actions';
import { cn } from '@/lib/utils';
import type { AdminReviewRow } from '@/types/domain';

/** One review, with the decision to hide or restore it. */
export function ReviewModerationCard({ review }: { review: AdminReviewRow }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function moderate(hide: boolean) {
    if (hide && note.trim().length === 0) {
      setError('Record why this review is being hidden.');
      return;
    }

    setBusy(true);
    setError(null);

    const result = await moderateReviewAction({
      reviewId: review.reviewId,
      hide,
      note: hide ? note.trim() : undefined,
    });

    setBusy(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    setOpen(false);
    router.refresh();
  }

  return (
    <article
      className={cn(
        'rounded-xl border p-5',
        review.isHidden ? 'border-red-200 bg-red-50/40' : 'border-hairline bg-white',
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-ink">
            {review.patientName}{' '}
            <span className="font-normal text-ink-muted">reviewed</span> {review.doctorName}
          </p>
          <div className="mt-1 flex items-center gap-2">
            <span className="flex" aria-label={`${review.rating} out of 5`}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Star
                  key={n}
                  className={cn(
                    'size-4',
                    n <= review.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300',
                  )}
                  aria-hidden
                />
              ))}
            </span>
            <span className="text-sm text-ink-muted">
              {new Date(review.createdAt).toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })}
            </span>
          </div>
        </div>

        {review.isHidden && <Badge tone="danger">Hidden from public</Badge>}
      </div>

      {review.comment ? (
        <blockquote className="mt-3 border-l-2 border-hairline pl-3 text-sm leading-relaxed whitespace-pre-wrap text-ink-soft">
          {review.comment}
        </blockquote>
      ) : (
        <p className="mt-3 text-sm text-ink-muted">Rating only — no written comment.</p>
      )}

      {review.moderationNote && (
        <p className="mt-3 rounded-md bg-white px-3 py-2 text-sm text-ink-soft ring-1 ring-red-200 ring-inset">
          <span className="font-semibold text-ink">Moderation note: </span>
          {review.moderationNote}
        </p>
      )}

      {error && (
        <Alert tone="error" className="mt-4">
          {error}
        </Alert>
      )}

      <div className="mt-4 border-t border-hairline pt-4">
        {review.isHidden ? (
          <Button variant="outline" size="sm" onClick={() => moderate(false)} loading={busy}>
            <Eye className="size-4" aria-hidden />
            Restore to public view
          </Button>
        ) : (
          <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
            <EyeOff className="size-4" aria-hidden />
            Hide review
          </Button>
        )}
      </div>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Hide this review?"
        description="It stops appearing publicly and stops counting towards the doctor's rating."
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => moderate(true)} loading={busy}>
              Hide review
            </Button>
          </>
        }
      >
        <Field
          label="Why is this being hidden?"
          htmlFor={`note-${review.reviewId}`}
          hint="Recorded against the review as an audit trail"
          required
        >
          <Textarea
            id={`note-${review.reviewId}`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            maxLength={500}
            placeholder="e.g. Contains abusive language directed at clinic staff"
          />
        </Field>
      </Dialog>
    </article>
  );
}
