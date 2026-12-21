/**
 * Dev / e2e only: renders one RelicCard face for a given card (window 10 card-back test). Nothing imports this file,
 * so release builds never include it; the e2e test loads it through the dev server.
 */
import ReactDOM from 'react-dom/client';
import type { CarCard } from '../../types/apex';
import { RelicCard } from '../../components/card/RelicCard';

export function mountRelicCard(card: CarCard, face: 'front' | 'back' = 'back'): () => void {
  const el = document.createElement('div');
  el.setAttribute('data-testid', 'dev-card-root');
  el.style.cssText = 'position:fixed;left:0;top:0;width:360px;z-index:100;';
  document.body.appendChild(el);
  const root = ReactDOM.createRoot(el);
  root.render(<RelicCard card={card} face={face} />);
  return () => { root.unmount(); el.remove(); };
}
