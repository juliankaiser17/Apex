/**
 * Your own Profile (Update 1, DECISIONS D52 / D53; review page redesign/refresh/index.html). Top to bottom:
 * - Direction B's cover: your rarest card's photo across the top (your own scans only), "Rarest find · <model>"; with
 *   no cards, a grey cover "Your first spot goes here" and a Scan button. Share / Settings on the cover.
 * - avatar overlapping the cover, no glow (D52); @handle, driver title, what you wrote (D10), level and XP line;
 * - Direction A's rank plate (badge, rank, season, rank points, ladder bar with the "you are here" tick); it opens the
 *   rank ladder and replaces the old XP "Rank" button;
 * - stats without boxes (Spots · Cards · Streak, Followers when known); Edit profile;
 * - rarest finds as photo tiles; badges; posts.
 * D49: black and white, Manrope, the yellow only for the tick. Uses store state plus the rank client (rankClient.ts).
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Award, Crown, Flag, Flame, Globe, Target, Zap, type LucideIcon } from 'lucide-react';
import { useApexStore } from '../../store/useApexStore';
import type { FeedPost } from '../../types/apex';
import { Avatar, Button, Skeleton, UiRoot } from '../../ui';
import { featureFlags } from '../../ui/flags';
import { PostTile } from './PostTile';
import { BADGE_PREVIEW, buildProfileView, fetchFollowerCount, profileCopy as t } from './profileData';
import { ProfileAvatarButton } from '../nav/NavShortcuts';
import { ProfileCover, RareTiles, coverCard } from './RareTiles';
import { RankPlate } from '../rank/RankPlate';
import { notifyRank, useMyRankView, useRank } from '../rank/rankClient';
import { rankText, seasonLine } from '../rank/rankMath';
import { shareNative } from '../share/shareData';
import { STORE_WEB_URL } from '../update/UpdateRequiredScreen';
import { loadProfilePrivacy, useProfilePrivacy } from '../privacy/profilePrivacy';
import './profile.css';
import '../rank/rank.css';

// Old overlays that keep their functions until they are rebuilt (badge showcase; post comments). Loaded on first use.
const BadgesModal = lazy(() => import('../../components/profile/BadgesModal').then(m => ({ default: m.BadgesModal })));
const CommentsModal = lazy(() => import('../../components/social/CommentsModal').then(m => ({ default: m.CommentsModal })));
const RankLadderScreen = lazy(() => import('../rank/RankLadderScreen'));

const BADGE_ICONS: Record<string, LucideIcon> = { Target, Zap, Flag, Crown, Flame, Globe };

const stroke = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

export default function ProfileScreen() {
  const user = useApexStore(s => s.user);
  const garage = useApexStore(s => s.garage);
  const badges = useApexStore(s => s.badges);
  const feedPosts = useApexStore(s => s.feedPosts);
  const authStatus = useApexStore(s => s.authStatus);
  const setActiveTab = useApexStore(s => s.setActiveTab);
  const setScannerOpen = useApexStore(s => s.setScannerOpen);
  const setSettingsModalOpen = useApexStore(s => s.setSettingsModalOpen);
  const setSelectedCardForDetail = useApexStore(s => s.setSelectedCardForDetail);

  const view = useMemo(() => buildProfileView({ user, garage, badges, feedPosts }), [user, garage, badges, feedPosts]);
  const cover = useMemo(() => coverCard(garage), [garage]);
  const rank = useMyRankView();
  const season = useRank(s => s.season);
  const visibility = useProfilePrivacy(s => s.visibility);
  useEffect(() => {
    void loadProfilePrivacy();
  }, [user.id]);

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
  const [ladderOpen, setLadderOpen] = useState(false);
  const closeLadder = useCallback(() => setLadderOpen(false), []);
  const [openPost, setOpenPost] = useState<FeedPost | null>(null);
  useEffect(() => {
    window.scrollTo(0, 0); // a tab change keeps the previous screen's scroll position otherwise
  }, []);

  const share = async () => {
    const res = await shareNative({ title: 'Apex', text: rankText.shareText(view.handle, rank, STORE_WEB_URL), url: STORE_WEB_URL });
    if (res === 'copied') notifyRank('Link copied');
    else if (res === 'failed') notifyRank('Could not share');
  };

  const badgeChips = view.unlockedBadges.slice(0, BADGE_PREVIEW);
  const moreBadges = view.unlockedBadges.length - badgeChips.length;
  const stats = view.stats.map(s => (s.key === 'garage' ? { ...s, label: t.cards } : s));

  const icons = (
    <>
      {featureFlags.profileShare && (
        <button type="button" className="pf-icon pf-icon-solid ui-press" data-testid="pf-share" aria-label={t.share} onClick={() => void share()}>
          <svg {...stroke}>
            <path d="M12 3v12M7 8l5-5 5 5" />
            <path d="M5 14v5a2 2 0 002 2h10a2 2 0 002-2v-5" />
          </svg>
        </button>
      )}
      <button type="button" className="pf-icon pf-icon-solid ui-press" data-testid="pf-gear" aria-label={t.settings} onClick={() => setSettingsModalOpen(true)}>
        <svg {...stroke} strokeLinecap="butt" strokeLinejoin="miter">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 00.3 1.9l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.9-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.9.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.9 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.9l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.9.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.9-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.9V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" />
        </svg>
      </button>
      <ProfileAvatarButton />
    </>
  );

  return (
    <>
    <UiRoot className="pf-screen">
      <motion.div data-testid="new-profile" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.15 } }}>
        <div className="pf-col">
          <ProfileCover card={cover} icons={icons} onScan={() => setScannerOpen(true)} />

          <div className="pf-pad">
            <div className="pf-who">
              <Avatar name={view.handle || view.initial} src={view.avatarUrl} size={72} className="pf-avatar" decorative />
              {visibility !== 'public' && (
                <button
                  type="button"
                  className="pf-vis ui-press"
                  data-testid="pf-visibility"
                  aria-label={`Profile visible to ${visibility === 'friends' ? 'friends' : 'only you'}. Change in Settings`}
                  onClick={() => setSettingsModalOpen(true)}
                >
                  {visibility === 'friends' ? 'Friends' : 'Private'}
                </button>
              )}
            </div>
            <h1 className="pf-handle" data-testid="pf-handle">@{view.handle}</h1>
            <div className="pf-title" data-testid="pf-title">{view.title}</div>
            {/* D10 (owner): what the user wrote themselves, small, only when set. Edited in Edit profile. */}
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
            <div className="pf-level" data-testid="pf-levelline">
              <span data-testid="pf-level" aria-label={t.level(view.level)}>L{view.level}</span>
              <span aria-hidden="true">·</span>
              <span data-testid="pf-xp">{view.xpText}</span>
            </div>

            <RankPlate view={rank} seasonLine={seasonLine(season)} onOpen={() => setLadderOpen(true)} testId="pf-plate" />

            <dl className="pf-stats" data-testid="pf-stats">
              {stats.map(s => (
                <div key={s.key} className="pf-stat" data-stat={s.key}>
                  <dd className="pf-stat-v">{s.value}</dd>
                  <dt className="pf-stat-l">{s.label}</dt>
                </div>
              ))}
              {followers !== null && (
                <div className="pf-stat" data-stat="followers">
                  <dd className="pf-stat-v">
                    {followers === 'loading' ? <Skeleton width={34} height={16} /> : followers.toLocaleString('en-US')}
                  </dd>
                  <dt className="pf-stat-l">{t.followers}</dt>
                </div>
              )}
            </dl>
            <div className="pf-actions">
              <Button variant="outline" data-testid="pf-edit" onClick={() => setSettingsModalOpen(true)}>{t.editProfile}</Button>
            </div>

            <section className="pf-sec" aria-labelledby="pf-rarest-h">
              <div className="pf-lbl">
                <h2 id="pf-rarest-h" className="pf-h2">{t.rarest}</h2>
                <button type="button" className="pf-link ui-press" data-testid="pf-garage" onClick={() => setActiveTab('garage')}>{t.toGarage}</button>
              </div>
              {view.rarest.length === 0 ? <p className="pf-empty">{t.noCards}</p> : <RareTiles cards={view.rarest} onOpen={setSelectedCardForDetail} />}
            </section>

            <section className="pf-sec" aria-labelledby="pf-badges-h">
              <h2 id="pf-badges-h" className="pf-h2" style={{ marginBottom: 10 }}>{t.badges}</h2>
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
              <h2 id="pf-posts-h" className="pf-h2" data-testid="pf-posts-h" style={{ marginBottom: 10 }}>{t.posts(view.posts.length)}</h2>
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
      {ladderOpen && (
        <Suspense fallback={null}>
          <RankLadderScreen view={rank} onClose={closeLadder} />
        </Suspense>
      )}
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
