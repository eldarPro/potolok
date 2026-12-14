import React, { useEffect, useState, useRef } from 'react';
import { useUnits } from '../lib/useUnits';
import { useMoney } from '../lib/money';
import {
  IonPage, IonHeader, IonToolbar,
  IonButtons, IonBackButton, IonButton, IonIcon,
  useIonToast, useIonViewWillEnter, useIonViewWillLeave, useIonRouter,
} from '@ionic/react';
import {
  chevronBackOutline, closeOutline, ellipsisVerticalOutline,
  createOutline, sparklesOutline, refreshOutline, trashOutline,
} from 'ionicons/icons';
import { useParams } from 'react-router-dom';
import { getProject, saveRoomInProject, removeRoomFromProject, loadProfiles, loadInserts, loadLightings, loadNiches, loadFabrics, loadAccessories, loadServices, upsertAccessory, upsertService } from '../lib/storage';
import { syncNicheLights } from '../lib/nicheLight';
import { uuid } from '../lib/uuid';
import { Project, Room, CatalogItem, RoomProfileSegment, LightingCatalogItem, RoomLightingPoint, RoomLightingPath, NicheItem, RoomNicheElement, WallPoint, InsideShape, Accessory, AdditionalService, InsertItem } from '../types';
import CeilingCanvas, { CanvasSelection, selectionKey } from '../components/CeilingCanvas';
import ElementCard from '../components/ElementCard';
import RoomSheet from '../components/RoomSheet';
import SectionPanel, { PanelSection } from '../components/SectionPanel';
import { useBilling } from '../components/BillingProvider';
import { changesDrawing } from '../lib/billing';
import BluetoothMeasureModal from '../components/BluetoothMeasureModal';
import ManualMeasureModal from '../components/ManualMeasureModal';
import { edgeLengthM, dist, pxToMeters, Point } from '../lib/geometry';
import { isStraightWall } from '../lib/nicheGeometry';
import { newWallNiche, newCrossNiche } from '../lib/nicheEdit';
import { newInsideNiche, newPointsNiche, newLineNiche, fitInsideShrunk } from '../lib/nicheInside';
import { roomDiagonals, diagonalKey } from '../lib/diagonals';
import { useT } from '../lib/i18n';
import { useConfirm, usePrompt } from '../components/Dialogs';
import './RoomEditor.css';
import { useWideLayout } from '../components/useWideLayout';
import { useUndoHistory } from '../components/useUndoHistory';
import { APPLIED_EVENT } from '../lib/dataEvents';

/** Small outline of a niche shape for the placing bar */
const ShapeMark: React.FC<{ shape: InsideShape }> = ({ shape }) => (
  <svg width="24" height="20" viewBox="0 0 24 20" fill="none" stroke="currentColor" strokeWidth="2">
    {shape === 'circle' ? <circle cx="12" cy="10" r="7.5" />
      : shape === 'rect' ? <rect x="2" y="5" width="20" height="10" rx="1" />
      : <path d="M3 17 L6 4 L18 3 Q23 11 15 17 Z" strokeLinejoin="round" />}
  </svg>
);

