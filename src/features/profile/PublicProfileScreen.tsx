/**
 * Another user's Profile (work queue item 4b; fix brief F10: "Follow/Message buttons for other users"; png/Profile.png,
 * same layout). A full-screen layer over the Feed, opened from avatars and names there (SocialScreen, behind
 * NEW_UI); it replaces the old `PublicProfileModal` and keeps its functions: follow, friend request, message,
 * report / block, card and post taps. Escape and Android back close it. DECISIONS D13.
 */
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import type { CarCard, FeedPost } from '../../types/apex';
import { Avatar, Button, ProgressBar, Skeleton, UiRoot } from '../../ui';
import { pushLayer } from '../../ui/overlayStack';
import { useFocusTrap } from '../../ui/useFocusTrap';
import { MiniCardPlaceholder } from './MiniCardPlaceholder';
import { PostTile } from './PostTile';
import { profileCopy as t } from './profileData';
import { publicCopy as p, usePublicProfile, type FriendStatus, type PublicProfileTarget } from './publicProfileData';
import './profile.css';

// Old overlays that keep their functions until they are rebuilt. Loaded on first use.
const ModerationModal = lazy(() => import('../../components/moderation/ModerationModal').then(m => ({ default: m.ModerationModal })));
const CommentsModal = lazy(() => import('../../components/social/CommentsModal').then(m => ({ default: m.CommentsModal })));

export interface ConversationRecipient {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  level: number;
}

export interface PublicProfileScreenProps {
  target: PublicProfileTarget;
  meId: string | undefined;
  onClose: () => void;
  onOpenConversation: (recipient: ConversationRecipient) => void;
  onOpenCard: (card: CarCard) => void;
}

const stroke = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

const FRIEND_LABEL: Record<FriendStatus, string> = { none: p.addFriend, pending_sent: p.requestSent, pending_received: p.accept, friends: p.friends };

