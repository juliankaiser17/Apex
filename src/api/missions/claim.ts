import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';

/**
 * /api/missions/claim — fallback for the app's daily-mission claim (the app calls the RPC `claim_mission_reward`
 * first and uses this only when that RPC is missing).
 *
 * Review fix 9 (DECISIONS D26): this endpoint used to check for an existing claim, then add XP and coins, then record
 * the claim without checking that it was saved, so requests sent a few milliseconds apart could each pass the check
 * and stack the reward. It now hands the whole claim to the database function `claim_mission_reward`, called with the
 * caller's own session: it records the claim first (unique per user and day) and only then adds the reward, all in
 * one transaction. The rules and amounts are the function's, the same as the app's primary path.
 *
 * `api/missions/claim.js` is the hand-kept copy of this file that Vercel runs (`scripts/build_api.mjs` is on the
 * never-run list); change both together. `fetchImpl` exists for the offline test.
 */

const supabaseUrl = process.env.VITE_SUPABASE_URL || 'https://nxrtnexhyieiszgglhbn.supabase.co';
const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im54cnRuZXhoeWllaXN6Z2dsaGJuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU5MTExNTQsImV4cCI6MjEwMTQ4NzE1NH0.DJDskHmSI8BOTi9icFi8SP7EotGYhjgXQHIXcFJr-Ek';

export const MISSION_IDS = new Set(['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7']);

export default async function handler(req: VercelRequest, res: VercelResponse, fetchImpl: typeof fetch = fetch) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed: Must be POST.' });
  }

  const { missionId } = req.body || {};
  if (!missionId || typeof missionId !== 'string' || !MISSION_IDS.has(missionId)) {
    return res.status(400).json({ error: 'Invalid or unknown missionId.' });
  }

  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required to claim mission rewards.' });
  }
  const token = authHeader.replace('Bearer ', '').trim();
  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` }, fetch: fetchImpl }
  });

  const { data: userData, error: userError } = await userClient.auth.getUser(token);
  if (userError || !userData?.user?.id) {
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired session token.' });
  }

  try {
    const { data, error } = await userClient.rpc('claim_mission_reward', { p_mission_id: missionId });
    if (error) {
      const message = error.message || '';
      if (/already claimed/i.test(message)) {
        return res.status(409).json({
          error: 'Reward already claimed: This daily mission reward has already been redeemed today.',
          missionId
        });
      }
      if (/requirement not met/i.test(message)) {
        return res.status(400).json({
          error: `Server validation rejected: ${message.replace(/^.*requirement not met:\s*/i, '')}`,
          missionId,
          satisfied: false
        });
      }
      if (/authentication required/i.test(message)) {
        return res.status(401).json({ error: 'Unauthorized: Invalid or expired session token.' });
      }
      console.error('[api/missions/claim] claim failed:', error.code || 'unknown');
      return res.status(500).json({ error: 'Server error claiming mission reward.' });
    }
    const result = (data || {}) as Record<string, unknown>;
    return res.status(200).json({
      success: true,
      missionId,
      xpAwarded: Number(result.xp_awarded) || 0,
      coinsAwarded: Number(result.coins_awarded) || 0,
      newXp: result.new_xp ?? null,
      newCoins: result.new_coins ?? null,
      claimKey: result.claim_key ?? null
    });
  } catch (err: any) {
    console.error('[api/missions/claim] Exception:', err?.message || 'unknown');
    return res.status(500).json({ error: 'Server error claiming mission reward.' });
  }
}
