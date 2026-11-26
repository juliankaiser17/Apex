import { toggleLikeSaved } from '../../features/feed/likes';
import { deleteOwnPost } from '../../features/composer/deletePost';
import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Heart,
  MessageSquare,
  Share2,
  Box,
  UserPlus,
  Zap,
  Gauge,
  Timer,
  Award,
  Trash2,
  Flag,
  MapPin
} from 'lucide-react';
import { useApexStore } from '../../store/useApexStore';
import type { FeedPost, CarCard } from '../../types/apex';
import { RARITY_CONFIG } from '../../utils/rarity';
import { sounds } from '../../utils/audio';
import { getOptimizedImageUrl } from '../../utils/imageUrl';
import { ModerationModal } from '../moderation/ModerationModal';
import { COLORS } from '../../utils/designTokens';
import { isNewUiEnabled } from '../../ui/flags';
import { preloadShareSheet, requestPostShare } from '../../features/share/shareBridge';

interface FeedScrollListProps {
  posts: FeedPost[];
  onOpenCardDetail: (card: CarCard) => void;
  onOpenComments: (post: FeedPost) => void;
  onOpenScanner: () => void;
  onOpenProfile?: (userId: string, username: string) => void;
  onFindFriends?: () => void;
}

export const FeedScrollList: React.FC<FeedScrollListProps> = ({
  posts,
  onOpenCardDetail,
  onOpenComments,
  onOpenScanner,
  onOpenProfile,
  onFindFriends
}) => {
  const { user, friends, sendFriendRequest } = useApexStore();
  // D41: likes are saved on the server (the store's own toggle only changed the phone)
  const toggleLikePost = (postId: string) => void toggleLikeSaved(postId);
  // D39: deletes the server copy and its files too (the store's own delete targets a table that does not exist)
  const deletePost = (postId: string) => {
    void deleteOwnPost(postId).then(ok => {
      if (!ok) window.alert('Could not delete this post. Check your connection and try again.');
    });
  };
  const [moderationPost, setModerationPost] = useState<FeedPost | null>(null);

  const effectivePosts = ((posts && posts.length > 0) ? posts : []).filter(
    p => !(user?.blockedUsers || []).includes(p.user.id)
  );

  if (effectivePosts.length === 0) {
    return (
      <div className="flex flex-col items-center gap-[26px] px-7 pt-10 font-apex-ui" style={{ color: COLORS.text }}>
        {/* Fan of three blank cards */}
        <div aria-hidden="true" className="relative" style={{ width: 200, height: 150 }}>
          <div className="absolute rounded-xl" style={{ left: 22, top: 18, width: 82, height: 114, background: '#1A1B1F', border: `1px solid ${COLORS.borderStrong}`, transform: 'rotate(-14deg)' }} />
          <div className="absolute rounded-xl p-[1.5px] box-border" style={{ left: 96, top: 18, width: 82, height: 114, background: 'linear-gradient(140deg, #FFE7A3, #C8912A 35%, #FFF3D1 55%, #B37D1F 80%)', transform: 'rotate(14deg)' }}>
            <div className="w-full h-full rounded-[11px]" style={{ background: COLORS.surface }} />
          </div>
          <div className="absolute rounded-xl p-[1.5px] box-border" style={{ left: 59, top: 4, width: 82, height: 114, background: 'linear-gradient(140deg, #CFE3FF 0%, #4F7FE0 28%, #E8F1FF 50%, #3D69C9 72%, #A9CBFF 100%)', boxShadow: '0 16px 30px rgba(0,0,0,0.5)' }}>
            <div className="w-full h-full rounded-[11px] flex items-center justify-center font-apex-heading text-[30px]" style={{ background: '#141519', color: '#9EC4FF' }}>?</div>
          </div>
        </div>

        <div className="flex flex-col items-center gap-2.5 text-center">
          <h1 className="font-apex-heading text-[24px] leading-[1.1]">Nothing here yet</h1>
          <p className="text-[15px] leading-[1.5] max-w-[300px]" style={{ color: '#A6A8AE' }}>
            Cards from friends and drivers near you show up here. Scan a car to post your first one.
          </p>
        </div>

        <div className="flex flex-col gap-2.5 w-full">
          <button
            onClick={onOpenScanner}
            className="h-[52px] rounded-[26px] text-[16px] font-bold cursor-pointer"
            style={{ background: COLORS.text, color: COLORS.background }}
          >
            Scan a car
          </button>
          <button
            onClick={onFindFriends}
            className="h-[52px] rounded-[26px] text-[16px] font-semibold cursor-pointer"
            style={{ border: `1px solid ${COLORS.borderStrong}`, background: 'transparent', color: COLORS.text }}
          >
            Find friends
          </button>
        </div>

        <ol className="grid grid-cols-3 gap-2 w-full list-none m-0 p-0 pb-6">
          {[{ n: '01', label: 'Scan' }, { n: '02', label: 'Collect' }, { n: '03', label: 'Rank up' }].map((step) => (
            <li key={step.n} className="flex flex-col gap-1 rounded-xl p-3" style={{ background: COLORS.surface, border: `1px solid ${COLORS.border}` }}>
              <span className="font-apex-mono text-[11px]" style={{ color: COLORS.textMuted }}>{step.n}</span>
              <span className="text-[14px] font-semibold">{step.label}</span>
            </li>
          ))}
        </ol>
      </div>
    );
  }

  return (
    <div className="w-full h-full overflow-y-auto select-none font-sans">
      <div className="max-w-md mx-auto divide-y divide-white/[0.06]">
        {effectivePosts.map((post) => (
          <FeedPostCard
            key={post.id}
            post={post}
            user={user}
            isFriend={friends.some(f => f.username.toLowerCase() === post.user.username.toLowerCase())}
            onOpenCardDetail={onOpenCardDetail}
            onOpenComments={onOpenComments}
            onOpenProfile={onOpenProfile}
            toggleLikePost={toggleLikePost}
            deletePost={deletePost}
            sendFriendRequest={sendFriendRequest}
            onReportPost={setModerationPost}
          />
        ))}
      </div>

      {moderationPost && (
        <ModerationModal
          isOpen={true}
          targetType="post"
          targetId={moderationPost.id}
          targetUserId={moderationPost.user.id}
          targetUsername={moderationPost.user.username}
          onClose={() => setModerationPost(null)}
        />
      )}
    </div>
  );
};

