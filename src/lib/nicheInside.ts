import { NicheItem, Room, RoomNicheInside, RoomNichePath } from '../types';
import {
  Point, dist, pxToCm, sampleArc, edgeLen, tessellateRoom, polygonPerimeter, polygonArea, pointInPolygon, distToSegment,
  nearestPointOnOutline, nicheFreeEnds, pxToMeters,
} from './geometry';
import { inwardNormal, isStraightWall } from './nicheGeometry';
import { uuid } from './uuid';

// A niche inside the room, clear of the walls: a closed contour, stored like
// the room outline — canvas px, a `bulge` on a point bends the side after it.
// A circle is two points with half-circle sides; a rectangle four points.

const cmToPx = (cm: number) => cm / pxToCm(1);

export const DEFAULT_CIRCLE_CM = 120;
export const DEFAULT_RECT_CM = { length: 200, width: 80 };
/** Smallest size the card will set */
const MIN_CM = 10;

/** A circle of diameter `dCm` around `c` */
export const circlePoints = (c: Point, dCm: number): Point[] => {
  const r = cmToPx(Math.max(MIN_CM, dCm)) / 2;
  return [{ x: c.x - r, y: c.y, bulge: 1 }, { x: c.x + r, y: c.y, bulge: 1 }];
};

/** A rectangle `lengthCm` × `widthCm` around `c`, its length along `angle` (radians) */
export const rectPoints = (c: Point, lengthCm: number, widthCm: number, angle = 0): Point[] => {
  const hl = cmToPx(Math.max(MIN_CM, lengthCm)) / 2, hw = cmToPx(Math.max(MIN_CM, widthCm)) / 2;
  const ux = Math.cos(angle), uy = Math.sin(angle), vx = -uy, vy = ux;
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => ({ x: c.x + ux * hl * s + vx * hw * t, y: c.y + uy * hl * s + vy * hw * t }));
};

/** The contour as a fine closed line (arcs sampled), first point repeated at the end */
export const insideContour = (n: RoomNicheInside): Point[] => {
  const ps = tessellateRoom(n.points, true);
  return ps.length ? [...ps, ps[0]] : ps;
};

/** Middle of the contour's bounding box */
export function insideCentre(n: RoomNicheInside): Point {
  const ps = tessellateRoom(n.points, true);
  const xs = ps.map(p => p.x), ys = ps.map(p => p.y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

/** Sizes of a circle (`d`) or a rectangle (`length`, `width`), in cm */
export function insideSizes(n: RoomNicheInside): { d: number; length: number; width: number } {
  const p = n.points;
  if (n.shape === 'circle') { const d = pxToCm(dist(p[0], p[1])); return { d, length: d, width: d }; }
  if (n.shape === 'rect' && p.length === 4) return { d: 0, length: pxToCm(dist(p[0], p[1])), width: pxToCm(dist(p[1], p[2])) };
  return { d: 0, length: 0, width: 0 };
}

/** Same niche, its circle or rectangle remade at new sizes around the same centre */
export function setInsideSizes(n: RoomNicheInside, s: { d?: number; length?: number; width?: number }): RoomNicheInside {
  const c = insideCentre(n), cur = insideSizes(n);
  if (n.shape === 'circle' && s.d != null) return { ...n, points: circlePoints(c, s.d) };
  if (n.shape === 'rect') {
    const angle = Math.atan2(n.points[1].y - n.points[0].y, n.points[1].x - n.points[0].x);
    return { ...n, points: rectPoints(c, s.length ?? cur.length, s.width ?? cur.width, angle) };
  }
  return n;
}

/** Rectangle turned a quarter round its centre */
export function turnInside(n: RoomNicheInside): RoomNicheInside {
  if (n.shape !== 'rect') return n;
  const { length, width } = insideSizes(n);
  const angle = Math.atan2(n.points[1].y - n.points[0].y, n.points[1].x - n.points[0].x) + Math.PI / 2;
  return { ...n, points: rectPoints(insideCentre(n), length, width, angle) };
}

export const moveInside = (n: RoomNicheInside, dx: number, dy: number): RoomNicheInside =>
  ({ ...n, points: n.points.map(p => ({ ...p, x: p.x + dx, y: p.y + dy })) });

/** Direction a side leaves point `a` and arrives at `b` (arcs: their tangents) */
function sideEnds(a: Point, b: Point): [Point, Point] {
  const s = sampleArc(a, b, a.bulge, 64);
  const first = s[0], beforeLast = s.length > 1 ? s[s.length - 2] : a;
  const unit = (p: Point, q: Point) => { const l = dist(p, q) || 1; return { x: (q.x - p.x) / l, y: (q.y - p.y) / l }; };
  return [unit(a, first), unit(beforeLast, b)];
}

/**
 * Points where the contour turns — each a corner of the niche profile and of
 * the canvas cut round it. A side flowing smoothly into the next (the halves
 * of a circle) is no corner.
 */
export function insideTurns(pts: Point[]): number {
  const n = pts.length;
  if (n < 2) return 0;
  let turns = 0;
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n], cur = pts[i], next = pts[(i + 1) % n];
    const arrive = sideEnds(prev, cur)[1], leave = sideEnds(cur, next)[0];
    const sin = Math.abs(arrive.x * leave.y - arrive.y * leave.x);
    const smooth = sin < 0.05 && arrive.x * leave.x + arrive.y * leave.y > 0;
    if (!smooth) turns++;
  }
  return turns;
}

