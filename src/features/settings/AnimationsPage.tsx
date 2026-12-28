/**
 * Settings > App > Animations (owner 2026-12-28, D67): one main switch, the moving cars, and one switch per kind of
 * animation. Changes apply at once and stay on this phone (ui/motionPref.ts). Turning the main switch off keeps the
 * other choices, so turning it on again brings them back. The scanner's own animations are not covered.
 */
import { Segmented, Toggle } from '../../ui';
import { phoneWantsStill, setMotionPrefs, useMotionPrefs, type CarsMode, type MotionKey } from '../../ui/motionPref';
import LayerFrame from '../social/LayerFrame';
import { Row } from './SettingsSections';

export const animationsCopy = {
  title: 'Animations',
  intro: 'Turning animations off can reduce lag and save battery.',
  phone: 'Your phone is set to reduce motion, so animations stay off here too.',
  all: 'All animations',
  allDesc: 'Off stops everything below',
  cars: 'Moving cars',
  carsDesc: 'Cars driving in. Auto keeps them still on slower phones',
  carsOptions: [
    { value: 'auto', label: 'Auto' },
    { value: 'on', label: 'On' },
    { value: 'off', label: 'Off' },
  ] as const,
  scanner: 'The scanner keeps its own animations.',
} as const;

export const MOTION_ROWS: { key: MotionKey; title: string; desc: string }[] = [
  { key: 'photos', title: 'Photos sliding in', desc: 'Photos settling into their cards' },
  { key: 'likes', title: 'Likes', desc: 'The heart pop and burst' },
  { key: 'streak', title: 'Streak', desc: 'The number jump when you claim' },
  { key: 'press', title: 'Button press', desc: 'The squish when you tap' },
  { key: 'arrive', title: 'Boxes and posts arriving', desc: 'One after another when the app opens' },
  { key: 'stretch', title: 'Stretchy edges', desc: 'The pull and spring back at the end' },
  { key: 'pages', title: 'Pages and pop-ups', desc: 'Screens and sheets sliding or fading in' },
  { key: 'shimmer', title: 'Loading shimmer', desc: 'The light moving over loading shapes' },
];

export default function AnimationsPage({ onClose }: { onClose: () => void }) {
  const p = useMotionPrefs();
  const phone = phoneWantsStill();
  const t = animationsCopy;
  return (
    <LayerFrame title={t.title} onClose={onClose} testId="animations-page">
      <div style={{ padding: '4px 24px 40px', maxWidth: 520, margin: '0 auto' }}>
        <p data-testid="animations-intro" style={{ margin: '0 0 14px', fontSize: 14, lineHeight: 1.45, color: 'var(--text-muted)' }}>
          {phone ? t.phone : t.intro}
        </p>
        <Row title={t.all} desc={t.allDesc}>
          <Toggle data-testid="motion-all" aria-label={t.all} checked={p.all} onChange={all => setMotionPrefs({ all })} />
        </Row>
        <div data-testid="motion-list" style={{ opacity: p.all ? 1 : 0.45 }}>
          {/* three choices need the full width, so they sit under the words */}
          <div style={{ padding: '14px 0', borderTop: '1px solid var(--hairline)' }}>
            <div style={{ fontSize: 14 }}>{t.cars}</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', margin: '3px 0 12px' }}>{t.carsDesc}</div>
            <div data-testid="motion-cars">
              <Segmented<CarsMode> aria-label={t.cars} options={t.carsOptions} value={p.cars} onChange={cars => p.all && setMotionPrefs({ cars })} />
            </div>
          </div>
          {MOTION_ROWS.map(r => (
            <Row key={r.key} title={r.title} desc={r.desc}>
              <Toggle data-testid={`motion-${r.key}`} aria-label={r.title} checked={p[r.key]} disabled={!p.all} onChange={on => setMotionPrefs({ [r.key]: on })} />
            </Row>
          ))}
        </div>
        <p style={{ margin: '18px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>{t.scanner}</p>
      </div>
    </LayerFrame>
  );
}
