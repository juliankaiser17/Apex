/**
 * Profile looks (DECISIONS D62): choose the cover car, the animated banner and the avatar decoration. A layer opened from
 * Edit profile and from the icon on your own cover (only with the Looks flag on).
 * - The preview at the top is your profile as others will see it; tapping a tile previews it there (try-on), the button
 *   below puts it on. Tiles are drawn still: only the preview animates.
 * - Free looks unlock from goals the server checks (claim_looks, on open); the tile shows how far you are.
 * - Pro looks come with Apex Pro. With monetisation off they are not listed (a Pro look you already wear keeps showing on
 *   your profile while your Pro lasts).
 */
import { useEffect, useMemo, useState } from 'react';
import { Avatar, Button, ProgressBar, Segmented, Skeleton, toast } from '../../ui';
import { isMonetizationEnabled } from '../../ui/flags';
import { tierLook } from '../home/tierLook';
import { useApexStore } from '../../store/useApexStore';
import { isValidUuid } from '../../lib/supabase';
import type { CarCard } from '../../types/apex';
import { useProStatus } from '../pro/proStatus';
import { openProPaywall } from '../pro/paywall';
import { useRank } from '../rank/rankClient';
import { fetchFriendIds } from '../friends/friendsData';
import { ProfileCover, coverCard } from '../profile/RareTiles';
import { tierOf } from '../profile/profileData';
import { LOOKS, goalProgress, lookById, type Look, type LookFacts, type LookKind } from './catalog';
import { AvatarFx, LookBanner } from './LookArt';
import { claimMyLooks, equipLook, setCover, useMyLooks, type MyLooks } from './looksClient';
import '../profile/profile.css';
import './looks-screen.css';

type Tab = 'cover' | 'banner' | 'fx';
const TABS = [
  { value: 'cover', label: 'Cover' },
  { value: 'banner', label: 'Banner' },
  { value: 'fx', label: 'Avatar' },
] as const;

export const looksCopy = {
  signIn: 'Sign in to choose your profile looks.',
  unavailable: 'Profile looks are not available right now.',
  retry: 'Try again',
  none: 'None',
  rarest: 'Rarest find',
  rarestDesc: 'Changes when you find a rarer car',
  noPhotos: 'Cards with your own photo can be your cover. Spot a car to add one.',
  putOn: 'Put on',
  takeOff: 'Take off',
  useCover: 'Use as cover',
  inUse: 'In use',
  getPro: 'Get Apex Pro',
  proLine: 'With Apex Pro',
  proOff: 'Apex Pro is not available yet',
  saved: 'Saved',
  failed: 'Could not save. Try again.',
  locked: 'Not unlocked yet',
  needsPro: 'Comes with Apex Pro',
  free: 'Free',
  pro: 'Apex Pro',
  fresh: 'New',
  on: 'On',
} as const;

const KINDS: Record<Exclude<Tab, 'cover'>, LookKind> = { banner: 'banner', fx: 'fx' };

function useFacts(uid: string | null, garage: CarCard[], isPro: boolean): LookFacts {
  const rank = useRank(s => s.mine?.rank ?? null);
  const [friends, setFriends] = useState<number | null>(null);
  useEffect(() => {
    if (!uid) return;
    let alive = true;
    fetchFriendIds(uid).then(ids => alive && setFriends(ids.length), () => alive && setFriends(null));
    return () => {
      alive = false;
    };
  }, [uid]);
  return useMemo(() => {
    const order = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];
    let best = -1;
    const cities = new Set<string>();
    for (const c of garage) {
      best = Math.max(best, order.indexOf(tierOf(c)));
      const city = (c.city || '').trim().toLowerCase();
      if (city) cities.add(`${city}|${(c.country || '').trim().toLowerCase()}`);
    }
    return { spots: garage.length, best: best >= 0 ? order[best] : null, rank, friends, cities: cities.size, pro: isPro };
  }, [garage, rank, friends, isPro]);
}

