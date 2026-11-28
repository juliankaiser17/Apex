/**
 * Word list check for a free-text card name ("Other" in Wrong car?). Same list and the same steps as the server
 * function apex_is_profane() (docs/ui-migration/db/migrations/2026-11-28_card_corrections.sql); the server decides,
 * this only warns early.
 */
import list from './profanityList.json';

export function isProfane(text: string | null | undefined): boolean {
  if (!text) return false;
  const map: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i' };
  const v = text.toLowerCase().replace(/[013457@$!]/g, c => map[c]);
  let compact = v.replace(/[^a-z一-鿿]/g, '');
  for (const ok of list.allow) compact = compact.split(ok).join('');
  if (list.anywhere.some(w => compact.includes(w))) return true;
  const tokens = v.split(/[^a-z0-9一-鿿]+/);
  return tokens.some(t => list.word.includes(t));
}
