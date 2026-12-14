import React, { useContext, useEffect, useState } from 'react';
import { useUnits } from '../../lib/useUnits';
import { lengthInput, parseLength } from '../../lib/units';
import { useMoney } from '../../lib/money';
import { IonIcon, IonToggle } from '@ionic/react';
import { chevronDownOutline, checkmarkOutline, ellipsisVerticalOutline, cutOutline } from 'ionicons/icons';
import { CatalogItem, InsertItem } from '../../types';
import { insertLengthM, insertWalls, shortInsertTitle } from '../../lib/fabric';
import HelpHint from '../HelpHint';
import { Point, edgeLabel, vertexLabels, nextVertexLabel } from '../../lib/geometry';
import { reshapedRoom, resizedPoints, wallCm as wallCmWhole, wallCmFine, setWallProfile, setAllProfiles, roundEdge, bendEdge, splitEdge } from '../../lib/roomEdit';
import { useT } from '../../lib/i18n';
import { wallArcIcon, wallLineIcon } from '../../lib/icons';
import { createPortal } from 'react-dom';
import { NumInput } from '../NumPad';
import { SEARCH_FROM, SectionProps, useSubPage, matches, AddToPriceCtx } from './model';
import { Empty, Search, usePopoverStyle } from './parts';

// ═══ Profiles: one row per wall — its length and its profile ═══
export const ProfileBody: React.FC<SectionProps> = ({ room, pricing, profiles, inserts, onChange, focus, onFocus, onPreview, splitWall, onSplitWall, onPreviewRoom, onToast }) => {
  const { t } = useT();
  const money = useMoney();
  const u = useUnits();
  // walls to the mm when sizes are read in mm or inches, else to the cm
  const wallCm = u.imperial || u.prefs.metric === 'mm' ? wallCmFine : wallCmWhole;
  const [draft, setDraft] = useState<Record<number, string>>({});
  // the wall (or 'all', or a split part) whose profile is being picked — a popover at its button
  type PickTarget = number | 'all' | 'part1' | 'part2';
  const [picking, setPicking] = useState<{ target: PickTarget; rect: DOMRect } | null>(null);
  const openPick = (target: PickTarget, el: HTMLElement) => setPicking({ target, rect: el.getBoundingClientRect() });
  // ⋮ of a wall row: what the row itself can't do (split, round) — anchored to the button
  const [menu, setMenu] = useState<{ i: number; rect: DOMRect } | null>(null);
  // the insert strip's list — a popover at its button
  const [insertPick, setInsertPick] = useState<DOMRect | null>(null);
  // switched on with an empty price list: the switch goes back off, a hint shows instead
  const [noInserts, setNoInserts] = useState(false);
  const addToPrice = useContext(AddToPriceCtx);
  const shape = room.points.map(p => `${p.x},${p.y}`).join(';');
  useEffect(() => { setDraft({}); }, [shape]);

  const segOf = (i: number) => room.profileSegments?.find(s => s.edgeIndex === i);
  // a field's text ↔ whole cm (mm), or «6′6¾» in feet; text that is still what was shown means the length itself
  const wr = (cm: number) => lengthInput(cm, u.prefs);
  const rd = (raw: string, was?: number) =>
    u.imperial || u.prefs.metric === 'mm' ? (was != null && raw === wr(was) ? was : parseLength(raw, u.prefs)) : Math.round(parseFloat(raw));
  // Typed lengths go in wall order, each on top of the previous one, so the
  // drawing (and every other field) previews what leaving the field will save.
  let pts: Point[] = room.points;
  for (const [k, raw] of Object.entries(draft).sort((x, y) => +x[0] - +y[0])) {
    const i = +k, cm = rd(raw, wallCm(pts, i));
    if (cm > 0 && cm !== wallCm(pts, i)) pts = resizedPoints(pts, i, cm) ?? pts;
  }
  const dirty = pts !== room.points;
  const commit = () => { if (dirty) { onChange(reshapedRoom(room, pts)); setDraft({}); } };
  const previewKey = dirty ? JSON.stringify(pts) : '';
  useEffect(() => { onPreview(dirty ? pts : null); }, [previewKey]);
  useEffect(() => () => onPreview(null), []);

  const price = (p: CatalogItem) => pricing?.overrides[p.id]?.price ?? p.price;
  const byId = (id: string | null) => profiles.find(p => p.id === id) ?? null;
  const back = () => setPicking(null);

  // ── Splitting a wall: where (from its first corner) and a profile per part ──
  const splitting = splitWall != null && splitWall < room.points.length ? splitWall : null;
  const [split, setSplit] = useState<{ raw: string; first: string | null; second: string | null }>({ raw: '', first: null, second: null });
  const splitTotal = splitting == null ? 0 : wallCm(room.points, splitting);
  useEffect(() => {
    if (splitting == null) return;
    const id = segOf(splitting)?.profileId ?? null;
    setSplit({ raw: wr(splitTotal / 2), first: id, second: id });
    setPicking(null);
  }, [splitting]);
  const splitCm = rd(split.raw);
  const splitValid = splitting != null && splitCm > 0 && splitCm < splitTotal;
  const splitResult = splitValid ? splitEdge(room, splitting!, splitCm, byId(split.first), byId(split.second)) : null;
  useEffect(() => {
    onPreviewRoom(splitResult);
    // the new corner on the drawing — it's right after the split wall's first corner
    onFocus(splitResult && splitting != null ? { kind: 'corner', index: splitting + 1 } : null);
  }, [splitting, splitValid && splitCm, split.first, split.second, room]);
  useEffect(() => () => onPreviewRoom(null), []);
  const labels = vertexLabels(room.points);
  const splitNames = splitting == null ? null : (() => {
    const la = labels[splitting], lb = labels[(splitting + 1) % room.points.length], mid = nextVertexLabel(room.points);
    return { la, lb, wall: `${la}–${lb}`, part1: `${la}–${mid}`, part2: `${mid}–${lb}` };
  })();
  const cancelSplit = () => { onSplitWall(null); back(); };

  useSubPage(
    splitNames ? { crumb: t('sec.profile'), title: t('mat.splitWall'), tag: splitNames.wall, onBack: cancelSplit } : null,
    splitting,
  );

  // ── The profile list: a popover under the tapped button, scrolling when long ──
  const pickMenu = picking && (() => {
    const tg = picking.target;
    const current = tg === 'all' ? null
      : tg === 'part1' ? split.first : tg === 'part2' ? split.second
      : segOf(tg)?.profileId ?? null;
    const choose = (p: CatalogItem | null) => {
      if (tg === 'all') { if (p) onChange(setAllProfiles(room, p)); }
      else if (tg === 'part1') setSplit(x => ({ ...x, first: p?.id ?? null }));
      else if (tg === 'part2') setSplit(x => ({ ...x, second: p?.id ?? null }));
      else onChange(setWallProfile(room, tg, p));
    };
    const title = tg === 'all' ? t('mat.applyAll')
      : `${t('prof.sheetTitle')} ${tg === 'part1' ? splitNames?.part1 : tg === 'part2' ? splitNames?.part2 : edgeLabel(room.points, tg).replace(/ /g, '')}`;
    return (
      <ProfilePickMenu anchor={picking.rect} title={title} items={profiles} current={current}
        allowNone={tg !== 'all'} price={price} onPick={choose} onClose={back} />
    );
  })();

  if (splitNames) {
    const setFrom = (raw: string) => setSplit(x => ({ ...x, raw }));
    const toRaw = splitCm > 0 && splitCm < splitTotal ? wr(splitTotal - splitCm) : '';
    const setTo = (raw: string) => {
      const v = rd(raw);
      setSplit(x => ({ ...x, raw: v > 0 && v < splitTotal ? wr(splitTotal - v) : x.raw }));
    };
    const frac = splitValid ? splitCm / splitTotal : 0.5;
    const color = (id: string | null) => byId(id)?.color ?? '#ff6b66';
    const partRow = (part: 'part1' | 'part2', name: string, id: string | null) => {
      const p = byId(id);
      return (
        <button className="spanel__row spanel__split-part" onClick={e => openPick(part, e.currentTarget)}>
          <span className="spanel__split-name">{name}</span>
          <span className={`spanel__swatch spanel__swatch--line${p ? '' : ' spanel__swatch--none'}`} style={p ? { background: p.color } : undefined} />
          <span className="spanel__grow">{p ? p.title : t('mat.noProfileBtn')}</span>
          <IonIcon icon={chevronDownOutline} className="spanel__split-chev" />
        </button>
      );
    };
    return (
      <div className="spanel__body">
        <div className="spanel__split-bar" style={{ '--f': `${frac * 100}%`, '--c1': color(split.first), '--c2': color(split.second) } as React.CSSProperties}>
          <input type="range" min={1} max={splitTotal - 1} step={1} value={splitValid ? splitCm : Math.round(splitTotal / 2)}
            onChange={e => setFrom(wr(+e.target.value))} aria-label={t('mat.splitWall')} />
        </div>
        <div className="spanel__split-ends"><span>{splitNames.la}</span><span>{u.cm(splitTotal)}</span><span>{splitNames.lb}</span></div>
        <div className="spanel__split-fields">
          {[
            { label: t('split.from', { p: splitNames.la }), value: split.raw, set: setFrom },
            { label: t('split.to', { p: splitNames.lb }), value: toRaw, set: setTo },
          ].map(f => (
            <label key={f.label} className="spanel__split-field">
              <small>{f.label}</small>
              <span className={`spanel__num${splitValid ? '' : ' spanel__num--bad'}`}>
                <NumInput length label={`${f.label}, ${u.fieldU}`} value={f.value} onChange={f.set} />
                <span>{u.fieldU}</span>
              </span>
            </label>
          ))}
        </div>
        {profiles.length > 0 && <>
          {partRow('part1', splitNames.part1, split.first)}
          {partRow('part2', splitNames.part2, split.second)}
        </>}
        <button className="spanel__split-go" disabled={!splitResult}
          onClick={() => { if (splitResult) { onChange(splitResult); onPreviewRoom(null); cancelSplit(); } }}>
          <IonIcon icon={cutOutline} />{t('mat.split')}
        </button>
        {pickMenu}
      </div>
    );
  }

  const activeWall = focus?.kind === 'wall' ? focus.index : null;
  return (
    <>
      <div className="spanel__body">
        <div className="spanel__bar">
          <span className="spanel__hint">{t('prof.tapSize')}</span>
          {profiles.length > 0 && <button className="spanel__link" onClick={e => openPick('all', e.currentTarget)}>{t('mat.applyAll')}</button>}
        </div>
        {room.points.map((p, i) => {
          const seg = segOf(i);
          const edited = draft[i] != null && rd(draft[i], wallCm(room.points, i)) !== wallCm(room.points, i);
          return (
            <div key={i} className={`spanel__row spanel__wall${activeWall === i ? ' spanel__row--on' : ''}`}
              onClick={() => onFocus({ kind: 'wall', index: i })}>
              <span className="spanel__wallcolor" style={{ background: seg?.profile.color ?? '#ff6b66' }} />
              <span className="spanel__walllabel">
                {edgeLabel(room.points, i).replace(/ /g, '')}
              </span>
              <label className={`spanel__num spanel__num--wall${edited ? ' spanel__num--edited' : ''}`}>
                <NumInput
                  length
                  label={`${t('mat.wall')} ${edgeLabel(room.points, i).replace(/ /g, '')}, ${u.fieldU}`}
                  value={draft[i] ?? wr(wallCm(pts, i))}
                  onChange={v => setDraft(d => ({ ...d, [i]: v }))}
                  onFocus={() => onFocus({ kind: 'wall', index: i })}
                  onBlur={commit}
                />
                <span>{u.fieldU}</span>
              </label>
              <button className={`spanel__select${seg ? '' : ' spanel__select--none'}`}
                onClick={e => { e.stopPropagation(); onFocus({ kind: 'wall', index: i }); openPick(i, e.currentTarget); }}>
                <span>{seg ? seg.profile.title : t('mat.noProfile')}</span>
                <IonIcon icon={chevronDownOutline} />
              </button>
              <button className="spanel__iconbtn" aria-label={t('sp.more')}
                onClick={e => { e.stopPropagation(); onFocus({ kind: 'wall', index: i }); setMenu({ i, rect: e.currentTarget.getBoundingClientRect() }); }}>
                <IonIcon icon={ellipsisVerticalOutline} />
              </button>
            </div>
          );
        })}
        {(insertLengthM(room) > 0 || room.insert) && (() => {
          const ins = room.insert ?? null;
          const m = insertLengthM(room);
          const rate = (i: InsertItem) => pricing?.overrides[i.id]?.price ?? i.price;
          const turnOn = (on: boolean, toggle: HTMLIonToggleElement) => {
            if (!on) { onChange({ insertId: null, insert: null }); return; }
            const def = inserts.find(i => i.isDefault) ?? inserts[0];
            if (!def) { toggle.checked = false; setNoInserts(true); return; }
            setNoInserts(false);
            onChange({ insertId: def.id, insert: { ...def } });
          };
          return (
            <div className="spanel__row spanel__insert">
              <span className="spanel__grow">
                {t('ins.title')}
                <HelpHint tone="dark" title={`${t('ins.title')} · ${u.qty(m)}`}>
                  <InsertWhy room={room} rate={ins ? rate(ins) : null} />
                </HelpHint>
                <small>{u.qty(m)}{ins ? ` · ${money.fmt(rate(ins) * m)}` : ''}</small></span>
              {ins && (
                <button className="spanel__select" onClick={e => setInsertPick(e.currentTarget.getBoundingClientRect())}>
                  <span className="spanel__insert-swatch" style={{ background: ins.color }} />
                  <span>{shortInsertTitle(ins.title, t('ins.title'))}</span>
                  <IonIcon icon={chevronDownOutline} />
                </button>
              )}
              {!ins && noInserts && inserts.length === 0 && (
                <span className="spanel__insert-hint">
                  {t('ins.noneShort')}
                  <button onClick={() => addToPrice('inserts')}>{t('ins.addToPrice')}</button>
                </span>
              )}
              <IonToggle checked={!!ins} onIonChange={e => turnOn(e.detail.checked, e.target)} aria-label={t('ins.title')} />
            </div>
          );
        })()}
      </div>
      {pickMenu}
      {insertPick && (
        <ProfilePickMenu anchor={insertPick} title={t('ins.title')} items={inserts} current={room.insertId ?? room.insert?.id ?? null}
          allowNone={false} price={i => pricing?.overrides[i.id]?.price ?? i.price}
          emptyText={t('ins.none')} addTo="inserts"
          onPick={i => { if (i) onChange({ insertId: i.id, insert: { ...i } }); }}
          onClose={() => setInsertPick(null)} />
      )}
      {menu && menu.i < room.points.length && (() => {
        const i = menu.i;
        const curved = !!room.points[i]?.bulge;
        return (
          <WallMenu
            anchor={menu.rect}
            title={`${t('mat.wall')} ${edgeLabel(room.points, i).replace(/ /g, '')}`}
            onClose={() => setMenu(null)}
            actions={[
              { icon: cutOutline, label: t('mat.split'), onClick: () => onSplitWall(i) },
              curved
                ? { icon: wallLineIcon, label: t('ec.straighten'), onClick: () => { const r = bendEdge(room, i, 0); if (r) onChange(r); } }
                : {
                  icon: wallArcIcon, label: t('ec.round'), onClick: () => {
                    const r = roundEdge(room, i);
                    if (r) onChange(r); else onToast(t('ec.cantRound'));
                  },
                },
            ]}
          />
        );
      })()}
    </>
  );
};

