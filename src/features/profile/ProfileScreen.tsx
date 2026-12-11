/**
 * New Profile screen: your own profile (fix brief F10; png/Profile.png, html/Profile.html). Top to bottom: icon row
 * (gear), 88 px avatar with accent ring and glow, @handle, driver title, level bar, stats strip, Edit profile / Rank,
 * rarest cards (sized placeholders until item 9), badges, posts grid (3 columns, 1:1).
 * It is the app's existing `profile` tab: shown instead of the old screen only when NEW_UI is on (App.tsx), and it
 * uses existing store state and actions only (OQ-1). DECISIONS D9.
 */
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Award, Crown, Flag, Flame, Globe, Target, Zap, type LucideIcon } from 'lucide-react';
import { useApexStore } from '../../store/useApexStore';
import type { FeedPost } from '../../types/apex';
import { Avatar, Button, ProgressBar, Skeleton, UiRoot } from '../../ui';
import { featureFlags } from '../../ui/flags';
import { MiniCardPlaceholder } from './MiniCardPlaceholder';
import { PostTile } from './PostTile';
import { BADGE_PREVIEW, buildProfileView, fetchFollowerCount, profileCopy as t } from './profileData';
import { fetchMyRank, isUnranked } from '../rank/rankData';
import { openSocialSubTab } from './socialNav';
import { ProfileAvatarButton } from '../nav/NavShortcuts';
import './profile.css';

// Old overlays that keep their functions until they are rebuilt (badge showcase; post comments). Loaded on first use.
const BadgesModal = lazy(() => import('../../components/profile/BadgesModal').then(m => ({ default: m.BadgesModal })));
const CommentsModal = lazy(() => import('../../components/social/CommentsModal').then(m => ({ default: m.CommentsModal })));

const BADGE_ICONS: Record<string, LucideIcon> = { Target, Zap, Flag, Crown, Flame, Globe };

const stroke = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

