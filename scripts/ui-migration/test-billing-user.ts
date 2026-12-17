/**
 * Item 3 (1.1.1): RevenueCat buys and restores only as the signed-in account. Offline, with a fake RevenueCat.
 * Run: tsx scripts/ui-migration/test-billing-user.ts (part of npm run test:onboarding)
 */
import { readFileSync } from 'node:fs';
import { ensureRcUser, type RcUserApi } from '../../src/features/pro/billingUser';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : `\n      ${JSON.stringify(detail)}`}`);
};

const UID = 'd168e77d-fae0-4eb4-85e7-466a65cac6e8';
/** Fake RevenueCat: `failLogIns` log-ins throw before one works; `stick` = a log-in that "works" but keeps the old id. */
function fakeRc(start: string, opts: { failLogIns?: number; stick?: boolean; getThrows?: boolean } = {}) {
  let id = start;
  let logIns = 0;
  let fails = opts.failLogIns ?? 0;
  const api: RcUserApi = {
    getAppUserID: async () => {
      if (opts.getThrows) throw new Error('not configured');
      return { appUserID: id };
    },
    logIn: async ({ appUserID }) => {
      logIns++;
      if (fails > 0) {
        fails--;
        throw new Error('network');
      }
      if (!opts.stick) id = appUserID;
      return {};
    },
  };
  return { api, stats: () => ({ id, logIns }) };
}

{
  const f = fakeRc(UID);
  check('already the signed-in account: ok, no log-in', (await ensureRcUser(f.api, UID)) && f.stats().logIns === 0, f.stats());
}
{
  const f = fakeRc('$RCAnonymousID:abc123');
  const ok = await ensureRcUser(f.api, UID);
  check('anonymous id: logs in first, then ok', ok && f.stats().id === UID && f.stats().logIns === 1, f.stats());
}
{
  const f = fakeRc('4d8ec738-31cb-4c38-84ed-471cf2f1d933');
  const ok = await ensureRcUser(f.api, UID);
  check('another account: switches to the signed-in one', ok && f.stats().id === UID, f.stats());
}
{
  const f = fakeRc('$RCAnonymousID:abc123', { failLogIns: 1 });
  const first = await ensureRcUser(f.api, UID);
  const second = await ensureRcUser(f.api, UID);
  check('a failed log-in is refused, and the next try logs in again', !first && second && f.stats().logIns === 2, { first, second, ...f.stats() });
}
{
  const f = fakeRc('$RCAnonymousID:abc123', { stick: true });
  check('log-in "works" but the id did not change: refused', !(await ensureRcUser(f.api, UID)), f.stats());
}
{
  const f = fakeRc(UID, { getThrows: true });
  check('RevenueCat cannot say who it is: refused, no throw', !(await ensureRcUser(f.api, UID)));
}

// ── Wiring (source checks) ──
const billing = readFileSync('src/features/pro/billing.ts', 'utf8');
const fn = (name: string) => {
  const i = billing.indexOf(`export async function ${name}(`);
  return i < 0 ? '' : billing.slice(i, billing.indexOf('\n}\n', i));
};
const buy = fn('purchase');
const rest = fn('restore');
const login = fn('billingLogIn');
check('purchase checks the account before buying',
  buy.includes('await ensureBillingUser(p)') && buy.indexOf('ensureBillingUser') < buy.indexOf('purchasePackage'));
check('restore checks the account before restoring',
  rest.includes('await ensureBillingUser(p)') && rest.indexOf('ensureBillingUser') < rest.indexOf('restorePurchases'));
check('billingLogIn marks the account only after RevenueCat confirmed it',
  /if \(\(await ensureRcUser\(p, userId\)\) && wantUser === userId\) rcUser = userId;/.test(login) && !/rcUser = userId;\s*try/.test(login));
check('RevenueCat starts on the wanted account', billing.includes('appUserID: wantUser ?? undefined'));
check('signing out clears the wanted account first', /export async function billingLogOut\(\): Promise<void> \{\s*wantUser = null;/.test(billing));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