/** Why the insert strip is this many metres: what it is, then wall by wall */
const InsertWhy: React.FC<{ room: SectionProps['room']; rate: number | null }> = ({ room, rate }) => {
  const { t } = useT();
  const money = useMoney();
  const u = useUnits();
  const walls = insertWalls(room);
  const m = insertLengthM(room);
  return (
    <>
      <div className="ins-why__what">{t('ins.what')}</div>
      <table className="ins-why__table">
        <tbody>
          {walls.map(w => (
            <tr key={w.edgeIndex} className={w.takes ? '' : 'ins-why__no'}>
              <td>{edgeLabel(room.points, w.edgeIndex).replace(/ /g, '')} · {w.profileTitle}{w.takes ? '' : ` — ${t('ins.notNeeded')}`}</td>
              <td>{w.takes ? u.len(w.lengthM) : '—'}</td>
            </tr>
          ))}
          <tr className="ins-why__sum">
            <td>{rate != null ? `${t('sum.total')} · ${money.price(u.perLen(rate))} × ${u.qty(m)}` : t('ins.offNote')}</td>
            <td>{rate != null ? money.fmt(rate * m) : u.qty(m)}</td>
          </tr>
        </tbody>
      </table>
    </>
  );
};

type Pickable = { id: string; title: string; color: string };

