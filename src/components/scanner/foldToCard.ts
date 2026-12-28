/**
 * The photo folding into its card (D68): the full-screen photo shrinks to the card's place while its outline turns
 * into the card's shape. No cut-out is needed and none is faked. Only transform, clip-path and opacity move.
 */
type Pt = [number, number];
type Box = { left: number; top: number; width: number; height: number };

export const parseShape = (shape: string): Pt[] =>
  shape
    .replace(/^polygon\(|\)$/g, '')
    .split(',')
    .map(p => p.trim().split(/\s+/).map(parseFloat) as Pt);

/** First and last frame. `full` is the photo's box, `card` the card's; both in the same coordinates. */
export function foldFrames(shape: string, full: Box, card: Box, photoShare = 0.64) {
  const pts = parseShape(shape);
  // the photo part of the card is what the whole photo has to cover
  const scale = Math.max(card.width / full.width, (card.height * photoShare) / full.height);
  const x = card.left - full.left + card.width / 2 - (full.width * scale) / 2;
  const y = card.top - full.top + (card.height * photoShare) / 2 - (full.height * scale) / 2;
  const px = (p: Pt) => `${p[0].toFixed(1)}px ${p[1].toFixed(1)}px`;
  // every corner of the shape starts well outside the screen, in its own direction, so the first frame shows it all
  const from = pts.map(([a, b]): Pt => {
    const dx = a - 50;
    const dy = b - 50;
    const k = 150 / Math.max(Math.abs(dx), Math.abs(dy), 1);
    return [((50 + dx * k) / 100) * full.width, ((50 + dy * k) / 100) * full.height];
  });
  const to = pts.map(([a, b]): Pt => [
    (card.left - full.left + (a / 100) * card.width - x) / scale,
    (card.top - full.top + (b / 100) * card.height - y) / scale,
  ]);
  return {
    from: { transform: 'translate(0px, 0px) scale(1)', clipPath: `polygon(${from.map(px).join(', ')})` },
    to: { transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${scale.toFixed(4)})`, clipPath: `polygon(${to.map(px).join(', ')})` },
  };
}
