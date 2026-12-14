import React from 'react';
import { useUnits } from '../../lib/useUnits';
import Konva from 'konva';
import { Circle } from 'react-konva';
import { Point, pxToCm, arcHandlePoint, bulgeFromThreePoints } from '../../lib/geometry';
import { Room, RoomNicheWall, RoomNicheCross, RoomNicheInside } from '../../types';
import { insideFits } from '../../lib/nicheInside';
import {
  nicheSpan, chainCmAt, pointAlongChain, inwardNormal, wallPointXY, wallLengthCm, snapWallCm, squareCmOn,
} from '../../lib/nicheGeometry';
import { snapNicheEnd } from '../../lib/nicheEdit';
import { useT } from '../../lib/i18n';
import { MAX_WALL_BULGE, NICHE_SNAP_PX, NICHE } from './drawingStyle';

/** How a mark is grabbed and let go — shared with the rest of the drawing's draggable marks */
export interface MarkDrag {
  /** a finger on the mark: the drawing mustn't pan under it */
  hold: (e: Konva.KonvaEventObject<TouchEvent>) => void;
  /** the mark starts moving; false — refused (a pinch is on) */
  begin: (e: Konva.KonvaEventObject<DragEvent>) => boolean;
  /** a pinch is on: the mark stays put */
  pinching: () => boolean;
  end: () => void;
}

interface Common {
  /** the room with the outline as it is on the drawing right now */
  room: Room;
  /** one screen pixel in drawing units */
  px: number;
  drag: MarkDrag;
  onChange: (partial: Partial<Room>) => void;
  /** the number shown by the end being dragged, or null when it's let go */
  onLabel: (label: { at: Point; text: string } | null) => void;
}

const cm2px = (cm: number) => cm / pxToCm(1);

const withNiche = (room: Room, id: string, next: Room['selectedNiches'][number]) =>
  ({ selectedNiches: (room.selectedNiches ?? []).map(x => x.id === id ? next : x) });

/** Ends of the selected wall niche, dragged along its walls. Each settles on a corner of its walls or the nearest 5 cm. */
export const WallNicheHandles: React.FC<Common & { el: RoomNicheWall; rail: Point[] }> = ({ room, px, drag, onChange, onLabel, el, rail }) => {
  const { t } = useT();
  const u = useUnits();
  const points = room.points;
  const handle = (which: 'start' | 'end', at: Point) => (
    <Circle
      key={which}
      x={at.x} y={at.y} radius={10 * px}
      fill="#fff" stroke={NICHE} strokeWidth={3 * px} hitStrokeWidth={16 * px}
      draggable
      onTouchStart={drag.hold}
      onDragStart={drag.begin}
      onDragMove={e => {
        if (drag.pinching()) return;
        const { from, to, total } = nicheSpan(room, el);
        const raw = chainCmAt(points, el.edges, e.target.position());
        const snap = snapNicheEnd(room, el, raw, pxToCm(NICHE_SNAP_PX * px), t('nc.snapCorner'));
        const MIN = 10;
        const cm = which === 'start' ? Math.min(snap.cm, to - MIN) : Math.max(snap.cm, from + MIN);
        const next: RoomNicheWall = which === 'start'
          ? { ...el, startCm: cm, endCm: total - to }
          : { ...el, startCm: from, endCm: total - cm };
        const { point, edge } = pointAlongChain(points, el.edges, cm);
        const nr = inwardNormal(points, edge);
        const half = cm2px(el.depthCm) / 2;
        e.target.position({ x: point.x + nr.x * half, y: point.y + nr.y * half });
        const gap = which === 'start' ? cm : total - cm;
        const lift = 30 * px;
        onLabel({ at: { x: point.x - nr.x * lift, y: point.y - nr.y * lift }, text: Math.round(gap) === 0 ? t('nc.snapCorner') : u.cm(gap) });
        onChange(withNiche(room, el.id, next));
      }}
      onDragEnd={() => { drag.end(); onLabel(null); }}
    />
  );
  return <>{handle('start', rail[0])}{handle('end', rail[rail.length - 1])}</>;
};

/** Contour of the selected niche inside the room: its points are dragged, the middle of a side bends it into an arc */
export const InsideNicheHandles: React.FC<Omit<Common, 'onLabel'> & { el: RoomNicheInside }> = ({ room, px, drag, onChange, el }) => {
  const n = el.points.length;
  const handle = (key: string, at: Point, move: (p: Point) => RoomNicheInside['points'], small = false) => (
    <Circle
      key={key} x={at.x} y={at.y} radius={(small ? 7 : 10) * px}
      fill={small ? NICHE : '#fff'} stroke={small ? '#fff' : NICHE} strokeWidth={(small ? 2 : 3) * px} hitStrokeWidth={16 * px}
      draggable
      onTouchStart={drag.hold}
      onDragStart={drag.begin}
      onDragMove={e => {
        if (drag.pinching()) return;
        // held where it would go through a wall
        const next = move(e.target.position());
        if (insideFits(room, { ...el, points: next })) onChange(withNiche(room, el.id, { ...el, points: next }));
      }}
      onDragEnd={drag.end}
    />
  );
  return <>
    {el.points.map((p, i) => handle(`p${i}`, p, at => el.points.map((q, k) => k === i ? { ...q, x: at.x, y: at.y } : q)))}
    {el.points.map((a, i) => {
      const b = el.points[(i + 1) % n];
      return handle(`m${i}`, arcHandlePoint(a, b, a.bulge), at => {
        const bulge = bulgeFromThreePoints(a, b, at, MAX_WALL_BULGE);
        // close to straight snaps straight
        return el.points.map((q, k) => k === i ? { ...q, bulge: Math.abs(bulge) < 0.05 ? 0 : bulge } : q);
      }, true);
    })}
  </>;
};

/** Ends of the selected niche across the room, each dragged along its own wall — settling square across from the other end, a corner or 5 cm */
export const CrossNicheHandles: React.FC<Common & { el: RoomNicheCross; line: [Point, Point] }> = ({ room, px, drag, onChange, onLabel, el, line }) => {
  const { t } = useT();
  const u = useUnits();
  const points = room.points;
  const handle = (end: 'a' | 'b', at: Point) => (
    <Circle
      key={end}
      x={at.x} y={at.y} radius={10 * px}
      fill="#fff" stroke={NICHE} strokeWidth={3 * px} hitStrokeWidth={16 * px}
      draggable
      onTouchStart={drag.hold}
      onDragStart={drag.begin}
      onDragMove={e => {
        if (drag.pinching()) return;
        const w = el[end], other = el[end === 'a' ? 'b' : 'a'];
        const len = wallLengthCm(points, w.edge);
        const snap = snapWallCm(len, chainCmAt(points, [w.edge], e.target.position()), pxToCm(NICHE_SNAP_PX * px), squareCmOn(points, w.edge, other));
        const wp = { edge: w.edge, cm: snap.cm };
        const p = wallPointXY(points, wp);
        e.target.position(p);
        const nr = inwardNormal(points, w.edge), lift = 30 * px;
        onLabel({
          at: { x: p.x - nr.x * lift, y: p.y - nr.y * lift },
          text: snap.square ? t('nc.square') : u.cm(Math.min(snap.cm, len - snap.cm)),
        });
        onChange(withNiche(room, el.id, { ...el, [end]: wp }));
      }}
      onDragEnd={() => { drag.end(); onLabel(null); }}
    />
  );
  return <>{handle('a', line[0])}{handle('b', line[1])}</>;
};