/** Length of the contour's arcs, in m — billed extra as curved work */
export const insideCurveM = (pts: Point[]) =>
  pxToCm(pts.reduce((s, a, i) => s + (a.bulge ? edgeLen(a, pts[(i + 1) % pts.length], a.bulge) : 0), 0)) / 100;

/** Length (m), its curved part (m) and corners of an inside niche; null when it isn't a closed shape */
export function insideMetrics(n: RoomNicheInside): { lengthM: number; curveM: number; turns: number; caps: number } | null {
  if (n.points.length < 2 || polygonArea(n.points) < 1) return null;
  return { lengthM: pxToCm(polygonPerimeter(n.points)) / 100, curveM: insideCurveM(n.points), turns: insideTurns(n.points), caps: 0 };
}

/** Whether the whole contour lies inside the room */
export function insideFits(room: Room, n: RoomNicheInside): boolean {
  const outline = tessellateRoom(room.points, true);
  return outline.length >= 3 && tessellateRoom(n.points, true).every(p => pointInPolygon(p, outline));
}

/** Gap (cm) from straight wall `edge` to the nearest point of the contour, square to the wall */
export function wallGapCm(room: Room, n: RoomNicheInside, edge: number): number {
  const pts = room.points, a = pts[edge], nr = inwardNormal(pts, edge);
  const d = Math.min(...tessellateRoom(n.points, true).map(p => (p.x - a.x) * nr.x + (p.y - a.y) * nr.y));
  return pxToCm(d);
}

/**
 * The two walls the niche is measured from: the nearest straight wall it
 * faces (square from the wall, a tape reaches it), and the nearest such wall
 * across it (not parallel) — what a tape measure would be run from.
 */
export function gapWalls(room: Room, n: RoomNicheInside): number[] {
  const pts = room.points, count = pts.length;
  if (count < 3) return [];
  const contour = tessellateRoom(n.points, true);
  const dir = (e: number) => { const a = pts[e], b = pts[(e + 1) % count], l = dist(a, b) || 1; return { x: (b.x - a.x) / l, y: (b.y - a.y) / l }; };
  // gap square from wall e to the nearest contour point in front of it; none in front — not measured from it
  const near = (e: number) => {
    const a = pts[e], d = dir(e), len = dist(a, pts[(e + 1) % count]), nr = inwardNormal(pts, e);
    const ahead = contour.filter(p => { const t = (p.x - a.x) * d.x + (p.y - a.y) * d.y; return t >= 0 && t <= len; });
    return ahead.length ? Math.min(...ahead.map(p => (p.x - a.x) * nr.x + (p.y - a.y) * nr.y)) : Infinity;
  };
  const walls = pts.map((_, e) => e).filter(e => isStraightWall(pts, e) && dist(pts[e], pts[(e + 1) % count]) > 0 && near(e) < Infinity)
    .sort((a, b) => near(a) - near(b));
  if (!walls.length) return [];
  const first = walls[0], d0 = dir(first);
  const across = walls.find(e => { const d = dir(e); return Math.abs(d0.x * d.y - d0.y * d.x) > 0.34; });
  return across == null ? [first] : [first, across];
}

/** Same niche, moved square to wall `edge` so its gap to it becomes `cm` */
export function setWallGap(room: Room, n: RoomNicheInside, edge: number, cm: number): RoomNicheInside {
  const nr = inwardNormal(room.points, edge);
  const shift = cmToPx(Math.max(0, cm) - wallGapCm(room, n, edge));
  return moveInside(n, nr.x * shift, nr.y * shift);
}

/**
 * Same niche pushed back inside the room where it pokes through a wall (a tap
 * near a wall puts it right against it); null when it can't be fitted.
 */
export function fitInside(room: Room, n: RoomNicheInside): RoomNicheInside | null {
  const pts = room.points, count = pts.length;
  const outline = tessellateRoom(pts, true);
  if (outline.length < 3) return null;
  let cur = n;
  for (let k = 0; k < 6; k++) {
    if (insideFits(room, cur)) return cur;
    // each wall a point sticks out past: how far it sticks out
    const push = new Map<number, number>();
    for (const p of tessellateRoom(cur.points, true)) {
      if (pointInPolygon(p, outline)) continue;
      let best = -1, bestD = Infinity;
      for (let e = 0; e < count; e++) {
        const d = distToSegment(p, pts[e], pts[(e + 1) % count]);
        if (d < bestD) { bestD = d; best = e; }
      }
      if (best >= 0 && isStraightWall(pts, best)) push.set(best, Math.max(push.get(best) ?? 0, bestD));
    }
    if (!push.size) return null;
    let dx = 0, dy = 0;
    for (const [e, d] of push) { const nr = inwardNormal(pts, e); dx += nr.x * (d + 0.5); dy += nr.y * (d + 0.5); }
    cur = moveInside(cur, dx, dy);
  }
  return insideFits(room, cur) ? cur : null;
}

