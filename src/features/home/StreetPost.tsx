/**
 * One big feed post on the street Home (DECISIONS D67). Same content and actions as the old feed row
 * (FeedScrollList, still used by post detail and the old feed): author, add friend, like (button or double tap),
 * comments, share, open the card, report or delete, caption, place and time.
 * - A card post sits on its tier's colour: the giant tier word, the tier-shaped card with the real photo, real specs.
 * - A photo post is the picture or video itself, edge to edge.
 * The photo slides into the card once, when the post is a third on screen. Motion is CSS (street.css), and each kind
 * can be switched off (ui/motionPref.ts).
 */
import { memo, useEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import type { CarCard, FeedPost } from '../../types/apex';
import { LikeButton } from '../../ui';
import { motionOn } from '../../ui/motionPref';
import { isStockAvatar } from '../../utils/avatar';
import { sounds } from '../../utils/audio';
import { getOptimizedImageUrl } from '../../utils/imageUrl';
import { CarSilhouetteFallback } from '../../components/card/CarSilhouetteFallback';
import { postTime } from '../../components/social/FeedScrollList';
import { LookFx } from '../looks/LookAvatar';
import { preloadShareSheet, requestPostShare } from '../share/shareBridge';
import { carName, placeOf, postKind, realSpecs } from './feedKinds';
import { tierLook } from './tierLook';

export const postCopy = {
  level: (n: number) => `Level ${n}`,
  add: 'Add',
  sent: 'Sent',
  addLabel: (u: string) => `Add @${u} as a friend`,
  profile: (u: string) => `Open @${u}'s profile`,
  comments: (n: number) => (n === 1 ? '1 comment' : `${n} comments`),
  share: 'Share',
  card: 'Open the card',
  report: 'Report or block',
  remove: 'Delete post',
  confirmRemove: 'Delete this post from the feed?',
} as const;

const PATHS = {
  chat: <path d="M4 5h16v11H11l-4 4v-4H4z" />,
  share: <path d="M12 15V4M8 7.5 12 3.5l4 4M5 12v8h14v-8" />,
  cube: <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9" />,
  flag: <path d="M6 21V4h12l-2.5 4L18 12H6" />,
  bin: <path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" />,
};

function IconAction({ icon, label, children, ...rest }: { icon: keyof typeof PATHS; label: string; children?: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className="st-act ui-press" aria-label={label} {...rest}>
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {PATHS[icon]}
      </svg>
      {children}
    </button>
  );
}

/** Photos that already slid in, and which photos are wide: both survive a tab switch. */
const slidIn = new Set<string>();
const wide = new Set<string>();

/** An image that shows the loading shape until it arrives, and a line-art car if it never does. */
function Photo({ src, alt, onReady, className }: { src: string; alt: string; onReady?: (img: HTMLImageElement) => void; className: string }) {
  const [done, setDone] = useState<{ src: string; ok: boolean } | null>(null);
  const state = !src ? 'failed' : done?.src !== src ? 'loading' : done.ok ? 'ready' : 'failed';
  return (
    <>
      {state === 'loading' && <span className="ui-skeleton ui-infinite st-photo-sk" aria-hidden="true" />}
      {state === 'failed' ? (
        <span className="st-photo-none" role="img" aria-label={alt}>
          <CarSilhouetteFallback color="#f2efe9" />
        </span>
      ) : (
        <img
          className={className}
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          draggable={false}
          data-ready={state === 'ready' || undefined}
          onLoad={e => {
            setDone({ src, ok: true });
            onReady?.(e.currentTarget);
          }}
          onError={() => setDone({ src, ok: false })}
        />
      )}
    </>
  );
}

export interface StreetPostProps {
  post: FeedPost;
  meId: string | undefined;
  meName: string | undefined;
  isFriend: boolean;
  mph: boolean;
  onOpenCard: (card: CarCard) => void;
  onOpenComments: (post: FeedPost) => void;
  onOpenPost: (post: FeedPost) => void;
  onOpenProfile: (userId: string, username: string) => void;
  onLike: (postId: string) => Promise<void>;
  onDelete: (postId: string) => void;
  onReport: (post: FeedPost) => void;
  onAddFriend: (username: string) => Promise<unknown>;
}

function StreetPostView({ post, meId, meName, isFriend, mph, onOpenCard, onOpenComments, onOpenPost, onOpenProfile, onLike, onDelete, onReport, onAddFriend }: StreetPostProps) {
  const kind = postKind(post);
  const { card, user } = post;
  const isMe = user.id === meId || user.username === meName;
  const { make, model } = carName(card);
  const title = [make, model].filter(Boolean).join(' ');
  const look = tierLook(card?.rarity);
  const specs = card ? realSpecs(card, mph) : [];
  const comments = post.comments ? post.comments.length : post.commentsCount || 0;
  const isVideo = post.mediaType === 'video' && Boolean(post.mediaUrl);
  const src = post.mediaUrl || (card?.imageUrl ? getOptimizedImageUrl(card.imageUrl, 'feed') : '');

  const root = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [sent, setSent] = useState(false);
  const [short, setShort] = useState(() => wide.has(post.id));
  const [slide, setSlide] = useState<'none' | 'wait' | 'in'>(() => (kind === 'card' && motionOn('photos') && !slidIn.has(post.id) ? 'wait' : 'none'));
  const [heart, setHeart] = useState<{ x: number; y: number; n: number } | null>(null);
  const lastTap = useRef(0);

  // the card's photo slides in once, when a third of the post is on screen
  useEffect(() => {
    const el = root.current;
    if (slide !== 'wait' || !el) return;
    const show = () => {
      slidIn.add(post.id);
      setSlide('in');
    };
    if (typeof IntersectionObserver === 'undefined') return show();
    const io = new IntersectionObserver(([e]) => e.isIntersecting && show(), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, [slide, post.id]);

  // a video plays only while most of it is on screen (as in the old feed)
  useEffect(() => {
    const el = root.current;
    if (!isVideo || !el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting && e.intersectionRatio > 0.6) video.current?.play().catch(() => {});
        else video.current?.pause();
      },
      { threshold: [0, 0.6, 1] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [isVideo]);

  useEffect(() => {
    if (!heart) return;
    const t = setTimeout(() => setHeart(null), 750);
    return () => clearTimeout(t);
  }, [heart]);

  const onTap = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const now = Date.now();
    const double = now - lastTap.current < 300;
    lastTap.current = double ? 0 : now;
    if (!double || !root.current) return;
    sounds.playTargetLock();
    if (!post.isLiked) void onLike(post.id);
    if (!motionOn('likes')) return;
    const r = root.current.getBoundingClientRect();
    setHeart({ x: e.clientX - r.left, y: e.clientY - r.top, n: now });
  };

  // a wide photo gets a shorter post, but never while you can see it change (nothing jumps)
  const onPhoto = (img: HTMLImageElement) => {
    if (img.naturalWidth <= img.naturalHeight * 1.2 || short || !root.current) return;
    if (root.current.getBoundingClientRect().top <= window.innerHeight) return;
    wide.add(post.id);
    setShort(true);
  };

  const picture = user.avatarUrl && !isStockAvatar(user.avatarUrl) ? user.avatarUrl : null;
  const caption = post.caption?.trim();
  const style = { '--tier': look.color, '--tier-night': look.night, '--shape': look.shape, '--frame': look.frame, '--word-em': look.wordEm } as CSSProperties;

  return (
    <article
      ref={root}
      className={`st-post is-${kind}`}
      data-testid="feed-post"
      data-kind={kind}
      data-tier={kind === 'card' ? look.tier : undefined}
      data-short={(kind === 'photo' && short) || undefined}
      data-caption={(kind === 'card' && Boolean(caption)) || undefined}
      style={style}
      onClick={onTap}
    >
      {kind === 'card' ? (
        <>
          <div className="st-word" aria-hidden="true">
            {look.tier}
          </div>
          <div className="st-card" data-slide={slide} data-testid="feed-card">
            <span className="st-card-shadow" aria-hidden="true">
              <i />
            </span>
            <div className="st-card-frame">
              <div className="st-card-in">
                <div className="st-card-photo">
                  <Photo className="st-card-img" src={src} alt={title ? `${title}, scanned by @${user.username}` : `Car scanned by @${user.username}`} />
                </div>
                <div className="st-card-text">
                  {make && <span className="st-card-make">{make}</span>}
                  {model && (
                    <span className="st-card-model" data-long={model.length > 13 || undefined}>
                      {model}
                    </span>
                  )}
                  <span className="st-card-tier">{look.tier}</span>
                </div>
              </div>
            </div>
          </div>
          <div className="st-foot">
            {specs.length > 0 && (
              <div className="st-specs" data-testid="feed-specs">
                {specs.map(([n, unit]) => (
                  <span key={unit}>
                    <b>{n}</b> {unit}
                  </span>
                ))}
              </div>
            )}
            {caption && (
              <button type="button" className="st-caption" data-testid="feed-caption" onClick={() => onOpenPost(post)}>
                {caption}
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          {isVideo ? (
            <video ref={video} className="st-media" src={post.mediaUrl} poster={post.thumbnailUrl || undefined} playsInline muted loop preload="metadata" />
          ) : (
            <Photo className="st-media" src={src} alt={title ? `${title}, photo by @${user.username}` : `Photo by @${user.username}`} onReady={onPhoto} />
          )}
          <span className="st-shade-top" aria-hidden="true" />
          <span className="st-shade-bottom" aria-hidden="true" />
          {(title || caption) && (
            <button type="button" className="st-photo-text" data-testid="feed-caption" onClick={() => onOpenPost(post)}>
              {title && <span className="st-photo-name">{title}</span>}
              {caption && <span className="st-photo-caption">{caption}</span>}
            </button>
          )}
        </>
      )}

      <div className="st-head">
        <button type="button" className="st-avatar ui-press" aria-label={postCopy.profile(user.username)} onClick={() => onOpenProfile(user.id, user.username)}>
          <LookFx userId={user.id} size={46}>
            {picture ? <img src={picture} alt="" width={46} height={46} /> : <span className="st-initial">{(user.username || '?').charAt(0)}</span>}
          </LookFx>
        </button>
        <div className="st-who">
          <button type="button" className="st-name" onClick={() => onOpenProfile(user.id, user.username)}>
            @{user.username}
          </button>
          <span className="st-meta">{[postCopy.level(user.level || 1), placeOf(card?.city), postTime(post.createdAt)].filter(Boolean).join(' · ')}</span>
        </div>
        {!isMe && !isFriend && (
          <button
            type="button"
            className="st-add ui-press"
            aria-label={sent ? postCopy.sent : postCopy.addLabel(user.username)}
            disabled={sent}
            onClick={() => {
              sounds.playTargetLock();
              setSent(true);
              void onAddFriend(user.username);
            }}
          >
            {sent ? postCopy.sent : postCopy.add}
          </button>
        )}
      </div>

      <div className="st-actions">
        <LikeButton
          liked={post.isLiked}
          count={post.likesCount}
          subject={`post by @${user.username}`}
          onToggle={() => {
            sounds.playTargetLock();
            return onLike(post.id);
          }}
        />
        <IconAction icon="chat" label={postCopy.comments(comments)} data-testid="feed-comments" onClick={() => onOpenComments(post)}>
          {comments > 0 && <span aria-hidden="true">{comments.toLocaleString('en-US')}</span>}
        </IconAction>
        <span className="st-gap" />
        <IconAction
          icon="share"
          label={postCopy.share}
          data-testid="feed-share"
          onPointerDown={preloadShareSheet}
          onClick={() => {
            sounds.playTargetLock();
            requestPostShare(post);
          }}
        />
        {card && (
          <IconAction
            icon="cube"
            label={postCopy.card}
            data-testid="feed-open-card"
            onClick={() => {
              sounds.playTargetLock();
              onOpenCard(card);
            }}
          />
        )}
        {isMe ? (
          <IconAction icon="bin" label={postCopy.remove} data-testid="feed-delete" onClick={() => window.confirm(postCopy.confirmRemove) && onDelete(post.id)} />
        ) : (
          <IconAction icon="flag" label={postCopy.report} data-testid="feed-report" onClick={() => onReport(post)} />
        )}
      </div>

      {heart && (
        <svg key={heart.n} className="st-heart" viewBox="0 0 24 24" style={{ left: heart.x - 48, top: heart.y - 48 }} aria-hidden="true">
          <path d="M12 20.5C6 16.5 3 13 3 9.5 3 7 5 5 7.5 5c1.8 0 3.3 1 4.5 2.6C13.2 6 14.7 5 16.5 5 19 5 21 7 21 9.5c0 3.5-3 7-9 11z" />
        </svg>
      )}
    </article>
  );
}

export const StreetPost = memo(
  StreetPostView,
  (a, b) =>
    a.post.id === b.post.id &&
    a.post.isLiked === b.post.isLiked &&
    a.post.likesCount === b.post.likesCount &&
    a.post.commentsCount === b.post.commentsCount &&
    a.post.comments?.length === b.post.comments?.length &&
    a.post.caption === b.post.caption && // D43: captions arrive after the post
    a.post.mediaUrl === b.post.mediaUrl &&
    a.isFriend === b.isFriend &&
    a.meId === b.meId &&
    a.meName === b.meName &&
    a.mph === b.mph,
);
