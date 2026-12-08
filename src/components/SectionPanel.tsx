import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { IonIcon, IonToggle } from '@ionic/react';
import {
  resizeOutline, layersOutline, reorderThreeOutline, bulbOutline, albumsOutline, buildOutline, briefcaseOutline,
  closeOutline, chevronBackOutline, chevronDownOutline, checkmarkOutline, ellipsisVerticalOutline,
  trashOutline, searchOutline, cutOutline, addOutline,
} from 'ionicons/icons';
import {
  Room, ProjectPricing, CatalogItem, LightingCatalogItem, NicheItem, Accessory, AdditionalService,
  RoomAccessoryItem, RoomServiceItem, RoomNicheCount, RoomLightingElement,
} from '../types';
import { CanvasSelection } from './CeilingCanvas';
import { Point, edgeLabel, vertexLabels, nextVertexLabel } from '../lib/geometry';
import { roomDiagonals, shapeDiagonals, reshapeByDiagonals, diagonalRangeCm, diagonalCm, diagonalKey } from '../lib/diagonals';
import { reshapedRoom, resizedPoints, wallCm, setWallProfile, setAllProfiles, roundEdge, bendEdge, splitEdge } from '../lib/roomEdit';
import { roomItems, lineTotal, nicheCost, ItemKind } from '../lib/pricing';
import { uuid } from '../lib/uuid';
import { useT } from '../lib/i18n';
import { LightIcon } from './LightMarks';
import { useConfirm } from './Dialogs';
import { wallArcIcon, wallLineIcon } from '../lib/icons';
import { createPortal } from 'react-dom';
import './SectionPanel.css';
import { NumInput } from './NumPad';
import {
  ACCESSORY_UNITS, CustomDraft, draftOf, editedAccessory, editedService, emptyDraft,
  newCustomAccessory, newCustomService, offListItems, sameTitle,
} from '../lib/customItems';
import { cleanPriceTyping, parsePrice, priceText } from '../lib/priceInput';

export type PanelSection = 'diagonals' | 'fabric' | 'profile' | 'lighting' | 'niche' | 'accessories' | 'services';

const META: Record<PanelSection, { icon: string; color: string; title: string; kind?: ItemKind }> = {
  diagonals:   { icon: resizeOutline,       color: '#F9A825', title: 'sec.diagonals' },
  fabric:      { icon: layersOutline,       color: '#1E88E5', title: 'mat.tabFabric',     kind: 'fabric' },
  profile:     { icon: reorderThreeOutline, color: '#AB47BC', title: 'sec.profile',     kind: 'profile' },
  lighting:    { icon: bulbOutline,         color: '#F9A825', title: 'sec.lighting',    kind: 'lighting' },
  niche:       { icon: albumsOutline,       color: '#00ACC1', title: 'sec.niches',      kind: 'niche' },
  accessories: { icon: buildOutline,        color: '#43A047', title: 'sec.accessories', kind: 'accessory' },
  services:    { icon: briefcaseOutline,    color: '#E53935', title: 'sec.services',    kind: 'service' },
};

/** A list longer than this gets a search field */
const SEARCH_FROM = 8;
const SWIPE_PX = 30;

interface Props {
  section: PanelSection;
  room: Room;
  pricing?: ProjectPricing;
  fabrics: CatalogItem[];
  profiles: CatalogItem[];
  lightings: LightingCatalogItem[];
  niches: NicheItem[];
  accessories: Accessory[];
  services: AdditionalService[];
  onChange: (partial: Partial<Room>) => void;
  onPlaceLighting: (item: LightingCatalogItem) => void;
  onPlaceNiche: (item: NicheItem) => void;
  /** what's highlighted on the drawing — the wall or diagonal being edited here */
  focus: CanvasSelection | null;
  onFocus: (s: CanvasSelection | null) => void;
  /** close the panel and pick the element on the drawing, where its card has the rest */
  onPickElement: (s: CanvasSelection) => void;
  /** the wall being split (a sub-page of profiles), or null */
  splitWall: number | null;
  onSplitWall: (index: number | null) => void;
  /** a not-yet-applied split — the drawing shows the new corner and parts meanwhile */
  onPreviewRoom: (partial: Partial<Room> | null) => void;
  onToast: (message: string) => void;
  /** typed sizes not yet applied — the drawing shows them meanwhile */
  onPreview: (points: Point[] | null) => void;
  expanded: boolean;
  onExpand: (v: boolean) => void;
  onClose: () => void;
  /** open a new item form of this price-list category (from an empty list) */
  onAddToPriceList: (category: string) => void;
  /** put a room's own accessory or service into the price list, under its own id */
  onSaveToPriceList: (entry: { kind: 'accessory'; item: Accessory } | { kind: 'service'; item: AdditionalService }) => void;
}

/**
 * A section can open a sub-page (e.g. picking one wall's profile). Its title
 * and the way back then take over the panel header instead of the list.
 */
interface SubPage { crumb: string; title: string; tag?: string; onBack: () => void }
const SubPageCtx = createContext<(p: SubPage | null) => void>(() => {});
const AddToPriceCtx = createContext<(category: string) => void>(() => {});
const useSubPage = (page: SubPage | null, key: unknown) => {
  const set = useContext(SubPageCtx);
  const ref = useRef(page);
  ref.current = page;
  useEffect(() => {
    if (!ref.current) { set(null); return; }
    set({ ...ref.current, onBack: () => ref.current?.onBack() });
    return () => set(null);
  }, [key]);
};

