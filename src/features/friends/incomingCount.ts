/**
 * Friend requests waiting for your answer, for the Feed's Friends tab badge (DECISIONS D15). In its own file so the
 * Feed (loaded at start) does not pull in the Friends board's data module, which loads with the board.
 */
import { isValidUuid, supabase } from '../../lib/supabase';

/** Pending requests to you on the server; 0 for a guest or a failed read. */
export async function fetchIncomingCount(meId: string | undefined): Promise<number> {
  if (!meId || !isValidUuid(meId)) return 0;
  try {
    const { count, error } = await supabase.from('friend_requests').select('id', { count: 'exact', head: true }).eq('receiver_id', meId).eq('status', 'pending');
    return error || typeof count !== 'number' ? 0 : count;
  } catch {
    return 0;
  }
}
