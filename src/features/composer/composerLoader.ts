/**
 * Loads the composer chunk. F07: "Lazy-load the composer chunk on first intent (pointerdown on the + / Upload
 * button)". The Feed's lazy import and the buttons' pointerdown share this one loader.
 */
export const loadComposer = () => import('./PostComposerSheet');

export function preloadComposer(): void {
  void loadComposer();
}
