/**
 * Loads get_app_config() once per launch (and again when the app comes back to the front), keeps the answer in a
 * small store. Until docs/ui-migration/db/migrations/2026-12-10_app_config.sql is applied the RPC is missing: the
 * result is then "not fresh" and nothing is blocked (appConfig.ts).
 */
import { create } from 'zustand';
import { supabase } from '../../lib/supabase';
import { parseConfig, resolveConfig, type ConfigResult } from './appConfig';

const storage = (): Storage | { getItem(): null; setItem(): void } => {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    /* blocked */
  }
  return { getItem: () => null, setItem: () => {} };
};

// Starts from the phone's last copy (scan_tiers_live and the caps; never the minimum version), so the scan limit and
// copy are right from the first frame even offline. Not fresh until the server answers.
export const useAppConfig = create<ConfigResult & { loaded: boolean }>(() => ({ ...resolveConfig(null, storage()), loaded: false }));

let inflight: Promise<ConfigResult> | null = null;

export function loadAppConfig(): Promise<ConfigResult> {
  if (inflight) return inflight;
  inflight = (async () => {
    let fetched = null;
    try {
      const { data, error } = await supabase.rpc('get_app_config');
      if (!error) fetched = parseConfig(data);
    } catch {
      /* offline */
    }
    const r = resolveConfig(fetched, storage());
    useAppConfig.setState({ ...r, loaded: true });
    return r;
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}
