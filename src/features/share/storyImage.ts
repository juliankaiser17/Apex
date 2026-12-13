/**
 * "Share story" (navigation map, owner 2026-12-11; DECISIONS D54): a 9:16 image (1080 × 1920) of a card for Instagram
 * Stories, WhatsApp and the like. Contents: the user's own car photo, a plain card frame, the car name, the rarity
 * (dot + word), @handle, the APEX wordmark, and "Get Apex on Google Play" with a short link. Never the location, city,
 * country or zone: buildStoryNode reads only make, model, rarity and the photo.
 *
 * Drawn with html2canvas from a detached DOM node (the existing dependency; no story export code was left in src).
 * Sharing: on Android the PNG is written to the cache with @capacitor/filesystem and handed to @capacitor/share (needs
 * the release cap sync, RELEASE_CHECKLIST); elsewhere the web share sheet with the file, else the image is saved.
 * D49: white, black text, the rarity dot the only colour; Manrope.
 */
import type { CarCard } from '../../types/apex';
import { rarityDot, rarityLabel } from '../../ui/rarity';
import { GET_APP_SHORT } from './links';

export const STORY_W = 1080;
// the app's Manrope (registered as 'Apex Manrope', see --font-body)
const STORY_FONT = "'Apex Manrope', Manrope, system-ui, sans-serif";
export const STORY_H = 1920;

export const storyCopy = {
  cta: 'Get Apex on Google Play',
  link: GET_APP_SHORT,
  wordmark: 'APEX',
  shareTitle: 'My Apex spot',
  shareText: (name: string) => `I spotted a ${name} on Apex · ${GET_APP_SHORT}`,
  saved: 'Story image saved',
  shared: 'Story ready to share',
  failed: 'Could not make the story image',
} as const;

/** Only what the story may show (nothing about where the car was spotted). */
export interface StoryInput {
  name: string;
  rarity: string;
  handle: string;
  photo: string | null;
}

export function storyInput(card: Pick<CarCard, 'make' | 'model' | 'rarity' | 'imageUrl'>, handle: string): StoryInput {
  const name = `${card.make || ''} ${card.model || ''}`.trim() || 'Unknown car';
  return { name, rarity: String(card.rarity || 'common'), handle: (handle || '').replace(/^@/, ''), photo: card.imageUrl || null };
}

const el = (tag: string, style: Partial<CSSStyleDeclaration>, text?: string): HTMLElement => {
  const n = document.createElement(tag);
  Object.assign(n.style, style);
  if (text !== undefined) n.textContent = text;
  return n;
};

