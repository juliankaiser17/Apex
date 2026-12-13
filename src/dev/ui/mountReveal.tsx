/**
 * Dev / e2e only: renders the real post-scan reveal (DiscoveryReveal) for a given card, inside the running app (its
 * store and session), so a test can press its buttons without the scanner. Nothing imports this file, so release
 * builds never include it; the e2e test loads it through the dev server.
 */
import ReactDOM from 'react-dom/client';
import type { CarCard } from '../../types/apex';
import { DiscoveryReveal } from '../../components/scanner/DiscoveryReveal';

export function mountReveal(card: CarCard, opts: { isDuplicate?: boolean; recognitionSource?: string | null } = {}): () => void {
  const el = document.createElement('div');
  el.setAttribute('data-testid', 'dev-reveal-root');
  el.style.cssText = 'position:fixed;inset:0;z-index:100;';
  document.body.appendChild(el);
  const root = ReactDOM.createRoot(el);
  const close = () => { root.unmount(); el.remove(); };
  root.render(<DiscoveryReveal card={card} isDuplicate={opts.isDuplicate === true} recognitionSource={opts.recognitionSource ?? null}
    onContinueHunt={close} onClose={close} />);
  return close;
}
