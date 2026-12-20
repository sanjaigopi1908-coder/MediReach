import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { MessageSquareWarning } from 'lucide-react';
import { PageHeader } from '@/components/layout/DashboardShell';
import { Alert } from '@/components/ui/Alert';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingBlock } from '@/components/ui/Spinner';
import { ReviewModerationCard } from '@/components/domain/ReviewModerationCard';
import { getReviewsForModeration } from '@/services/admin.service';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Review moderation',
  robots: { index: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function ReviewQueue({ searchParams }: { searchParams: SearchParams }) {
  const search = await searchParams;
  const hiddenOnly = search.filter === 'hidden';

  const reviews = await getReviewsForModeration(hiddenOnly);

  return (
    <>
      <Alert tone="warning" title="Hide, do not edit" className="mb-5">
        Moderation can hide a review from public view; it cannot alter what a patient wrote.
        Hiding a review because it is critical rather than abusive would make every remaining
        rating misleading. Hide for abuse, identifying details about third parties, or
        misinformation — not for a poor score.
      </Alert>

      <nav className="mb-5 flex gap-1 border-b border-hairline" aria-label="Review filter">
        {[
          { key: 'all', label: 'All reviews' },
          { key: 'hidden', label: 'Hidden' },
        ].map((t) => {
          const active = (t.key === 'hidden') === hiddenOnly;
          return (
            <Link
              key={t.key}
              href={t.key === 'hidden' ? '/admin/reviews?filter=hidden' : '/admin/reviews'}
              aria-current={active ? 'page' : undefined}
              className={cn(
                '-mb-px border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors',
                active
                  ? 'border-brand-600 text-brand-700'
                  : 'border-transparent text-ink-soft hover:border-slate-300 hover:text-ink',
              )}
            >
              {t.label}
            </Link>
          );
        })}
      </nav>

      {reviews.length === 0 ? (
        <EmptyState
          icon={<MessageSquareWarning className="size-6" aria-hidden />}
          title={hiddenOnly ? 'No hidden reviews' : 'No reviews yet'}
          description={
            hiddenOnly
              ? 'Nothing has been hidden by moderation.'
              : 'Reviews appear here once patients start leaving them.'
          }
        />
      ) : (
        <div className="space-y-4">
          {reviews.map((review) => (
            <ReviewModerationCard key={review.reviewId} review={review} />
          ))}
        </div>
      )}
    </>
  );
}

export default function AdminReviewsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <>
      <PageHeader
        title="Review moderation"
        description="Hide abusive or unsafe reviews. Ratings are recalculated automatically."
      />
      <Suspense fallback={<LoadingBlock label="Loading reviews…" />}>
        <ReviewQueue searchParams={searchParams} />
      </Suspense>
    </>
  );
}
