/**
 * Card detail actions (navigation map, D54 P6), owner only, new UI: Post (the post composer with this car picked and
 * its photo added), Share (the story image, storyImage.ts), Favourite (this phone's per-account list, garagePrefs.ts)
 * and Delete (the existing 3-day grace confirm) / Restore while the card is in the bin.
 * D49: plain row of outlined buttons; the favourite state is the filled heart and aria-pressed, never colour alone.
 */
import { useEffect, useState } from 'react';
import { Heart, Send, Share2, Trash2, Undo2 } from 'lucide-react';
import type { CarCard } from '../../types/apex';
import { useApexStore } from '../../store/useApexStore';
import { THEME } from '../../utils/designTokens';
import { shareStory, storyCopy } from '../share/storyImage';
import { requestFeedUpload } from '../header/feedUpload';
import { useGaragePrefs } from './garagePrefs';

export const cardActionsCopy = {
  post: 'Post',
  share: 'Share',
  sharing: 'Making…',
  fav: 'Favourite',
  unfav: 'Favourited',
  del: 'Delete',
  restore: 'Restore',
  result: { shared: storyCopy.shared, saved: storyCopy.saved, failed: storyCopy.failed, cancelled: '' },
} as const;

interface Props {
  card: CarCard;
  pending: boolean;
  onDelete: () => void;
  onRestore: () => void;
  onClose: () => void;
}

export function CardActions({ card, pending, onDelete, onRestore, onClose }: Props) {
  const t = cardActionsCopy;
  const uid = useApexStore(s => s.user.id) || 'guest';
  const handle = useApexStore(s => s.user.username) || '';
  const favourites = useGaragePrefs(s => s.favourites);
  const loadFavourites = useGaragePrefs(s => s.loadFavourites);
  const toggleFavourite = useGaragePrefs(s => s.toggleFavourite);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => loadFavourites(uid), [uid, loadFavourites]);
  const fav = favourites.includes(card.id);

  const post = () => {
    // the composer opens over this screen (SocialLayerHost); the card detail closes first
    onClose();
    requestFeedUpload({ carId: card.id, photoUrl: card.imageUrl || null });
  };
  const share = async () => {
    if (busy) return;
    setBusy(true);
    setNote('');
    try {
      setNote(t.result[await shareStory(card, handle)]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-full max-w-sm px-4 box-border" data-testid="card-actions">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
        <button type="button" data-testid="card-post" onClick={post} style={btn}>
          <Send size={18} aria-hidden="true" />
          <span>{t.post}</span>
        </button>
        <button type="button" data-testid="card-share" onClick={() => void share()} disabled={busy} style={{ ...btn, opacity: busy ? 0.6 : 1 }}>
          <Share2 size={18} aria-hidden="true" />
          <span>{busy ? t.sharing : t.share}</span>
        </button>
        <button type="button" data-testid="card-fav" aria-pressed={fav} onClick={() => toggleFavourite(uid, card.id)} style={btn}>
          <Heart size={18} aria-hidden="true" fill={fav ? 'currentColor' : 'none'} />
          <span>{fav ? t.unfav : t.fav}</span>
        </button>
        {pending ? (
          <button type="button" data-testid="card-restore" onClick={onRestore} style={btn}>
            <Undo2 size={18} aria-hidden="true" />
            <span>{t.restore}</span>
          </button>
        ) : (
          <button type="button" data-testid="card-delete" onClick={onDelete} style={btn}>
            <Trash2 size={18} aria-hidden="true" />
            <span>{t.del}</span>
          </button>
        )}
      </div>
      {note && (
        <p data-testid="card-share-note" role="status" style={{ margin: '8px 0 0', textAlign: 'center', fontSize: 12, color: THEME.muted }}>
          {note}
        </p>
      )}
    </div>
  );
}

const btn = {
  minHeight: 60,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 4,
  borderRadius: 14,
  border: `1px solid ${THEME.line}`,
  background: THEME.surface,
  color: THEME.text,
  font: '600 12px var(--font-body)',
  cursor: 'pointer',
} as const;
