// Looks (D62): pure helper for LookBanner, kept apart so the unit test can import it without React.
/**
 * The colour at the top edge of a Pro banner's own background (its first full-size layer): the first stop of a
 * linear gradient, the outer stop of a radial one. It fills the strip above the art, so the sky simply continues.
 */
export const backdropOf = (html: string): string | undefined => {
  const bg = /^<div class="full" style="background:([^"]+)"/.exec(html)?.[1];
  const hexes = bg?.match(/#[0-9a-f]{3,8}\b/gi);
  if (!bg || !hexes) return undefined;
  return bg.startsWith('radial') ? hexes[hexes.length - 1] : hexes[0];
};
