import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useUnits } from '../lib/useUnits';
import { CM_PER_IN, lengthInput, parseLength } from '../lib/units';
import { useMoney } from '../lib/money';
import { IonIcon } from '@ionic/react';
import {
  closeOutline, checkmarkOutline, chevronForwardOutline, removeOutline, gitCommitOutline, resizeOutline, bulbOutline,
  analyticsOutline, albumsOutline, layersOutline, cutOutline,
  trashOutline, listOutline, copyOutline, gitNetworkOutline,
  arrowBackOutline, arrowForwardOutline, arrowUpOutline, arrowDownOutline,
} from 'ionicons/icons';
import {
  Room, CatalogItem, LightingCatalogItem, NicheItem, ProjectPricing,
  RoomNichePath, RoomNicheElement, RoomNicheWall, RoomNicheCross, RoomNicheInside,
} from '../types';
import { CanvasSelection } from './CeilingCanvas';
import { NumInput, useNumPadActive, useNumPadHeight } from './NumPad';
import { SheetSection } from './RoomSheet';
import { edgeLabel, edgeLengthM, vertexLabels, countRealCorners, nicheFreeEnds } from '../lib/geometry';
import { pickFrame, frameCoords } from '../lib/lightScales';
import { hasCornice, nicheCapId, nicheCost, NicheCostPart } from '../lib/pricing';
import { nicheMetrics, nicheShape, nicheSpan, crossLine, crossCorners, crossWidthCm, wallLengthCm } from '../lib/nicheGeometry';
import {
  insideSizes, setInsideSizes, gapWalls, wallGapCm, setWallGap, centreInside, isCentred, turnInside, insideFits, copyInside,
} from '../lib/nicheInside';
import { setNicheSizes, changeNicheWalls, setCrossEnd, DEPTH_OPTIONS, clampDepth } from '../lib/nicheEdit';
import { diagonalCm, diagonalKey, shapeDiagonals, reshapeByDiagonals, diagonalRangeCm } from '../lib/diagonals';
import {
  reshapedRoom, resizedPoints, wallCm as wallCmWhole, wallCmFine, roundEdge, bendEdge, setWallProfile,
  deleteVertex, cornerAngle, squareCorner, cornerPointsAtAngle, nudgeVertex, nudgeLight,
} from '../lib/roomEdit';
import { nicheLight, nicheStripLine, setNicheLight, setNicheLightLength, defaultStrip } from '../lib/nicheLight';
import { useT } from '../lib/i18n';
import { LightIcon } from './LightMarks';
import { wallArcIcon, wallLineIcon } from '../lib/icons';
import { createPortal } from 'react-dom';
import { Empty, Search, usePopoverStyle } from './section-panel/parts';
import { SEARCH_FROM, matches } from './section-panel/model';
import './SectionPanel.css';
import './ElementCard.css';

interface Props {
  room: Room;
  selection: CanvasSelection;
  pricing?: ProjectPricing;
  fabrics: CatalogItem[];
  profiles: CatalogItem[];
  lightings: LightingCatalogItem[];
  niches: NicheItem[];
  onChange: (partial: Partial<Room>) => void;
  onSelect: (s: CanvasSelection | null) => void;
  onSplitWall: (edgeIndex: number) => void;
  onOpenSection: (section: SheetSection) => void;
  onToast: (message: string) => void;
  onHeight: (px: number) => void;
}

const NICHE_COLOR = '#00ACC1';
// A sharper corner sends the point far off along a near-flat arc
const MIN_ANGLE = 30;

/** One choice in the picker list: a colour mark, its unit price and what it'd cost here */
interface PickOption {
  id: string;
  title: string;
  mark: React.ReactNode;
  price: string;
  total?: string;
}

interface PickSpec {
  title: string;
  sub?: string;
  options: PickOption[];
  selectedId: string | null;
  /** label of a «nothing» row, if clearing is allowed */
  noneLabel?: string;
  onPick: (id: string | null) => void;
}

