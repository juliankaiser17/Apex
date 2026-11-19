/** One square tile of the Profile posts grid (your own and other users' profiles). */
import { useState } from 'react';
import { Play } from 'lucide-react';
import type { FeedPost } from '../../types/apex';
import { postThumb, profileCopy as t } from './profileData';

export function PostTile({ post, onOpen }: { post: FeedPost; onOpen: (post: FeedPost) => void }) {
  const [failed, setFailed] = useState(false);
  const src = postThumb(post);
  return (
    <button type="button" className="pf-post ui-press-card" data-testid="pf-post" aria-label={t.openPost(post.caption)} onClick={() => onOpen(post)}>
      {src && !failed && <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />}
      {post.mediaType === 'video' && <Play className="pf-post-video" size={14} fill="currentColor" aria-label={t.video} />}
    </button>
  );
}
