/**
 * Pauses an element's infinite animations while it is off-screen, while the app is backgrounded, or while `paused`
 * is true (e.g. the Scanner is open). Brief 4A.2 rule 2. Sets data-paused="true" on the element; motion.css turns that
 * into animation-play-state: paused for the element and its `.ui-infinite` descendants.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export function usePauseOffscreen<T extends HTMLElement>(paused = false): (el: T | null) => void {
  const [node, setNode] = useState<T | null>(null);
  const state = useRef({ visible: true, hidden: typeof document !== 'undefined' && document.hidden });

  const apply = useCallback(() => {
    if (!node) return;
    const s = state.current;
    node.dataset.paused = paused || !s.visible || s.hidden ? 'true' : 'false';
  }, [node, paused]);

  useEffect(() => {
    if (!node) return;
    let io: IntersectionObserver | undefined;
    if (typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(entries => {
        state.current.visible = entries.some(e => e.isIntersecting);
        apply();
      });
      io.observe(node);
    }
    const onVisibility = () => {
      state.current.hidden = document.hidden;
      apply();
    };
    document.addEventListener('visibilitychange', onVisibility);
    apply();
    return () => {
      io?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [node, apply]);

  return setNode;
}
