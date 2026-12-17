/**
 * RevenueCat must buy and restore as the signed-in Supabase account (update 1.1.1, item 3).
 *
 * The webhook finds the account from RevenueCat's app user id. A purchase made while RevenueCat still had an anonymous
 * id ($RCAnonymousID…) or another account's id would land on the wrong account, or on none. Before 1.1.1,
 * `billingLogIn` marked the user as logged in before RevenueCat confirmed it, so a failed log-in was never retried.
 * Pure: takes the two RevenueCat calls it needs, so it runs in Node tests.
 */
export type RcUserApi = {
  getAppUserID: () => Promise<{ appUserID: string }>;
  logIn: (o: { appUserID: string }) => Promise<unknown>;
};

/** True once RevenueCat's current app user id is `uid` (logging in if it isn't). Never throws. */
export async function ensureRcUser(p: RcUserApi, uid: string): Promise<boolean> {
  const current = async () => {
    try {
      return (await p.getAppUserID()).appUserID;
    } catch {
      return null;
    }
  };
  if ((await current()) === uid) return true;
  try {
    await p.logIn({ appUserID: uid });
  } catch {
    return false;
  }
  return (await current()) === uid;
}

/** Shown when the purchase or restore can't be tied to the signed-in account. Nothing is charged. */
export const BILLING_SIGN_IN_FIRST = 'Sign in to buy or restore Apex Pro.';
export const BILLING_ACCOUNT_NOT_READY = 'Couldn’t connect your account to Google Play. Try again. You were not charged.';
