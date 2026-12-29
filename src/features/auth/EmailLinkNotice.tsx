/**
 * Shown when an email or sign-in link opened the site but this browser could not finish the sign-in. Usual case: the
 * account was made in the app, so the other half of the PKCE sign-in is there, not in this browser. Before this, the
 * site stayed on the loading screen for good. The words must be true for any such link, so they do not claim the
 * email is confirmed. D71: the street look, like the sign-in screen.
 */
import { UiRoot, Button } from '../../ui';
import apexLogo from '../../assets/apex-logo.png';
import '../onboarding/onboarding-pro.css';
import '../onboarding/onboardingStreet.css';

export type EmailLinkOutcome = 'open-app' | 'link-error';

/** Read before the address is cleaned: Supabase adds `error` / `error_code` when the link expired or was used. */
export function emailLinkOutcome(search: string, hash: string): EmailLinkOutcome {
  const failed = [search, hash].some(part => {
    const params = new URLSearchParams(part.replace(/^[?#]/, ''));
    return params.has('error') || params.has('error_code');
  });
  return failed ? 'link-error' : 'open-app';
}

const COPY: Record<EmailLinkOutcome, { title: string; body: string }> = {
  'open-app': {
    title: 'Now sign in',
    body: 'If you just confirmed your email, open the Apex app and sign in with your email and password.',
  },
  'link-error': {
    title: 'This link didn’t work',
    body: 'It may have expired or already been used. Try signing in to the Apex app with your email and password.',
  },
};

export default function EmailLinkNotice({ outcome, onContinue }: { outcome: EmailLinkOutcome; onContinue: () => void }) {
  return (
    <UiRoot className="street fixed inset-0" style={{ zIndex: 60, background: 'var(--apex-bg)' }}>
      <section className="ob ob-update" aria-labelledby="eln-h" data-testid="email-link-notice">
        <img src={apexLogo} alt="" width={72} height={72} style={{ borderRadius: 18, margin: '0 auto' }} />
        <h1 id="eln-h" className="ob-title">{COPY[outcome].title}</h1>
        <p className="ob-sub">{COPY[outcome].body}</p>
        <Button size="lg" block className="ob-cta" data-testid="email-link-continue" onClick={onContinue}>
          Continue on this page
        </Button>
      </section>
    </UiRoot>
  );
}
