/**
 * Garage "Sort and filter" sheet (navigation map, D54 P6), behind the sliders button: sort (Newest, Oldest, Rarity,
 * A–Z), view (Grid / List), and "Recently deleted (n)", the restore bin: cards in their 3-day grace period with
 * Restore (the store's cancelCardDeletion, as the card detail's Restore does). Back inside the sheet returns from the
 * bin. D49: plain sheet, black and white.
 */
import { useEffect, useId, useState } from 'react';
import { Sheet, UiRoot, Segmented } from '../../ui';
import { useApexStore } from '../../store/useApexStore';
import { THEME } from '../../utils/designTokens';
import { rarityDot, rarityLabel } from '../../ui/rarity';
import { GARAGE_SORTS, binCards, garageCopy as t, useGaragePrefs, type GarageSort } from './garagePrefs';

export default function GarageFilterSheet() {
  const open = useGaragePrefs(s => s.sheetOpen);
  const close = useGaragePrefs(s => s.closeSheet);
  const sort = useGaragePrefs(s => s.sort);
  const setSort = useGaragePrefs(s => s.setSort);
  const garage = useApexStore(s => s.garage);
  const view = useApexStore(s => s.garageViewMode);
  const setView = useApexStore(s => s.setGarageViewMode);
  const cancelCardDeletion = useApexStore(s => s.cancelCardDeletion);
  const [page, setPage] = useState<'main' | 'bin'>('main');
  const [now, setNow] = useState(() => Date.now());
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    setPage('main');
    setNow(Date.now());
  }, [open]);

  const bin = binCards(garage, now);

  return (
    <UiRoot className="gf-root">
      <Sheet open={open} onClose={close} labelledBy={titleId}>
        <div data-testid="garage-sheet" data-page={page} style={{ padding: '4px 20px 20px', fontFamily: 'var(--font-body)', color: THEME.text }}>
          {page === 'main' ? (
            <>
              <h2 id={titleId} style={h2}>{t.sheetTitle}</h2>
              <p style={label}>{t.sort}</p>
              <div role="radiogroup" aria-label={t.sort} data-testid="garage-sort" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {GARAGE_SORTS.map((s: GarageSort) => (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={sort === s}
                    data-sort={s}
                    className="ui-press"
                    onClick={() => setSort(s)}
                    style={{ height: 40, padding: '0 16px', borderRadius: 20, font: '600 14px var(--font-body)', cursor: 'pointer', ...(sort === s ? { background: THEME.text, color: THEME.bg, border: `1px solid ${THEME.text}` } : { background: 'transparent', color: THEME.text, border: `1px solid ${THEME.line}` }) }}
                  >
                    {t.sorts[s]}
                  </button>
                ))}
              </div>
              <p style={label}>{t.view}</p>
              <div data-testid="garage-view">
                <Segmented
                  aria-label={t.view}
                  value={view === 'list' ? 'list' : 'grid'}
                  onChange={v => setView(v)}
                  options={[
                    { value: 'grid', label: t.grid },
                    { value: 'list', label: t.list },
                  ]}
                />
              </div>
              <button type="button" className="ui-press" data-testid="garage-bin-open" onClick={() => { setNow(Date.now()); setPage('bin'); }} style={row}>
                <span>{t.bin(bin.length)}</span>
                <span aria-hidden="true" style={{ color: THEME.muted }}>›</span>
              </button>
            </>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <button type="button" className="ui-press" data-testid="garage-bin-back" aria-label={t.back} onClick={() => setPage('main')} style={{ width: 44, height: 44, marginLeft: -12, border: 'none', background: 'transparent', color: THEME.text, fontSize: 22, cursor: 'pointer' }}>
                  ‹
                </button>
                <h2 id={titleId} style={{ ...h2, margin: 0 }}>{t.binTitle}</h2>
              </div>
              <p style={{ margin: '0 0 8px', fontSize: 13, color: THEME.muted }}>{t.binNote}</p>
              {bin.length === 0 ? (
                <p data-testid="garage-bin-empty" style={{ margin: '12px 0', fontSize: 15 }}>{t.binEmpty}</p>
              ) : (
                <ul data-testid="garage-bin" style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: '50vh', overflowY: 'auto' }}>
                  {bin.map(c => (
                    <li key={c.id} data-testid="garage-bin-row" data-id={c.id} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 60, borderBottom: `1px solid ${THEME.line}` }}>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: 'block', fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.make} {c.model}</span>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: THEME.muted }}>
                          <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: 4, background: rarityDot(c.rarity) }} />
                          {rarityLabel(c.rarity)} · {t.left(Date.parse(c.pendingDeletionUntil!) - now)}
                        </span>
                      </span>
                      <button type="button" className="ui-press" data-testid="garage-restore" onClick={() => void cancelCardDeletion(c.id)} style={{ height: 40, padding: '0 16px', borderRadius: 20, border: `1px solid ${THEME.text}`, background: 'transparent', color: THEME.text, font: '600 14px var(--font-body)', cursor: 'pointer' }}>
                        {t.restore}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </Sheet>
    </UiRoot>
  );
}

const h2 = { margin: '0 0 6px', fontSize: 20, fontWeight: 700, lineHeight: 1.25 } as const;
const label = { margin: '16px 0 8px', fontSize: 12, fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: THEME.muted } as const;
const row = { marginTop: 18, width: '100%', minHeight: 52, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 0, border: 'none', borderTop: `1px solid ${THEME.line}`, background: 'transparent', color: THEME.text, font: '500 16px var(--font-body)', cursor: 'pointer', textAlign: 'left' } as const;
