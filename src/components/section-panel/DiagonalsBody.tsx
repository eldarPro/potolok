import React, { useEffect, useState } from 'react';
import { useUnits } from '../../lib/useUnits';
import { lengthInput, parseLength } from '../../lib/units';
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
export const DiagonalsBody: React.FC<SectionProps> = ({ room, onChange, focus, onFocus, onPreview, onClose, afterDraw }) => {
  const { t } = useT();
  const u = useUnits();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [driver, setDriver] = useState<string | null>(null);
  const shape = room.points.map(p => `${p.x},${p.y}`).join(';');
  useEffect(() => { setDraft({}); setDriver(null); }, [shape]);

  const list = roomDiagonals(room.points);
  const fixing = shapeDiagonals(room.points, driver);
  const targets: Record<string, number> = {};
  for (const [i, j] of fixing) {
    const raw = draft[`${i}-${j}`] ?? '';
    const cm = u.imperial || u.prefs.metric === 'mm' ? parseLength(raw, u.prefs) : Math.round(parseFloat(raw));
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

  if (!hasDiagonals) return <div className="spanel__body"><Empty text={t('diag.triangle')} /></div>;

  const activeKey = focus?.kind === 'diagonal' ? diagonalKey(focus.i, focus.j) : null;
  return (
    <>
      <div className="spanel__body spanel__body--diag">
        <div className="spanel__hint">{t('diag.hint')}</div>
        {list.map(d => {
          const bad = pts == null && driver === d.key;
          return (
            <div key={d.key} className={`spanel__row${activeKey === d.key ? ' spanel__row--on' : ''}`}
              onClick={() => onFocus({ kind: 'diagonal', i: d.i, j: d.j })}>
              <span className="spanel__tag">{d.label}</span>
              <span className="spanel__grow">
                {bad && range && <small className="spanel__bad">{t('diag.range', { min: u.cm(range[0]), max: u.cm(range[1]) })}</small>}
              </span>
              <label className={`spanel__num${bad ? ' spanel__num--bad' : ''}`}>
                <NumInput
                  length
                  label={`${t('ec.diagonal')} ${d.label}, ${u.fieldU}`}
                  value={draft[d.key] ?? lengthInput(diagonalCm(pts ?? room.points, d.i, d.j), u.prefs)}
                  onChange={v => edit(d.key, v)}
                  onFocus={() => onFocus({ kind: 'diagonal', i: d.i, j: d.j })}
                  onBlur={commit}
                />
                <span>{u.fieldU}</span>
              </label>
            </div>
          );
        })}
      </div>
      {/* only when the panel opened on its own after drawing: a plain way out, below the list
          (which scrolls on its own); a typed diagonal is already saved by the field's blur */}
      {afterDraw && (
        <div className="spanel__foot">
          <button className="spanel__split-go spanel__done" onClick={onClose}>
            <IonIcon icon={checkmarkOutline} />{t('diag.ok')}
          </button>
        </div>
      )}
    </>
  );
};