const rub = (n: number) => `${Math.round(n).toLocaleString('ru')} ₽`;

/**
 * Everything about the room, one section at a time, under the drawing — the
 * drawing itself is the preview: what's edited here is highlighted there, and
 * typed sizes reshape it before they're applied.
 */
const SectionPanel: React.FC<Props> = props => {
  const { section, room, pricing, expanded, onExpand, onClose } = props;
  const { t } = useT();
  const meta = META[section];
  const touchY = useRef<number | null>(null);
  const [sub, setSub] = useState<SubPage | null>(null);

  const total = meta.kind
    ? roomItems(room, pricing).filter(i => i.kind === meta.kind).reduce((s, i) => s + lineTotal(i, 'client'), 0)
    : 0;

  const grab = {
    onTouchStart: (e: React.TouchEvent) => { touchY.current = e.touches[0].clientY; },
    onTouchEnd: (e: React.TouchEvent) => {
      if (touchY.current == null) return;
      const dy = e.changedTouches[0].clientY - touchY.current;
      touchY.current = null;
      if (dy < -SWIPE_PX) onExpand(true);
      else if (dy > SWIPE_PX) { if (expanded) onExpand(false); else onClose(); }
    },
  };

  return (
    <div className={`spanel${section === 'diagonals' ? ' spanel--last' : ''}`} style={{ '--accent': meta.color } as React.CSSProperties}>
      <div className={`spanel__head${!sub && section !== 'diagonals' ? ' spanel__head--section' : ''}`} {...grab}>
        <div className="spanel__grab" onClick={() => onExpand(!expanded)}><i /></div>
        {sub ? (
          <div className="spanel__title">
            <button className="spanel__iconbtn spanel__backbtn" onClick={sub.onBack} aria-label={t('sp.back')}>
              <IonIcon icon={chevronBackOutline} />
            </button>
            <span className="spanel__subname">
              <small>{sub.crumb}</small>
              <span>{sub.title}{sub.tag && <i className="spanel__tag">{sub.tag}</i>}</span>
            </span>
            <button className="spanel__close" onClick={onClose} aria-label={t('sp.close')}>
              <IonIcon icon={closeOutline} />
            </button>
          </div>
        ) : (
          <div className="spanel__title">
            <span className="spanel__icon" style={{ background: `${meta.color}26`, color: meta.color }}>
              <IonIcon icon={meta.icon} />
            </span>
            <span className="spanel__name">{t(meta.title)}</span>
            {total > 0 && <span className="spanel__total">{rub(total)}</span>}
            <button className="spanel__close" onClick={onClose} aria-label={t('sp.close')}>
              <IonIcon icon={closeOutline} />
            </button>
          </div>
        )}
      </div>
      <AddToPriceCtx.Provider value={props.onAddToPriceList}>
      <SubPageCtx.Provider value={setSub}>
      {room.areaSqm === 0 && (section === 'diagonals' || section === 'profile' || section === 'lighting')
        ? <div className="spanel__body"><Empty text={t('mat.drawFirst')} /></div>
        : section === 'diagonals' ? <DiagonalsBody {...props} />
        : section === 'fabric' ? <FabricBody {...props} />
        : section === 'profile' ? <ProfileBody {...props} />
        : section === 'lighting' ? <LightingBody {...props} />
        : section === 'niche' ? <NicheBody {...props} />
        : <CountBody {...props} />}
      </SubPageCtx.Provider>
      </AddToPriceCtx.Provider>
    </div>
  );
};

/** `addTo` — price-list category: shows a button straight to a new item form; saving it returns here */
const Empty: React.FC<{ text: string; sub?: string; addTo?: string }> = ({ text, sub, addTo }) => {
  const { t } = useT();
  const addToPrice = useContext(AddToPriceCtx);
  return (
    <div className="spanel__empty">
      <b>{text}</b>{sub && <span>{sub}</span>}
      {addTo && (
        <button className="spanel__empty-btn" onClick={() => addToPrice(addTo)}>
          <IonIcon icon={addOutline} />{t('sp.addToPriceList')}
        </button>
      )}
    </div>
  );
};

const Search: React.FC<{ value: string; onChange: (v: string) => void }> = ({ value, onChange }) => {
  const { t } = useT();
  return (
    <label className="spanel__search">
      <IonIcon icon={searchOutline} />
      <input value={value} onChange={e => onChange(e.target.value)} placeholder={t('sp.search')} />
      {value && <button onClick={() => onChange('')}><IonIcon icon={closeOutline} /></button>}
    </label>
  );
};

const matches = (q: string, title: string) => !q.trim() || title.toLowerCase().includes(q.trim().toLowerCase());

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