export default function PublicProfileScreen({ target, meId, onClose, onOpenConversation, onOpenCard }: PublicProfileScreenProps) {
  const pf = usePublicProfile(target, meId, text => window.confirm(text));
  const [moderationOpen, setModerationOpen] = useState(false);
  const [openPost, setOpenPost] = useState<FeedPost | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => pushLayer(() => close.current()), []);
  // The old moderation window has no Escape / back handling: give it its own layer, so Escape and back close it first.
  useEffect(() => (moderationOpen ? pushLayer(() => setModerationOpen(false)) : undefined), [moderationOpen]);
  useFocusTrap(ref, !moderationOpen);

  const prof = pf.profile;
  const isSelf = Boolean(prof && meId && prof.id === meId);

  return createPortal(
    <>
      <UiRoot className="pf-screen pf-layer">
        <motion.div
          ref={ref}
          role="dialog"
          aria-modal="true"
          aria-label={prof ? `@${prof.handle}` : t.screen}
          tabIndex={-1}
          data-testid="public-profile"
          data-status={pf.status}
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0, transition: { duration: 0.2, ease: [0.2, 0, 0, 1] } }}
        >
          <div className="pf-glow" aria-hidden="true" />
          <div className="pf-col">
            <div className="pf-top" style={{ justifyContent: 'space-between' }}>
              <button type="button" className="pf-icon ui-press" data-testid="pf-back" aria-label={p.back} onClick={onClose}>
                <svg {...stroke}>
                  <path d="M15 18l-6-6 6-6" />
                </svg>
              </button>
              {prof && !isSelf && (
                <button type="button" className="pf-icon ui-press" data-testid="pf-moderation" aria-label={p.moderation} onClick={() => setModerationOpen(true)}>
                  <svg {...stroke}>
                    <circle cx="5" cy="12" r="1" />
                    <circle cx="12" cy="12" r="1" />
                    <circle cx="19" cy="12" r="1" />
                  </svg>
                </button>
              )}
            </div>

            {pf.status === 'loading' && (
              <div className="pf-pad pf-id" aria-busy="true">
                <Skeleton width={88} height={88} radius={44} />
                <div style={{ height: 14 }} />
                <Skeleton width={140} height={18} />
                <div style={{ height: 10 }} />
                <Skeleton width={220} height={10} />
              </div>
            )}

            {(pf.status === 'notFound' || pf.status === 'error') && (
              <div className="pf-pad pf-id" data-testid="pf-unavailable" style={{ paddingTop: 40 }}>
                <h1 className="pf-handle">{pf.status === 'notFound' ? p.notFoundTitle : p.errorTitle}</h1>
                <p className="pf-empty" style={{ marginTop: 8 }}>{pf.status === 'notFound' ? p.notFound : p.error}</p>
                {pf.status === 'error' && (
                  <Button variant="outline" data-testid="pf-retry" onClick={pf.retry} style={{ marginTop: 20 }}>{p.retry}</Button>
                )}
              </div>
            )}

            {pf.status === 'ready' && prof && (
              <>
                <div className="pf-pad pf-id">
                  <Avatar name={prof.handle || '?'} src={prof.avatarUrl} size={88} className="pf-avatar" decorative />
                  <h1 className="pf-handle" data-testid="pf-handle">@{prof.handle}</h1>
                  {(prof.displayName || prof.joined) && (
                    <div className="pf-about" data-testid="pf-about">
                      {prof.displayName && <div className="pf-name" data-testid="pf-name">{prof.displayName}</div>}
                      {prof.joined && <div className="pf-dream" data-testid="pf-joined">{p.joined(prof.joined)}</div>}
                    </div>
                  )}
                  <div className="pf-level">
                    <span className="pf-level-n" data-testid="pf-level" aria-label={t.level(prof.level)}>L{prof.level}</span>
                    <ProgressBar className="pf-bar" value={prof.progress} aria-label={t.level(prof.level)} valueText={prof.xpText} />
                    <span className="pf-xp" data-testid="pf-xp">{prof.xpText}</span>
                  </div>
                </div>

                <div className="pf-pad">
                  <dl className="pf-stats" data-testid="pf-stats" style={{ marginBottom: 0 }}>
                    <div className="pf-stat" data-stat="spots">
                      <dd className="pf-stat-v" style={{ margin: 0 }}>{prof.totalSpots.toLocaleString('en-US')}</dd>
                      <dt className="pf-cap" style={{ fontSize: 9 }}>{t.spots}</dt>
                    </div>
                    <div className="pf-stat" data-stat="garage">
                      <dd className="pf-stat-v" style={{ margin: 0 }}>{pf.cardCount === null ? t.unavailable : pf.cardCount.toLocaleString('en-US')}</dd>
                      <dt className="pf-cap" style={{ fontSize: 9 }}>{t.garage}</dt>
                    </div>
                    {pf.followers !== null && (
                      <div className="pf-stat" data-stat="followers">
                        <dd className="pf-stat-v" style={{ margin: 0 }}>{pf.followers.toLocaleString('en-US')}</dd>
                        <dt className="pf-cap" style={{ fontSize: 9 }}>{t.followers}</dt>
                      </div>
                    )}
                  </dl>

                  {pf.canAct ? (
                    <>
                      <div className="pf-actions">
                        <Button variant={pf.following ? 'outline' : 'primary'} data-testid="pf-follow" aria-pressed={pf.following} disabled={pf.busy} onClick={() => void pf.toggleFollow()}>
                          {pf.following ? p.following : p.follow}
                        </Button>
                        <Button
                          variant="outline"
                          data-testid="pf-message"
                          onClick={() => {
                            onClose();
                            onOpenConversation({ id: prof.id, username: prof.handle, displayName: prof.displayName ?? prof.handle, avatarUrl: prof.avatarUrl ?? '', level: prof.level });
                          }}
                        >
                          {p.message}
                        </Button>
                      </div>
                      <button type="button" className="pf-chip pf-friend ui-press" data-testid="pf-friend" data-friend={pf.friend} disabled={pf.busy} onClick={() => void pf.friendAction()}>
                        {FRIEND_LABEL[pf.friend]}
                      </button>
                    </>
                  ) : (
                    !isSelf && <p className="pf-empty" data-testid="pf-signin" style={{ marginTop: 16 }}>{p.signInToFollow}</p>
                  )}

                  <section className="pf-sec" aria-labelledby="pf-rarest-h">
                    <div className="pf-lbl">
                      <h2 id="pf-rarest-h" className="pf-cap" style={{ margin: 0, fontWeight: 400 }}>{t.rarest}</h2>
                    </div>
                    {pf.rarest.length === 0 ? (
                      <p className="pf-empty">{pf.cardCount === null ? t.unavailable : p.noCards}</p>
                    ) : (
                      <div className="pf-rarest" style={pf.rarest.length < 3 ? { justifyContent: 'flex-start' } : undefined}>
                        {pf.rarest.map(card => (
                          <MiniCardPlaceholder key={card.id} card={card} onOpen={onOpenCard} />
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="pf-sec" aria-labelledby="pf-posts-h">
                    <h2 id="pf-posts-h" className="pf-cap" data-testid="pf-posts-h" style={{ margin: '0 0 10px', fontWeight: 400 }}>
                      {pf.posts ? t.posts(pf.posts.length) : t.posts(0).replace(/ · 0$/, '')}
                    </h2>
                    {pf.posts === null ? (
                      <p className="pf-empty">{t.unavailable}</p>
                    ) : pf.posts.length === 0 ? (
                      <p className="pf-empty">{t.noPosts}</p>
                    ) : (
                      <div className="pf-grid">
                        {pf.posts.map(post => (
                          <PostTile key={post.id} post={post} onOpen={setOpenPost} />
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              </>
            )}
            <div className="pf-end" />
          </div>
        </motion.div>
      </UiRoot>
      {/* Old overlays render outside the new UI root, so the new tokens and base styles do not restyle them. */}
      {(moderationOpen || openPost) && (
        <Suspense fallback={null}>
          {moderationOpen && prof && (
            <ModerationModal
              isOpen
              targetType="user"
              targetId={prof.id}
              targetUserId={prof.id}
              targetUsername={prof.handle}
              onClose={() => setModerationOpen(false)}
              onActionComplete={() => {
                setModerationOpen(false);
                onClose();
              }}
            />
          )}
          {openPost && <CommentsModal post={openPost} onClose={() => setOpenPost(null)} />}
        </Suspense>
      )}
    </>,
    document.body,
  );
}
