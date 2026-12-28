/** Loading shapes for the street Home (D67): one post-sized block, so nothing jumps when the real posts arrive. */
import { Skeleton } from '../../ui';

export function PostSkeleton({ label }: { label: string }) {
  return (
    <div className="st-post st-post-skeleton" role="status" aria-label={label} data-testid="post-skeleton">
      <Skeleton className="st-sk-fill" height="100%" radius={36} />
      <span className="st-sk-head" aria-hidden="true">
        <i />
        <b />
      </span>
      <i className="st-sk-word" aria-hidden="true" />
      <i className="st-sk-card" aria-hidden="true" />
    </div>
  );
}
