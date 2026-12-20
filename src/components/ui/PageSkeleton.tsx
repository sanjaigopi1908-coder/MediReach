import { Skeleton } from '@/components/ui/Spinner';

/**
 * The shape of a dashboard page while its data is in flight.
 *
 * Used as a `loading.tsx` fallback, which React shows the instant a
 * navigation starts — before the server has been asked anything. Without
 * one, clicking a link does nothing visible until the whole response
 * arrives, which reads as a frozen app even when the wait is short.
 *
 * It approximates the real layout rather than showing a spinner, so the
 * content does not jump when it lands. Everything here must be static: a
 * Suspense fallback is part of the prerendered shell, so a clock read or a
 * random value in here would fail the route.
 */
export function PageSkeleton({
  tiles = 0,
  rows = 4,
}: {
  /** Number of stat tiles above the list, if the page has them. */
  tiles?: number;
  /** Number of list rows to outline. */
  rows?: number;
}) {
  return (
    <div className="animate-in" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading…</span>

      {/* Page header */}
      <div className="mb-6">
        <Skeleton className="h-7 w-52" />
        <Skeleton className="mt-2.5 h-4 w-80 max-w-full" />
      </div>

      {tiles > 0 && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: tiles }, (_, i) => (
            <div key={i} className="rounded-xl border border-hairline bg-white p-5">
              <div className="flex items-center gap-4">
                <Skeleton className="size-11 shrink-0 rounded-lg" />
                <div className="min-w-0 flex-1">
                  <Skeleton className="h-6 w-12" />
                  <Skeleton className="mt-2 h-3.5 w-24" />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-hairline bg-white">
        {Array.from({ length: rows }, (_, i) => (
          <div
            key={i}
            className="flex items-center gap-3 border-b border-hairline px-4 py-4 last:border-b-0"
          >
            <Skeleton className="size-10 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1">
              <Skeleton className="h-4 w-40 max-w-[60%]" />
              <Skeleton className="mt-2 h-3.5 w-64 max-w-[85%]" />
            </div>
            <Skeleton className="hidden h-8 w-20 shrink-0 rounded-lg sm:block" />
          </div>
        ))}
      </div>
    </div>
  );
}