const ElementCard: React.FC<Props> = props => {
  const money = useMoney();
  const u = useUnits();
  // walls to the mm when sizes are read in mm or inches, else to the cm
  const wallCm = u.imperial || u.prefs.metric === 'mm' ? wallCmFine : wallCmWhole;
  const { room, selection, pricing, onChange, onSelect, onHeight } = props;
  const { t } = useT();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Typed size (wall length / diagonal), null while showing the drawing's value
  const [draft, setDraft] = useState<string | null>(null);
  const committed = useRef<string | null>(null);
  // which list is open: the element's own type, or the strip in a niche
  // which list is open and the row it drops from
  const [pickerOpen, setPickerOpenState] = useState<{ kind: 'main' | 'strip'; rect: DOMRect } | null>(null);
  const openPicker = (kind: 'main' | 'strip', el: HTMLElement) => setPickerOpenState({ kind, rect: el.getBoundingClientRect() });
  const closePicker = () => setPickerOpenState(null);

  // Typing a size: the card rides up on the number pad (it lies over the screen, nothing
  // is resized) and shows just the sizes; the canvas keeps the element clear of both
  const padEl = useNumPadActive();
  const padH = useNumPadHeight();
  const typing = !!padEl && !!rootRef.current?.contains(padEl);
  const lift = typing ? padH : 0;
  const liftRef = useRef(lift);
  liftRef.current = lift;

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const obs = new ResizeObserver(() => onHeight(el.offsetHeight + liftRef.current));
    obs.observe(el);
    onHeight(el.offsetHeight);
    return () => { obs.disconnect(); onHeight(0); };
  }, []);
  useLayoutEffect(() => { if (rootRef.current) onHeight(rootRef.current.offsetHeight + lift); }, [lift]);

  const pts = room.points;
  const labels = vertexLabels(pts);
  const priceOf = (item: { id: string; price: number }) => pricing?.overrides[item.id]?.price ?? item.price;
  const installOf = (item: { id: string; priceInstall: number }) => pricing?.overrides[item.id]?.priceInstall ?? item.priceInstall;
  const close = () => onSelect(null);

  // ── Shared bits ──
  const head = (icon: string, color: string, title: string, sub: string) => (
    <div className="ecard__head">
      <div className="ecard__icon" style={{ background: `${color}26`, color }}><IonIcon icon={icon} /></div>
      <div className="ecard__titles">
        <div className="ecard__title">{title}</div>
        <div className="ecard__sub">{sub}</div>
      </div>
      <button className="ecard__close" onClick={close}><IonIcon icon={closeOutline} /></button>
    </div>
  );

  type Action = { icon: string; label: string; onClick: () => void; danger?: boolean; disabled?: boolean };
  const actions = (list: Action[]) => (
    <div className="ecard__actions">
      {list.map(a => (
        <button
          key={a.label}
          className={`ecard__action${a.danger ? ' ecard__action--danger' : ''}`}
          disabled={a.disabled}
          onClick={a.onClick}
        >
          <IonIcon icon={a.icon} />
          {a.label}
        </button>
      ))}
    </div>
  );

  /** Delete at the right end of a row of buttons (the arrows) */
  const deleteBtn = (onClick: () => void, disabled = false) => (
    <button className="ecard__btn ecard__btn--delete" disabled={disabled} onClick={onClick}>
      <IonIcon icon={trashOutline} />
      <span>{t('common.delete')}</span>
    </button>
  );

  /** Size field: − [value] + — − / + go straight onto the drawing; a number
   *  typed in goes on when the pad's «Done» is pressed or the field is left
   *  (one that can't be applied stays in the field, red).
   *  Instant: every valid number typed goes on at once; `valid` says which can */
  const sizeField = (
    current: number, apply: (cm: number) => void, error: boolean, step = true, unit = u.fieldU, decimals = 0,
    instant?: { valid: (v: number) => boolean },
  ) => {
    const k = 10 ** decimals;
    // a length in feet («6′6¾») or mm is converted to cm, unchanged while the text is what was shown
    const feet = unit !== '°' && (u.imperial || u.prefs.metric === 'mm');
    const shownText = feet ? lengthInput(current, u.prefs) : String(current);
    const read = (text: string) => (feet ? parseLength(text, u.prefs) : Math.round(parseFloat(text) * k) / k);
    const typed = draft == null ? current : read(draft);
    const dirty = draft != null && typed > 0 && (feet ? draft !== shownText : typed !== current);
    // «Done» and leaving the field can both fire for one entry — apply it once
    const commit = () => {
      if (!dirty) { setDraft(null); return; }
      if (error || committed.current === draft) return;
      committed.current = draft;
      apply(typed);
      setDraft(null);
    };
    const bump = (d: number) => {
      const base = typed > 0 ? typed : current;
      // in feet one step is the smallest shown fraction of an inch
      const p = u.prefs.precision;
      const v = feet ? Math.max(1, (Math.round((base / CM_PER_IN) * p) + d) / p * CM_PER_IN)
        : Math.max(1, Math.round((base + d) * k) / k);
      setDraft(null);
      if (!instant || instant.valid(v)) apply(v);
    };
    const type = (text: string) => {
      setDraft(text);
      committed.current = null;
      const v = read(text);
      if (instant && v > 0 && v !== current && instant.valid(v)) apply(v);
    };
    return (
      <div className="ecard__row">
        {step && <button className="ecard__btn" onClick={() => bump(-1)}>−</button>}
        <label className={`ecard__field${error ? ' ecard__field--error' : dirty ? ' ecard__field--active' : ''}`}>
          <NumInput
            inputRef={inputRef} sticky group="ecard"
            decimal={decimals > 0}
            length={unit !== '°'}
            label={unit === '°' ? t('ec.angle') : `${t('ec.length')}, ${unit}`}
            value={draft ?? shownText}
            onChange={type}
            onBlur={() => { if (instant) setDraft(null); else commit(); }}
            onEnter={() => { if (instant) setDraft(null); else commit(); }}
            onEscape={() => setDraft(null)}
          />
          <span className="ecard__unit">{unit}</span>
        </label>
        {step && <button className="ecard__btn" onClick={() => bump(1)}>+</button>}
      </div>
    );
  };

  /** The current choice as one row; the full list drops from it on tap, as a wall's profile does in the section */
  const selectRow = (label: string, mark: React.ReactNode, title: string, price: string) => (
    <>
      <div className="ecard__label">{label}</div>
      <button className="ecard__select" onClick={e => openPicker('main', e.currentTarget)}>
        {mark}
        <span className="ecard__select-title">{title}</span>
        {price && <span className="ecard__select-price">{price}</span>}
        <IonIcon icon={chevronForwardOutline} className="ecard__select-chevron" />
      </button>
    </>
  );

  const swatch = (color: string) => <span className="ecard__swatch" style={{ background: color }} />;
  const lineMark = (color: string) => <span className="ecard__swatch ecard__swatch--line" style={{ background: color }} />;

  let body: React.ReactNode = null;
  let pick: PickSpec | null = null;
  let stripPick: PickSpec | null = null;

  // ═══ Wall ═══
  if (selection.kind === 'wall') {
    const i = selection.index;
    const seg = (room.profileSegments ?? []).find(s => s.edgeIndex === i);
    const curved = !!pts[i]?.bulge;
    const name = edgeLabel(pts, i).replace(/ /g, '');
    const cm = wallCm(pts, i);
    const wallM = edgeLengthM(pts, i);
    pick = {
      title: `${t('prof.sheetTitle')} ${name}`,
      sub: u.len(wallM),
      options: props.profiles.map(p => ({
        id: p.id, title: p.title, mark: swatch(p.color),
        price: `${money.price(u.perLen(priceOf(p)))}/${u.lenU}`, total: `≈ ${money.fmt(priceOf(p) * wallM)}`,
      })),
      selectedId: seg?.profileId ?? null,
      noneLabel: t('mat.noProfileBtn'),
      onPick: id => onChange(setWallProfile(room, i, props.profiles.find(p => p.id === id) ?? null)),
    };
    body = <>
      {head(removeOutline, '#F9A825', `${t('mat.wall')} ${name}`,
        `${curved ? t('ec.curved') : t('ec.straight')} · ${seg ? seg.profile.title : t('mat.noProfile')}`)}
      <div className="ecard__label">{t('ec.length')}</div>
      {sizeField(cm, v => {
        const newPts = resizedPoints(pts, i, v);
        if (newPts) onChange(reshapedRoom(room, newPts));
      }, false)}
      {props.profiles.length > 0 && selectRow(
        t('ec.profile'),
        seg ? swatch(seg.profile.color) : null,
        seg ? seg.profile.title : t('mat.noProfile'),
        seg ? `${money.price(u.perLen(priceOf(seg.profile)))}/${u.lenU}` : '',
      )}
      {actions([
        { icon: cutOutline, label: t('mat.split'), onClick: () => props.onSplitWall(i) },
        curved
          ? { icon: wallLineIcon, label: t('ec.straighten'), onClick: () => { const r = bendEdge(room, i, 0); if (r) onChange(r); } }
          : {
            icon: wallArcIcon, label: t('ec.round'), onClick: () => {
              const r = roundEdge(room, i);
              if (r) onChange(r); else props.onToast(t('ec.cantRound'));
            },
          },
      ])}
    </>;
  }

  // ═══ Corner ═══
  if (selection.kind === 'corner') {
    const i = selection.index;
    const n = pts.length;
    const angle = cornerAngle(pts, i);
    const shown = Math.round(angle * 10) / 10;
    const offSquare = Math.min(Math.abs(angle - 90), Math.abs(angle - 270));
    const prevWall = edgeLabel(pts, (i - 1 + n) % n).replace(/ /g, '');
    const nextWall = edgeLabel(pts, i).replace(/ /g, '');
    const nudge = (dx: number, dy: number) => onChange(nudgeVertex(room, i, dx, dy));
    // Typed angle → where the corner would go; null when the walls would cross
    const typed = draft == null ? NaN : Math.round(parseFloat(draft) * 10) / 10;
    const target = typed > 0 && typed !== shown ? typed : null;
    const inRange = target == null || (target >= MIN_ANGLE && target <= 360 - MIN_ANGLE);
    const moved = target == null ? pts : inRange ? cornerPointsAtAngle(pts, i, target) : null;
    body = <>
      {head(gitCommitOutline, '#4C9AFF', `${t('ec.corner')} ${labels[i]}`,
        `${prevWall} ${u.cm(wallCm(pts, (i - 1 + n) % n))} · ${nextWall} ${u.cm(wallCm(pts, i))}`)}
      <div className="ecard__label">{t('ec.angle')}</div>
      {sizeField(shown, deg => {
        const m = cornerPointsAtAngle(pts, i, deg);
        if (m && m !== pts) onChange(reshapedRoom(room, m));
      }, moved == null, true, '°', 1, { valid: deg => deg >= MIN_ANGLE && deg <= 360 - MIN_ANGLE && cornerPointsAtAngle(pts, i, deg) != null })}
      <div className={`ecard__hint${moved == null ? ' ecard__hint--error' : ''}`}>
        {!inRange ? t('ec.angleRange', { min: MIN_ANGLE, max: 360 - MIN_ANGLE })
          : moved == null ? t('ec.angleError')
          : moved !== pts ? `${prevWall} ${u.cm(wallCm(pts, (i - 1 + n) % n))} → ${u.cm(wallCm(moved, (i - 1 + n) % n))} · ${nextWall} ${u.cm(wallCm(pts, i))} → ${u.cm(wallCm(moved, i))}`
          : t('ec.angleHint', { a: prevWall, b: nextWall })}
      </div>
      <button
        className="ecard__btn ecard__btn--wide ecard__btn--block"
        disabled={offSquare < 0.05 || offSquare > 30}
        onClick={() => { const r = squareCorner(room, i); if (r) { setDraft(null); onChange(r); } }}
      >
        {t('ec.makeSquare', { deg: angle > 180 ? 270 : 90 })}
      </button>
      <div className="ecard__label">{t('ec.nudge')}</div>
      <div className="ecard__row">
        <button className="ecard__btn" onClick={() => nudge(-1, 0)}><IonIcon icon={arrowBackOutline} /></button>
        <button className="ecard__btn" onClick={() => nudge(0, -1)}><IonIcon icon={arrowUpOutline} /></button>
        <button className="ecard__btn" onClick={() => nudge(0, 1)}><IonIcon icon={arrowDownOutline} /></button>
        <button className="ecard__btn" onClick={() => nudge(1, 0)}><IonIcon icon={arrowForwardOutline} /></button>
        {deleteBtn(() => { const r = deleteVertex(room, i); if (r) { onChange(r); close(); } }, n <= 3)}
      </div>
    </>;
  }

  // ═══ Diagonal ═══
  if (selection.kind === 'diagonal') {
    const { i, j } = selection;
    const key = diagonalKey(i, j);
    const cm = diagonalCm(pts, i, j);
    const fixing = shapeDiagonals(pts, key);
    const typed = draft == null ? NaN : u.imperial || u.prefs.metric === 'mm' ? (draft === lengthInput(cm, u.prefs) ? cm : parseLength(draft, u.prefs)) : Math.round(parseFloat(draft));
    const target = typed > 0 && typed !== cm ? typed : null;
    const reshaped = target != null ? reshapeByDiagonals(pts, fixing, { [key]: target }) : pts;
    const range = reshaped == null ? diagonalRangeCm(pts, fixing, {}, key) : null;
    body = <>
      {head(resizeOutline, '#F9A825', `${t('ec.diagonal')} ${labels[i]}–${labels[j]}`, t('ec.byDrawing', { cm: u.cm(cm) }))}
      <div className="ecard__label">{t('ec.measured')}</div>
      {sizeField(cm, () => { if (reshaped && reshaped !== pts) onChange(reshapedRoom(room, reshaped, fixing)); }, reshaped == null, false)}
      <div className={`ecard__hint${range ? ' ecard__hint--error' : ''}`}>
        {range ? t('diag.range', { min: u.cm(range[0]), max: u.cm(range[1]) }) : t('ec.diagHint')}
      </div>
      {actions([
        { icon: listOutline, label: t('ec.allDiagonals'), onClick: () => props.onOpenSection('diagonals') },
      ])}
    </>;
  }

  // ═══ Light ═══
  if (selection.kind === 'light') {
    const el = (room.lighting ?? []).find(e => e.id === selection.id)!;
    const item = el.catalogItem;
    const isPath = el.kind === 'path';
    const qty = el.kind === 'path' ? el.lengthM : 1;
    const unit = isPath ? u.lenU : t('mc.pcs');
    const rateOf = (l: LightingCatalogItem) => (isPath ? u.perLen(priceOf(l)) : priceOf(l));
    const same = props.lightings.filter(l => l.placement === (isPath ? 'path' : 'point'));
    const replace = (l: LightingCatalogItem) =>
      onChange({ lighting: (room.lighting ?? []).map(e => e.id === el.id ? { ...e, catalogItemId: l.id, catalogItem: { ...l } } : e) });
    const lightMark = (l: LightingCatalogItem) => <span className="ecard__symbol"><LightIcon type={l.type} color={l.color} size={20} /></span>;
    pick = {
      title: t('ec.type'),
      sub: isPath ? u.qty(qty) : undefined,
      options: same.map(l => ({
        id: l.id, title: l.title, mark: lightMark(l),
        price: `${money.price(rateOf(l))}/${unit}`, total: isPath ? `≈ ${money.fmt(priceOf(l) * qty)}` : undefined,
      })),
      selectedId: el.catalogItemId,
      onPick: id => { const l = same.find(x => x.id === id); if (l) replace(l); },
    };
    body = <>
      {head(isPath ? analyticsOutline : bulbOutline, '#F9A825', item.title,
        isPath ? `${u.qty(qty)} · ${money.price(rateOf(item))}/${unit}` : `${money.price(priceOf(item))} + ${t('mat.install')} ${money.price(installOf(item))}`)}
      {same.length > 1 && selectRow(t('ec.type'), lightMark(item), item.title, `${money.price(rateOf(item))}/${unit}`)}
      <div className="ecard__price">
        <span>{isPath ? `${u.qty(qty)} × ${money.price(rateOf(item))}` : `1 ${t('mc.pcs')} × ${money.price(priceOf(item))}`}</span>
        <b>{money.fmt(priceOf(item) * qty)}</b>
      </div>
      {!isPath && <>
        {(() => {
          // its two set-out numbers — the same as on the scales, which the card may cover
          if (item.type === 'track_spot' || pts.length < 3) return null;
          const f = pickFrame(pts, (room.lighting ?? []).flatMap(e => e.kind === 'point' && e.catalogItem.type !== 'track_spot' ? [{ x: e.x, y: e.y }] : []));
          if (!f) return null;
          const n = pts.length, c = frameCoords(f, el);
          const wallV = edgeLabel(pts, (f.corner - 1 + n) % n).replace(/ /g, ''), wallU = edgeLabel(pts, f.corner).replace(/ /g, '');
          return <>
            <div className="ecard__label">{t('ec.toWalls')}</div>
            <div className="ecard__hint">{`${wallV} ${u.cm(c.u)} · ${wallU} ${u.cm(c.v)}`}</div>
          </>;
        })()}
        <div className="ecard__label">{t('ec.nudge')}</div>
        <div className="ecard__row">
          <button className="ecard__btn" onClick={() => onChange(nudgeLight(room, el.id, -1, 0))}><IonIcon icon={arrowBackOutline} /></button>
          <button className="ecard__btn" onClick={() => onChange(nudgeLight(room, el.id, 0, -1))}><IonIcon icon={arrowUpOutline} /></button>
          <button className="ecard__btn" onClick={() => onChange(nudgeLight(room, el.id, 0, 1))}><IonIcon icon={arrowDownOutline} /></button>
          <button className="ecard__btn" onClick={() => onChange(nudgeLight(room, el.id, 1, 0))}><IonIcon icon={arrowForwardOutline} /></button>
          {deleteBtn(() => { onChange({ lighting: (room.lighting ?? []).filter(e => e.id !== el.id) }); close(); })}
        </div>
      </>}
      {/* a run has no arrows — its delete stays a full button */}
      {isPath && actions([
        {
          icon: trashOutline, label: t('common.delete'), danger: true,
          onClick: () => { onChange({ lighting: (room.lighting ?? []).filter(e => e.id !== el.id) }); close(); },
        },
      ])}
    </>;
  }

  // ═══ Niche ═══
  if (selection.kind === 'niche') {
    const el = (room.selectedNiches ?? []).find(e => e.id === selection.id)!;
    const path = el.kind === 'path' ? el : null;
    const wall = el.kind === 'wall' ? el : null;
    const cross = el.kind === 'cross' ? el : null;
    const inside = el.kind === 'inside' ? el : null;
    const m = nicheMetrics(room, el) ?? { lengthM: 0, curveM: 0, turns: 0, caps: 0 };
    const lengthM = m.lengthM;
    const nc = el.niche;
    const same = props.niches.filter(x => x.unit === 'perimeter');
    const remove = () => onChange({ selectedNiches: (room.selectedNiches ?? []).filter(e => e.id !== el.id) });
    const replace = (next: RoomNicheElement) =>
      onChange({ selectedNiches: (room.selectedNiches ?? []).map(e => e.id === el.id ? next : e) });
    const patch = (p: Partial<Omit<RoomNichePath, 'kind' | 'points'> & Omit<RoomNicheWall, 'kind'> & Omit<RoomNicheCross, 'kind'> & Omit<RoomNicheInside, 'kind' | 'points'>>) => replace({ ...el, ...p } as RoomNicheElement);
    const freeEnds = path ? nicheFreeEnds(pts, path.points).filter(Boolean).length : 0;
    const cornice = hasCornice(el);
    const cost = nicheCost(room, el, pricing);
    const capRate = cost.parts.find(p => p.part === 'caps')?.rate ?? pricing?.overrides[nicheCapId(el.nicheId)]?.price ?? nc.priceCap ?? 0;
    const partText = (p: NicheCostPart) =>
      p.part === 'length' ? `${u.qty(p.qty)} × ${money.price(u.perLen(p.rate))}`
      : p.part === 'corners' ? `${p.qty} ${t('sum.cornersShort')} × ${money.price(p.rate)}`
      : p.part === 'caps' ? `${p.qty} ${t('nc.capsShort')} × ${money.price(p.rate)}`
      : p.part === 'curve' ? `${t('nc.curve')} ${u.qty(p.qty)} × ${money.price(u.perLen(p.rate))}`
      : `${t('nc.cornice')} ${u.qty(p.qty)} × ${money.price(u.perLen(p.rate))}`;
    // LED strip in the niche: tied to it, so it follows the niche's line and length
    const light = nicheLight(room, el.id);
    const canLight = el.kind !== 'count' && nicheStripLine(room, el) != null;
    // one place for the light in the niche: «none» or any line light of the price list
    const strips = props.lightings.filter(l => l.placement === 'path');
    const stripMark = (l: LightingCatalogItem) => <span className="ecard__symbol"><LightIcon type={l.type} color={l.color} size={20} /></span>;
    const pickLight = (id: string | null) => {
      const l = id ? strips.find(x => x.id === id) : null;
      if (!l) { onChange({ lighting: setNicheLight(room, el, null).lighting }); return; }
      if (light) onChange({ lighting: (room.lighting ?? []).map(e => e.id === light.id ? { ...e, catalogItemId: l.id, catalogItem: { ...l } } : e) });
      else onChange({ lighting: setNicheLight(room, el, l).lighting });
    };
    stripPick = {
      title: t('nc.lightIn'),
      sub: u.qty(light?.lengthM ?? lengthM),
      options: strips.map(l => ({
        id: l.id, title: l.title, mark: stripMark(l),
        price: `${money.price(u.perLen(priceOf(l)))}/${u.lenU}`, total: `≈ ${money.fmt(priceOf(l) * (light?.lengthM ?? lengthM))}`,
      })),
      selectedId: light?.catalogItemId ?? null,
      noneLabel: t('nc.noLight'),
      onPick: pickLight,
    };
    const openLightPicker = (e: React.MouseEvent<HTMLElement>) => {
      if (!strips.length && !light) { props.onToast(t('nc.noStrip')); return; }
      openPicker('strip', e.currentTarget);
    };
    const lightCost = light ? priceOf(light.catalogItem) * light.lengthM : 0;
    const n = pts.length;
    const chainName = wall ? `${labels[wall.edges[0]]}–${labels[(wall.edges[wall.edges.length - 1] + 1) % n]}` : '';
    const wallName = (e: number) => `${labels[e]}–${labels[(e + 1) % n]}`;
    const sub = [
      wall ? `${t('mat.wall')} ${chainName}` : null,
      cross ? t('nc.acrossFrom', { a: wallName(cross.a.edge), b: wallName(cross.b.edge) }) : null,
      inside ? `${t(inside.shape === 'points' ? 'nc.contour' : `nc.shape_${inside.shape}`)} ${t('nc.inside')}` : null,
      u.qty(lengthM),
      m.caps ? `${m.caps} ${t('nc.capsShort')}` : null,
      m.turns ? `${m.turns} ${t('sum.cornersShort')}` : null,
    ].filter(Boolean).join(' · ');
    pick = {
      title: t('ec.type'),
      sub: u.qty(lengthM),
      options: same.map(x => ({
        id: x.id, title: x.title, mark: lineMark(NICHE_COLOR),
        price: `${money.price(u.perLen(priceOf(x)))}/${u.lenU}`, total: `≈ ${money.fmt(priceOf(x) * lengthM)}`,
      })),
      selectedId: el.nicheId,
      onPick: id => {
        const x = same.find(y => y.id === id);
        if (x) patch({ nicheId: x.id, niche: { ...x } });
      },
    };

    // Where a wall niche stands: its sizes from the corners
    let placement: React.ReactNode = null;
    if (cross) {
      // each end: its gap to both corners of its wall — one follows the other
      const endFields = (end: 'a' | 'b') => {
        const w = cross[end], len = wallLengthCm(pts, w.edge);
        const startName = labels[w.edge], endName = labels[(w.edge + 1) % n];
        return <>
          <div className="ecard__label">{t('mat.wall')} {startName}–{endName}</div>
          <div className="ecard__nums ecard__nums--two">
            <NumField label={t('nc.fromCorner', { c: startName })} value={w.cm} onCommit={v => replace(setCrossEnd(room, cross, end, v))} />
            <NumField label={t('nc.toCorner', { c: endName })} value={len - w.cm} onCommit={v => replace(setCrossEnd(room, cross, end, len - v))} />
          </div>
        </>;
      };
      const width = crossWidthCm(cross);
      placement = <>
        {endFields('a')}
        {endFields('b')}
        <div className="ecard__label">{t('nc.width')}</div>
        <div className="ecard__chips">
          {DEPTH_OPTIONS.map(d => (
            <button key={d} className={`ecard__chip${width === d ? ' ecard__chip--on' : ''}`} onClick={() => patch({ widthCm: d })}>
              {u.cm(d)}
            </button>
          ))}
          <div className="ecard__chip-field">
            {DEPTH_OPTIONS.includes(width)
              ? <NumField value={width} placeholder={t('nc.depthOther')} onCommit={v => patch({ widthCm: clampDepth(v) })} />
              : <NumField value={width} accent onCommit={v => patch({ widthCm: clampDepth(v) })} />}
          </div>
        </div>
        <div className="ecard__hint">{t('nc.crossHint', { n: crossCorners(room, cross) })}</div>
      </>;
    }
    if (inside) {
      // what a tape measure gives: its sizes and its gaps to two walls (to its edge)
      const put = (next: RoomNicheInside) => { if (insideFits(room, next)) replace(next); else props.onToast(t('nc.noFit')); };
      const size = insideSizes(inside);
      const gaps = gapWalls(room, inside);
      placement = <>
        <div className={`ecard__nums${inside.shape === 'rect' ? ' ecard__nums--two' : ''}`}>
          {inside.shape === 'circle' && (
            <NumField label={t('nc.diameter')} value={size.d} accent onCommit={v => put(setInsideSizes(inside, { d: v }))} />
          )}
          {inside.shape === 'rect' && <>
            <NumField label={t('ec.length')} value={size.length} accent onCommit={v => put(setInsideSizes(inside, { length: v }))} />
            <NumField label={t('nc.width')} value={size.width} accent onCommit={v => put(setInsideSizes(inside, { width: v }))} />
          </>}
          {inside.shape !== 'rect' && gaps.map(e => (
            <NumField key={e} label={t('nc.fromWall', { w: wallName(e) })} value={wallGapCm(room, inside, e)} onCommit={v => put(setWallGap(room, inside, e, v))} />
          ))}
        </div>
        {inside.shape === 'rect' && (
          <div className="ecard__nums ecard__nums--two ecard__nums--next">
            {gaps.map(e => (
              <NumField key={e} label={t('nc.fromWall', { w: wallName(e) })} value={wallGapCm(room, inside, e)} onCommit={v => put(setWallGap(room, inside, e, v))} />
            ))}
          </div>
        )}
        <div className="ecard__chips ecard__chips--acts">
          <CentreChip centred={isCentred(room, inside)} label={t('nc.toCentre')} onCentre={() => put(centreInside(room, inside))} />
          {inside.shape === 'rect' && <button className="ecard__chip" onClick={() => put(turnInside(inside))}>{t('nc.turn')}</button>}
        </div>
        {inside.shape === 'points' && <div className="ecard__hint">{t('nc.pointsEdit')}</div>}
        <div className="ecard__hint">{t('nc.insideHint', { n: m.turns })}</div>
      </>;
    }
    if (wall) {
      const { from, to, total } = nicheSpan(room, wall);
      const startName = labels[wall.edges[0]], endName = labels[(wall.edges[wall.edges.length - 1] + 1) % n];
      const walls = (side: 'start' | 'end', delta: 1 | -1) => {
        const next = changeNicheWalls(room, wall, side, delta);
        if (next) replace(next); else props.onToast(t('nc.noMoreWalls'));
      };
      placement = <>
        <div className="ecard__nums">
          <NumField label={t('nc.fromCorner', { c: startName })} value={from} onCommit={v => replace(setNicheSizes(room, wall, { start: v }))} />
          <NumField label={t('ec.length')} value={to - from} accent onCommit={v => replace(setNicheSizes(room, wall, { length: v }))} />
          <NumField label={t('nc.toCorner', { c: endName })} value={total - to} onCommit={v => replace(setNicheSizes(room, wall, { end: v }))} />
        </div>
        <div className="ecard__label">{t('nc.depth')}</div>
        <div className="ecard__chips">
          {DEPTH_OPTIONS.map(d => (
            <button key={d} className={`ecard__chip${wall.depthCm === d ? ' ecard__chip--on' : ''}`} onClick={() => patch({ depthCm: d })}>
              {u.cm(d)}
            </button>
          ))}
          {/* any other depth — a deep plasterboard box, several curtain rows */}
          <div className="ecard__chip-field">
            {DEPTH_OPTIONS.includes(wall.depthCm)
              ? <NumField value={wall.depthCm} placeholder={t('nc.depthOther')} onCommit={v => patch({ depthCm: clampDepth(v) })} />
              : <NumField value={wall.depthCm} accent onCommit={v => patch({ depthCm: clampDepth(v) })} />}
          </div>
        </div>
        <div className="ecard__label">{t('nc.walls', { n: wall.edges.length })}</div>
        <div className="ecard__chips">
          <button className="ecard__chip" onClick={() => walls('start', 1)}>+ {t('nc.wallBefore', { c: startName })}</button>
          <button className="ecard__chip" onClick={() => walls('end', 1)}>+ {t('nc.wallAfter', { c: endName })}</button>
          {(from > 0.5 || total - to > 0.5) && (
            <button className="ecard__chip" onClick={() => patch({ startCm: 0, endCm: 0 })}>{t('nc.wholeWall')}</button>
          )}
          {wall.edges.length > 1 && <>
            <button className="ecard__chip" onClick={() => walls('start', -1)}>−</button>
            <button className="ecard__chip" onClick={() => walls('end', -1)}>−</button>
          </>}
        </div>
      </>;
    }

    body = <>
      {head(albumsOutline, NICHE_COLOR, nc.title, sub)}
      {same.length > 1 && selectRow(t('ec.type'), lineMark(NICHE_COLOR), nc.title, `${money.price(u.perLen(priceOf(nc)))}/${u.lenU}`)}
      {placement}
      {path && <>
        <div className="ecard__label">{t('nc.caps')}</div>
        <div className="ecard__row">
          <button className="ecard__btn" disabled={m.caps <= 0} onClick={() => patch({ caps: m.caps - 1 })}>−</button>
          <div className="ecard__count">
            <b>{m.caps}</b> {t('unit.pcs')}
            {capRate > 0 && <span> · {money.price(capRate)}/{t('unit.pcs')}</span>}
          </div>
          <button className="ecard__btn" disabled={m.caps >= 2} onClick={() => patch({ caps: m.caps + 1 })}>+</button>
        </div>
        <div className="ecard__hint">{t(freeEnds ? 'nc.capsHintFree' : 'nc.capsHintWall', { n: freeEnds })}</div>
      </>}
      {nc.type === 'cornice' && (
        <button className={`ecard__toggle${cornice ? ' ecard__toggle--on' : ''}`} onClick={() => patch({ cornice: !cornice })}>
          <span>{t('nc.corniceOurs')}</span>
          <span className="ecard__toggle-knob" />
        </button>
      )}
      {canLight && <>
        <div className={`ecard__label${light ? '' : ' ecard__label--select'}`}>{t('nc.lightIn')}</div>
        <div className="ecard__light-row">
          <button className="ecard__select" onClick={openLightPicker}>
            {light ? stripMark(light.catalogItem) : <span className="ecard__symbol"><LightIcon type="strip" color="#8a8fa8" size={20} /></span>}
            <span className={`ecard__select-title${light ? '' : ' ecard__select-title--none'}`}>{light ? light.catalogItem.title : t('nc.noLight')}</span>
            <IonIcon icon={chevronForwardOutline} className="ecard__select-chevron" />
          </button>
          {light && (
            <NumField value={light.lengthM * 100} accent={light.lengthSet}
              padLabel={t('nc.lightLength', { title: light.catalogItem.title })}
              onCommit={v => onChange({ lighting: setNicheLightLength(room, light.id, v > 0 ? v / 100 : null).lighting })} />
          )}
        </div>
        {light && (
          <div className="ecard__hint">
            {light.lengthSet ? <>
              {t('nc.lengthByHand')} · <button className="ecard__link" onClick={() => onChange({ lighting: setNicheLightLength(room, light.id, null).lighting })}>{t('nc.stripWhole')}</button>
            </> : t('nc.stripHint')}
          </div>
        )}
      </>}
      {light ? (
        <div className="ecard__price ecard__price--lines">
          <div><span>{t('nc.nichePart')} · {cost.parts.map(partText).join(' + ')}</span><span>{money.fmt(cost.total)}</span></div>
          <div><span>{light.catalogItem.title} · {u.qty(light.lengthM)} × {money.price(u.perLen(priceOf(light.catalogItem)))}</span><span>{money.fmt(lightCost)}</span></div>
          <div className="ecard__price-sum"><span>{t('nc.total')}</span><b>{money.fmt(cost.total + lightCost)}</b></div>
        </div>
      ) : (
        <div className="ecard__price">
          <span>{cost.parts.map(partText).join(' + ')}</span>
          <b>{money.fmt(cost.total)}</b>
        </div>
      )}
      {actions([
        ...(inside ? [
          ...(inside.shape !== 'points' ? [{ icon: gitNetworkOutline, label: t('nc.toPoints'), onClick: () => patch({ shape: 'points' }) }] : []),
          { icon: copyOutline, label: t('nc.copy'), onClick: () => {
            const c = copyInside(inside);
            if (!insideFits(room, c)) { props.onToast(t('nc.noFit')); return; }
            onChange({ selectedNiches: [...(room.selectedNiches ?? []), c] });
            onSelect({ kind: 'niche', id: c.id });
          } },
        ] : []),
        { icon: trashOutline, label: t('common.delete'), danger: true, onClick: () => { remove(); close(); } },
      ])}
    </>;
  }

  // ═══ Fabric ═══
  if (selection.kind === 'fabric') {
    const fabric = room.fabric;
    pick = {
      title: t('ec.fabric'),
      sub: u.area(room.areaSqm),
      options: props.fabrics.map(f => ({
        id: f.id, title: f.title, mark: swatch(f.color),
        price: `${money.price(u.perArea(priceOf(f)))}/${u.areaU}`, total: `≈ ${money.fmt(priceOf(f) * room.areaSqm)}`,
      })),
      selectedId: room.fabricId,
      onPick: id => { const f = props.fabrics.find(x => x.id === id); if (f) onChange({ fabricId: f.id, fabric: { ...f } }); },
    };
    body = <>
      {head(layersOutline, '#4C9AFF', fabric ? fabric.title : t('mat.tabFabric'),
        `${u.area(room.areaSqm)} · ${u.len(room.perimeterM)} · ${t('re.corners')}: ${countRealCorners(pts)}`)}
      {props.fabrics.length > 0 && selectRow(
        t('ec.fabric'),
        fabric ? swatch(fabric.color) : null,
        fabric ? fabric.title : t('rs.notSelected'),
        fabric ? `${money.price(u.perArea(priceOf(fabric)))}/${u.areaU}` : '',
      )}
      {fabric && (
        <div className="ecard__price">
          <span>{u.area(room.areaSqm)} × {money.price(u.perArea(priceOf(fabric)))}</span>
          <b>{money.fmt(priceOf(fabric) * room.areaSqm)}</b>
        </div>
      )}
    </>;
  }

  return (
    <div className={`ecard${typing ? ' ecard--typing' : ''}`} ref={rootRef}>
      <div className="ecard__handle" />
      {body}
      {pickerOpen?.kind === 'main' && pick && <PickerMenu spec={pick} anchor={pickerOpen.rect} onClose={closePicker} />}
      {pickerOpen?.kind === 'strip' && stripPick && <PickerMenu spec={stripPick} anchor={pickerOpen.rect} onClose={closePicker} />}
    </div>
  );
};