/** Smallest circle or rectangle side a niche is shrunk to, cm */
export const MIN_INSIDE_CM = 20;

/**
 * Like fitInside, but a circle or rectangle too big for the room (the default
 * 120 cm circle in a 100 cm wide room) is made smaller, 10 % a step, until it
 * fits — the master puts it on and types the real size after. null when even
 * the smallest one doesn't fit.
 */
export function fitInsideShrunk(room: Room, n: RoomNicheInside): RoomNicheInside | null {
  const fitted = fitInside(room, n);
  if (fitted || (n.shape !== 'circle' && n.shape !== 'rect')) return fitted;
  const s = insideSizes(n);
  for (let k = 0.9; k > 0.05; k -= 0.1) {
    const size = n.shape === 'circle'
      ? { d: Math.round(s.d * k) }
      : { length: Math.round(s.length * k), width: Math.round(s.width * k) };
    if (Math.min(...Object.values(size)) < MIN_INSIDE_CM) break;
    const smaller = fitInside(room, setInsideSizes(n, size));
    if (smaller) return smaller;
  }
  return null;
}

/** Centre of the room's area — where «to the middle» puts a niche */
export function roomCentre(room: Room): Point | null {
  const ps = tessellateRoom(room.points, true);
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i], q = ps[(i + 1) % ps.length], k = p.x * q.y - q.x * p.y;
    a += k; cx += (p.x + q.x) * k; cy += (p.y + q.y) * k;
  }
  if (Math.abs(a) < 1e-9) return null;
  return { x: cx / (3 * a), y: cy / (3 * a) };
}

export function centreInside(room: Room, n: RoomNicheInside): RoomNicheInside {
  const c = roomCentre(room);
  if (!c) return n;
  const now = insideCentre(n);
  return moveInside(n, c.x - now.x, c.y - now.y);
}

/** The niche stands in the middle of the room (within half a centimetre) */
export function isCentred(room: Room, n: RoomNicheInside): boolean {
  const c = roomCentre(room);
  if (!c) return false;
  return pxToCm(dist(insideCentre(n), c)) < 0.5;
}

/** A circle or rectangle of `item` around `c`, sized like the last such niche in the room */
export function newInsideNiche(room: Room, item: NicheItem, shape: 'circle' | 'rect', c: Point): RoomNicheInside {
  const last = [...(room.selectedNiches ?? [])].reverse().find((x): x is RoomNicheInside => x.kind === 'inside' && x.shape === shape);
  const s = last ? insideSizes(last) : { d: DEFAULT_CIRCLE_CM, ...DEFAULT_RECT_CM };
  const angle = last && shape === 'rect' ? Math.atan2(last.points[1].y - last.points[0].y, last.points[1].x - last.points[0].x) : 0;
  return {
    id: uuid(), kind: 'inside', nicheId: item.id, niche: { ...item }, shape,
    points: shape === 'circle' ? circlePoints(c, s.d) : rectPoints(c, s.length, s.width, angle),
  };
}

/** A contour of `item` drawn point by point */
export const newPointsNiche = (item: NicheItem, points: Point[]): RoomNicheInside => ({
  id: uuid(), kind: 'inside', nicheId: item.id, niche: { ...item }, shape: 'points',
  points: points.map(p => ({ x: p.x, y: p.y })),
});

/**
 * A niche drawn by points and left open: a line (a curtain track with a turn, a niche that runs
 * from wall to wall round a corner). Priced by length and turns; an end that stops short of a
 * wall is closed with a cap.
 */
export function newLineNiche(roomPoints: Point[], item: NicheItem, pts: Point[]): RoomNichePath {
  const points = pts.map(p => ({ x: p.x, y: p.y }));
  let lengthPx = 0;
  for (let i = 1; i < points.length; i++) lengthPx += dist(points[i - 1], points[i]);
  const [startFree, endFree] = nicheFreeEnds(roomPoints, points);
  return {
    id: uuid(), kind: 'path', nicheId: item.id, niche: { ...item },
    points, lengthM: pxToMeters(lengthPx), caps: +startFree + +endFree,
  };
}

/** A tap within `snapPx` of a wall lands on the wall, so a line can start and end at it; null — too far */
export function snapToWall(roomPoints: Point[], p: Point, snapPx: number): Point | null {
  if (roomPoints.length < 3) return null;
  const near = nearestPointOnOutline(p, tessellateRoom(roomPoints, true));
  return near.distance <= snapPx ? { x: near.point.x, y: near.point.y } : null;
}

/** A copy set off a little to the side, so both stay visible */
export const copyInside = (n: RoomNicheInside): RoomNicheInside => ({ ...moveInside(n, cmToPx(30), cmToPx(30)), id: uuid() });
