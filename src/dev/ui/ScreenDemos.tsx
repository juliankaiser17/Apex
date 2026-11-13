/**
 * Gallery demos that rebuild the controls in their screen context, from the mockups' markup and sample text,
 * for the side-by-side visual diff (Settings.dc.html, Main.dc.html "Quests & missions", Feed.dc.html post header).
 * Mockup data is sample data. Plus the primitives with no board demo: Drawer, Modal, Toast, ProgressBar, Avatar.
 */
import { useState, type ReactNode } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { Avatar, Button, Chip, Drawer, IconButton, LikeButton, Modal, ProgressBar, RadioGroup, Segmented, Tabs, Toggle, toast } from '../../ui';
import { Demo } from './Demo';

const caps = { fontSize: 10, letterSpacing: '.2em', textTransform: 'uppercase', color: 'var(--text-muted)' } as const;
/** Feed's count format (1,248 → "1.2k"). */
const compact = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(n));

function Row({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 60, borderTop: '1px solid var(--hairline)' }}>
      <div>
        <div style={{ fontSize: 14 }}>{title}</div>
        {desc && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>{desc}</div>}
      </div>
      {children}
    </div>
  );
}

export function SettingsDemo() {
  const [units, setUnits] = useState<'kmh' | 'mph'>('kmh');
  const [sfx, setSfx] = useState(true);
  const [hap, setHap] = useState(true);
  const [com, setCom] = useState(true);
  const [priv, setPriv] = useState<'pa' | 'pb' | 'pc'>('pb');
  return (
    <Demo id="screen-settings" label="In context · Settings (Settings.png)" note="Preferences and Privacy blocks rebuilt from Settings.dc.html." replay={false}>
      <div style={{ ...caps, margin: '0 0 4px' }}>Preferences</div>
      <Row title="Speed units">
        <Segmented aria-label="Speed units" value={units} onChange={setUnits} options={[{ value: 'kmh', label: 'KMH' }, { value: 'mph', label: 'MPH' }]} />
      </Row>
      <Row title="Sound effects" desc="Shutter, target lock, reveals">
        <Toggle checked={sfx} onChange={setSfx} aria-label="Sound effects" />
      </Row>
      <Row title="Haptics" desc="Vibration on scans and rewards">
        <Toggle checked={hap} onChange={setHap} aria-label="Haptics" />
      </Row>
      <div style={{ ...caps, margin: '30px 0 4px' }}>Privacy</div>
      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>Who can see where you spotted a car</div>
      <RadioGroup
        aria-label="Spot location"
        value={priv}
        onChange={setPriv}
        options={[
          { value: 'pa', label: 'Exact location', description: 'Shown after a 15-minute delay' },
          { value: 'pb', label: 'Approximate area', description: 'District level, shown after 5 minutes' },
          { value: 'pc', label: 'Hidden', description: 'No location shown on your spots' },
        ]}
      />
      <Row title="Allow comments" desc="On your posts">
        <Toggle checked={com} onChange={setCom} aria-label="Allow comments" />
      </Row>
    </Demo>
  );
}

export function QuestsDemo() {
  const [tab, setTab] = useState<'quests' | 'missions'>('quests');
  const [flt, setFlt] = useState<'all' | 'normal' | 'hard' | 'extreme'>('all');
  return (
    <Demo id="screen-main-quests" label="In context · Home quests (Main.png)" note="Segmented tabs (thumb slides 220 ms) and filter underline (220 ms), from Main.dc.html." replay={false}>
      <div style={{ ...caps, marginBottom: 12 }}>Quests &amp; missions</div>
      <Segmented
        kind="tabs"
        layout="fill"
        aria-label="Quests and missions"
        value={tab}
        onChange={setTab}
        options={[{ value: 'quests', label: 'Quests' }, { value: 'missions', label: 'Daily missions' }]}
      />
      <div style={{ marginTop: 6 }}>
        <Tabs
          aria-label="Difficulty"
          value={flt}
          onChange={setFlt}
          options={[{ value: 'all', label: 'All' }, { value: 'normal', label: 'Normal' }, { value: 'hard', label: 'Hard' }, { value: 'extreme', label: 'Extreme' }]}
        />
      </div>
    </Demo>
  );
}

