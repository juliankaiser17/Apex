/**
 * Spotter search (navigation map, D54: the magnifier in the Home header). By @handle, the same public read as the
 * Friends board's search (profiles: username, photo, level, city; your own row left out). A row opens the profile.
 * Drawn inside LayerFrame (back top left). Waits 300 ms after typing; at least 2 handle characters.
 */
import { useEffect, useRef, useState } from 'react';
import { useApexStore } from '../../store/useApexStore';
import { isValidUuid, supabase } from '../../lib/supabase';
import { Avatar } from '../../ui';
import { avatarSrc } from '../../utils/avatar';
import { cleanQuery, SEARCH_LIMIT, toSpotter, type Spotter } from '../friends/friendsData';
import { openProfile } from '../social/socialLayers';
import '../inbox/inbox.css';

export const searchCopy = {
  title: 'Search',
  placeholder: 'Search spotters by @handle',
  hint: 'Type at least 2 letters of a handle.',
  none: (q: string) => `No spotter called @${q}.`,
  error: 'Search failed. Check your connection.',
  meta: (s: Spotter) => [`Level ${s.level}`, s.city].filter(Boolean).join(' · '),
} as const;

type State = { status: 'idle' } | { status: 'loading'; q: string } | { status: 'error'; q: string } | { status: 'ready'; q: string; rows: Spotter[] };

export async function searchSpotters(raw: string, meId: string | undefined): Promise<Spotter[]> {
  const q = cleanQuery(raw);
  let query = supabase.from('profiles').select('id, username, avatar_url, level, city').ilike('username', `%${q}%`);
  if (isValidUuid(meId) && meId) query = query.neq('id', meId);
  const { data, error } = await query.order('username').limit(SEARCH_LIMIT);
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? []).map(toSpotter).filter(s => s.id && s.handle);
}

export default function SearchScreen() {
  const meId = useApexStore(s => s.user.id);
  const [text, setText] = useState('');
  const [state, setState] = useState<State>({ status: 'idle' });
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = window.setTimeout(() => input.current?.focus(), 250); // after the layer slides in
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    const q = cleanQuery(text);
    if (q.length < 2) {
      setState({ status: 'idle' });
      return;
    }
    const id = window.setTimeout(() => {
      setState({ status: 'loading', q });
      searchSpotters(q, meId).then(
        rows => setState(s => (s.status === 'loading' && s.q === q ? { status: 'ready', q, rows } : s)),
        () => setState(s => (s.status === 'loading' && s.q === q ? { status: 'error', q } : s)),
      );
    }, 300);
    return () => window.clearTimeout(id);
  }, [text, meId]);

  return (
    <div data-testid="search" data-status={state.status}>
      <div className="sr-field">
        <input
          ref={input}
          className="sr-input"
          data-testid="search-input"
          type="search"
          inputMode="search"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-label={searchCopy.placeholder}
          placeholder={searchCopy.placeholder}
          value={text}
          onChange={e => setText(e.target.value)}
        />
      </div>
      {state.status === 'idle' && <p className="ib-line">{searchCopy.hint}</p>}
      {state.status === 'error' && <p className="ib-line" role="status">{searchCopy.error}</p>}
      {state.status === 'ready' && state.rows.length === 0 && (
        <p className="ib-line" role="status" data-testid="search-empty">
          {searchCopy.none(state.q)}
        </p>
      )}
      {state.status === 'ready' && state.rows.length > 0 && (
        <ul className="ib-list">
          {state.rows.map(s => (
            <li key={s.id}>
              <button type="button" className="ib-row ui-press" data-testid="search-row" onClick={() => openProfile({ userId: s.id, username: s.handle })}>
                <Avatar name={s.handle} src={s.avatarUrl ? avatarSrc(s.avatarUrl) : undefined} size={48} decorative />
                <span className="ib-main">
                  <span className="ib-handle">@{s.handle}</span>
                  <span className="ib-preview">{searchCopy.meta(s)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