/** A size in cm typed in place; applied on Enter or when the field loses focus */
const NumField: React.FC<{
  label?: string; value: number; accent?: boolean; onCommit: (cm: number) => void;
  /** show an empty field with this hint instead of the value (it's picked elsewhere, e.g. by a chip) */
  placeholder?: string;
  /** what the number pad says when the field has no label of its own */
  padLabel?: string;
}> = ({ label, value, accent, onCommit, placeholder, padLabel }) => {
  const u = useUnits();
  const [draft, setDraft] = useState<string | null>(null);
  const shown = Math.round(value);
  const shownText = lengthInput(value, u.prefs);
  const commit = () => {
    if (draft == null) return;
    const v = parseLength(draft, u.prefs);
    setDraft(null);
    if (Number.isFinite(v) && v >= 0 && (u.imperial || u.prefs.metric === 'mm' ? draft !== shownText : Math.round(v) !== shown)) onCommit(v);
  };
  return (
    <div className="ecard__num">
      {label && <div className="ecard__num-label">{label}</div>}
      <label className={`ecard__field${accent ? ' ecard__field--accent' : ''}${draft != null ? ' ecard__field--active' : ''}`}>
        <NumInput
          sticky group="ecard"
          length
          label={`${label ?? padLabel ?? placeholder ?? ''}, ${u.fieldU}`.replace(/^, /, '')}
          value={draft ?? (placeholder ? '' : shownText)}
          placeholder={placeholder}
          onChange={setDraft}
          onBlur={commit}
          onEscape={() => setDraft(null)}
        />
        <span className="ecard__unit">{u.fieldU}</span>
      </label>
    </div>
  );
};

