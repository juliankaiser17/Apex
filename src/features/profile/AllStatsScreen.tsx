/**
 * All stats (navigation map, D54): opened from the stats row on your Profile, drawn inside LayerFrame.
 * Verified / All:
 * - Verified: only cards the server recorded (a scan the server checked; `serverRecorded`).
 * - All: every card in your garage, including ones kept only on this phone.
 * Shows spots, cards by rarity, makes, countries, cities, top speed, your streak, and badges (the badge showcase opens
 * from here; the badges section left the Profile). No money values (the "hide collection value" setting stays simple).
 * D69: the street look; each rarity shows the shape of its card.
 */
import { lazy, Suspense, useMemo, useState } from 'react';
import { useApexStore } from '../../store/useApexStore';
import type { CarCard, RarityTier } from '../../types/apex';
import { Segmented } from '../../ui';
import { tierVars } from '../home/tierLook';
import { computeAuthoritativeStats } from '../../utils/userStats';
import { getAuthoritativeStreak } from '../../utils/streak';
import './profile.css';
import './profilePages.css';

const BadgesModal = lazy(() => import('../../components/profile/BadgesModal').then(m => ({ default: m.BadgesModal })));

const TIERS: RarityTier[] = ['mythic', 'legendary', 'epic', 'rare', 'uncommon', 'common'];
const TIER_LABEL: Record<RarityTier, string> = { mythic: 'Mythic', legendary: 'Legendary', epic: 'Epic', rare: 'Rare', uncommon: 'Uncommon', common: 'Common' };

export const statsCopy = {
  title: 'All stats',
  verified: 'Verified',
  all: 'All',
  scope: 'Which cards',
  verifiedNote: 'Cards the server checked when you scanned them.',
  allNote: 'Every card in your garage, including cards kept only on this phone.',
  spots: 'Spots',
  unique: 'Different cars',
  byRarity: 'Cards by rarity',
  makes: 'Makes',
  countries: 'Countries',
  cities: 'Cities',
  topSpeed: 'Fastest car',
  streak: 'Streak',
  badges: 'Badges',
  badgesValue: (a: number, b: number) => `${a} of ${b}`,
  showBadges: 'See all badges',
  days: (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`,
  none: '—',
} as const;

const known = (v: string | undefined) => !!v && v.trim() !== '' && v !== 'Unknown';

export function statsFor(cards: CarCard[]) {
  const byTier = Object.fromEntries(TIERS.map(t => [t, 0])) as Record<RarityTier, number>;
  for (const c of cards) if (c.rarity in byTier) byTier[c.rarity] += 1;
  return {
    spots: cards.length,
    unique: new Set(cards.map(c => `${c.make}|${c.model}`.toLowerCase())).size,
    byTier,
    makes: new Set(cards.filter(c => known(c.make)).map(c => c.make.toLowerCase())).size,
    countries: new Set(cards.filter(c => known(c.country)).map(c => c.country.toLowerCase())).size,
    cities: new Set(cards.filter(c => known(c.city)).map(c => c.city.toLowerCase())).size,
    topSpeed: cards.reduce((m, c) => Math.max(m, Number(c.topSpeedKmH) || 0), 0),
  };
}

function Row({ label, value, testId }: { label: string; value: string; testId?: string }) {
  return (
    <div className="st-row" data-testid={testId}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

export default function AllStatsScreen() {
  const garage = useApexStore(s => s.garage);
  const badges = useApexStore(s => s.badges);
  const user = useApexStore(s => s.user);
  const [scope, setScope] = useState<'verified' | 'all'>('verified');
  const [badgesOpen, setBadgesOpen] = useState(false);

  const cards = useMemo(() => (scope === 'verified' ? garage.filter(c => c.serverRecorded === true) : garage), [garage, scope]);
  const s = useMemo(() => statsFor(cards), [cards]);
  const badgeStats = computeAuthoritativeStats(garage, badges, user);
  const streakInfo = getAuthoritativeStreak(user.streakDays || 0, user.streakLastAt ?? null, new Date());
  const streak = streakInfo.isClaimedToday || streakInfo.diffDays === 1 ? streakInfo.currentStreak : 0;

  return (
    <div className="st-root" data-testid="all-stats" data-scope={scope}>
      <Segmented
        layout="fill"
        kind="tabs"
        idPrefix="st"
        aria-label={statsCopy.scope}
        options={[
          { value: 'verified', label: statsCopy.verified },
          { value: 'all', label: statsCopy.all },
        ]}
        value={scope}
        onChange={setScope}
      />
      <p className="st-note">{scope === 'verified' ? statsCopy.verifiedNote : statsCopy.allNote}</p>

      <dl className="st-list" id={`st-panel-${scope}`}>
        <Row label={statsCopy.spots} value={s.spots.toLocaleString()} testId="st-spots" />
        <Row label={statsCopy.unique} value={s.unique.toLocaleString()} />
        <Row label={statsCopy.makes} value={s.makes.toLocaleString()} />
        <Row label={statsCopy.countries} value={s.countries.toLocaleString()} />
        <Row label={statsCopy.cities} value={s.cities.toLocaleString()} />
        <Row label={statsCopy.topSpeed} value={s.topSpeed > 0 ? `${s.topSpeed} km/h` : statsCopy.none} />
      </dl>

      <h2 className="st-h2">{statsCopy.byRarity}</h2>
      <dl className="st-list" data-testid="st-rarity">
        {TIERS.map(t => (
          <div key={t} className="st-row">
            <dt>
              <i className="st-shape" style={tierVars(t)} aria-hidden="true" />
              {TIER_LABEL[t]}
            </dt>
            <dd className="tabular-nums">{s.byTier[t].toLocaleString()}</dd>
          </div>
        ))}
      </dl>

      <h2 className="st-h2">{statsCopy.streak}</h2>
      <dl className="st-list">
        <Row label={statsCopy.streak} value={statsCopy.days(streak)} />
      </dl>

      <h2 className="st-h2">{statsCopy.badges}</h2>
      <dl className="st-list">
        <Row label={statsCopy.badges} value={statsCopy.badgesValue(badgeStats.badgesUnlockedCount, badgeStats.totalBadgesCount)} testId="st-badges" />
      </dl>
      <button type="button" className="st-btn ui-press" data-testid="st-badges-open" onClick={() => setBadgesOpen(true)}>
        {statsCopy.showBadges}
      </button>
      {badgesOpen && (
        <Suspense fallback={null}>
          <BadgesModal isOpen onClose={() => setBadgesOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}
