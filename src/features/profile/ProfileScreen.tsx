/**
 * Your own Profile (Update 1, DECISIONS D52 / D53; review page redesign/refresh/index.html). Top to bottom:
 * - Direction B's cover: your rarest card's photo across the top (your own scans only), "Rarest find · <model>"; with
 *   no cards, a grey cover "Your first spot goes here" and a Scan button. Share / Settings on the cover.
 * - avatar overlapping the cover, no glow (D52); @handle, driver title, what you wrote (D10), level and XP line;
 * - Direction A's rank plate (badge, rank, season, rank points, ladder bar with the "you are here" tick); it opens the
 *   rank ladder and replaces the old XP "Rank" button;
 * - stats without boxes (Spots · Cards · Streak, Followers when known) → All stats; Edit profile → its screen;
 * - "n Friends" by the handle → Friends · Requests; the plate → rank ladder → Leaderboard (D54);
 * - rarest finds as photo tiles; posts (a post opens its detail screen). Badges moved to All stats (D54).
 * D68: the street look (ui/street.css, profileStreet.css); the rank bar is a road and your car drives on it. Uses store state plus the rank client (rankClient.ts).
 */
import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { useApexStore } from '../../store/useApexStore';
import { isValidUuid } from '../../lib/supabase';
import { Button, Skeleton, UiRoot } from '../../ui';
import { featureFlags, isLooksEnabled } from '../../ui/flags';
import { PostTile } from './PostTile';
import { buildProfileView, fetchFollowerCount, profileCopy as t } from './profileData';
import { fetchFriendIds } from '../friends/friendsData';
import { openAllStats, openEditProfile, openFriends, openLadder, openLooks, openPost } from '../social/socialLayers';
import { openSettings } from '../settings/settingsNav';
import { ProfileCover, RareTiles, coverCard } from './RareTiles';
import { useProfileLooks } from './profileLooks';
import { LookAvatar } from '../looks/LookAvatar';
import { RankPlate } from '../rank/RankPlate';
import { useRankGain } from '../rank/RankRoad';
import { useStreetGround } from '../../ui/useStreetGround';
import { notifyRank, useMyRankView, useRank } from '../rank/rankClient';
import { rankText, seasonLine } from '../rank/rankMath';
import { shareNative } from '../share/shareData';
import { GET_APP_URL } from '../share/links';
import { loadProfilePrivacy, useProfilePrivacy } from '../privacy/profilePrivacy';
import './profile.css';
import '../rank/rank.css';
import '../rank/rankRoad.css';
import './profileStreet.css';

export const friendsLine = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'Friend' : 'Friends'}`;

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
  const rarestCover = useMemo(() => coverCard(garage), [garage]);
  const looks = useProfileLooks(user.id, garage, rarestCover, true);
  const cover = looks.cover;
  const rank = useMyRankView();
  const gainedFrom = useRankGain(user.id);
  useStreetGround();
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

  // D54: your accepted friends, next to the handle (opens Friends · Requests)
  const [friendCount, setFriendCount] = useState<number | null>(null);
  useEffect(() => {
    if (!signedIn) {
      setFriendCount(null);
      return;
    }
    let alive = true;
    fetchFriendIds(user.id).then(ids => alive && setFriendCount(ids.length), () => alive && setFriendCount(null));
    return () => {
      alive = false;
    };
  }, [signedIn, user.id]);

  const share = async () => {
    const res = await shareNative({ title: 'Apex', text: rankText.shareText(view.handle, rank, GET_APP_URL), url: GET_APP_URL });
    if (res === 'copied') notifyRank('Link copied');
    else if (res === 'failed') notifyRank('Could not share');
  };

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
      {isLooksEnabled() && isValidUuid(user.id) && (
        <button type="button" className="pf-icon pf-icon-solid ui-press" data-testid="pf-looks" aria-label="Profile looks" onClick={openLooks}>
          <svg {...stroke}>
            <path d="M12 3l1.8 4.6L18 9.4l-4.2 1.8L12 16l-1.8-4.8L6 9.4l4.2-1.8z" />
            <path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" />
          </svg>
        </button>
      )}
      <button type="button" className="pf-icon pf-icon-solid ui-press" data-testid="pf-gear" aria-label={t.settings} onClick={() => setSettingsModalOpen(true)}>
        <svg {...stroke} strokeLinecap="butt" strokeLinejoin="miter">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 00.3 1.9l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.9-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.9.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.9 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.9l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.9.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.9-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.9V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" />
        </svg>
      </button>
    </>
  );

  return (
    <>
    <UiRoot className="pf-screen street">
      <motion.div data-testid="new-profile" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.15 } }}>
        <div className="pf-col">
          <ProfileCover card={cover} icons={icons} onScan={() => setScannerOpen(true)} banner={looks.banner} chosen={looks.chosen} />

          <div className="pf-pad">
            <div className="pf-who">
              <LookAvatar userId={user.id} still={false} name={view.handle || view.initial} src={view.avatarUrl} size={72} className="pf-avatar" decorative />
              {visibility !== 'public' && (
                <button
                  type="button"
                  className="pf-vis ui-press"
                  data-testid="pf-visibility"
                  aria-label={`Profile visible to ${visibility === 'friends' ? 'friends' : 'only you'}. Change in Settings`}
                  onClick={() => openSettings('privacy')}
                >
                  {visibility === 'friends' ? 'Friends' : 'Private'}
                </button>
              )}
            </div>
            <div className="pf-handle-row">
              <h1 className="pf-handle" data-testid="pf-handle">@{view.handle}</h1>
              {friendCount !== null && (
                <button type="button" className="pf-friends ui-press" data-testid="pf-friends" onClick={openFriends}>
                  {friendsLine(friendCount)}
                </button>
              )}
            </div>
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

            <RankPlate view={rank} seasonLine={seasonLine(season)} from={gainedFrom} onOpen={openLadder} testId="pf-plate" />

            <button type="button" className="pf-stats-btn ui-press" data-testid="pf-stats-open" aria-label="All stats" onClick={openAllStats}>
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
            </button>
            <div className="pf-actions">
              <Button variant="outline" data-testid="pf-edit" onClick={openEditProfile}>{t.editProfile}</Button>
            </div>

            <section className="pf-sec" aria-labelledby="pf-rarest-h">
              <div className="pf-lbl">
                <h2 id="pf-rarest-h" className="pf-h2">{t.rarest}</h2>
                <button type="button" className="pf-link ui-press" data-testid="pf-garage" onClick={() => setActiveTab('garage')}>{t.toGarage}</button>
              </div>
              {view.rarest.length === 0 ? <p className="pf-empty">{t.noCards}</p> : <RareTiles cards={view.rarest} onOpen={setSelectedCardForDetail} />}
            </section>

            <section className="pf-sec" aria-labelledby="pf-posts-h">
              <h2 id="pf-posts-h" className="pf-h2" data-testid="pf-posts-h" style={{ marginBottom: 10 }}>{t.posts(view.posts.length)}</h2>
              {view.posts.length === 0 ? (
                <p className="pf-empty">{t.noPosts}</p>
              ) : (
                <div className="pf-grid">
                  {view.posts.map(p => (
                    <PostTile key={p.id} post={p} onOpen={post => openPost(post.id)} />
                  ))}
                </div>
              )}
            </section>
          </div>
          <div className="pf-end" />
        </div>
      </motion.div>
    </UiRoot>
    </>
  );
}