const RoomEditor: React.FC = () => {
  const { t } = useT();
  const money = useMoney();
  const u = useUnits();
  const wideLayout = useWideLayout();
  const { projectId, roomId } = useParams<{ projectId: string; roomId: string }>();
  const router = useIonRouter();
  const [presentToast] = useIonToast();
  const [project, setProject] = useState<Project | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [profiles, setProfiles] = useState<CatalogItem[]>([]);
  const [inserts, setInserts] = useState<InsertItem[]>([]);
  const [lightings, setLightings] = useState<LightingCatalogItem[]>([]);
  const [fabrics, setFabrics] = useState<CatalogItem[]>([]);
  const [niches, setNiches] = useState<NicheItem[]>([]);
  const [accessories, setAccessories] = useState<Accessory[]>([]);
  const [services, setServices] = useState<AdditionalService[]>([]);
  // The room section open under the drawing; the drawing is its preview:
  // `focus` is what's highlighted there, `preview` the typed, unapplied shape
  const [section, setSection] = useState<PanelSection | null>(null);
  const [focus, setFocus] = useState<CanvasSelection | null>(null);
  // when the diagonals panel last opened by itself after an outline was closed
  const diagAutoOpened = useRef(0);
  // the diagonals panel was opened by finishing an outline (not by the button): it shows «Все верно» once
  const [diagAfterDraw, setDiagAfterDraw] = useState(false);
  const [preview, setPreview] = useState<Point[] | null>(null);
  const [panelExpanded, setPanelExpanded] = useState(false);
  // a not-yet-applied change beyond the outline (a wall split: new corner + profiles)
  const [previewRoom, setPreviewRoom] = useState<Partial<Room> | null>(null);
  // the wall being split — a sub-page of the profiles section
  const [splitWall, setSplitWall] = useState<number | null>(null);
  useEffect(() => {
    setFocus(null); setPreview(null); setPreviewRoom(null);
    if (section !== 'profile') setSplitWall(null);
    if (section !== 'diagonals') setDiagAfterDraw(false);
  }, [section]);

  // The element picked on the drawing — its card replaces the room panel
  const [selection, setSelection] = useState<CanvasSelection | null>(null);
  const [cardHeight, setCardHeight] = useState(0);
  const bodyRef = useRef<HTMLDivElement>(null);

  const roomHistory = useUndoHistory<Room>();

  const [placingLighting, setPlacingLighting] = useState<LightingCatalogItem | null>(null);
  const [lightingPathPts, setLightingPathPts] = useState<{ x: number; y: number }[]>([]);
  const [pathRedoStack, setPathRedoStack] = useState<{ x: number; y: number }[]>([]);
  // IDs of lights placed in the current session (for cancel to remove them)
  const [lightingSessionIds, setLightingSessionIds] = useState<Set<string>>(new Set());

  const [placingNiche, setPlacingNiche] = useState<NicheItem | null>(null);
  // Placing a niche across the room (two taps) rather than along a wall, and its first end
  const [nicheCross, setNicheCross] = useState(false);
  const [crossStart, setCrossStart] = useState<WallPoint | null>(null);
  // ...or inside the room, clear of the walls: its shape, and the points of a contour being drawn
  const [nicheInside, setNicheInside] = useState<InsideShape | null>(null);
  const [insidePts, setInsidePts] = useState<{ x: number; y: number }[]>([]);
  useEffect(() => { if (!placingNiche) { setCrossStart(null); setInsidePts([]); } }, [placingNiche]);
  const setNicheMode = (mode: 'along' | 'across' | InsideShape) => {
    setNicheCross(mode === 'across');
    setNicheInside(mode === 'along' || mode === 'across' ? null : mode);
    setCrossStart(null);
    setInsidePts([]);
  };

  const [menuOpen, setMenuOpen] = useState(false);
  const prompt = usePrompt();
  const confirm = useConfirm();
  const [bluetoothOpen, setBluetoothOpen] = useState(false);
  const [manualMeasureOpen, setManualMeasureOpen] = useState(false);
  // after the trial an old room keeps its outline: lights, fabric and the rest still change
  const { locked, open: openPlans } = useBilling();
  const refuseDrawing = () => openPlans('editDrawing');

  const canvasContainerRef = useRef<HTMLDivElement>(null);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const [canvasKey, setCanvasKey] = useState(0);

  /** the project's updatedAt as this screen last read or wrote it: tells a change from another phone */
  const storedAt = useRef<string | null>(null);
  const load = () => {
    const p = getProject(projectId);
    if (!p) return;
    setProject(p);
    storedAt.current = p.updatedAt;
    setRoom(p.rooms.find(r => r.id === roomId) ?? null);
    setProfiles(loadProfiles());
    setInserts(loadInserts());
    setLightings(loadLightings());
    setFabrics(loadFabrics());
    setNiches(loadNiches());
    setAccessories(loadAccessories());
    setServices(loadServices());
  };

  useEffect(() => {
    load();
    roomHistory.reset();
  }, [projectId, roomId]);

  // Sync brought changes: the rest of the project is taken at once (saving merges
  // into it anyway); a change of this very room is the master's call.
  useEffect(() => {
    const onApplied = async () => {
      const p = getProject(projectId);
      if (!p || p.updatedAt === storedAt.current) return;
      setProject(p);
      storedAt.current = p.updatedAt;
      const theirs = p.rooms.find(r => r.id === roomId) ?? null;
      if (!theirs || JSON.stringify(theirs) === JSON.stringify(roomRef.current)) return;
      const take = await confirm({
        title: t('re.remoteTitle'), message: t('re.remoteMsg'), confirmText: t('re.remoteTake'), tone: 'warning', dark: true,
      });
      if (take) { roomHistory.record(roomRef.current ?? theirs); setRoom(theirs); }
      else if (roomRef.current) {
        const saved = saveRoomInProject(projectId, roomRef.current);
        if (saved) { setProject(saved); storedAt.current = saved.updatedAt; }
      }
    };
    window.addEventListener(APPLIED_EVENT, onApplied);
    return () => window.removeEventListener(APPLIED_EVENT, onApplied);
    // confirm and t are stable per language; the room is read through roomRef
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, roomId]);
  // The outline can change on another page (diagonals). Coming back, record the
  // shape we had as an undo step so «Отменить» can return to it.
  const roomRef = useRef<Room | null>(null);
  roomRef.current = room;
  // the section that sent us to the price list — reopened on the way back
  const reopenSection = useRef<PanelSection | null>(null);
  useIonViewWillEnter(() => {
    const before = roomRef.current;
    const after = getProject(projectId)?.rooms.find(r => r.id === roomId);
    if (before && after && before.id === after.id &&
        JSON.stringify(before.points) !== JSON.stringify(after.points)) {
      roomHistory.record(before);
    }
    load();
    if (reopenSection.current) { setSection(reopenSection.current); reopenSection.current = null; }
  });

  // Set up ResizeObserver after room is loaded (ref is null until JSX renders)
  useEffect(() => {
    if (!room) return;
    const el = canvasContainerRef.current;
    if (!el) return;
    const measure = () => {
      if (el.clientWidth > 0 && el.clientHeight > 0)
        setCanvasSize({ width: el.clientWidth, height: el.clientHeight });
    };
    const obs = new ResizeObserver(measure);
    obs.observe(el);
    measure();
    return () => obs.disconnect();
  }, [room?.id]);

  useEffect(() => { setLightingPathPts([]); setPathRedoStack([]); }, [placingLighting?.id]);
  useIonViewWillLeave(() => {
    setPlacingLighting(null);
    setLightingPathPts([]);
    setPathRedoStack([]);
    setLightingSessionIds(new Set());
    setPlacingNiche(null);
    setSection(null);
  });

  if (!project || !room) return null;

  // A selection outlives what it points at after undo, delete or a redraw — drop it then
  const liveSelection = ((): CanvasSelection | null => {
    const s = selection;
    if (!s || room.areaSqm === 0 || placingLighting || placingNiche || section) return null;
    const n = room.points.length;
    if (s.kind === 'corner' || s.kind === 'wall') return s.index < n ? s : null;
    if (s.kind === 'diagonal') {
      const key = diagonalKey(s.i, s.j);
      return roomDiagonals(room.points).some(d => d.key === key) ? s : null;
    }
    if (s.kind === 'light') return (room.lighting ?? []).some(e => e.id === s.id) ? s : null;
    if (s.kind === 'niche') return (room.selectedNiches ?? []).some(e => e.id === s.id && e.kind !== 'count') ? s : null;
    return s;
  })();
  // Part of the canvas the card hides: everything above the room panel it covers
  const panelHeight = (bodyRef.current?.clientHeight ?? 0) - canvasSize.height;
  const obscuredBottom = liveSelection && !wideLayout ? Math.max(0, cardHeight - panelHeight) : 0;

  const handleVertexDragStart = () => roomHistory.beginGesture(room);
  const handleVertexDragEnd = () => roomHistory.endGesture();

  const saveToProject = (r: Room) => {
    const proj = saveRoomInProject(projectId, r);
    if (proj) { setProject(proj); storedAt.current = proj.updatedAt; }
  };

  const showSnapshot = (r: Room | null) => {
    if (!r) return;
    if (locked && changesDrawing(room, r)) { refuseDrawing(); return; }
    setRoom(r);
    saveToProject(r);
  };
  const handleUndo = () => showSnapshot(roomHistory.undo(room));
  const handleRedo = () => showSnapshot(roomHistory.redo(room));

  const updateRoom = (partial: Partial<Room>) => {
    // the canvas refuses on its own; this catches wall lengths, measures and anything else
    if (locked && changesDrawing(room, partial)) { refuseDrawing(); setCanvasKey(k => k + 1); return; }
    if (!roomHistory.inGesture()) {
      // When committing a new polygon (points arrive from local canvas state),
      // push an "open polygon" snapshot so undo goes back to editable outline,
      // not to empty canvas.
      let undoTarget = room;
      if (
        partial.points !== undefined &&
        (partial.areaSqm ?? 0) > 0 &&
        room.areaSqm === 0
      ) {
        undoTarget = { ...room, points: partial.points, areaSqm: 0, perimeterM: 0, profileSegments: [] };
        // the next step after closing the outline: check its diagonals, none of them picked
        if (partial.points.length >= 4) { setSelection(null); setSection('diagonals'); setDiagAfterDraw(true); diagAutoOpened.current = performance.now(); }
      }
      roomHistory.record(undoTarget);
    }
    let updated: Room = { ...room, ...partial };

    if (partial.points !== undefined) {
      const pts = partial.points;
      if (pts.length < 3) {
        updated.profileSegments = [];
      } else {
        const existing = updated.profileSegments ?? [];
        if (existing.length === 0) {
          const def = profiles.find(p => p.isDefault) ?? profiles[0] ?? null;
          if (def) {
            updated.profileSegments = pts.map((_, i) => ({
              edgeIndex: i, profileId: def.id, profile: { ...def },
              lengthM: edgeLengthM(pts, i),
            }));
          }
        } else {
          updated.profileSegments = existing
            .filter(s => s.edgeIndex < pts.length)
            .map(s => ({ ...s, lengthM: edgeLengthM(pts, s.edgeIndex) }));
        }
      }
      // Wall niches hang on wall numbers — drop any whose wall is gone
      updated.selectedNiches = (updated.selectedNiches ?? [])
        .filter(n => n.kind === 'wall' ? n.edges.every(e => e < pts.length)
          : n.kind === 'cross' ? n.a.edge < pts.length && n.b.edge < pts.length : true);
    }
    // strips in niches follow their niche (and go with it)
    updated = syncNicheLights(updated);

    setRoom(updated);
    saveToProject(updated);
  };

  const clearDrawing = async () => {
    if (locked && room.points.length) { refuseDrawing(); return; }
    const ok = await confirm({
      title: t('re.clearTitle'), message: t('re.clearMsg'), confirmText: t('re.clearConfirm'), tone: 'warning', dark: true,
    });
    if (!ok) return;
    // Drawn niche lines are anchored to the old room shape and become invalid
    // once it's wiped — drop them, same as lighting. Manually-counted ('pcs')
    // niches carry no geometry, so they survive the redraw like accessories do.
    updateRoom({
      points: [], areaSqm: 0, perimeterM: 0, profileSegments: [], lighting: [], hiddenDiagonals: [],
      selectedNiches: (room.selectedNiches ?? []).filter(n => n.kind === 'count'),
    });
    setLightingPathPts([]);
    setPathRedoStack([]);
    setPlacingLighting(null);
    setPlacingNiche(null);
    setCanvasKey(k => k + 1);
  };

  const askRename = async () => {
    const v = await prompt({
      title: t('re.renameTitle'), confirmText: t('common.save'), dark: true,
      fields: [{ name: 'name', placeholder: t('re.namePH'), value: room.name, required: true }],
    });
    const name = v?.name.trim();
    if (name) updateRoom({ name });
  };

  const askDeleteRoom = async () => {
    const ok = await confirm({
      title: t('re.deleteRoomTitle'), message: t('re.deleteRoomMsg', { name: room.name }), confirmText: t('common.delete'), dark: true,
    });
    if (ok) deleteRoom();
  };

  const deleteRoom = () => {
    removeRoomFromProject(projectId, roomId);
    router.push(`/project/${projectId}`, 'back');
  };

  const handleLightingTap = (pt: { x: number; y: number }) => {
    if (!placingLighting) return;
    if (placingLighting.placement === 'point') {
      const newEl: RoomLightingPoint = {
        id: uuid(), kind: 'point',
        catalogItemId: placingLighting.id, catalogItem: { ...placingLighting },
        x: pt.x, y: pt.y,
      };
      updateRoom({ lighting: [...(room.lighting ?? []), newEl] });
      setLightingSessionIds(prev => new Set([...prev, newEl.id]));
      setPathRedoStack([]);
    } else {
      setPathRedoStack([]);
      setLightingPathPts(prev => [...prev, pt]);
    }
  };

  const handleUndoLightingPoint = () => {
    if (lightingPathPts.length > 0) {
      const last = lightingPathPts[lightingPathPts.length - 1];
      setPathRedoStack(prev => [...prev, last]);
      setLightingPathPts(prev => prev.slice(0, -1));
    } else {
      // Only undo if the previous snapshot still has a committed polygon,
      // so we don't accidentally switch back to draw mode while in lighting mode.
      if ((roomHistory.nextUndo?.areaSqm ?? 0) > 0) handleUndo();
    }
  };

  const handleRedoLightingPoint = () => {
    if (pathRedoStack.length > 0) {
      const pt = pathRedoStack[pathRedoStack.length - 1];
      setPathRedoStack(prev => prev.slice(0, -1));
      setLightingPathPts(prev => [...prev, pt]);
    } else {
      if ((roomHistory.nextRedo?.areaSqm ?? 0) > 0) handleRedo();
    }
  };

  const handleFinishPlacingLighting = () => {
    commitLightingPath();
    setPlacingLighting(null);
    setLightingPathPts([]);
    setPathRedoStack([]);
    setLightingSessionIds(new Set());
  };

  const handleCancelPlacingLighting = () => {
    const ids = lightingSessionIds;
    if (ids.size > 0) updateRoom({ lighting: (room.lighting ?? []).filter(e => !ids.has(e.id)) });
    setPlacingLighting(null);
    setLightingPathPts([]);
    setPathRedoStack([]);
    setLightingSessionIds(new Set());
  };

  // A line drawn so far goes into the room on «Готово»
  const commitLightingPath = () => {
    if (!placingLighting || placingLighting.placement !== 'path' || lightingPathPts.length < 2) return;
    let totalPx = 0;
    for (let i = 0; i < lightingPathPts.length - 1; i++)
      totalPx += dist(lightingPathPts[i], lightingPathPts[i + 1]);
    const newEl: RoomLightingPath = {
      id: uuid(), kind: 'path',
      catalogItemId: placingLighting.id, catalogItem: { ...placingLighting },
      points: lightingPathPts, lengthM: pxToMeters(totalPx),
    };
    updateRoom({ lighting: [...(room.lighting ?? []), newEl] });
    setLightingSessionIds(prev => new Set([...prev, newEl.id]));
    setLightingPathPts([]);
    setPathRedoStack([]);
  };

  // How much of the type being placed went in during this placing
  const placedNow = (room.lighting ?? []).filter(e => lightingSessionIds.has(e.id) && e.catalogItemId === placingLighting?.id).length;

  const hasLightingTools = lightings.length > 0 && room.areaSqm > 0;
  const isPlacingPath = placingLighting?.placement === 'path';

  // Across the room: the first tap sets one end, the second — on another
  // wall — puts the niche in
  const handleNicheCrossTap = (wp: WallPoint) => {
    if (!placingNiche) return;
    if (!crossStart) { setCrossStart(wp); return; }
    const newEl = newCrossNiche(placingNiche, crossStart, wp);
    updateRoom({ selectedNiches: [...(room.selectedNiches ?? []), newEl] });
    setPlacingNiche(null);
    setCrossStart(null);
    setSelection({ kind: 'niche', id: newEl.id });
  };

  // A niche goes on with a tap on a wall: along all of it — then the card or
  // its handles move its ends.
  const handleNicheWallTap = (edge: number) => {
    if (!placingNiche) return;
    if (!isStraightWall(room.points, edge)) {
      presentToast({ message: t('nc.curvedWall'), duration: 2000, position: 'top' });
      return;
    }
    const newEl = newWallNiche(placingNiche, edge);
    updateRoom({ selectedNiches: [...(room.selectedNiches ?? []), newEl] });
    setPlacingNiche(null);
    setSelection({ kind: 'niche', id: newEl.id });
  };

  // Inside the room: a circle or rectangle goes on with one tap; a contour
  // takes a point per tap and goes on with a tap on its first point
  const putNiche = (newEl: RoomNicheElement) => {
    updateRoom({ selectedNiches: [...(room.selectedNiches ?? []), newEl] });
    setPlacingNiche(null);
    setInsidePts([]);
    setSelection({ kind: 'niche', id: newEl.id });
  };
  const handleNicheInsideTap = (pt: { x: number; y: number }, closing: boolean) => {
    if (!placingNiche || !nicheInside) return;
    if (nicheInside !== 'points') {
      const fitted = fitInsideShrunk(room, newInsideNiche(room, placingNiche, nicheInside, pt));
      if (fitted) putNiche(fitted);
      else presentToast({ message: t('nc.noFit'), duration: 2000, position: 'top' });
      return;
    }
    if (closing) closeContour();
    else setInsidePts(ps => [...ps, pt]);
  };
  const closeContour = () => {
    if (placingNiche && insidePts.length >= 3) putNiche(newPointsNiche(placingNiche, insidePts));
  };
  // ...or left open: a line of any shape, from wall to wall or stopping short (a cap there)
  const finishLine = () => {
    if (placingNiche && insidePts.length >= 2) putNiche(newLineNiche(room.points, placingNiche, insidePts));
  };

  const handleCancelPlacingNiche = () => { setPlacingNiche(null); setCrossStart(null); setInsidePts([]); };

  // With a section open, a tap on the wall or diagonal it edits picks its row;
  // a tap on empty space first drops what's highlighted, then closes the section;
  // a tap on any other element closes the section and opens that element's card
  const handleCanvasSelect = (s: CanvasSelection | null) => {
    if (section) {
      if (s && ((section === 'profile' && s.kind === 'wall') || (section === 'diagonals' && s.kind === 'diagonal'))) {
        // the tap that finished the outline must not land on a diagonal of the panel it opened
        if (s.kind === 'diagonal' && performance.now() - diagAutoOpened.current < 700) return;
        setFocus(s);
        return;
      }
      // placing from the section: the drawing deselects on its own, and «Done» returns to the section
      if (!s && (focus || placingLighting || placingNiche)) {
        setFocus(null);
        return;
      }
      setSection(null);
    }
    setSelection(s);
  };

  const placementBar = (
    <div className="room-editor-placement" style={{
      background: 'rgba(8, 12, 22, 0.94)',
      backdropFilter: 'blur(20px)',
      borderTop: '1px solid rgba(255,255,255,0.06)',
      padding: '12px 16px',
      paddingBottom: 'max(20px, env(safe-area-inset-bottom, 20px))',
    }}>

      {/* Lighting placing bar: how many so far */}
      {placingLighting && (
        <div style={{
          marginBottom: 12, padding: '10px 14px',
          background: 'rgba(249,168,37,0.12)',
          borderRadius: 14,
          border: '1px solid rgba(249,168,37,0.3)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ flex: 1, fontSize: 13, color: 'rgba(255,255,255,0.7)' }}>
              {isPlacingPath
                ? `${t('re.lineHint')} · ${lightingPathPts.length} ${t('re.points')}`
                : `${t('re.spotHint')} · ${placedNow} ${t('mc.pcs')}`}
            </span>
            <button
              onClick={handleCancelPlacingLighting}
              style={{
                background: 'none', border: 'none', padding: 4,
                cursor: 'pointer', color: 'rgba(255,255,255,0.35)', flexShrink: 0,
              }}
            >
              <IonIcon icon={closeOutline} style={{ fontSize: 20, display: 'block' }} />
            </button>
            <button
              onClick={handleFinishPlacingLighting}
              style={{
                padding: '6px 14px', borderRadius: 10,
                background: '#F9A825', border: 'none',
                color: '#000', fontSize: 13, fontWeight: 700, cursor: 'pointer', flexShrink: 0,
              }}
            >
              {t('re.done')}
            </button>
          </div>
        </div>
      )}

      {/* Niche placing bar: which niche, along a wall or across the room,
          then the tap(s) on the walls */}
      {placingNiche && (
        <div style={{
          marginBottom: 12, padding: '10px 14px',
          background: 'rgba(0,131,143,0.12)',
          borderRadius: 14,
          border: '1px solid rgba(0,131,143,0.35)',
        }}>
        {/* which niche is being placed — picked in the panel's «What to add», so just named here */}
        <div className="niche-picked">
          <b>{placingNiche.title}</b>
          <small>{money.price(u.perLen(placingNiche.price))}/{u.lenU}</small>
          <button className="niche-picked__close" onClick={handleCancelPlacingNiche} aria-label={t('sp.close')}>
            <IonIcon icon={closeOutline} />
          </button>
        </div>
        {/* what to do, above the choice it refers to */}
        <div className="niche-hint">
          {nicheInside === 'points' ? t('nc.pointsHint')
            : nicheInside ? t('nc.insideTap')
            : !nicheCross ? t('re.nicheTapWall') : !crossStart ? t('nc.crossFirst') : t('nc.crossSecond')}
        </div>
        <div className="niche-modes">
          <button className={`niche-modes__btn${!nicheCross && !nicheInside ? ' niche-modes__btn--on' : ''}`} onClick={() => setNicheMode('along')}>
            {t('nc.modeAlong')}
          </button>
          <button className={`niche-modes__btn${nicheCross ? ' niche-modes__btn--on' : ''}`} onClick={() => setNicheMode('across')}>
            {t('nc.modeAcross')}
          </button>
          <button className={`niche-modes__btn${nicheInside ? ' niche-modes__btn--on' : ''}`} onClick={() => setNicheMode(nicheInside ?? 'circle')}>
            {t('nc.modeInside')}
          </button>
        </div>
        {/* inside the room: which shape — then a tap on the drawing */}
        {nicheInside && (
          <div className="niche-shapes">
            {(['circle', 'rect', 'points'] as const).map(sh => (
              <button key={sh} className={`niche-shapes__btn${nicheInside === sh ? ' niche-shapes__btn--on' : ''}`} onClick={() => setNicheMode(sh)}>
                <ShapeMark shape={sh} />
                {t(`nc.shape_${sh}`)}
              </button>
            ))}
          </div>
        )}
        {/* always there while drawing by points, so the bar (and the drawing above it) doesn't jump on the first tap */}
        {nicheInside === 'points' && (
          <div className="niche-shapes">
            <button className="niche-shapes__btn niche-shapes__btn--row" disabled={!insidePts.length} onClick={() => setInsidePts(ps => ps.slice(0, -1))}>
              ↶ {t('nc.pointBack')}
            </button>
            <button className="niche-shapes__btn niche-shapes__btn--row niche-shapes__btn--go" disabled={insidePts.length < 2} onClick={finishLine}>
              {t('nc.finishLine')}
            </button>
            <button className="niche-shapes__btn niche-shapes__btn--row niche-shapes__btn--go" disabled={insidePts.length < 3} onClick={closeContour}>
              {t('nc.closeContour')}
            </button>
          </div>
        )}
        </div>
      )}

    </div>
  );

  const elementCard = liveSelection && (
    <ElementCard
      key={selectionKey(liveSelection)}
      room={room}
      selection={liveSelection}
      pricing={project.pricing}
      fabrics={fabrics}
      profiles={profiles}
      lightings={lightings}
      niches={niches}
      onChange={updateRoom}
      onSelect={setSelection}
      onSplitWall={i => { setSelection(null); setSection('profile'); setSplitWall(i); }}
      onOpenSection={s => { setSelection(null); setSection(s); }}
      onToast={message => presentToast({ message, duration: 1800, position: 'top' })}
      onHeight={setCardHeight}
    />
  );

  return (
    <IonPage className="dark-page room-editor-page" style={{ display: 'flex', flexDirection: 'column' }}>
      <IonHeader className="dark-header">
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton text="" icon={chevronBackOutline} defaultHref={`/project/${projectId}`} />
          </IonButtons>
          <div className="dark-header__title">
            <div className="dark-header__name">{room.name}</div>
            {project.clientName && <div className="dark-header__sub">{project.clientName}</div>}
          </div>
          <IonButtons slot="end">
            <IonButton className="editor-header__ai" onClick={() => router.push(`/project/${projectId}/room/${roomId}/visualize`, 'forward', 'push')}>
              {/* tablet header has room for the full name */}
              <IonIcon slot="start" icon={sparklesOutline} />{wideLayout ? t('viz.title') : 'AI'}
            </IonButton>
            <IonButton fill="clear" onClick={() => setMenuOpen(true)}>
              <IonIcon slot="icon-only" icon={ellipsisVerticalOutline} />
            </IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>

      <div ref={bodyRef} className="room-editor-body">

          {/* ── Canvas ── */}
          <div className="room-editor-canvas">
            <div
              ref={canvasContainerRef}
              style={{ position: 'absolute', inset: 0 }}
            >
            {canvasSize.width > 0 && canvasSize.height > 0 && (
              <CeilingCanvas
                key={canvasKey}
                room={preview || previewRoom ? { ...room, ...previewRoom, ...(preview ? { points: preview } : {}) } : room}
                onChange={updateRoom}
                width={canvasSize.width}
                height={canvasSize.height}
                showDiagonals={section === 'diagonals'}
                placingLighting={placingLighting}
                inProgressLightingPath={lightingPathPts}
                onLightingTap={handleLightingTap}
                onUndoLightingPoint={handleUndoLightingPoint}
                onRedoLightingPoint={handleRedoLightingPoint}
                canUndoLighting={lightingPathPts.length > 0 || (roomHistory.nextUndo?.areaSqm ?? 0) > 0}
                canRedoLighting={pathRedoStack.length > 0 || (roomHistory.nextRedo?.areaSqm ?? 0) > 0}
                placingNiche={placingNiche}
                onNicheWallTap={handleNicheWallTap}
                nicheCross={nicheCross}
                crossStart={crossStart}
                onNicheCrossTap={handleNicheCrossTap}
                nicheInside={nicheInside}
                insidePts={insidePts}
                onNicheInsideTap={handleNicheInsideTap}
                onUndo={handleUndo}
                onRedo={handleRedo}
                canUndo={roomHistory.canUndo}
                canRedo={roomHistory.canRedo}
                onVertexDragStart={handleVertexDragStart}
                onVertexDragEnd={handleVertexDragEnd}
                onOutOfBounds={() => presentToast({
                  message: t('re.outOfBounds'),
                  duration: 1500, position: 'bottom', color: 'danger',
                })}
                onOpenBluetooth={() => (locked ? refuseDrawing() : setBluetoothOpen(true))}
                onOpenManualMeasure={() => (locked ? refuseDrawing() : setManualMeasureOpen(true))}
                drawingLocked={locked}
                onDrawingLocked={refuseDrawing}
                // phone: an open section lifts the drawing and the tools step aside; tablet has room for both
                hideTools={!wideLayout && !!section && !placingLighting && !placingNiche}
                onToggleDiagonals={() => { setSelection(null); setSection(section === 'diagonals' ? null : 'diagonals'); }}
                selection={section ? focus : liveSelection}
                onSelect={handleCanvasSelect}
                obscuredBottom={obscuredBottom}
              />
            )}


            </div>
          </div>{/* end canvas */}

          <div className={`room-editor-sidebar${room.areaSqm > 0 || section || liveSelection || placingLighting || placingNiche ? ' room-editor-sidebar--visible' : ''}`}>
          {/* ── Bottom: the open section, the summary bar, or the finish bar while placing ── */}
          {/* tablet: the selected element's card takes the section's place in the side panel */}
          {wideLayout && elementCard && <div className="room-editor-panel">{elementCard}</div>}
          {section && !placingLighting && !placingNiche && (
            <div className="room-editor-panel" style={wideLayout ? undefined : { display: 'flex', flexDirection: 'column', minHeight: 0, ...(panelExpanded ? { flex: '0 0 68%' } : { flex: '0 1 auto', maxHeight: '50%' }) }}>
              <SectionPanel
                section={section}
                room={room}
                pricing={project.pricing}
                fabrics={fabrics}
                profiles={profiles}
                inserts={inserts}
                lightings={lightings}
                niches={niches}
                accessories={accessories}
                services={services}
                onChange={updateRoom}
                onPlaceLighting={l => { setFocus(null); setPlacingLighting(l); }}
                onPlaceNiche={n => { setSection(null); setNicheCross(false); setPlacingNiche(n); }}
                focus={focus}
                onFocus={setFocus}
                afterDraw={diagAfterDraw}
                onPickElement={s => { setSection(null); setSelection(s); }}
                onPreview={setPreview}
                splitWall={splitWall}
                onSplitWall={setSplitWall}
                onPreviewRoom={setPreviewRoom}
                onToast={message => presentToast({ message, duration: 1800, position: 'top' })}
                expanded={panelExpanded}
                onExpand={setPanelExpanded}
                onClose={() => setSection(null)}
                onAddToPriceList={category => { reopenSection.current = section; router.push(`/price-list/${category}/new`); }}
                onSaveToPriceList={e => {
                  if (e.kind === 'accessory') { upsertAccessory(e.item); setAccessories(loadAccessories()); }
                  else { upsertService(e.item); setServices(loadServices()); }
                }}
              />
            </div>
          )}
          {(!placingLighting && !placingNiche) || wideLayout ? (
            // nothing to fill in until the outline is drawn — the canvas guides that;
            // diagonals are the outline itself, not a tab here, so the bar steps aside for them
            room.areaSqm > 0 && (wideLayout || section !== 'diagonals') && <RoomSheet
              wideLayout={wideLayout}
              active={section}
              room={room}
              pricing={project.pricing}
              onOpenSection={s => {
                // a tab tapped mid-placing (tablet): lights placed so far stay, an unfinished niche goes
                if (placingLighting) handleFinishPlacingLighting();
                if (placingNiche) handleCancelPlacingNiche();
                setSelection(null);
                setSection(section === s && !placingLighting && !placingNiche ? null : s);
              }}
              onOpenEstimate={() => router.push(`/project/${projectId}/summary?room=${roomId}`)}
            />
          ) : placementBar}

          </div>

          {/* tablet: the placing bar floats over the drawing, the side panel keeps its tabs */}
          {wideLayout && (placingLighting || placingNiche) && placementBar}
          {!wideLayout && elementCard}
        </div>


      {/* ── Room menu ── */}
      {menuOpen && (
        <RoomMenu
          onClose={() => setMenuOpen(false)}
          actions={[
            { icon: createOutline, label: t('re.editName'), onClick: askRename },
            { icon: refreshOutline, label: t('re.clearDraft'), onClick: clearDrawing },
            { icon: trashOutline, label: t('re.deleteRoom'), danger: true, onClick: askDeleteRoom },
          ]}
        />
      )}



      {bluetoothOpen && room && canvasSize.width > 0 && (
        <BluetoothMeasureModal
          canvasW={canvasSize.width}
          canvasH={canvasSize.height}
          onApply={(partial) => { updateRoom(partial); setCanvasKey(k => k + 1); }}
          onClose={() => setBluetoothOpen(false)}
        />
      )}

      {manualMeasureOpen && room && canvasSize.width > 0 && (
        <ManualMeasureModal
          canvasW={canvasSize.width}
          canvasH={canvasSize.height}
          onApply={(partial) => { updateRoom(partial); setCanvasKey(k => k + 1); }}
          onClose={() => setManualMeasureOpen(false)}
        />
      )}
    </IonPage>
  );
};

interface RoomMenuAction {
  icon: string;
  label: string;
  danger?: boolean;
  onClick: () => void;
}

/** Popover under the ⋮ button */
const RoomMenu: React.FC<{
  actions: RoomMenuAction[];
  onClose: () => void;
}> = ({ actions, onClose }) => {
  const run = (a: RoomMenuAction) => { onClose(); a.onClick(); };
  return (
    <div className="room-menu">
      <div className="room-menu__backdrop" onClick={onClose} />
      <div className="room-menu__panel">
        {actions.map(a => (
          <React.Fragment key={a.label}>
            {a.danger && <div className="room-menu__sep" />}
            <button className={`room-menu__item${a.danger ? ' room-menu__item--danger' : ''}`} onClick={() => run(a)}>
              <span className="room-menu__icon"><IonIcon icon={a.icon} /></span>
              <span>{a.label}</span>
            </button>
          </React.Fragment>
        ))}
      </div>
    </div>
  );
};

export default RoomEditor;
