/**
 * Post detail (navigation map, D54): one post full screen inside LayerFrame (back top left), with like, share,
 * report / delete as in the feed, the author → their profile, the car → the card. Comments open in a bottom sheet
 * (the existing comments sheet, with its realtime list and Terms check). Opened from the comment icon, the sheet
 * opens at once.
 */
import { Suspense, lazy, useEffect, useState } from 'react';
import { useApexStore } from '../../store/useApexStore';
import { FeedScrollList } from '../../components/social/FeedScrollList';
import { closeLayer, openProfile } from '../social/socialLayers';
import { pushLayer } from '../../ui/overlayStack';
import '../inbox/inbox.css';

const CommentsModal = lazy(() => import('../../components/social/CommentsModal').then(m => ({ default: m.CommentsModal })));

export const postCopy = {
  title: 'Post',
  gone: 'This post is no longer available.',
  comments: (n: number) => (n === 0 ? 'Write the first comment' : `View ${n === 1 ? '1 comment' : `all ${n} comments`}`),
} as const;

export default function PostDetailScreen({ layerId, postId, comments }: { layerId: number; postId: string; comments?: boolean }) {
  const post = useApexStore(s => s.feedPosts.find(p => p.id === postId) ?? null);
  const setSelectedCardForDetail = useApexStore(s => s.setSelectedCardForDetail);
  const [sheet, setSheet] = useState(Boolean(comments));
  const [seen, setSeen] = useState(Boolean(post));
  useEffect(() => {
    if (post) setSeen(true);
    else if (seen) closeLayer(layerId); // deleted from this screen
  }, [post, seen, layerId]);

  // the old comments sheet does not register with the overlay stack: do it here, so Android back and Escape close
  // the sheet first and leave the post open
  useEffect(() => (sheet ? pushLayer(() => setSheet(false)) : undefined), [sheet]);

  if (!post) return <p className="ib-line" data-testid="post-gone">{postCopy.gone}</p>;
  const count = post.comments ? post.comments.length : post.commentsCount || 0;

  return (
    <div className="pd-root" data-testid="post-detail" data-post={post.id}>
      <div className="pd-bleed">
        <FeedScrollList
          inline
          posts={[post]}
          onOpenCardDetail={card => setSelectedCardForDetail(card)}
          onOpenComments={() => setSheet(true)}
          onOpenPost={() => setSheet(true)}
          onOpenProfile={(userId, username) => openProfile({ userId, username })}
          onOpenScanner={() => {}}
        />
      </div>
      <button type="button" className="pd-comments ui-press" data-testid="post-comments" onClick={() => setSheet(true)}>
        {postCopy.comments(count)}
      </button>
      {sheet && (
        <Suspense fallback={null}>
          <CommentsModal post={post} onClose={() => setSheet(false)} onOpenProfile={(userId, username) => openProfile({ userId, username })} />
        </Suspense>
      )}
    </div>
  );
}
