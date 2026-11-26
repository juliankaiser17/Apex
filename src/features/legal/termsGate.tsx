/**
 * Accepting the Terms and Community Guidelines before posting, commenting or messaging (legal sprint A8).
 * Server: docs/ui-migration/db/migrations/2026-11-27_terms_acceptance.sql. The server decides whether a version is
 * required (owner switch `terms_required_version`); while nothing is required, or the server cannot be asked, this
 * never blocks. When one is required and not yet accepted, a dialog asks once; "I agree" records the acceptance
 * (version + time) on the server. The server refuses new posts, comments and messages without it anyway.
 */
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { isValidUuid, supabase } from '../../lib/supabase';
import { useApexStore } from '../../store/useApexStore';
import { Button, Modal, UiRoot } from '../../ui';
import { LEGAL_LINKS } from '../settings/settingsData';

const GUIDELINES_URL = LEGAL_LINKS.terms.replace(/terms\.html$/, 'community-guidelines.html');

type Gate = { open: boolean; version: string | null; busy: boolean; error: string | null; resolve: ((ok: boolean) => void) | null };
export const useTermsGate = create<Gate>(() => ({ open: false, version: null, busy: false, error: null, resolve: null }));
const acceptedFor = new Set<string>(); // "<user>:<version>" accepted in this session

/** Resolves true when the person may post (accepted, or nothing required); false if they declined. */
export async function ensureTermsAccepted(): Promise<boolean> {
  const uid = useApexStore.getState().user?.id;
  if (!isValidUuid(uid)) return true; // guests cannot post anyway; the screens say so
  let status: { required: string | null; accepted: boolean } | null = null;
  try {
    const { data, error } = await supabase.rpc('get_terms_status');
    if (!error && data && typeof data === 'object') status = data as { required: string | null; accepted: boolean };
  } catch {
    /* cannot ask: do not block; the server still enforces */
  }
  if (!status || !status.required || status.accepted || acceptedFor.has(`${uid}:${status.required}`)) return true;
  return new Promise<boolean>(resolve => {
    useTermsGate.setState({ open: true, version: status!.required, busy: false, error: null, resolve });
  });
}

async function agree() {
  const { version, resolve } = useTermsGate.getState();
  const uid = useApexStore.getState().user?.id;
  if (!version) return;
  useTermsGate.setState({ busy: true, error: null });
  const { error } = await supabase.rpc('accept_terms', { p_version: version }).then(r => r, e => ({ error: e }));
  if (error) {
    useTermsGate.setState({ busy: false, error: "Couldn't save that. Check your connection and try again." });
    return;
  }
  if (uid) acceptedFor.add(`${uid}:${version}`);
  useTermsGate.setState({ open: false, busy: false, resolve: null });
  resolve?.(true);
}

function decline() {
  const { resolve } = useTermsGate.getState();
  useTermsGate.setState({ open: false, busy: false, error: null, resolve: null });
  resolve?.(false);
}

export default function TermsGateHost() {
  const { open, version, busy, error } = useTermsGate();
  if (!open || typeof document === 'undefined') return null;
  // portalled to <body> in its own layer above the composer (cp-root, z 120) and other sheets
  return createPortal(
    <div style={{ position: 'relative', zIndex: 300 }}>
    <UiRoot>
      <Modal open onClose={decline} label="Accept the Terms">
        <div data-testid="terms-gate" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <strong>Before you post</strong>
          <p style={{ margin: 0, fontSize: 13 }}>
            Please accept our <a href={LEGAL_LINKS.terms} target="_blank" rel="noopener noreferrer">Terms of Use</a> and{' '}
            <a href={GUIDELINES_URL} target="_blank" rel="noopener noreferrer">Community Guidelines</a> (version {version}): no
            plates, faces or homes of other people, no spotting while driving, be decent.
          </p>
          {error && <p role="alert" style={{ margin: 0, fontSize: 12, color: '#ff8a80' }}>{error}</p>}
          <Button onClick={() => void agree()} disabled={busy} data-testid="terms-agree">{busy ? 'Saving…' : 'I agree'}</Button>
          <Button variant="outline" onClick={decline} disabled={busy} data-testid="terms-decline">Not now</Button>
        </div>
      </Modal>
    </UiRoot>
    </div>,
    document.body,
  );
}