/** All choices for the picked element: a popover at the tapped row, the same as a wall's profile in the section */
const PickerMenu: React.FC<{ spec: PickSpec; anchor: DOMRect; onClose: () => void }> = ({ spec, anchor, onClose }) => {
  const { t } = useT();
  const [q, setQ] = useState('');
  const choose = (id: string | null) => { onClose(); spec.onPick(id); };
  // Hardware «back» closes the list instead of leaving the page
  useEffect(() => {
    const onBack = (e: Event) => {
      (e as CustomEvent).detail.register(150, onClose);
    };
    document.addEventListener('ionBackButton', onBack);
    return () => document.removeEventListener('ionBackButton', onBack);
  }, [onClose]);
  const pos = usePopoverStyle(anchor, Math.min(Math.max(anchor.width, 260), window.innerWidth - 16));
  const shown = spec.options.filter(o => matches(q, o.title));
  return createPortal(
    <div className="spanel-menu" style={{ '--accent': '#F9A825' } as React.CSSProperties}>
      <div className="spanel-menu__backdrop spanel-menu__backdrop--dim" onClick={onClose} />
      <div className="spanel-menu__panel spanel-menu__panel--list" style={pos}>
        <div className="spanel-menu__title">{spec.title}{spec.sub && ` · ${spec.sub}`}</div>
        {spec.options.length > SEARCH_FROM && <div className="spanel-menu__search"><Search value={q} onChange={setQ} /></div>}
        <div className="spanel-menu__scroll">
          {q && shown.length === 0 && <Empty text={t('proj.noResults')} />}
          {shown.map(o => (
            <button key={o.id} className={`spanel-menu__item${o.id === spec.selectedId ? ' spanel-menu__item--on' : ''}`} onClick={() => choose(o.id)}>
              <span className="spanel-menu__sym">{o.mark}</span>
              <span className="spanel-menu__label">{o.title}</span>
              <small className="spanel-menu__price">{o.price}</small>
              {o.id === spec.selectedId && <IonIcon icon={checkmarkOutline} className="spanel-menu__check" />}
            </button>
          ))}
          {spec.noneLabel && !q && (
            <button className={`spanel-menu__item${spec.selectedId == null ? ' spanel-menu__item--on' : ''}`} onClick={() => choose(null)}>
              <span className="spanel-menu__sym"><span className="spanel-menu__line spanel-menu__line--none" /></span>
              <span className="spanel-menu__label">{spec.noneLabel}</span>
              {spec.selectedId == null && <IonIcon icon={checkmarkOutline} className="spanel-menu__check" />}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};

/**
 * «По центру комнаты»: lit only while the niche really is in the middle. Every tap presses in,
 * like the drawing's «Центр»; a tap when it's already there pulses, so it's plain the tap was taken.
 */
const CentreChip: React.FC<{ centred: boolean; label: string; onCentre: () => void }> = ({ centred, label, onCentre }) => {
  const [pulse, setPulse] = useState(0);
  return (
    <button
      key={pulse}
      className={`ecard__chip ecard__chip--press${centred ? ' ecard__chip--on' : ''}${pulse ? ' ecard__chip--pulse' : ''}`}
      aria-pressed={centred}
      onClick={() => { if (centred) setPulse(p => p + 1); else onCentre(); }}
    >
      {centred ? '✓ ' : ''}{label}
    </button>
  );
};

export default ElementCard;
