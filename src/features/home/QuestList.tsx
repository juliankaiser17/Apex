/**
 * Today's Quests | Missions, inside the Today strip's Quests sheet (navigation map, D54). The same rows and actions
 * as the old Home sections: a quest opens the timed-quest confirm; a login mission claims its reward; other missions
 * explain how to finish them. D49: plain rows, a thin black bar, the XP as a small tag.
 */
import { useState } from 'react';
import { useApexStore } from '../../store/useApexStore';
import type { DailyQuest, Mission } from '../../types/apex';
import { Segmented } from '../../ui';
import { sounds } from '../../utils/audio';
import { hapticTap } from '../../utils/haptics';

export const questCopy = {
  quests: 'Quests',
  missions: 'Missions',
  list: 'Quests and missions',
  of: (a: number, b: number) => `${a} of ${b}`,
  done: 'Done',
  xp: (n: number) => `+${n} XP`,
  noQuests: "Today's only quest is the Daily spotlight.",
  claimed: (xp: number) => `Reward claimed: +${xp} XP`,
  claimFail: 'Login bonus already claimed today.',
  howTo: (title: string) => `${title}: scan cars to finish this.`,
  scan: 'Scan',
} as const;

export const QUEST_ROW_LIMIT = 3;
/** Today's quests besides the Daily spotlight (dailyQuests[0]), as the old Home listed them (D52). */
export const listedQuests = (qs: DailyQuest[]) => qs.slice(1, 1 + QUEST_ROW_LIMIT);

export default function QuestList({ onStartQuest, onScan }: { onStartQuest: (q: DailyQuest) => void; onScan: () => void }) {
  const dailyQuests = listedQuests(useApexStore(s => s.dailyQuests));
  const dailyMissions = useApexStore(s => s.dailyMissions);
  const claimMissionReward = useApexStore(s => s.claimMissionReward);
  const [tab, setTab] = useState<'quests' | 'missions'>('quests');
  const [claiming, setClaiming] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; scan: boolean } | null>(null);

  const onMission = async (m: Mission) => {
    if (m.completed || claiming) return;
    hapticTap();
    if (m.type === 'login') {
      setClaiming(m.id);
      const res = await claimMissionReward(m.id);
      setClaiming(null);
      setNote({ text: res.success ? questCopy.claimed(res.xpAwarded || 0) : res.error || questCopy.claimFail, scan: false });
      return;
    }
    setNote({ text: questCopy.howTo(m.title), scan: true });
  };

  return (
    <div className="hm-quests" data-testid="quest-list">
      <Segmented
        layout="fill"
        kind="tabs"
        idPrefix="hm-q"
        aria-label={questCopy.list}
        options={[
          { value: 'quests', label: questCopy.quests },
          { value: 'missions', label: questCopy.missions },
        ]}
        value={tab}
        onChange={v => {
          setTab(v);
          setNote(null);
        }}
      />
      <div className="hm-rows" id={`hm-q-panel-${tab}`}>
        {tab === 'quests' &&
          (dailyQuests.length === 0 ? (
            <p className="hm-sheet-muted">{questCopy.noQuests}</p>
          ) : (
            dailyQuests.map(q => {
              const pct = q.targetCount > 0 ? Math.min(100, Math.round((q.currentCount / q.targetCount) * 100)) : 0;
              return (
                <button
                  key={q.id}
                  type="button"
                  className="hm-row ui-press"
                  data-testid="quest-row"
                  onClick={() => {
                    hapticTap();
                    if (q.isCompleted) {
                      sounds.playXpPop();
                      return;
                    }
                    onStartQuest(q);
                  }}
                >
                  <span className="hm-row-main">
                    <span className="hm-row-title">{q.title}</span>
                    <span className="hm-row-meta">
                      <span className="hm-bar" aria-hidden="true">
                        <i style={{ width: `${q.isCompleted ? 100 : pct}%` }} />
                      </span>
                      <span className="tabular-nums">{q.isCompleted ? questCopy.done : questCopy.of(q.currentCount, q.targetCount)}</span>
                    </span>
                  </span>
                  <span className="hm-tag tabular-nums">{questCopy.xp(q.xpReward)}</span>
                </button>
              );
            })
          ))}
        {tab === 'missions' &&
          dailyMissions.map(m => (
            <button key={m.id} type="button" className="hm-row ui-press" data-testid="mission-row" data-done={m.completed || undefined} aria-busy={claiming === m.id || undefined} onClick={() => void onMission(m)}>
              {claiming === m.id && <span className="ui-sweep ui-infinite" aria-hidden="true" />}
              <span className={`hm-check${m.completed ? ' is-done' : ''}`} aria-hidden="true" />
              <span className="hm-row-main">
                <span className="hm-row-title">{m.title}</span>
              </span>
              <span className="hm-tag tabular-nums">{questCopy.xp(m.xpReward)}</span>
            </button>
          ))}
      </div>
      {note && (
        <p className="hm-note" role="status">
          <span>{note.text}</span>
          {note.scan && (
            <button type="button" className="hm-btn hm-btn-small ui-press" onClick={onScan}>
              {questCopy.scan}
            </button>
          )}
        </p>
      )}
    </div>
  );
}
