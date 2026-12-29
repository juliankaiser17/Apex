/** Launch card discounts: the server calls (logic and tests: launchOffer.ts). Nothing is kept on the phone. */
import { isValidUuid, supabase } from '../../lib/supabase';
import { useApexStore } from '../../store/useApexStore';
import { claimWith, redeemWith, type Claim, type LaunchRpc, type RedeemResult } from './launchOffer';

const rpc: LaunchRpc = (fn, args) => supabase.rpc(fn, args);
const signedInId = (): string | null => {
  const id = useApexStore.getState().user?.id;
  return isValidUuid(id) ? id : null;
};
const CHECK_MS = 8000;

/** The signed-in account's card. No answer in 8 s counts as failed, so the plans never wait longer for it. */
export function getLaunchClaim(): Promise<Claim> {
  return new Promise(resolve => {
    const t = setTimeout(() => resolve({ kind: 'failed' }), CHECK_MS);
    void claimWith(rpc, signedInId).then(c => {
      clearTimeout(t);
      resolve(c);
    });
  });
}

export async function redeemLaunchCode(code: string): Promise<RedeemResult> {
  if (!signedInId()) return { status: 'not_signed_in', pct: null };
  return redeemWith(rpc, code);
}