export default function ProfileScreen() {
  const user = useApexStore(s => s.user);
  const garage = useApexStore(s => s.garage);
  const badges = useApexStore(s => s.badges);
  const feedPosts = useApexStore(s => s.feedPosts);
  const authStatus = useApexStore(s => s.authStatus);
  const setActiveTab = useApexStore(s => s.setActiveTab);
  const setSettingsModalOpen = useApexStore(s => s.setSettingsModalOpen);
  const setSelectedCardForDetail = useApexStore(s => s.setSelectedCardForDetail);

  const view = useMemo(() => buildProfileView({ user, garage, badges, feedPosts }), [user, garage, badges, feedPosts]);

  // Rank (item 5, D10, D14): Unranked with no XP and no spots; otherwise your global position from the server, or
  // just "Rank" when it cannot be read (guest, offline). The old number came from a list of accounts on this phone.
  const unranked = isUnranked({ level: user.level, xp: user.xp, totalSpots: Math.max(user.totalSpots || 0, garage.length) });
  const [rank, setRank] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    setRank(null);
    void fetchMyRank({ scope: 'global', meId: user.id, level: user.level, xp: user.xp, unranked }).then(n => alive && setRank(n));
    return () => {
      alive = false;
    };
  }, [user.id, user.level, user.xp, unranked]);

  // Followers: only for a signed-in account, and only when the count could be read (profileData.ts).
  const signedIn = authStatus === 'AUTHENTICATED';
  const [followers, setFollowers] = useState<number | null | 'loading'>(signedIn ? 'loading' : null);
  useEffect(() => {
    if (!signedIn) {
      setFollowers(null);
      return;
    }
    let alive = true;
    setFollowers('loading');
    void fetchFollowerCount(user.id).then(n => alive && setFollowers(n));
    return () => {
      alive = false;
    };
  }, [signedIn, user.id]);

  const [badgesOpen, setBadgesOpen] = useState(false);
  const [openPost, setOpenPost] = useState<FeedPost | null>(null);
  useEffect(() => {
    window.scrollTo(0, 0); // a tab change keeps the previous screen's scroll position otherwise
  }, []);

  const badgeChips = view.unlockedBadges.slice(0, BADGE_PREVIEW);
  const moreBadges = view.unlockedBadges.length - badgeChips.length;

  return (
    <>
    <UiRoot className="pf-screen">
      <motion.div data-testid="new-profile" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.15 } }}>
        <div className="pf-glow" aria-hidden="true" />
        <div className="pf-col">
          <div className="pf-top">
            {featureFlags.profileShare && (
              <button type="button" className="pf-icon ui-press" aria-label={t.share}>
                <svg {...stroke}>
                  <path d="M22 3L11 14M22 3l-7 19-4-8-8-4 19-7z" />
                </svg>
              </button>
            )}
            <button type="button" className="pf-icon ui-press" data-testid="pf-gear" aria-label={t.settings} onClick={() => setSettingsModalOpen(true)}>
              <svg {...stroke} strokeLinecap="butt" strokeLinejoin="miter">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.7 1.7 0 00.3 1.9l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.9-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.9.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.9 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.9l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.9.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.9-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.9V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" />
              </svg>
            </button>
            <ProfileAvatarButton />
          </div>

          <div className="pf-pad pf-id">
            <Avatar name={view.handle || view.initial} src={view.avatarUrl} size={88} className="pf-avatar" decorative />
            <h1 className="pf-handle" data-testid="pf-handle">@{view.handle}</h1>
            <div className="ui-display pf-title" data-testid="pf-title">{view.title}</div>
            {/* D10 (owner): what the user wrote themselves, small, only when set; nothing is rendered otherwise,
                so a profile without them matches the mockup exactly. Edited in Edit profile. */}
            {(view.displayName || view.bio || view.dreamCar) && (
              <div className="pf-about" data-testid="pf-about">
                {view.displayName && <div className="pf-name" data-testid="pf-name">{view.displayName}</div>}
                {view.bio && <p className="pf-bio" data-testid="pf-bio">{view.bio}</p>}
                {view.dreamCar && (
                  <div className="pf-dream" data-testid="pf-dream">
                    <span className="pf-cap" style={{ fontSize: 9 }}>{t.dreamCar}</span> {view.dreamCar}
                  </div>
                )}
              </div>
            )}
            <div className="pf-level">
              <span className="pf-level-n" data-testid="pf-level" aria-label={t.level(view.level)}>L{view.level}</span>
              <ProgressBar className="pf-bar" value={view.progress} aria-label={t.level(view.level)} valueText={view.xpText} />
              <span className="pf-xp" data-testid="pf-xp">{view.xpText}</span>
            </div>
          </div>

          <div className="pf-pad">
            <dl className="pf-stats" data-testid="pf-stats" style={{ marginBottom: 0 }}>
              {view.stats.map(s => (
                <div key={s.key} className="pf-stat" data-stat={s.key}>
                  <dd className="pf-stat-v" style={{ margin: 0, color: s.accent ? 'var(--accent)' : undefined }}>{s.value}</dd>
                  <dt className="pf-cap" style={{ fontSize: 9 }}>{s.label}</dt>
                </div>
              ))}
              {followers !== null && (
                <div className="pf-stat" data-stat="followers">
                  <dd className="pf-stat-v" style={{ margin: 0 }}>
                    {followers === 'loading' ? <Skeleton width={34} height={16} /> : followers.toLocaleString('en-US')}
                  </dd>
                  <dt className="pf-cap" style={{ fontSize: 9 }}>{t.followers}</dt>
                </div>
              )}
            </dl>
            <div className="pf-actions">
              <Button variant="outline" data-testid="pf-edit" onClick={() => setSettingsModalOpen(true)}>{t.editProfile}</Button>
              <Button variant="outline" data-testid="pf-rank" onClick={() => openSocialSubTab('leaderboard')}>{unranked ? t.unranked : t.rank(rank)}</Button>
            </div>

            <section className="pf-sec" aria-labelledby="pf-rarest-h">
              <div className="pf-lbl">
                <h2 id="pf-rarest-h" className="pf-cap" style={{ margin: 0, fontWeight: 400 }}>{t.rarest}</h2>
                <button type="button" className="pf-cap pf-link ui-press" data-testid="pf-garage" onClick={() => setActiveTab('garage')}>{t.toGarage}</button>
              </div>
              {view.rarest.length === 0 ? (
                <p className="pf-empty">{t.noCards}</p>
              ) : (
                <div className="pf-rarest" style={view.rarest.length < 3 ? { justifyContent: 'flex-start' } : undefined}>
                  {view.rarest.map(card => (
                    <MiniCardPlaceholder key={card.id} card={card} onOpen={setSelectedCardForDetail} />
                  ))}
                </div>
              )}
            </section>

            <section className="pf-sec" aria-labelledby="pf-badges-h">
              <h2 id="pf-badges-h" className="pf-cap" style={{ margin: '0 0 10px', fontWeight: 400 }}>{t.badges}</h2>
              {badgeChips.length === 0 && <p className="pf-empty" style={{ marginBottom: 10 }}>{t.noBadges}</p>}
              <div className="pf-chips">
                {badgeChips.map(b => {
                  const Icon = BADGE_ICONS[b.icon] ?? Award;
                  return (
                    <button key={b.id} type="button" className="pf-chip ui-press" data-testid="pf-badge" onClick={() => setBadgesOpen(true)}>
                      <Icon size={14} strokeWidth={1.6} aria-hidden="true" style={{ flex: 'none' }} />
                      <span>{b.name}</span>
                    </button>
                  );
                })}
                {(moreBadges > 0 || badgeChips.length === 0) && (
                  <button type="button" className="pf-chip ui-press" data-testid="pf-badges-all" onClick={() => setBadgesOpen(true)}>
                    <span>{moreBadges > 0 ? t.moreBadges(moreBadges) : t.allBadges}</span>
                  </button>
                )}
              </div>
            </section>

            <section className="pf-sec" aria-labelledby="pf-posts-h">
              <h2 id="pf-posts-h" className="pf-cap" data-testid="pf-posts-h" style={{ margin: '0 0 10px', fontWeight: 400 }}>{t.posts(view.posts.length)}</h2>
              {view.posts.length === 0 ? (
                <p className="pf-empty">{t.noPosts}</p>
              ) : (
                <div className="pf-grid">
                  {view.posts.map(p => (
                    <PostTile key={p.id} post={p} onOpen={setOpenPost} />
                  ))}
                </div>
              )}
            </section>
          </div>
          <div className="pf-end" />
        </div>
      </motion.div>
    </UiRoot>
      {/* Old overlays render outside the new UI root, so the new tokens and base styles do not restyle them. */}
      {(badgesOpen || openPost) && (
        <Suspense fallback={null}>
          {badgesOpen && <BadgesModal isOpen onClose={() => setBadgesOpen(false)} />}
          {openPost && <CommentsModal post={openPost} onClose={() => setOpenPost(null)} />}
        </Suspense>
      )}
    </>
  );
}