const DiagonalsBody: React.FC<Props> = ({ room, onChange, focus, onFocus, onPreview, onClose }) => {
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

// ═══ Fabric ═══
const FabricBody: React.FC<Props> = ({ room, pricing, fabrics, onChange }) => {
  const { t } = useT();
  const [q, setQ] = useState('');
  if (fabrics.length === 0) return <div className="spanel__body"><Empty text={t('mat.noFabrics')} addTo="fabrics" /></div>;
  const price = (f: CatalogItem) => pricing?.overrides[f.id]?.price ?? f.price;
  return (
    <div className="spanel__body">
      {fabrics.length > SEARCH_FROM && <Search value={q} onChange={setQ} />}
      {fabrics.filter(f => matches(q, f.title)).map(f => {
        const on = room.fabricId === f.id;
        return (
          <button key={f.id} className={`spanel__row spanel__pick${on ? ' spanel__row--picked' : ''}`}
            onClick={() => onChange(on ? { fabricId: null, fabric: null } : { fabricId: f.id, fabric: { ...f } })}>
            <span className="spanel__swatch" style={{ background: f.color }} />
            <span className="spanel__grow">
              {f.title}
              <small>{rub(price(f))}/{t('unit.sqm')}{room.areaSqm > 0 && ` · ${rub(price(f) * room.areaSqm)}`}</small>
            </span>
            {on && <IonIcon icon={checkmarkOutline} className="spanel__check" />}
          </button>
        );
      })}
    </div>
  );
};

// ═══ Profiles: one row per wall — its length and its profile ═══
const ProfileBody: React.FC<Props> = ({ room, pricing, profiles, onChange, focus, onFocus, onPreview, splitWall, onSplitWall, onPreviewRoom, onToast }) => {
  const { t } = useT();
  const [draft, setDraft] = useState<Record<number, string>>({});
  // the wall (or 'all', or a split part) whose profile is being picked — a popover at its button
  type PickTarget = number | 'all' | 'part1' | 'part2';
  const [picking, setPicking] = useState<{ target: PickTarget; rect: DOMRect } | null>(null);
  const openPick = (target: PickTarget, el: HTMLElement) => setPicking({ target, rect: el.getBoundingClientRect() });
  // ⋮ of a wall row: what the row itself can't do (split, round) — anchored to the button
  const [menu, setMenu] = useState<{ i: number; rect: DOMRect } | null>(null);
  const shape = room.points.map(p => `${p.x},${p.y}`).join(';');
  useEffect(() => { setDraft({}); }, [shape]);

  const segOf = (i: number) => room.profileSegments?.find(s => s.edgeIndex === i);
  // Typed lengths go in wall order, each on top of the previous one, so the
  // drawing (and every other field) previews what leaving the field will save.
  let pts: Point[] = room.points;
  for (const [k, raw] of Object.entries(draft).sort((x, y) => +x[0] - +y[0])) {
    const i = +k, cm = Math.round(parseFloat(raw));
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
    setSplit({ raw: String(Math.round(splitTotal / 2)), first: id, second: id });
    setPicking(null);
  }, [splitting]);
  const splitCm = Math.round(parseFloat(split.raw));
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
      <ProfilePickMenu anchor={picking.rect} title={title} profiles={profiles} current={current}
        allowNone={tg !== 'all'} price={price} onPick={choose} onClose={back} />
    );
  })();

  if (splitNames) {
    const setFrom = (raw: string) => setSplit(x => ({ ...x, raw }));
    const toRaw = splitCm > 0 && splitCm < splitTotal ? String(splitTotal - splitCm) : '';
    const setTo = (raw: string) => {
      const v = Math.round(parseFloat(raw));
      setSplit(x => ({ ...x, raw: v > 0 && v < splitTotal ? String(splitTotal - v) : x.raw }));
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
            onChange={e => setFrom(e.target.value)} aria-label={t('mat.splitWall')} />
        </div>
        <div className="spanel__split-ends"><span>{splitNames.la}</span><span>{splitTotal} {t('re.cm')}</span><span>{splitNames.lb}</span></div>
        <div className="spanel__split-fields">
          {[
            { label: t('split.from', { p: splitNames.la }), value: split.raw, set: setFrom },
            { label: t('split.to', { p: splitNames.lb }), value: toRaw, set: setTo },
          ].map(f => (
            <label key={f.label} className="spanel__split-field">
              <small>{f.label}</small>
              <span className={`spanel__num${splitValid ? '' : ' spanel__num--bad'}`}>
                <NumInput label={`${f.label}, ${t('re.cm')}`} value={f.value} onChange={f.set} />
                <span>{t('re.cm')}</span>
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
          const edited = draft[i] != null && Math.round(parseFloat(draft[i])) !== wallCm(room.points, i);
          return (
            <div key={i} className={`spanel__row spanel__wall${activeWall === i ? ' spanel__row--on' : ''}`}
              onClick={() => onFocus({ kind: 'wall', index: i })}>
              <span className="spanel__wallcolor" style={{ background: seg?.profile.color ?? '#ff6b66' }} />
              <span className="spanel__walllabel">
                {edgeLabel(room.points, i).replace(/ /g, '')}
              </span>
              <label className={`spanel__num spanel__num--wall${edited ? ' spanel__num--edited' : ''}`}>
                <NumInput
                  label={`${t('mat.wall')} ${edgeLabel(room.points, i).replace(/ /g, '')}, ${t('re.cm')}`}
                  value={draft[i] ?? String(wallCm(pts, i))}
                  onChange={v => setDraft(d => ({ ...d, [i]: v }))}
                  onFocus={() => onFocus({ kind: 'wall', index: i })}
                  onBlur={commit}
                />
                <span>{t('re.cm')}</span>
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
      </div>
      {pickMenu}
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

/** One choice in «What to add» */
interface AddChoice {
  id: string;
  sym: React.ReactNode;
  title: string;
  price: string;
  disabled?: boolean;
  onPick: () => void;
}

/** «What to add» under the section's «+ Add …» button: the same list for lights and niches */
const AddMenu: React.FC<{ anchor: DOMRect; choices: AddChoice[]; onClose: () => void }> = ({ anchor, choices, onClose }) => {
  const { t } = useT();
  const [q, setQ] = useState('');
  const up = anchor.top > window.innerHeight / 2;
  // right edge under the button, but never off either side of the screen
  const width = Math.min(320, window.innerWidth - 16);
  const pos: React.CSSProperties = {
    width,
    left: Math.min(Math.max(8, anchor.right - width), window.innerWidth - width - 8),
    maxHeight: Math.min(PICK_MENU_MAX_H, (up ? anchor.top : window.innerHeight - anchor.bottom) - 16),
    ...(up ? { bottom: window.innerHeight - anchor.top + 6 } : { top: anchor.bottom + 6 }),
  };
  return createPortal(
    <div className="spanel-menu">
      <div className="spanel-menu__backdrop spanel-menu__backdrop--dim" onClick={onClose} />
      <div className="spanel-menu__panel spanel-menu__panel--list" style={pos}>
        <div className="spanel-menu__title">{t('sp.whatToAdd')}</div>
        {choices.length > SEARCH_FROM && <div className="spanel-menu__search"><Search value={q} onChange={setQ} /></div>}
        <div className="spanel-menu__scroll">
          {choices.filter(c => matches(q, c.title)).map(c => (
            <button key={c.id} className="spanel-menu__item" disabled={c.disabled} onClick={() => { onClose(); c.onPick(); }}>
              <span className="spanel-menu__sym">{c.sym}</span>
              <span className="spanel-menu__label">{c.title}</span>
              <small className="spanel-menu__price">{c.price}</small>
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
};

/** «+ Add light / niche» — the last row of a section's list; opens «What to add» at itself */
const AddRow: React.FC<{ label: string; choices: AddChoice[] }> = ({ label, choices }) => {
  const [at, setAt] = useState<DOMRect | null>(null);
  return (
    <>
      <button className="spanel__addrow" onClick={e => setAt(e.currentTarget.getBoundingClientRect())}>
        <IonIcon icon={addOutline} />{label}
      </button>
      {at && <AddMenu anchor={at} choices={choices} onClose={() => setAt(null)} />}
    </>
  );
};

/** A row of what's in the room: tapping it shows it on the drawing; the sum on the right */
const ItemRow: React.FC<{
  sym: React.ReactNode; title: string; sub: string; sum: number; on?: boolean;
  onTap?: () => void; children: React.ReactNode;
}> = ({ sym, title, sub, sum, on, onTap, children }) => (
  <div className={`spanel__row spanel__row--has${on ? ' spanel__row--on' : ''}`}>
    <span className="spanel__sym">{sym}</span>
    {onTap
      ? <button className="spanel__grow spanel__plain" onClick={onTap}>{title}<small>{sub}</small></button>
      : <span className="spanel__grow">{title}<small>{sub}</small></span>}
    {sum > 0 && <span className="spanel__sum">{rub(sum)}</span>}
    {children}
  </div>
);

const NICHE_COLOR = '#00ACC1';
const nicheSym = (n: NicheItem) => n.unit === 'pcs' ? '▯' : n.type === 'cornice' ? '▤' : '▭';

/** A wall's profile choice — a popover at the tapped button; at most a fixed height, the list scrolls */
const ProfilePickMenu: React.FC<{
  anchor: DOMRect;
  title: string;
  profiles: CatalogItem[];
  current: string | null;
  allowNone: boolean;
  price: (p: CatalogItem) => number;
  onPick: (p: CatalogItem | null) => void;
  onClose: () => void;
}> = ({ anchor, title, profiles, current, allowNone, price, onPick, onClose }) => {
  const { t } = useT();
  const [q, setQ] = useState('');
  const up = anchor.top > window.innerHeight / 2;
  const width = Math.min(300, window.innerWidth - 16);
  const pos: React.CSSProperties = {
    width,
    left: Math.min(Math.max(8, anchor.right - width), window.innerWidth - width - 8),
    maxHeight: Math.min(PICK_MENU_MAX_H, (up ? anchor.top : window.innerHeight - anchor.bottom) - 16),
    ...(up ? { bottom: window.innerHeight - anchor.top + 6 } : { top: anchor.bottom + 6 }),
  };
  const pick = (p: CatalogItem | null) => { onClose(); onPick(p); };
  return createPortal(
    <div className="spanel-menu">
      <div className="spanel-menu__backdrop spanel-menu__backdrop--dim" onClick={onClose} />
      <div className="spanel-menu__panel spanel-menu__panel--list" style={pos}>
        <div className="spanel-menu__title">{title}</div>
        {profiles.length > SEARCH_FROM && <div className="spanel-menu__search"><Search value={q} onChange={setQ} /></div>}
        <div className="spanel-menu__scroll">
          {profiles.length === 0 && <Empty text={t('mat.noProfiles')} addTo="profiles" />}
          {profiles.filter(p => matches(q, p.title)).map(p => (
            <button key={p.id} className={`spanel-menu__item${p.id === current ? ' spanel-menu__item--on' : ''}`} onClick={() => pick(p)}>
              <span className="spanel-menu__sym"><span className="spanel-menu__line" style={{ background: p.color }} /></span>
              <span className="spanel-menu__label">{p.title}</span>
              <small className="spanel-menu__price">{rub(price(p))}/{t('unit.m')}</small>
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
};
/** About seven rows — a long price list scrolls inside instead of covering the screen */
const PICK_MENU_MAX_H = 380;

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

// ═══ Lighting and niches: what's in the room, then «+ Add …» opening the price list ═══
const LightingBody: React.FC<Props> = ({ room, lightings, pricing, onChange, onPlaceLighting, focus, onFocus }) => {
  const activeGroup = focus?.kind === 'lightGroup' ? focus.id : null;
  const { t } = useT();
  const confirm = useConfirm();
  if (lightings.length === 0) return <div className="spanel__body"><Empty text={t('mat.noLightCatalog')} sub={t('mat.noLightCatalogSub')} addTo="lightings" /></div>;
  const els = room.lighting ?? [];
  const groups = lightings
    .map(l => ({ item: l, els: els.filter(e => e.catalogItemId === l.id) }))
    .filter(g => g.els.length > 0);
  // lights whose price-list item is gone still show
  for (const e of els) if (!lightings.some(l => l.id === e.catalogItemId)) {
    const g = groups.find(x => x.item.id === e.catalogItemId);
    if (g) g.els.push(e); else groups.push({ item: e.catalogItem, els: [e] });
  }
  const price = (l: LightingCatalogItem) => pricing?.overrides[l.id]?.price ?? l.price;
  const qty = (g: { item: LightingCatalogItem; els: RoomLightingElement[] }) => g.item.placement === 'path'
    ? g.els.reduce((s, e) => s + (e.kind === 'path' ? e.lengthM : 0), 0) : g.els.length;
  const amount = (g: { item: LightingCatalogItem; els: RoomLightingElement[] }) => g.item.placement === 'path'
    ? `${qty(g).toFixed(2)} ${t('unit.m')}` : `${qty(g)} ${t('unit.pcs')}`;
  const choices: AddChoice[] = lightings.map(l => ({
    id: l.id, sym: <LightIcon type={l.type} color={l.color} size={20} />, title: l.title,
    price: `${rub(price(l))}/${l.placement === 'path' ? t('unit.m') : t('unit.pcs')}`,
    onPick: () => onPlaceLighting(l),
  }));

  return (
    <div className="spanel__body">
      {groups.length === 0 && <div className="spanel__empty"><b>{t('sp.noLights')}</b><span>{t('qa.pickToPlace')}</span></div>}
      {groups.map(g => (
        // the group lit on the drawing, with its set-out numbers; again — off
        <ItemRow key={g.item.id} sym={<LightIcon type={g.item.type} color={g.item.color} size={18} />}
          title={g.item.title} sub={amount(g)} sum={qty(g) * price(g.item)} on={activeGroup === g.item.id}
          onTap={() => onFocus(activeGroup === g.item.id ? null : { kind: 'lightGroup', id: g.item.id })}>
          <button className="spanel__iconbtn spanel__iconbtn--danger" aria-label={t('common.delete')}
            onClick={async () => {
              if (await confirm({ title: t('sp.removeTitle'), message: `«${g.item.title}», ${amount(g)}`, confirmText: t('common.delete'), dark: true }))
                onChange({ lighting: els.filter(e => !g.els.includes(e)) });
            }}>
            <IonIcon icon={trashOutline} />
          </button>
        </ItemRow>
      ))}
      <AddRow label={t('sp.addLight')} choices={choices} />
    </div>
  );
};

// Niches along a wall are placed on the drawing; pieces (caps, plugs) are counted in their row
const NicheBody: React.FC<Props> = ({ room, pricing, niches, onChange, onPlaceNiche, onPickElement }) => {
  const { t } = useT();
  const confirm = useConfirm();
  if (niches.length === 0) return <div className="spanel__body"><Empty text={t('mat.noNicheCatalog')} sub={t('mat.noNicheCatalogSub')} addTo="niches" /></div>;
  const list = room.selectedNiches ?? [];
  const price = (n: NicheItem) => pricing?.overrides[n.id]?.price ?? n.price;

  const setQty = (n: NicheItem, qty: number) => {
    const existing = list.find((e): e is RoomNicheCount => e.kind === 'count' && e.nicheId === n.id);
    onChange({
      selectedNiches: qty <= 0 ? list.filter(e => e !== existing)
        : existing ? list.map(e => e === existing ? { ...existing, quantity: qty } : e)
        : [...list, { id: uuid(), kind: 'count', nicheId: n.id, niche: { ...n }, quantity: qty }],
    });
  };
  const countOf = (n: NicheItem) => list.find((e): e is RoomNicheCount => e.kind === 'count' && e.nicheId === n.id)?.quantity ?? 0;
  const choices: AddChoice[] = niches.map(n => ({
    id: n.id, sym: <span style={{ color: NICHE_COLOR }}>{nicheSym(n)}</span>, title: n.title,
    price: `${rub(price(n))}/${n.unit === 'pcs' ? t('unit.pcs') : t('unit.m')}`,
    // a niche along a wall needs walls to stand on; pieces don't
    disabled: n.unit !== 'pcs' && room.areaSqm === 0,
    onPick: () => n.unit === 'pcs' ? setQty(n, countOf(n) + 1) : onPlaceNiche(n),
  }));

  return (
    <div className="spanel__body">
      {list.length === 0 && <div className="spanel__empty"><b>{t('sp.noNiches')}</b><span>{room.areaSqm > 0 ? t('qa.pickToPlace') : t('mat.drawFirst')}</span></div>}
      {list.map(n => {
        const sym = <span style={{ color: NICHE_COLOR }}>{nicheSym(n.niche)}</span>;
        if (n.kind === 'count') return (
          <ItemRow key={n.id} sym={sym} title={n.niche.title} sub={`${rub(price(n.niche))}/${t('unit.pcs')}`}
            sum={n.quantity * price(n.niche)}>
            <span className="spanel__stepper">
              <button onClick={() => setQty(n.niche, n.quantity - 1)}>−</button>
              <b>{n.quantity}</b>
              <button onClick={() => setQty(n.niche, n.quantity + 1)}>+</button>
            </span>
          </ItemRow>
        );
        const cost = nicheCost(room, n, pricing);
        const len = cost.parts.find(p => p.part === 'length')?.qty ?? 0;
        return (
          <ItemRow key={n.id} sym={sym} title={n.niche.title} sub={`${len.toFixed(2)} ${t('unit.m')}`}
            sum={cost.total} onTap={() => onPickElement({ kind: 'niche', id: n.id })}>
            <button className="spanel__iconbtn spanel__iconbtn--danger" aria-label={t('common.delete')}
              onClick={async () => {
                if (await confirm({ title: t('sp.removeTitle'), message: `«${n.niche.title}», ${len.toFixed(2)} ${t('unit.m')}`, confirmText: t('common.delete'), dark: true }))
                  onChange({ selectedNiches: list.filter(e => e !== n) });
              }}>
              <IonIcon icon={trashOutline} />
            </button>
          </ItemRow>
        );
      })}
      <AddRow label={t('mat.addNiche')} choices={choices} />
    </div>
  );
};

// ═══ Accessories and services: no drawing needed, the count is set right here ═══
// Beside the price list, the master can type an item of their own for this room
// (lib/customItems) — and save it to the price list then or later.

/** A room's accessory or service, whichever this section is about */
interface CountLine { refId: string; item: { title: string; price: number; priceInstall: number; unit?: string }; quantity: number }

type Editing = { mode: 'new' } | { mode: 'edit'; refId: string } | null;

const CountBody: React.FC<Props> = ({ section, room, pricing, accessories, services, onChange, onSaveToPriceList, onToast }) => {
  const { t } = useT();
  const confirm = useConfirm();
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<Editing>(null);
  const isAcc = section === 'accessories';
  const catalog: { id: string; title: string; price: number; unit?: string }[] = isAcc ? accessories : services;
  const accList = room.selectedAccessories ?? [];
  const svcList = room.selectedServices ?? [];
  const lines: CountLine[] = isAcc
    ? accList.map(a => ({ refId: a.accessoryId, item: a.accessory, quantity: a.quantity }))
    : svcList.map(s => ({ refId: s.serviceId, item: s.service, quantity: s.quantity }));
  const own = offListItems(lines, l => l.refId, catalog);
  const qtyOf = (id: string) => lines.find(l => l.refId === id)?.quantity ?? 0;
  const priceOf = (id: string, price: number) => pricing?.overrides[id]?.price ?? price;
  const unitOf = (unit?: string) => isAcc ? unit || t('unit.pcs') : t('unit.pcs');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const inRoomAtOpen = useMemo(() => new Set(lines.filter(l => l.quantity > 0).map(l => l.refId)), [section]);

  useSubPage(
    editing ? { crumb: t(META[section].title), title: t(editing.mode === 'new' ? 'ci.newTitle' : 'ci.editTitle'), onBack: () => setEditing(null) } : null,
    editing ? (editing.mode === 'new' ? 'new' : editing.refId) : null,
  );

  const setQty = (id: string, qty: number) => {
    if (isAcc) {
      const existing = accList.find(x => x.accessoryId === id);
      const a = existing?.accessory ?? accessories.find(x => x.id === id)!;
      const item: RoomAccessoryItem = existing ? { ...existing, quantity: qty } : { id: uuid(), accessoryId: id, accessory: { ...a }, quantity: qty };
      onChange({ selectedAccessories: qty <= 0 ? accList.filter(x => x !== existing) : existing ? accList.map(x => x === existing ? item : x) : [...accList, item] });
    } else {
      const existing = svcList.find(x => x.serviceId === id);
      const s = existing?.service ?? services.find(x => x.id === id)!;
      const item: RoomServiceItem = existing ? { ...existing, quantity: qty } : { id: uuid(), serviceId: id, service: { ...s }, quantity: qty };
      onChange({ selectedServices: qty <= 0 ? svcList.filter(x => x !== existing) : existing ? svcList.map(x => x === existing ? item : x) : [...svcList, item] });
    }
  };

  // an item of one's own is gone for good once removed — ask first
  const removeOwn = async (l: CountLine) => {
    if (await confirm({ title: t('ci.removeTitle'), message: `«${l.item.title}»`, confirmText: t('common.delete'), dark: true })) {
      setQty(l.refId, 0);
      setEditing(null);
    }
  };

  const savePrice = (refId: string, roomCopy?: { accessory?: Accessory; service?: AdditionalService }) => {
    if (isAcc) {
      const a = roomCopy?.accessory ?? accList.find(x => x.accessoryId === refId)!.accessory;
      onSaveToPriceList({ kind: 'accessory', item: { ...a, id: refId } });
    } else {
      const s = roomCopy?.service ?? svcList.find(x => x.serviceId === refId)!.service;
      onSaveToPriceList({ kind: 'service', item: { ...s, id: refId } });
    }
    onToast(t('ci.savedToPrice'));
  };

  const add = (d: CustomDraft, toPrice: boolean) => {
    if (isAcc) {
      const item = newCustomAccessory(d);
      onChange({ selectedAccessories: [...accList, item] });
      if (toPrice) savePrice(item.accessoryId, { accessory: item.accessory });
    } else {
      const item = newCustomService(d);
      onChange({ selectedServices: [...svcList, item] });
      if (toPrice) savePrice(item.serviceId, { service: item.service });
    }
    setEditing(null);
  };

  /** applies the typed fields; returns the new copy so it can go to the price list right away */
  const edit = (refId: string, d: CustomDraft) => {
    if (isAcc) {
      const accessory = editedAccessory(accList.find(x => x.accessoryId === refId)!.accessory, d);
      onChange({ selectedAccessories: accList.map(x => x.accessoryId === refId ? { ...x, accessory } : x) });
      return { accessory };
    }
    const service = editedService(svcList.find(x => x.serviceId === refId)!.service, d);
    onChange({ selectedServices: svcList.map(x => x.serviceId === refId ? { ...x, service } : x) });
    return { service };
  };

  const takeCatalog = (id: string) => {
    if (qtyOf(id) === 0) setQty(id, 1);
    setEditing(null);
  };

  if (editing) {
    const line = editing.mode === 'edit' ? own.find(l => l.refId === editing.refId) : undefined;
    if (editing.mode === 'edit' && !line) { setTimeout(() => setEditing(null)); return null; }
    return (
      <div className="spanel__body">
        <CustomForm
          isAcc={isAcc}
          initial={line ? draftOf(line.item) : emptyDraft()}
          catalog={catalog}
          editing={!!line}
          onTake={takeCatalog}
          onSubmit={(d, toPrice) => {
            if (!line) return add(d, toPrice);
            edit(line.refId, d);
            setEditing(null);
          }}
          onToPrice={async d => {
            if (!line) return;
            const twin = sameTitle(catalog, d.title);
            if (twin && !await confirm({
              title: t('ci.twinTitle'), message: t('ci.twinMsg', { title: twin.title }), confirmText: t('ci.saveAnyway'), dark: true,
            })) return;
            savePrice(line.refId, edit(line.refId, d));
            setEditing(null);
          }}
          onRemove={line ? () => removeOwn(line) : undefined}
        />
      </div>
    );
  }

  // what's already in the room goes first, so a long price list doesn't hide it
  // — as it was when the section opened: a row that jumped away on «+» or «−» would look
  // like the tap didn't work
  const shown = catalog.filter(c => matches(q, c.title))
    .sort((a, b) => Number(inRoomAtOpen.has(b.id)) - Number(inRoomAtOpen.has(a.id)));
  const shownOwn = own.filter(l => matches(q, l.item.title));
  return (
    <div className="spanel__body">
      {catalog.length === 0 && own.length === 0
        ? (isAcc
          ? <Empty text={t('mat.noAccessoryCatalog')} sub={t('mat.noAccessoryCatalogSub')} addTo="accessories" />
          : <Empty text={t('mat.noServiceCatalog')} sub={t('mat.noServiceCatalogSub')} addTo="services" />)
        : <div className="spanel__hint">{t('qa.countHere')}</div>}
      {catalog.length + own.length > SEARCH_FROM && <Search value={q} onChange={setQ} />}
      {shownOwn.map(l => (
        <Stepper key={l.refId} title={l.item.title} own={t('ci.own')}
          sub={`${rub(priceOf(l.refId, l.item.price))}/${unitOf(l.item.unit)}`}
          qty={l.quantity}
          onTitle={() => setEditing({ mode: 'edit', refId: l.refId })}
          onSet={qty => qty <= 0 ? removeOwn(l) : setQty(l.refId, qty)} />
      ))}
      {shown.map(c => (
        <Stepper key={c.id} title={c.title}
          sub={`${rub(priceOf(c.id, c.price))}${c.unit ? `/${c.unit}` : ''}`}
          qty={qtyOf(c.id)} onSet={qty => setQty(c.id, qty)} />
      ))}
      <button className="spanel__addrow" onClick={() => setEditing({ mode: 'new' })}>
        <IonIcon icon={addOutline} />{t('ci.add')}
      </button>
    </div>
  );
};

/** An item of one's own: its name, unit and prices; a new one can go to the price list at once */
const CustomForm: React.FC<{
  isAcc: boolean;
  initial: CustomDraft;
  catalog: { id: string; title: string; price: number; unit?: string }[];
  editing: boolean;
  onSubmit: (d: CustomDraft, toPrice: boolean) => void;
  onTake: (catalogId: string) => void;
  onToPrice: (d: CustomDraft) => void;
  onRemove?: () => void;
}> = ({ isAcc, initial, catalog, editing, onSubmit, onTake, onToPrice, onRemove }) => {
  const { t } = useT();
  const [d, setD] = useState(initial);
  const [toPrice, setToPrice] = useState(false);
  const set = <K extends keyof CustomDraft>(k: K, v: CustomDraft[K]) => setD(x => ({ ...x, [k]: v }));
  const twin = editing ? undefined : sameTitle(catalog, d.title);
  const unit = isAcc ? d.unit : t('unit.pcs');
  const ok = d.title.trim().length > 0;
  return (
    <div className="spanel__form">
      <label className="spanel__field">
        <small>{t('ci.name')}</small>
        <input className="spanel__text" value={d.title} autoFocus={!editing} enterKeyHint="next"
          placeholder={t(isAcc ? 'ci.namePhAcc' : 'ci.namePhSvc')} onChange={e => set('title', e.target.value)} />
      </label>
      {twin && (
        <div className="spanel__twin">
          <span>{t('ci.inPrice')} <b>«{twin.title}»</b> · {rub(twin.price)}</span>
          <button onClick={() => onTake(twin.id)}>{t('ci.take')}</button>
        </div>
      )}
      {isAcc && (
        <div className="spanel__field">
          <small>{t('af.unit')}</small>
          <div className="spanel__chips">
            {ACCESSORY_UNITS.map(u => (
              <button key={u} className={u === d.unit ? 'on' : ''} onClick={() => set('unit', u)}>{u}</button>
            ))}
          </div>
        </div>
      )}
      <div className="spanel__split-fields">
        <label className="spanel__field spanel__split-field">
          <small>{t('ci.client', { unit })}</small>
          <PriceField value={d.price} onChange={v => set('price', v)} />
        </label>
        <label className="spanel__field spanel__split-field">
          <small>{t('ci.crew', { unit })}</small>
          <PriceField value={d.priceInstall} onChange={v => set('priceInstall', v)} worker />
        </label>
      </div>
      {!editing && (
        <label className="spanel__switch">
          <span className="spanel__grow">{t('ci.saveToPrice')}<small>{t('ci.saveToPriceSub')}</small></span>
          <IonToggle checked={toPrice} onIonChange={e => setToPrice(e.detail.checked)} aria-label={t('ci.saveToPrice')} />
        </label>
      )}
      <button className="spanel__go" disabled={!ok} onClick={() => onSubmit(d, toPrice)}>
        <IonIcon icon={editing ? checkmarkOutline : addOutline} />{t(editing ? 'common.save' : 'ci.addToRoom')}
      </button>
      {editing && (
        <div className="spanel__form-links">
          <button className="spanel__link" disabled={!ok} onClick={() => onToPrice(d)}>{t('sp.addToPriceList')}</button>
          {onRemove && <button className="spanel__link spanel__link--danger" onClick={onRemove}>
            <IonIcon icon={trashOutline} />{t('ci.remove')}
          </button>}
        </div>
      )}
    </div>
  );
};

/** A price typed with the system keyboard: spaces and a decimal comma allowed, empty instead of «0» */
const PriceField: React.FC<{ value: number; onChange: (v: number) => void; worker?: boolean }> = ({ value, onChange, worker }) => {
  const [text, setText] = useState(priceText(value));
  return (
    <span className={`spanel__money${worker ? ' spanel__money--worker' : ''}`}>
      <input inputMode="decimal" placeholder="0" value={text}
        onChange={e => { const s = cleanPriceTyping(e.target.value); setText(s); onChange(parsePrice(s)); }}
        onBlur={() => setText(priceText(value))} />
      <i>₽</i>
    </span>
  );
};

const Stepper: React.FC<{
  title: string; sub: string; qty: number; onSet: (qty: number) => void;
  /** an item of one's own: its tag, and tapping the name opens it */
  own?: string; onTitle?: () => void;
}> = ({ title, sub, qty, onSet, own, onTitle }) => {
  const name = <>{title}{own && <i className="spanel__own">{own}</i>}<small>{sub}</small></>;
  return (
    <div className={`spanel__row${qty > 0 ? ' spanel__row--has' : ''}`}>
      {onTitle
        ? <button className="spanel__grow spanel__plain" onClick={onTitle}>{name}</button>
        : <span className="spanel__grow">{name}</span>}
      <span className="spanel__stepper">
        <button disabled={qty <= 0} onClick={() => onSet(qty - 1)}>−</button>
        <b>{qty}</b>
        <button onClick={() => onSet(qty + 1)}>+</button>
      </span>
    </div>
  );
};

export default SectionPanel;