export default function LooksScreen() {
  const user = useApexStore(s => s.user);
  const garage = useApexStore(s => s.garage);
  const uid = isValidUuid(user?.id) ? user.id : null;
  const isPro = useProStatus(s => s.isPro);
  const mine = useMyLooks(uid);
  const facts = useFacts(uid, garage, isPro);
  const [tab, setTab] = useState<Tab>('banner');
  const [state, setState] = useState<'loading' | 'ready' | 'error'>(mine ? 'ready' : 'loading');
  // try-on: what the preview shows per slot (undefined = what you wear)
  const [tryBanner, setTryBanner] = useState<string | null | undefined>(undefined);
  const [tryFx, setTryFx] = useState<string | null | undefined>(undefined);
  const [tryCover, setTryCover] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  const claim = async () => {
    if (!uid) return;
    setState('loading');
    const r = await claimMyLooks(uid);
    setState(r ? 'ready' : 'error');
  };
  useEffect(() => {
    void claim();
    // claim again on every open: new unlocks since last time
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  if (!uid) return <p className="lkp-msg" data-testid="looks-signin">{looksCopy.signIn}</p>;
  if (state === 'error' && !mine) {
    return (
      <div className="lkp-msg" data-testid="looks-unavailable">
        <p>{looksCopy.unavailable}</p>
        <Button variant="outline" onClick={() => void claim()}>{looksCopy.retry}</Button>
      </div>
    );
  }
  if (!mine) {
    return (
      <div className="lkp" aria-busy="true">
        <Skeleton width="100%" height={200} radius={0} />
        <div style={{ padding: 16 }}><Skeleton width="100%" height={44} radius={10} /></div>
      </div>
    );
  }
  return (
    <Picker
      uid={uid}
      user={{ name: user.username || '?', avatarUrl: user.avatarUrl }}
      garage={garage}
      mine={mine}
      facts={facts}
      tab={tab}
      setTab={setTab}
      tryOn={{ banner: tryBanner, fx: tryFx, cover: tryCover }}
      setTry={{ banner: setTryBanner, fx: setTryFx, cover: setTryCover }}
      busy={busy}
      setBusy={setBusy}
    />
  );
}

type TryOn = { banner: string | null | undefined; fx: string | null | undefined; cover: string | null | undefined };
type PickerProps = {
  uid: string;
  user: { name: string; avatarUrl?: string | null };
  garage: CarCard[];
  mine: MyLooks;
  facts: LookFacts;
  tab: Tab;
  setTab: (t: Tab) => void;
  tryOn: TryOn;
  setTry: { banner: (v: string | null | undefined) => void; fx: (v: string | null | undefined) => void; cover: (v: string | null | undefined) => void };
  busy: boolean;
  setBusy: (b: boolean) => void;
};

function Picker({ uid, user, garage, mine, facts, tab, setTab, tryOn, setTry, busy, setBusy }: PickerProps) {
  const showPro = isMonetizationEnabled();
  const owned = useMemo(() => new Set(mine.owned), [mine.owned]);
  const fresh = useMemo(() => new Set(mine.fresh), [mine.fresh]);
  const wear = mine.equipped;

  const bannerId = tryOn.banner === undefined ? wear.banner : tryOn.banner;
  const fxId = tryOn.fx === undefined ? wear.fx : tryOn.fx;
  const coverId = tryOn.cover === undefined ? wear.cover : tryOn.cover;
  const rarest = useMemo(() => coverCard(garage), [garage]);
  const chosenCard = coverId ? garage.find(c => c.id === coverId) ?? null : null;
  const photoCards = useMemo(() => garage.filter(c => !!c.imageUrl && isValidUuid(c.id)), [garage]);

  const available = (l: Look) => (l.set === 'pro' ? facts.pro : owned.has(l.id));
  const listed = (kind: LookKind) => LOOKS.filter(l => l.kind === kind && (l.set === 'free' || showPro || wear.banner === l.id || wear.fx === l.id));

  const save = async (run: () => Promise<{ ok: true } | { ok: false; reason: 'pro' | 'locked' | 'error' }>, reset: () => void) => {
    if (busy) return;
    setBusy(true);
    const r = await run();
    setBusy(false);
    if (r.ok) {
      reset();
      toast(looksCopy.saved);
    } else toast(r.reason === 'pro' ? looksCopy.needsPro : r.reason === 'locked' ? looksCopy.locked : looksCopy.failed);
  };

  // the action under the grid, for what the preview shows in this tab
  let action: React.ReactNode = null;
  if (tab === 'cover') {
    const changed = tryOn.cover !== undefined && tryOn.cover !== wear.cover;
    action = (
      <Button variant="primary" disabled={!changed || busy} data-testid="looks-action" onClick={() => void save(() => setCover(uid, coverId ?? null), () => setTry.cover(undefined))}>
        {changed ? looksCopy.useCover : looksCopy.inUse}
      </Button>
    );
  } else {
    const kind = KINDS[tab];
    const shownId = kind === 'banner' ? bannerId : fxId;
    const worn = kind === 'banner' ? wear.banner : wear.fx;
    const reset = () => (kind === 'banner' ? setTry.banner(undefined) : setTry.fx(undefined));
    const look = lookById(shownId);
    if (!look) {
      action = (
        <Button variant="outline" disabled={!worn || busy} data-testid="looks-action" onClick={() => void save(() => equipLook(uid, kind, null), reset)}>
          {worn ? looksCopy.takeOff : looksCopy.none}
        </Button>
      );
    } else if (look.id === worn) {
      action = (
        <Button variant="outline" disabled={busy} data-testid="looks-action" onClick={() => void save(() => equipLook(uid, kind, null), () => (kind === 'banner' ? setTry.banner(null) : setTry.fx(null)))}>
          {looksCopy.takeOff}
        </Button>
      );
    } else if (available(look)) {
      action = (
        <Button variant="primary" disabled={busy} data-testid="looks-action" onClick={() => void save(() => equipLook(uid, kind, look.id), reset)}>
          {looksCopy.putOn}
        </Button>
      );
    } else if (look.set === 'pro') {
      action = (
        <Button variant="primary" data-testid="looks-action" onClick={() => { if (!openProPaywall('profile')) toast(looksCopy.proOff); }}>
          {looksCopy.getPro}
        </Button>
      );
    } else {
      const g = goalProgress(look.goal, facts);
      action = (
        <div className="lkp-goal" data-testid="looks-goal">
          <span>{g.text}</span>
          {g.target > 1 && <ProgressBar value={g.value / g.target} valueText={g.text} aria-label={g.text} />}
        </div>
      );
    }
  }

  const fxLook = lookById(fxId);
  const bannerLook = lookById(bannerId);
  const avatar = <Avatar name={user.name} src={user.avatarUrl} size={56} className="pf-avatar lkp-avatar" decorative />;

  return (
    <div className="lkp" data-testid="looks-screen">
      <div className="lkp-head">
      <div className="lkp-preview" data-testid="looks-preview">
        <ProfileCover card={chosenCard ?? rarest} icons={null} emptyText={null} banner={bannerLook?.kind === 'banner' ? bannerLook : null} chosen={!!chosenCard} />
        <div className="pf-pad">
          <div className="pf-who">
            {fxLook?.kind === 'fx' ? <AvatarFx look={fxLook} size={56}>{avatar}</AvatarFx> : avatar}
            <span className="lkp-handle">@{user.name}</span>
          </div>
        </div>
      </div>

      <div className="lkp-tabs">
        <Segmented options={TABS} value={tab} onChange={v => setTab(v)} aria-label="Looks" layout="fill" kind="tabs" />
      </div>
      </div>

      {tab === 'cover' ? (
        <div className="lkp-grid lkp-grid-cover" role="list" data-testid="looks-grid-cover">
          <Tile
            selected={!coverId}
            onClick={() => setTry.cover(null)}
            title={looksCopy.rarest}
            line={looksCopy.rarestDesc}
            on={!wear.cover}
            testId="looks-cover-rarest"
          >
            {rarest?.imageUrl ? <img src={rarest.imageUrl} alt="" loading="lazy" /> : <span className="lkp-blank" />}
          </Tile>
          {photoCards.map(c => (
            <Tile key={c.id} selected={coverId === c.id} onClick={() => setTry.cover(c.id)} title={c.model || c.make || ''} on={wear.cover === c.id} testId="looks-cover-card" dot={tierLook(tierOf(c)).color}>
              <img src={c.imageUrl} alt="" loading="lazy" />
            </Tile>
          ))}
          {photoCards.length === 0 && <p className="lkp-note">{looksCopy.noPhotos}</p>}
        </div>
      ) : (
        <LookGrid
          kind={KINDS[tab]}
          looks={listed(KINDS[tab])}
          shown={KINDS[tab] === 'banner' ? bannerId : fxId}
          worn={KINDS[tab] === 'banner' ? wear.banner : wear.fx}
          available={available}
          fresh={fresh}
          facts={facts}
          user={user}
          onPick={id => (KINDS[tab] === 'banner' ? setTry.banner(id) : setTry.fx(id))}
        />
      )}

      <div className="lkp-bar">{action}</div>
    </div>
  );
}

function LookGrid({ kind, looks, shown, worn, available, fresh, facts, user, onPick }: {
  kind: LookKind;
  looks: Look[];
  shown: string | null;
  worn: string | null;
  available: (l: Look) => boolean;
  fresh: Set<string>;
  facts: LookFacts;
  user: { name: string; avatarUrl?: string | null };
  onPick: (id: string | null) => void;
}) {
  const groups: Array<[string, Look[]]> = [
    [looksCopy.free, looks.filter(l => l.set === 'free')],
    [looksCopy.pro, looks.filter(l => l.set === 'pro')],
  ];
  return (
    <div data-testid={`looks-grid-${kind}`}>
      <div className={`lkp-grid lkp-grid-${kind}`} role="list">
        <Tile selected={!shown} onClick={() => onPick(null)} title={looksCopy.none} on={!worn} testId={`looks-${kind}-none`}>
          <span className="lkp-blank" />
        </Tile>
      </div>
      {groups.filter(([, ls]) => ls.length).map(([name, ls]) => (
        <section key={name} aria-label={name}>
          <h2 className="lkp-group">{name}</h2>
          <div className={`lkp-grid lkp-grid-${kind}`} role="list">
            {ls.map(l => {
              const ok = available(l);
              const line = ok ? `${l.tier}` : l.set === 'pro' ? looksCopy.proLine : goalProgress(l.goal, facts).text;
              return (
                <Tile
                  key={l.id}
                  selected={shown === l.id}
                  onClick={() => onPick(l.id)}
                  title={l.name}
                  line={line}
                  on={worn === l.id}
                  locked={!ok}
                  tag={fresh.has(l.id) ? looksCopy.fresh : l.set === 'pro' ? 'PRO' : undefined}
                  testId={`looks-tile-${l.id}`}
                >
                  {kind === 'banner' ? (
                    <LookBanner look={l} still />
                  ) : (
                    <AvatarFx look={l} size={52} still>
                      <Avatar name={user.name} src={user.avatarUrl} size={52} decorative />
                    </AvatarFx>
                  )}
                </Tile>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function Tile({ selected, onClick, title, line, on, locked, tag, dot, testId, children }: {
  selected: boolean;
  onClick: () => void;
  title: string;
  line?: string;
  on?: boolean;
  locked?: boolean;
  tag?: string;
  dot?: string;
  testId: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="listitem"
      className={`lkp-tile ui-press${selected ? ' sel' : ''}${locked ? ' locked' : ''}`}
      aria-pressed={selected}
      aria-label={[title, line, on ? looksCopy.on : '', locked ? looksCopy.locked : ''].filter(Boolean).join(', ')}
      data-testid={testId}
      data-on={on || undefined}
      onClick={onClick}
    >
      <span className="lkp-art">
        {children}
        {locked && (
          <span className="lkp-lock" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 018 0v4" /></svg>
          </span>
        )}
        {tag && <span className={`lkp-tag${tag === 'PRO' ? ' pro' : ''}`}>{tag}</span>}
        {on && <span className="lkp-on">{looksCopy.on}</span>}
      </span>
      <span className="lkp-name">
        {dot && <i className="pf-dot" style={{ background: dot }} aria-hidden="true" />}
        {title}
      </span>
      {line && <span className="lkp-line">{line}</span>}
    </button>
  );
}