/** The story as a detached 1080 × 1920 DOM node (tested for its text: no location). */
export function buildStoryNode(input: StoryInput): HTMLElement {
  const font = STORY_FONT;
  const root = el('div', { width: `${STORY_W}px`, height: `${STORY_H}px`, background: '#ffffff', color: '#111111', fontFamily: font, display: 'flex', flexDirection: 'column', alignItems: 'center', boxSizing: 'border-box', padding: '120px 90px 110px', position: 'relative' });
  root.setAttribute('data-story', '');
  root.appendChild(el('div', { fontSize: '44px', fontWeight: '700', letterSpacing: '0.42em', marginLeft: '0.42em' }, storyCopy.wordmark));

  // the card: a plain frame with the user's own photo
  const card = el('div', { marginTop: '90px', width: '840px', borderRadius: '48px', border: '3px solid #111111', background: '#ffffff', overflow: 'hidden', display: 'flex', flexDirection: 'column' });
  const photo = el('div', { width: '840px', height: '840px', background: '#ececea', display: 'flex', alignItems: 'center', justifyContent: 'center' });
  if (input.photo) {
    const img = document.createElement('img');
    img.crossOrigin = 'anonymous';
    img.src = input.photo;
    img.alt = '';
    Object.assign(img.style, { width: '100%', height: '100%', objectFit: 'cover', display: 'block' });
    photo.appendChild(img);
  }
  card.appendChild(photo);
  const info = el('div', { padding: '44px 52px 52px', display: 'flex', flexDirection: 'column', gap: '20px' });
  info.appendChild(el('div', { fontSize: '64px', fontWeight: '700', lineHeight: '1.1' }, input.name));
  // the dot is a glyph in the same text line, so html2canvas draws both on one baseline
  const tier = el('div', { fontSize: '38px', fontWeight: '600', lineHeight: '1.2' });
  tier.appendChild(el('span', { color: rarityDot(input.rarity), marginRight: '16px' }, '\u25CF'));
  tier.appendChild(el('span', {}, rarityLabel(input.rarity)));
  info.appendChild(tier);
  if (input.handle) info.appendChild(el('div', { fontSize: '36px', color: '#6b6b68' }, `@${input.handle}`));
  card.appendChild(info);
  root.appendChild(card);

  // the call to action at the bottom
  const foot = el('div', { position: 'absolute', left: '0', right: '0', bottom: '110px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '14px' });
  foot.appendChild(el('div', { fontSize: '42px', fontWeight: '700' }, storyCopy.cta));
  foot.appendChild(el('div', { fontSize: '36px', color: '#6b6b68' }, storyCopy.link));
  root.appendChild(foot);
  return root;
}

/** Renders the story to a PNG blob (off screen). */
export async function renderStory(input: StoryInput): Promise<Blob> {
  const { default: html2canvas } = await import('html2canvas');
  const node = buildStoryNode(input);
  const host = el('div', { position: 'fixed', left: '-20000px', top: '0', width: `${STORY_W}px`, height: `${STORY_H}px`, pointerEvents: 'none' });
  host.setAttribute('aria-hidden', 'true');
  host.appendChild(node);
  document.body.appendChild(host);
  try {
    try {
      await Promise.all(['400 36px', '600 38px', '700 64px'].map(w => document.fonts.load(`${w} 'Apex Manrope'`)));
    } catch {
      /* fonts API missing: the fallback font draws */
    }
    const imgs = Array.from(node.querySelectorAll('img'));
    await Promise.all(imgs.map(i => (i.complete ? Promise.resolve() : new Promise<void>(r => { i.onload = () => r(); i.onerror = () => r(); }))));
    const canvas = await html2canvas(node, { width: STORY_W, height: STORY_H, scale: 1, useCORS: true, backgroundColor: '#ffffff', logging: false });
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('empty canvas'))), 'image/png'));
  } finally {
    host.remove();
  }
}

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

export type StoryResult = 'shared' | 'saved' | 'cancelled' | 'failed';

/** Makes the image and shares it (Android: cache file + share sheet; web: share sheet with the file, else download). */
export async function shareStory(card: Pick<CarCard, 'id' | 'make' | 'model' | 'rarity' | 'imageUrl'>, handle: string): Promise<StoryResult> {
  let blob: Blob;
  const input = storyInput(card, handle);
  try {
    blob = await renderStory(input);
  } catch {
    return 'failed';
  }
  const fileName = `apex-story-${String(card.id || 'card').replace(/[^a-z0-9-]/gi, '').slice(0, 40)}.png`;
  try {
    const { Capacitor } = await import('@capacitor/core');
    if (Capacitor.isNativePlatform()) {
      const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
      const written = await Filesystem.writeFile({ path: fileName, data: await toBase64(blob), directory: Directory.Cache });
      await Share.share({ title: storyCopy.shareTitle, text: storyCopy.shareText(input.name), files: [written.uri] });
      return 'shared';
    }
  } catch (e) {
    if (/cancel/i.test(String((e as Error)?.message || e))) return 'cancelled';
    // plugin missing in this build: fall through to the web paths
  }
  try {
    const file = new File([blob], fileName, { type: 'image/png' });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      await nav.share({ files: [file], title: storyCopy.shareTitle, text: storyCopy.shareText(input.name) });
      return 'shared';
    }
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') return 'cancelled';
  }
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return 'saved';
  } catch {
    return 'failed';
  }
}