/* ══════════════════════════════════════════════════════════════════ */
/* SINGLE SCROLLABLE POST CARD (classic feed row: header, media, actions) */
/* ══════════════════════════════════════════════════════════════════ */

interface FeedPostCardProps {
  post: FeedPost;
  user: any;
  isFriend: boolean;
  onOpenCardDetail: (card: CarCard) => void;
  onOpenComments: (post: FeedPost) => void;
  onOpenProfile?: (userId: string, username: string) => void;
  toggleLikePost: (postId: string) => void;
  deletePost: (postId: string) => void;
  sendFriendRequest: (username: string) => Promise<any>;
  onReportPost: (post: FeedPost) => void;
}

const FeedPostCard = React.memo<FeedPostCardProps>(({
  post,
  user,
  isFriend,
  onOpenCardDetail,
  onOpenComments,
  onOpenProfile,
  toggleLikePost,
  deletePost,
  sendFriendRequest,
  onReportPost
}) => {
  const rarityConf = (post.card && RARITY_CONFIG[post.card.rarity]) || RARITY_CONFIG.rare;
  const isMe = post.user.id === user?.id || post.user.username === user?.username;
  const commentsCount = post.comments ? post.comments.length : (post.commentsCount || 0);

  const [friendRequested, setFriendRequested] = useState(false);
  const [likeBurst, setLikeBurst] = useState<{ x: number; y: number } | null>(null);
  const lastTapRef = useRef<number>(0);

  const mediaRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  // Play video only while it's substantially in the viewport (battery-friendly scroll feed)
  useEffect(() => {
    if (post.mediaType !== 'video' || !videoRef.current || !mediaRef.current) return;
    const el = mediaRef.current;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && entry.intersectionRatio > 0.6) {
          videoRef.current?.play().catch(() => {});
        } else {
          videoRef.current?.pause();
        }
      },
      { threshold: [0, 0.6, 1] }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [post.mediaType]);

  const handleDoubleTap = (e: React.MouseEvent) => {
    const now = Date.now();
    if (now - lastTapRef.current < 300) {
      sounds.playTargetLock();
      if (!post.isLiked) toggleLikePost(post.id);
      const rect = mediaRef.current?.getBoundingClientRect();
      setLikeBurst({
        x: rect ? e.clientX - rect.left : 150,
        y: rect ? e.clientY - rect.top : 150
      });
      setTimeout(() => setLikeBurst(null), 900);
    }
    lastTapRef.current = now;
  };

  const handleShare = async () => {
    sounds.playTargetLock();
    // NEW_UI: the new share sheet (item 8, DECISIONS D17); the old behaviour below otherwise.
    if (isNewUiEnabled()) {
      requestPostShare(post);
      return;
    }
    if (navigator.share) {
      try {
        const title = post.card ? `APEX — ${post.card.make} ${post.card.model}` : `APEX — Discovery by @${post.user.username}`;
        const text = post.card
          ? `Check out this ${post.card.rarity.toUpperCase()} spot on APEX: ${post.card.make} ${post.card.model}!`
          : `Check out this spot on APEX by @${post.user.username}: ${post.caption || 'Car Discovery'}!`;
        await navigator.share({ title, text, url: window.location.href });
      } catch {}
    }
  };

  const handleAddFriend = async () => {
    if (isMe || isFriend || friendRequested) return;
    sounds.playTargetLock();
    setFriendRequested(true);
    await sendFriendRequest(post.user.username);
  };

  const heroUrl = post.mediaUrl || (post.card?.imageUrl ? getOptimizedImageUrl(post.card.imageUrl, 'feed') : '');

  return (
    <div className="pb-3">
      {/* ─── HEADER: AVATAR, USERNAME, LEVEL, ADD FRIEND, REPORT/DELETE ─── */}
      <div className="flex items-center justify-between px-3 py-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <button onClick={() => onOpenProfile?.(post.user.id, post.user.username)} className="shrink-0 active:scale-95 transition-transform">
            <img
              src={post.user.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=400'}
              alt={post.user.username}
              className="w-9 h-9 rounded-full object-cover border border-white/15"
            />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => onOpenProfile?.(post.user.id, post.user.username)}
                className="text-xs font-bold text-white truncate hover:text-[#E8B84B] transition-colors"
              >
                @{post.user.username}
              </button>
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-white/[0.08] text-white/60 border border-white/10 shrink-0">
                Lvl {post.user.level || 1}
              </span>
            </div>
            <span className="text-[10px] text-white/40 font-data flex items-center gap-1">
              {post.card?.city && (
                <>
                  <MapPin className="w-2.5 h-2.5" /> {post.card.city} ·
                </>
              )}
              {post.createdAt || 'Just now'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isMe && !isFriend && (
            <button
              onClick={handleAddFriend}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 transition-all active:scale-95 ${
                friendRequested
                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                  : 'bg-[#E8B84B] text-black hover:bg-[#cf9f36]'
              }`}
            >
              <UserPlus className="w-3 h-3" /> {friendRequested ? 'Sent' : 'Add'}
            </button>
          )}
          {isMe ? (
            <button
              onClick={() => { if (window.confirm('Delete this discovery from feed?')) deletePost(post.id); }}
              className="w-7 h-7 rounded-full flex items-center justify-center text-white/40 hover:text-red-400 transition-colors"
              title="Delete post"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              onClick={() => onReportPost(post)}
              className="w-7 h-7 rounded-full flex items-center justify-center text-white/40 hover:text-amber-400 transition-colors"
              title="Report or block"
            >
              <Flag className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* ─── MEDIA: FULL-WIDTH SQUARE PHOTO / VIDEO, DOUBLE-TAP TO LIKE ─── */}
      <div
        ref={mediaRef}
        onClick={handleDoubleTap}
        className="relative w-full aspect-square bg-black overflow-hidden"
      >
        {post.mediaType === 'video' && post.mediaUrl ? (
          <video
            ref={videoRef}
            src={post.mediaUrl}
            poster={post.thumbnailUrl || heroUrl}
            playsInline
            muted
            loop
            preload="metadata"
            className="absolute inset-0 w-full h-full object-cover pointer-events-none"
          />
        ) : (
          <img
            src={heroUrl}
            alt={post.card?.model || 'Apex Discovery'}
            className="absolute inset-0 w-full h-full object-cover pointer-events-none"
            loading="lazy"
            decoding="async"
          />
        )}

        {post.card && (
          <span className={`absolute top-2.5 left-2.5 text-[10px] font-bold tracking-wider px-2.5 py-0.5 rounded-full border shadow-md ${rarityConf.badgeBg}`}>
            {rarityConf.label.toUpperCase()}
          </span>
        )}

        <AnimatePresence>
          {likeBurst && (
            <motion.div
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: [0, 1.4, 1.1], opacity: [0, 1, 0] }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.8, ease: 'easeOut' }}
              className="absolute z-10 pointer-events-none text-[#E8B84B] drop-shadow-[0_0_24px_rgba(232,184,75,0.9)]"
              style={{ left: likeBurst.x - 40, top: likeBurst.y - 40 }}
            >
              <Heart className="w-20 h-20 fill-current" />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ─── ACTION ROW: LIKE, COMMENT, SHARE, 3D CARD ─── */}
      <div className="flex items-center justify-between px-3 pt-2">
        <div className="flex items-center gap-4">
          <button
            onClick={() => { sounds.playTargetLock(); toggleLikePost(post.id); }}
            className="active:scale-90 transition-transform"
          >
            <Heart className={`w-6 h-6 ${post.isLiked ? 'fill-[#E8B84B] text-[#E8B84B]' : 'text-white'}`} />
          </button>
          <button
            onClick={() => { sounds.playTargetLock(); onOpenComments(post); }}
            className="active:scale-90 transition-transform"
          >
            <MessageSquare className="w-6 h-6 text-white" />
          </button>
          <button
            onClick={handleShare}
            onPointerDown={isNewUiEnabled() ? preloadShareSheet : undefined}
            aria-label="Share"
            data-testid="feed-share"
            className="active:scale-90 transition-transform"
          >
            <Share2 className="w-5 h-5 text-white" />
          </button>
        </div>

        {post.card && (
          <button
            onClick={() => { sounds.playTargetLock(); onOpenCardDetail(post.card!); }}
            className="flex items-center gap-1 text-[#E8B84B] active:scale-90 transition-transform"
            title="Inspect 3D Card"
          >
            <Box className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* ─── LIKES COUNT ─── */}
      <div className="px-3 pt-1.5 text-xs font-bold text-white">
        {post.likesCount.toLocaleString()} {post.likesCount === 1 ? 'like' : 'likes'}
      </div>

      {/* ─── CAPTION (CAR TITLE + TEXT) ─── */}
      {(post.card || post.caption) && (
        <div className="px-3 pt-1 text-xs text-white/85 leading-snug">
          {post.card && (
            <span className="font-bold text-white mr-1.5">
              {post.card.make} {post.card.model}
            </span>
          )}
          {post.caption && <span className="line-clamp-3">{post.caption}</span>}
        </div>
      )}

      {/* ─── SPEC PILLS FOR CAR POSTS ─── */}
      {post.card && (
        <div className="flex items-center gap-1.5 px-3 pt-2 flex-wrap">
          <span className="flex items-center gap-1 bg-white/[0.04] border border-white/10 px-2 py-0.5 rounded-lg text-[10px] font-bold text-white/80">
            <Zap className="w-3 h-3 text-[#E8B84B]" /> {post.card.horsepower || 500} HP
          </span>
          <span className="flex items-center gap-1 bg-white/[0.04] border border-white/10 px-2 py-0.5 rounded-lg text-[10px] font-bold text-white/80">
            <Gauge className="w-3 h-3 text-[#E8B84B]" /> {post.card.topSpeedKmH || 310} KM/H
          </span>
          <span className="flex items-center gap-1 bg-white/[0.04] border border-white/10 px-2 py-0.5 rounded-lg text-[10px] font-bold text-white/80">
            <Timer className="w-3 h-3 text-[#E8B84B]" /> {post.card.zeroToHundredSec || 3.4}s
          </span>
          <span className="flex items-center gap-1 bg-white/[0.04] border border-white/10 px-2 py-0.5 rounded-lg text-[10px] font-bold text-white/80">
            <Award className="w-3 h-3 text-[#E8B84B]" /> {post.card.rarityScore || 85} PTS
          </span>
        </div>
      )}

      {/* ─── VIEW ALL COMMENTS LINK ─── */}
      {commentsCount > 0 && (
        <button
          onClick={() => onOpenComments(post)}
          className="block px-3 pt-1.5 text-[11px] text-white/40 hover:text-white/60 transition-colors"
        >
          View all {commentsCount} comment{commentsCount === 1 ? '' : 's'}
        </button>
      )}
    </div>
  );
}, (prevProps, nextProps) => {
  return (
    prevProps.post.id === nextProps.post.id &&
    prevProps.post.isLiked === nextProps.post.isLiked &&
    prevProps.post.likesCount === nextProps.post.likesCount &&
    prevProps.post.commentsCount === nextProps.post.commentsCount &&
    prevProps.post.caption === nextProps.post.caption && // D43: captions arrive after the post
    prevProps.isFriend === nextProps.isFriend &&
    prevProps.user?.id === nextProps.user?.id
  );
});
