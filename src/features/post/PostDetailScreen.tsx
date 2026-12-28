/**
 * Post detail (navigation map, D54): one post full screen inside LayerFrame (back top left), with like, share,
 * report / delete as in the feed, the author → their profile, the car → the card. Comments open in a bottom sheet
 * (the existing comments sheet, with its realtime list and Terms check). Opened from the comment icon, the sheet
 * opens at once. D69: the post is the same big post as on Home (StreetPost), with a card's caption written out below.
 */
import { Suspense, lazy, useEffect, useState } from 'react';
import { useApexStore } from '../../store/useApexStore';
import type { FeedPost } from '../../types/apex';
import { ModerationModal } from '../../components/moderation/ModerationModal';
import { deleteOwnPost } from '../composer/deletePost';
import { toggleLikeSaved } from '../feed/likes';
import { feedCopy } from '../feed/feedPages';
import { postKind } from '../home/feedKinds';
import { StreetPost } from '../home/StreetPost';
import { closeLayer, openProfile } from '../social/socialLayers';
import { pushLayer } from '../../ui/overlayStack';
import '../inbox/inbox.css';
import '../home/street.css';

const CommentsModal = lazy(() => import('../../components/social/CommentsModal').then(m => ({ default: m.CommentsModal })));

export const postCopy = {
  title: 'Post',
  gone: 'This post is no longer available.',
  comments: (n: number) => (n === 0 ? 'Write the first comment' : `View ${n === 1 ? '1 comment' : `all ${n} comments`}`),
} as const;

const remove = (postId: string) =>
  void deleteOwnPost(postId).then(ok => {
    if (!ok) window.alert(feedCopy.deleteFailed);
  });
const profile = (userId: string, username: string) => openProfile({ userId, username });

export default function PostDetailScreen({ layerId, postId, comments }: { layerId: number; postId: string; comments?: boolean }) {
  const post = useApexStore(s => s.feedPosts.find(p => p.id === postId) ?? null);
  const setSelectedCardForDetail = useApexStore(s => s.setSelectedCardForDetail);
  const me = useApexStore(s => s.user);
  const friends = useApexStore(s => s.friends);
  const sendFriendRequest = useApexStore(s => s.sendFriendRequest);
  const [report, setReport] = useState<FeedPost | null>(null);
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
  const caption = postKind(post) === 'card' ? post.caption?.trim() : '';
  const count = post.comments ? post.comments.length : post.commentsCount || 0;

  return (
    <div className="pd-root" data-testid="post-detail" data-post={post.id}>
      <div className="pd-bleed">
        <div className="apex-ui st-home pd-post">
          <StreetPost
            post={post}
            meId={me.id}
            meName={me.username}
            isFriend={friends.some(f => f.username.toLowerCase() === (post.user.username || '').toLowerCase())}
            mph={me.speedUnits === 'mph'}
            onOpenCard={setSelectedCardForDetail}
            onOpenComments={() => setSheet(true)}
            onOpenPost={() => setSheet(true)}
            onOpenProfile={profile}
            onLike={toggleLikeSaved}
            onDelete={remove}
            onReport={setReport}
            onAddFriend={sendFriendRequest}
          />
        </div>
      </div>
      {caption && caption.length > 34 && (
        <p className="pd-caption" data-testid="post-caption">
          {caption}
        </p>
      )}
      <button type="button" className="pd-comments ui-press" data-testid="post-comments" onClick={() => setSheet(true)}>
        {postCopy.comments(count)}
      </button>
      {sheet && (
        <Suspense fallback={null}>
          <CommentsModal post={post} onClose={() => setSheet(false)} onOpenProfile={profile} />
        </Suspense>
      )}
      {report && (
        <ModerationModal look="street" isOpen={true} targetType="post" targetId={report.id} targetUserId={report.user.id} targetUsername={report.user.username} onClose={() => setReport(null)} />
      )}
    </div>
  );
}
