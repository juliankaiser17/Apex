/**
 * Loads get_app_config() once per launch (and again when the app comes back to the front), keeps the answer in a
 * small store. Until docs/ui-migration/db/migrations/2026-12-10_app_config.sql is applied the RPC is missing: the
 * result is then "not fresh" and nothing is blocked (appConfig.ts).
 */
import { create } from 'zustand';
import { supabase } from '../../lib/supabase';
import { parseConfig, resolveConfig, type ConfigResult, DEFAULT_CONFIG } from './appConfig';

export const useAppConfig = create<ConfigResult & { loaded: boolean }>(() => ({ config: DEFAULT_CONFIG, fresh: false, loaded: false }));

const storage = (): Storage | { getItem(): null; setItem(): void } => {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    /* blocked */
  }
  return { getItem: () => null, setItem: () => {} };
};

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