/** A wall's profile (or the room's insert) choice — a popover at the tapped button; at most a fixed height, the list scrolls */
function ProfilePickMenu<T extends Pickable>({ anchor, title, items: profiles, current, allowNone, price, onPick, onClose, emptyText, addTo = 'profiles' }: {
  anchor: DOMRect;
  title: string;
  items: T[];
  current: string | null;
  allowNone: boolean;
  price: (p: T) => number;
  onPick: (p: T | null) => void;
  onClose: () => void;
  emptyText?: string;
  addTo?: string;
}) {
  const { t } = useT();
  const money = useMoney();
  const u = useUnits();
  const [q, setQ] = useState('');
  const pos = usePopoverStyle(anchor, Math.min(300, window.innerWidth - 16));
  const pick = (p: T | null) => { onClose(); onPick(p); };
  return createPortal(
    <div className="spanel-menu">
      <div className="spanel-menu__backdrop spanel-menu__backdrop--dim" onClick={onClose} />
      <div className="spanel-menu__panel spanel-menu__panel--list" style={pos}>
        <div className="spanel-menu__title">{title}</div>
        {profiles.length > SEARCH_FROM && <div className="spanel-menu__search"><Search value={q} onChange={setQ} /></div>}
        <div className="spanel-menu__scroll">
          {profiles.length === 0 && <Empty text={emptyText ?? t('mat.noProfiles')} addTo={addTo} />}
          {q && !profiles.some(p => matches(q, p.title)) && <Empty text={t('proj.noResults')} />}
          {profiles.filter(p => matches(q, p.title)).map(p => (
            <button key={p.id} className={`spanel-menu__item${p.id === current ? ' spanel-menu__item--on' : ''}`} onClick={() => pick(p)}>
              <span className="spanel-menu__sym"><span className="spanel-menu__line" style={{ background: p.color }} /></span>
              <span className="spanel-menu__label">{p.title}</span>
              <small className="spanel-menu__price">{money.price(u.perLen(price(p)))}/{u.lenU}</small>
              {p.id === current && <IonIcon icon={checkmarkOutline} className="spanel-menu__check" />}
            </button>
          ))}
          {allowNone && (
            <button className={`spanel-menu__item${current == null ? ' spanel-menu__item--on' : ''}`} onClick={() => pick(null)}>
              <span className="spanel-menu__sym"><span className="spanel-menu__line spanel-menu__line--none" /></span>
              <span className="spanel-menu__label">{t('mat.noProfileBtn')}</span>
              {current == null && <IonIcon icon={checkmarkOutline} className="spanel-menu__check" />}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Popover next to a row's ⋮ — opens upwards when the row sits low on screen */
const WallMenu: React.FC<{
  anchor: DOMRect;
  title: string;
  actions: { icon: string; label: string; onClick: () => void }[];
  onClose: () => void;
}> = ({ anchor, title, actions, onClose }) => {
  const up = anchor.top > window.innerHeight / 2;
  const pos: React.CSSProperties = {
    right: Math.max(8, window.innerWidth - anchor.right),
    ...(up ? { bottom: window.innerHeight - anchor.top + 4 } : { top: anchor.bottom + 4 }),
  };
  // portalled: the page header sits above the panel's stacking context
  return createPortal(
    <div className="spanel-menu">
      <div className="spanel-menu__backdrop" onClick={onClose} />
      <div className="spanel-menu__panel" style={pos}>
        <div className="spanel-menu__title">{title}</div>
        {actions.map(a => (
          <button key={a.label} className="spanel-menu__item" onClick={() => { onClose(); a.onClick(); }}>
            <IonIcon icon={a.icon} />
            <span>{a.label}</span>
          </button>
        ))}
      </div>
    </div>,
    document.body,
  );
};
