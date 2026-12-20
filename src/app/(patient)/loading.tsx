import { PageSkeleton } from '@/components/ui/PageSkeleton';

/*
 * Shown the moment a navigation inside this area begins, while the server
 * renders. These pages are session-derived and cannot be prerendered, so
 * without this the previous page simply sits there until the response lands.
 */
export default function Loading() {
  return <PageSkeleton tiles={4} rows={4} />;
}
