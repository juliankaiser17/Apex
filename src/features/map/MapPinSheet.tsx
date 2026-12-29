/**
 * Map pin preview (navigation map, D54 P5): tapping a pin opens a bottom sheet with a drag handle (the shared Sheet:
 * drag or swipe down, Escape and Android back close it). Photo, car, rarity (dot + word), whose spot, distance, and
 * the actions: Open card, Join hunt (only when Hunts are on and one matches; MapScreen decides), Report (others'
 * spots). It replaces the old floating panel and the Leaflet popup in the new UI.
 * D71: the street look (ui/street.css); the rarity dot is the only other colour.
 */
import { useId, type CSSProperties } from 'react';
import { Sheet, UiRoot } from '../../ui';
import { rarityDot, rarityLabel } from '../../ui/rarity';
import { THEME } from '../../utils/designTokens';

export const pinCopy = {
  open: 'Open card',
  report: 'Report',
  reportLabel: 'Report this spot',
  yours: 'Your spot',
  approx: 'approx. area',
  hunt: (mine: boolean) => (mine ? 'View your hunt' : 'Join hunt'),
} as const;

export interface PinLike {
  id: string;
  make: string;
  model: string;
  rarity: string;
  imageUrl?: string | null;
  distance?: string;
  isOwn?: boolean;
  friendName?: string;
  ownerId?: string;
}

interface Props {
  pin: PinLike | null;
  onClose: () => void;
  onOpen: () => void;
  onReport?: () => void;
  hunt?: { mine: boolean; onOpen: () => void } | null;
}

/** "Your spot" / "@friend · approx. area" / "approx. area" */
export function pinOwnerLine(pin: Pick<PinLike, 'isOwn' | 'friendName'>): string {
  if (pin.isOwn) return pinCopy.yours;
  return pin.friendName ? `@${pin.friendName.replace(/^@/, '')} · ${pinCopy.approx}` : pinCopy.approx;
}

export default function MapPinSheet({ pin, onClose, onOpen, onReport, hunt }: Props) {
  const titleId = useId();
  return (
    // UiRoot: the Map is not inside one, and the sheet needs its tokens and layer host (above the tab bar)
    <UiRoot className="mp-root street">
    <Sheet open={!!pin} onClose={onClose} labelledBy={titleId}>
      {pin && (
        <div data-testid="map-pin-sheet" style={{ padding: '4px 20px 20px', fontFamily: 'var(--font-body)', color: THEME.text }}>
          <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
            <div style={{ width: 88, height: 88, borderRadius: 18, overflow: 'hidden', background: THEME.surface, border: `2px solid ${THEME.line}`, flex: '0 0 88px' }}>
              {pin.imageUrl ? <img src={pin.imageUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /> : null}
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
                <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 4, background: rarityDot(pin.rarity), flex: '0 0 8px' }} />
                <span data-testid="map-pin-rarity">{rarityLabel(pin.rarity)}</span>
                {pin.distance && <span style={{ color: THEME.muted, fontWeight: 500 }}>· {pin.distance}</span>}
              </div>
              <h2 id={titleId} data-testid="map-pin-title" style={{ margin: '4px 0 2px', font: '800 27px/1 var(--font-display)', textTransform: 'uppercase', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {pin.make} {pin.model}
              </h2>
              <p data-testid="map-pin-owner" style={{ margin: 0, fontSize: 13, color: THEME.muted }}>
                {pinOwnerLine(pin)}
              </p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
            {hunt ? (
              <button type="button" className="ui-press" data-testid="map-pin-hunt" onClick={hunt.onOpen} style={primary}>
                {pinCopy.hunt(hunt.mine)}
              </button>
            ) : (
              <button type="button" className="ui-press" data-testid="map-pin-open" onClick={onOpen} style={primary}>
                {pinCopy.open}
              </button>
            )}
            {onReport && (
              <button type="button" className="ui-press" data-testid="map-report-spot" aria-label={pinCopy.reportLabel} onClick={onReport} style={secondary}>
                {pinCopy.report}
              </button>
            )}
          </div>
        </div>
      )}
    </Sheet>
    </UiRoot>
  );
}

const primary: CSSProperties = { flex: 1, height: 50, borderRadius: 99, border: 'none', background: THEME.primary, color: THEME.onPrimary, font: '700 16px var(--font-body)', cursor: 'pointer' };
const secondary: CSSProperties = { height: 50, padding: '0 20px', borderRadius: 99, border: '2px solid var(--outline-border)', background: 'transparent', color: THEME.text, font: '700 16px var(--font-body)', cursor: 'pointer' };
