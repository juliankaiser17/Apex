/**
 * No premium without a payment (review fix 4, DECISIONS D26).
 *
 * The old "Enthusiast" sheet set `user.isPremium` on the phone for 30 days without any payment (the store's mock
 * `subscribeEnthusiast`; `premiumUntil` was never read, so it never ended). `isPremium` skips the phone's scan limit
 * and unlocks the Pro-only card skins. The sheet no longer offers it; this module clears a value the old mock already
 * saved, now and whenever the user object comes back with it (a saved session, a sign-in). The store is protected,
 * so this uses its public `setState` / `subscribe`, like `src/features/privacy/locationSharing.ts`.
 *
 * Part C (Apex Pro): `isPremium` will come from the server's entitlement (`apex_entitlements`). That change must
 * replace this module, or it will clear the real value too.
 */
import { useApexStore } from '../../store/useApexStore';

let unsubscribe: (() => void) | null = null;

function clearMockPremium(): void {
  const user = useApexStore.getState().user;
  if (user && (user.isPremium || user.premiumUntil)) {
    useApexStore.setState({ user: { ...user, isPremium: false, premiumUntil: undefined } });
  }
}

/** Safe to call more than once (StrictMode). */
export function startMockPremiumReset(): void {
  clearMockPremium();
  if (!unsubscribe) unsubscribe = useApexStore.subscribe(clearMockPremium);
}
