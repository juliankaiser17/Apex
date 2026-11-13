/**
 * One gallery demo: label and note in the Motion board's style, the content, and a Replay control that remounts the
 * content so its entrance motion runs again (brief 4A.8).
 */
import { useState, type ReactNode } from 'react';

export function Demo({ id, label, note, children, replay = true }: { id: string; label: string; note?: string; children: ReactNode; replay?: boolean }) {
  const [run, setRun] = useState(0);
  return (
    <section id={id} data-demo={id} style={{ padding: '28px 20px', borderTop: '1px solid var(--hairline)' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 10, fontWeight: 400, letterSpacing: '.2em', textTransform: 'uppercase', color: 'var(--text)' }}>{label}</h2>
        {replay && (
          <button
            type="button"
            className="ui-press"
            data-replay={id}
            onClick={() => setRun(r => r + 1)}
            style={{ height: 44, minWidth: 44, padding: '0 6px', border: 0, background: 'none', color: 'var(--text-muted)', fontSize: 10, letterSpacing: '.2em', textTransform: 'uppercase', cursor: 'pointer' }}
          >
            Replay
          </button>
        )}
      </div>
      {note && <p style={{ margin: '4px 0 0', fontSize: 11, lineHeight: 1.45, color: 'var(--text-muted)' }}>{note}</p>}
      <div key={run} style={{ marginTop: 14 }}>
        {children}
      </div>
    </section>
  );
}
