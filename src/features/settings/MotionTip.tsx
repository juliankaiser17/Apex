/**
 * The one-time "smoother app" tip (motionTipState.ts decides when). A small sheet of its own, so onboarding is untouched.
 * It waits until nothing else is open: the daily streak sheet opens by itself 1.2 s after the app does.
 * Closing it keeps the animations on.
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApexStore } from '../../store/useApexStore';
import { Button, Sheet, UiRoot } from '../../ui';
import { setMotionPrefs } from '../../ui/motionPref';
import { openLayerCount } from '../../ui/overlayStack';
import { openAnimations } from '../social/socialLayers';
import { markMotionTipShown, useMotionTip } from './motionTipState';

export const tipCopy = {
  title: 'Want Apex to run smoother?',
  text: 'Turning animations off can reduce lag and save battery. You can change this any time in Settings.',
  off: 'Turn off animations',
  recommended: 'Recommended',
  cars: 'Only stop the cars',
  choose: 'Choose myself',
  keep: 'Keep them on',
} as const;

const TICK_MS = 500;
/** How long the screen must be free of other sheets; over Settings itself the tip comes sooner. */
const CALM_TICKS = { onboarding: 5, settings: 1 } as const;

export default function MotionTip() {
  const want = useMotionTip(s => s.want);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!want) return;
    let calm = 0;
    const id = setInterval(() => {
      const s = useApexStore.getState();
      const busy = s.scannerOpen || s.streakModalOpen || openLayerCount() > (want === 'settings' ? 1 : 0) || (want === 'settings' && !s.settingsModalOpen);
      calm = busy ? 0 : calm + 1;
      if (calm < CALM_TICKS[want]) return;
      clearInterval(id);
      markMotionTipShown();
      setOpen(true);
    }, TICK_MS);
    return () => clearInterval(id);
  }, [want]);

  const close = () => {
    setOpen(false);
    useMotionTip.setState({ want: null });
  };
  // on the body: the app's root is a layer of its own below Settings
  return createPortal(
    <UiRoot style={{ position: 'relative', zIndex: 95 }}>
      <Sheet open={open} onClose={close} labelledBy="motion-tip-title">
        <div data-testid="motion-tip" style={{ padding: '4px 20px calc(env(safe-area-inset-bottom) + 20px)', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2 id="motion-tip-title" style={{ margin: 0, fontSize: 22, fontWeight: 700, lineHeight: 1.25 }}>
            {tipCopy.title}
          </h2>
          <p style={{ margin: '0 0 8px', fontSize: 15, lineHeight: 1.45, color: 'var(--text-muted)' }}>{tipCopy.text}</p>
          <Button
            size="lg"
            block
            data-testid="motion-tip-off"
            onClick={() => {
              setMotionPrefs({ all: false });
              close();
            }}
          >
            {tipCopy.off} · {tipCopy.recommended}
          </Button>
          <Button
            variant="outline"
            size="lg"
            block
            data-testid="motion-tip-cars"
            onClick={() => {
              setMotionPrefs({ cars: 'off' });
              close();
            }}
          >
            {tipCopy.cars}
          </Button>
          <Button
            variant="outline"
            size="lg"
            block
            data-testid="motion-tip-choose"
            onClick={() => {
              close();
              openAnimations();
            }}
          >
            {tipCopy.choose}
          </Button>
          <Button variant="outline" size="lg" block data-testid="motion-tip-keep" onClick={close} style={{ borderColor: 'transparent' }}>
            {tipCopy.keep}
          </Button>
        </div>
      </Sheet>
    </UiRoot>,
    document.body,
  );
}
