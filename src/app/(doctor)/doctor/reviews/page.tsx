import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Star } from 'lucide-react';
import { PageHeader } from '@/components/layout/DashboardShell';
import { Card, CardBody } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingBlock } from '@/components/ui/Spinner';
import { Rating } from '@/components/ui/Rating';
import { createClient } from '@/lib/supabase/server';
import { requireRole } from '@/lib/auth/session';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'My reviews',
  robots: { index: false },
};

async function Reviews() {
  const user = await requireRole('doctor');
  if (!user) return null;

  const supabase = await createClient();

  const [{ data: reviews }, { data: doctor }] = await Promise.all([
    supabase
      .from('reviews')
      .select('id, rating, comment, created_at, is_hidden')
      .eq('doctor_id', user.userId)
      .eq('is_hidden', false)
      .order('created_at', { ascending: false }),
    supabase
      .from('doctors')
      .select('rating_average, rating_count')
      .eq('id', user.userId)
      .maybeSingle(),
  ]);

  const list = reviews ?? [];

  if (list.length === 0) {
    return (
      <EmptyState
        icon={<Star className="size-6" aria-hidden />}
        title="No reviews yet"
        description="Patients can review you once an appointment has been completed."
      />
    );
  }

  // Distribution over the reviews visible here.
  const distribution = [5, 4, 3, 2, 1].map((stars) => ({
    stars,
    count: list.filter((r) => r.rating === stars).length,
  }));

  return (
    <>
      <Card className="mb-5">
        <CardBody className="flex flex-wrap items-center gap-8">
          <div className="text-center">
            <p className="text-4xl font-bold text-ink">
              {doctor?.rating_average === null || doctor?.rating_average === undefined
                ? '—'
                : Number(doctor.rating_average).toFixed(1)}
            </p>
            <Rating
              value={Number(doctor?.rating_average ?? 0)}
              count={doctor?.rating_count ?? 0}
              showCount={false}
              className="mt-1 justify-center"
            />
            <p className="mt-1 text-sm text-ink-muted">
              {doctor?.rating_count ?? 0} {doctor?.rating_count === 1 ? 'review' : 'reviews'}
            </p>
          </div>

          <ul className="min-w-56 flex-1 space-y-1.5">
            {distribution.map((row) => {
              const share = list.length > 0 ? Math.round((row.count / list.length) * 100) : 0;
              return (
                <li key={row.stars} className="flex items-center gap-3 text-sm">
                  <span className="w-10 shrink-0 text-ink-soft">{row.stars} ★</span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <span
                      className="block h-full rounded-full bg-amber-400"
                      style={{ width: `${share}%` }}
                    />
                  </span>
                  <span className="w-8 shrink-0 text-right text-ink-muted">{row.count}</span>
                </li>
              );
            })}
          </ul>
        </CardBody>
      </Card>

      <ul className="space-y-3">
        {list.map((review) => (
          <li key={review.id} className="rounded-xl border border-hairline bg-white p-5">
            <div className="flex items-center justify-between gap-3">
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
                {new Date(review.created_at).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </span>
            </div>

            {review.comment ? (
              <p className="mt-2 text-sm leading-relaxed whitespace-pre-wrap text-ink-soft">
                {review.comment}
              </p>
            ) : (
              <p className="mt-2 text-sm text-ink-muted">Rating only.</p>
            )}

            {/* Reviewers are not named to their doctor. */}
            <p className="mt-2 text-xs text-ink-muted">Verified patient</p>
          </li>
        ))}
      </ul>

      <p className="mt-4 text-xs leading-relaxed text-ink-muted">
        Reviews cannot be edited or removed by you. If one is abusive or identifies a third party,
        report it to an administrator, who can hide it with a recorded reason.
      </p>
    </>
  );
}

export default function DoctorReviewsPage() {
  return (
    <>
      <PageHeader title="My reviews" description="What patients have said after their appointments." />
      <Suspense fallback={<LoadingBlock label="Loading reviews…" />}>
        <Reviews />
      </Suspense>
    </>
  );
}
