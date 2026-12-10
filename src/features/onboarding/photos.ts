/**
 * The one place onboarding photos are chosen (owner, 2026-12-10, DECISIONS D52). Shipped screens may only use the
 * owner's own photos, partner photos the owner provides, CC0 images or users' own scans: never CC BY / CC BY-SA.
 * - trial: owner's own Ferrari F40 (design-source/assets/f40_hero.jpg).
 * - plans: CC0 Lamborghini Huracán (CarNET test set lamborghini-huracan-01, "Retired electrician", CC0) until the owner
 *   supplies a photo.
 * - backup: CC0 Porsche 911 (CarNET porsche-911-04, CC0).
 * jesko_*.jpg from the design pack are NOT licensed: never import them anywhere.
 * To swap a photo: drop the file in src/assets/onboarding/ and change its import here.
 */
import trialF40 from '../../assets/onboarding/trial-f40.webp';
import plansHuracan from '../../assets/onboarding/plans-huracan-cc0.webp';
import backupPorsche from '../../assets/onboarding/backup-porsche-911-cc0.webp';

export const ONBOARDING_PHOTOS = {
  trial: { src: trialF40, alt: 'A red Ferrari F40 parked on a city street' },
  plans: { src: plansHuracan, alt: 'A blue Lamborghini Huracán on a street' },
  backup: { src: backupPorsche, alt: 'A Porsche 911 on a street' },
} as const;
