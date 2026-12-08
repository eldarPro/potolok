import React, { useEffect, useState } from 'react';
import { IonIcon } from '@ionic/react';
import { checkmarkOutline } from 'ionicons/icons';
import { roomDiagonals, shapeDiagonals, reshapeByDiagonals, diagonalRangeCm, diagonalCm, diagonalKey } from '../../lib/diagonals';
import { reshapedRoom } from '../../lib/roomEdit';
import { useT } from '../../lib/i18n';
import { NumInput } from '../NumPad';
import { SectionProps } from './model';
import { Empty } from './parts';

// ═══ Diagonals ═══
// The walls stay as they are; typing a diagonal reshapes the outline around
// it. Only n − 3 diagonals are free — for a quad, the one typed last drives
// and the other follows. While typing the drawing previews the shape; leaving
// the field (or Enter) saves it as one undo step, like any other change here.
/** «Готово» under the diagonals is shown only the first time — after that the panel's own close is known */
const DIAG_DONE_SEEN_KEY = 'diag_done_seen';

const diagDoneSeen = () => {
  try { return localStorage.getItem(DIAG_DONE_SEEN_KEY) === '1'; } catch { return false; }
};

export const DiagonalsBody: React.FC<SectionProps> = ({ room, onChange, focus, onFocus, onPreview, onClose }) => {
  const { t } = useT();
  // read once on open, so the button stays put while this first panel is up
  const [showDone] = useState(() => !diagDoneSeen());
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [driver, setDriver] = useState<string | null>(null);
  const shape = room.points.map(p => `${p.x},${p.y}`).join(';');
  useEffect(() => { setDraft({}); setDriver(null); }, [shape]);

  const list = roomDiagonals(room.points);
  const fixing = shapeDiagonals(room.points, driver);
  const targets: Record<string, number> = {};
  for (const [i, j] of fixing) {
    const cm = Math.round(parseFloat(draft[`${i}-${j}`] ?? ''));
    if (cm > 0) targets[`${i}-${j}`] = cm;
  }
  const pts = Object.keys(targets).length > 0 ? reshapeByDiagonals(room.points, fixing, targets) : room.points;
  const dirty = pts != null && Object.entries(targets).some(([k, cm]) => {
    const [i, j] = k.split('-').map(Number);
    return cm !== diagonalCm(room.points, i, j);
  });
  const range = pts == null && driver ? diagonalRangeCm(room.points, fixing, targets, driver) : null;

  const previewKey = dirty ? JSON.stringify(pts) : '';
  useEffect(() => { onPreview(dirty ? pts : null); }, [previewKey]);
  useEffect(() => () => onPreview(null), []);

  const commit = () => {
    if (dirty && pts) { onChange(reshapedRoom(room, pts, fixing)); setDraft({}); setDriver(null); }
  };

  const edit = (key: string, raw: string) => {
    setDriver(key);
    // drafts for diagonals that no longer drive the shape would be stale
    const free = new Set(shapeDiagonals(room.points, key).map(([i, j]) => `${i}-${j}`));
    setDraft(prev => {
      const next: Record<string, string> = {};
      for (const [k, v] of Object.entries(prev)) if (free.has(k)) next[k] = v;
      next[key] = raw;
      return next;
    });
  };

  const hasDiagonals = list.length > 0;
  useEffect(() => {
    if (showDone && hasDiagonals) {
      try { localStorage.setItem(DIAG_DONE_SEEN_KEY, '1'); } catch { /* storage unavailable */ }
    }
  }, [showDone, hasDiagonals]);

  if (!hasDiagonals) return <div className="spanel__body"><Empty text={t('diag.triangle')} /></div>;

  const activeKey = focus?.kind === 'diagonal' ? diagonalKey(focus.i, focus.j) : null;
  return (
    <>
      <div className="spanel__body">
        <div className="spanel__hint">{t('diag.hint')}</div>
        {list.map(d => {
          const bad = pts == null && driver === d.key;
          return (
            <div key={d.key} className={`spanel__row${activeKey === d.key ? ' spanel__row--on' : ''}`}
              onClick={() => onFocus({ kind: 'diagonal', i: d.i, j: d.j })}>
              <span className="spanel__tag">{d.label}</span>
              <span className="spanel__grow">
                {bad && range && <small className="spanel__bad">{t('diag.range', { min: range[0], max: range[1] })}</small>}
              </span>
              <label className={`spanel__num${bad ? ' spanel__num--bad' : ''}`}>
                <NumInput
                  label={`${t('ec.diagonal')} ${d.label}, ${t('re.cm')}`}
                  value={draft[d.key] ?? String(diagonalCm(pts ?? room.points, d.i, d.j))}
                  onChange={v => edit(d.key, v)}
                  onFocus={() => onFocus({ kind: 'diagonal', i: d.i, j: d.j })}
                  onBlur={commit}
                />
                <span>{t('re.cm')}</span>
              </label>
            </div>
          );
        })}
        {/* the panel opens on its own after drawing — a plain way out for newcomers, shown once;
            a typed diagonal is already saved by the field's blur */}
        {showDone && (
          <button className="spanel__split-go spanel__done" onClick={onClose}>
            <IonIcon icon={checkmarkOutline} />{t('diag.done')}
          </button>
        )}
      </div>
    </>
  );
};
