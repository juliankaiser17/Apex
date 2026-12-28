/**
 * The badge showcase (opened from All stats): progress, search, filters by state, medal and kind, then every badge.
 * D69: the street look (features/profile/profilePages.css); an unlocked badge is a medal in its metal.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { X, Award, Search, CheckCircle, Sparkles, Flame, Zap, Shield, Car, Globe, Moon, Clock, Gauge, Compass, Sliders, Trophy, type LucideIcon } from 'lucide-react';
import { Segmented, UiRoot } from '../../ui';
import { pushLayer } from '../../ui/overlayStack';
import { useApexStore } from '../../store/useApexStore';
import { hapticTap } from '../../utils/haptics';
import '../../features/profile/profilePages.css';

interface BadgesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const ICONS: Record<string, LucideIcon> = { Flame, Zap, Crown: Trophy, Shield, Car, Globe, Moon, Clock, Gauge, Compass, Sliders, Sparkles };
const MEDALS = [
  ['bronze', 'Bronze'],
  ['silver', 'Silver'],
  ['gold', 'Gold'],
  ['platinum', 'Platinum'],
  ['diamond', 'Diamond'],
] as const;
const KINDS = [
  ['all', 'All Badges'],
  ['rarity', 'Rarity'],
  ['manufacturer', 'Marques'],
  ['streaks', 'Streaks'],
  ['time_session', 'Speed & Time'],
  ['performance', 'Performance'],
  ['body_diversity', 'Body Styles'],
  ['exploration', 'Exploration'],
  ['collection', 'Collection'],
  ['forensics', 'Forensics'],
] as const;

export const BadgesModal: React.FC<BadgesModalProps> = ({ isOpen, onClose }) => {
  const badges = useApexStore(s => s.badges);

  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [selectedTier, setSelectedTier] = useState<string>('all');
  const [filterState, setFilterState] = useState<'all' | 'unlocked' | 'locked'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const stats = useMemo(() => {
    const total = badges.length;
    const unlocked = badges.filter(b => b.isUnlocked).length;
    const locked = total - unlocked;
    const percent = total > 0 ? Math.round((unlocked / total) * 100) : 0;
    const xpBonusTotal = badges.filter(b => b.isUnlocked).reduce((sum, b) => sum + (b.xpBonus || 0), 0);
    return { total, unlocked, locked, percent, xpBonusTotal };
  }, [badges]);

  const tierCounts = useMemo(() => {
    const counts: Record<string, { total: number; unlocked: number }> = {
      bronze: { total: 0, unlocked: 0 },
      silver: { total: 0, unlocked: 0 },
      gold: { total: 0, unlocked: 0 },
      platinum: { total: 0, unlocked: 0 },
      diamond: { total: 0, unlocked: 0 }
    };
    badges.forEach(b => {
      const r = (b.rarity || 'bronze').toLowerCase();
      if (counts[r]) {
        counts[r].total += 1;
        if (b.isUnlocked) counts[r].unlocked += 1;
      }
    });
    return counts;
  }, [badges]);

  const filteredBadges = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return badges.filter((b) => {
      // 1. Status Filter
      if (filterState === 'unlocked' && !b.isUnlocked) return false;
      if (filterState === 'locked' && b.isUnlocked) return false;

      // 2. Medal Tier Filter (Bronze, Silver, Gold, Platinum, Diamond)
      if (selectedTier !== 'all' && (b.rarity || 'bronze').toLowerCase() !== selectedTier) {
        return false;
      }

      // 3. Category Filter
      if (activeCategory !== 'all' && b.category !== activeCategory) {
        return false;
      }

      // 3. Search Query
      if (q) {
        const nameMatch = b.name.toLowerCase().includes(q);
        const descMatch = b.description.toLowerCase().includes(q);
        const condMatch = b.unlockCondition?.toLowerCase().includes(q);
        if (!nameMatch && !descMatch && !condMatch) return false;
      }

      return true;
    });
  }, [badges, activeCategory, selectedTier, filterState, searchQuery]);

  // Android back and Escape close this window first, not the page under it
  useEffect(() => (isOpen ? pushLayer(() => onClose()) : undefined), [isOpen, onClose]);

  if (!isOpen) return null;

  const close = () => {
    hapticTap();
    onClose();
  };
  const pick = <V,>(set: (v: V) => void, v: V) => () => {
    hapticTap();
    set(v);
  };

  return (
    <UiRoot className="street pw">
      <div className="pw-in" role="dialog" aria-modal="true" aria-labelledby="bd-title" data-testid="badges-window">
        <header className="pw-top">
          <div>
            <h2 id="bd-title">Apex Hall of Trophies</h2>
            <p>
              {stats.percent}% Completed · +{stats.xpBonusTotal.toLocaleString()} Bonus XP
            </p>
          </div>
          <span className="bd-count">
            {stats.unlocked} / {stats.total} Unlocked
          </span>
          <button type="button" className="pw-x ui-press" aria-label="Close" onClick={close}>
            <X aria-hidden="true" />
          </button>
        </header>

        <div className="bd-progress">
          <p>
            <span>Mastery Progress</span>
            <span>
              {stats.percent}% ({stats.unlocked}/{stats.total})
            </span>
          </p>
          <div className="pw-bar">
            <i style={{ width: `${stats.percent}%` }} />
          </div>
        </div>

        <div className="bd-find">
          <label className="pw-field">
            <Search aria-hidden="true" />
            <input className="pw-input" type="text" aria-label="Search badges" placeholder="Search badges by name" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} />
          </label>
          <Segmented
            layout="fill"
            aria-label="Which badges"
            options={[
              { value: 'all', label: 'All' },
              { value: 'unlocked', label: `Unlocked (${stats.unlocked})` },
              { value: 'locked', label: `Locked (${stats.locked})` },
            ]}
            value={filterState}
            onChange={v => {
              hapticTap();
              setFilterState(v);
            }}
          />
          <div className="pw-chips" role="group" aria-label="Medal">
            <button type="button" className="pw-chip ui-press" aria-pressed={selectedTier === 'all'} onClick={pick(setSelectedTier, 'all')}>
              All Medals ({stats.unlocked}/{stats.total})
            </button>
            {MEDALS.map(([id, label]) => (
              <button key={id} type="button" className="pw-chip ui-press" aria-pressed={selectedTier === id} onClick={pick(setSelectedTier, id as string)}>
                {label} ({tierCounts[id].unlocked}/{tierCounts[id].total})
              </button>
            ))}
          </div>
          <div className="pw-chips" role="group" aria-label="Kind">
            {KINDS.map(([id, label]) => (
              <button key={id} type="button" className="pw-chip ui-press" aria-pressed={activeCategory === id} onClick={pick(setActiveCategory, id as string)}>
                {label}
              </button>
            ))}
          </div>
        </div>

        <ul className="bd-list">
          {filteredBadges.map(badge => {
            const Icon = ICONS[badge.icon] ?? Award;
            const progress = !badge.isUnlocked && badge.progress && badge.progress.max > 1 ? badge.progress : null;
            const percent = progress ? Math.min(100, Math.round((progress.current / progress.max) * 100)) : 0;
            return (
              <li key={badge.id} className={badge.isUnlocked ? 'bd-row is-got' : 'bd-row'} data-medal={badge.rarity} data-testid="badge-row">
                <span className="bd-medal" aria-hidden="true">
                  <Icon />
                </span>
                <div className="bd-text">
                  <h3>
                    {badge.name}
                    <small>{badge.rarity}</small>
                  </h3>
                  <p>{badge.description}</p>
                  <p className="bd-meta">
                    +{badge.xpBonus} XP{badge.unlockCondition ? ` · ${badge.unlockCondition}` : ''}
                  </p>
                  {progress && (
                    <>
                      <p className="bd-meta">
                        {progress.current} / {progress.max} {progress.unit || ''} ({percent}%)
                      </p>
                      <div className="pw-bar">
                        <i style={{ width: `${percent}%` }} />
                      </div>
                    </>
                  )}
                  {badge.isUnlocked && (
                    <p className="bd-done">
                      <CheckCircle aria-hidden="true" /> Unlocked
                      {badge.earnedAt && <span>{new Date(badge.earnedAt).toLocaleDateString()}</span>}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
          {filteredBadges.length === 0 && <li className="bd-none">No badges match the selected filters.</li>}
        </ul>

        <footer className="pw-foot">
          <span>
            Showing {filteredBadges.length} of {badges.length} achievements
          </span>
          <button type="button" className="pw-btn ui-press" onClick={close}>
            Close
          </button>
        </footer>
      </div>
    </UiRoot>
  );
};