export function FeedPostDemo() {
  const [following, setFollowing] = useState(false);
  const [liked, setLiked] = useState(false);
  const [likes, setLikes] = useState(1248);
  return (
    <Demo id="screen-feed-post" label="In context · Feed post (Feed.png)" note="Post header (avatar, follow pill, more) and like, from Feed.dc.html." replay={false}>
      <div data-shot style={{ margin: '0 -20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '6px 8px 6px 16px' }}>
          <Avatar name="@nightdrive" decorative />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>@nightdrive</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>Local area · 2h</div>
          </div>
          <Chip variant="follow" selected={following} onChange={setFollowing} aria-label={`${following ? 'Unfollow' : 'Follow'} @nightdrive`}>
            {following ? 'Following' : 'Follow'}
          </Chip>
          <IconButton aria-label="More options for @nightdrive">
            <MoreHorizontal size={20} strokeWidth={1.6} aria-hidden="true" />
          </IconButton>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 8px 0 8px' }}>
          <LikeButton
            liked={liked}
            count={likes}
            formatCount={compact}
            subject="post by @nightdrive"
            onToggle={next => {
              setLiked(next);
              setLikes(c => c + (next ? 1 : -1));
            }}
          />
        </div>
      </div>
    </Demo>
  );
}

export function OverlaysDemo() {
  const [drawer, setDrawer] = useState(false);
  const [modal, setModal] = useState(false);
  return (
    <Demo id="demo-overlays" label="Drawer · modal · toast" note="Drawer uses the sheet motion at full height. Modal and toast fade (not mocked; D-P1-6)." replay={false}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        <Button variant="outline" onClick={() => setDrawer(true)} data-testid="drawer-open">
          Drawer
        </Button>
        <Button variant="outline" onClick={() => setModal(true)} data-testid="modal-open">
          Modal
        </Button>
        <Button variant="outline" onClick={() => toast('Card saved to your garage', 'success')}>
          Toast
        </Button>
      </div>
      <Drawer open={drawer} onClose={() => setDrawer(false)} label="Notifications">
        <div style={{ ...caps, marginBottom: 12 }}>Notifications</div>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>The drawer's content comes in P8.</p>
        <div style={{ marginTop: 16 }}>
          <Button variant="outline" onClick={() => setDrawer(false)}>
            Close
          </Button>
        </div>
      </Drawer>
      <Modal open={modal} onClose={() => setModal(false)} labelledBy="demo-modal-title">
        <h3 id="demo-modal-title" className="ui-display" style={{ margin: 0, fontSize: 22 }}>
          Delete card?
        </h3>
        <p style={{ margin: '8px 0 16px', fontSize: 13, color: 'var(--text-muted)' }}>Sample confirmation for the gallery.</p>
        <div style={{ display: 'flex', gap: 10 }}>
          <Button variant="outline" onClick={() => setModal(false)}>
            Cancel
          </Button>
          <Button onClick={() => setModal(false)}>Confirm</Button>
        </div>
      </Modal>
    </Demo>
  );
}

export function ProgressDemo() {
  const [v, setV] = useState(0.3);
  return (
    <Demo id="demo-progress" label="Progress · avatar" note="Progress fills with scaleX from the left over 400 ms (proposed in 4B; never width).">
      <ProgressBar value={v} aria-label="Level progress" valueText={`${Math.round(v * 2000)} of 2,000 XP`} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 14 }}>
        <Button variant="outline" onClick={() => setV(x => (x >= 1 ? 0.1 : Math.min(1, x + 0.3)))}>
          Add XP
        </Button>
        <Avatar name="Apex Hunter" size={44} />
        <Avatar name="@apexlane" size={36} />
      </div>
    </Demo>
  );
}
