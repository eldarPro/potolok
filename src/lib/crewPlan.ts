import { Room, RoomNicheElement } from '../types';
import { Point, edgeLengthM, pxToCm, vertexLabels } from './geometry';
import { nicheMetrics } from './nicheGeometry';
import { workshopItems } from './workshopItems';
import { takesInsert } from './fabric';

/**
 * What the crew needs to put a room up without the measurer there: each wall
 * with its length and profile, every light tied to the two nearest walls,
 * the niches and the room's materials. No prices — the crew's pay is on the
 * work order's first page.
 */

export interface CrewWall {
  /** index of the wall's first point in room.points */
  edge: number;
  /** «a–b» */
  name: string;
  lengthCm: number;
  /** null — no profile chosen */
  profile: string | null;
  /** the room's insert goes along this wall */
  insert: boolean;
}

export interface CrewAnchor {
  /** the wall it is measured from, «a–b» */
  wall: string;
  cm: number;
}

export interface CrewLight {
  /** its number on the drawing, 1… */
  n: number;
  id: string;
  title: string;
  /** a line light (strip, track): its anchors are of its start */
  path: boolean;
  lengthM?: number;
  /** where the number goes on the drawing */
  at: Point;
  /** the nearest wall, then the nearest one across it; fewer when the room has no such walls */
  anchors: CrewAnchor[];
}

export interface CrewNiche {
  title: string;
  /** the walls it runs along, or how it sits: kind and walls, for the table */
  kind: RoomNicheElement['kind'];
  walls: string[];
  lengthM: number;
  caps: number;
  /** a niche counted in pieces */
  pcs?: number;
}

export interface CrewMaterial { title: string; qty: number; unit: string }

export interface CrewPlan {
  walls: CrewWall[];
  lights: CrewLight[];
  niches: CrewNiche[];
  materials: CrewMaterial[];
}

const round = (v: number) => Math.round(v);

/** «a–b» for the wall starting at point i */
export const wallName = (labels: string[], i: number) => `${labels[i]}–${labels[(i + 1) % labels.length]}`;

/** Distance from p to segment a–b when its foot falls on the segment, else null */
function footDistance(p: Point, a: Point, b: Point): number | null {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  if (!l2) return null;
  const u = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
  if (u < -0.001 || u > 1.001) return null;
  return Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / Math.sqrt(l2);
}

/**
 * The two walls a point is measured from: the nearest straight one, then the
 * nearest one running across it (not parallel), so the two fix the point.
 */
export function anchorsFor(room: Pick<Room, 'points'>, p: Point): CrewAnchor[] {
  const pts = room.points, n = pts.length;
  if (n < 3) return [];
  const labels = vertexLabels(pts);
  const cands = pts.flatMap((a, i) => {
    if (a.bulge) return [];
    const b = pts[(i + 1) % n];
    const d = footDistance(p, a, b);
    if (d == null) return [];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    return [{ i, d, dir: { x: (b.x - a.x) / len, y: (b.y - a.y) / len } }];
  }).sort((x, y) => x.d - y.d);
  if (!cands.length) return [];
  const first = cands[0];
  // across: the directions are at least ~30° apart
  const second = cands.find(c => Math.abs(c.dir.x * first.dir.y - c.dir.y * first.dir.x) > 0.5);
  return [first, ...(second ? [second] : [])].map(c => ({ wall: wallName(labels, c.i), cm: round(pxToCm(c.d)) }));
}

export function crewPlan(room: Room): CrewPlan {
  const pts = room.points;
  const labels = vertexLabels(pts);
  const segs = room.profileSegments ?? [];

  const walls: CrewWall[] = pts.length < 3 ? [] : pts.map((_, i) => {
    const seg = segs.find(s => s.edgeIndex === i);
    return {
      edge: i, name: wallName(labels, i), lengthCm: round(edgeLengthM(pts, i) * 100),
      profile: seg?.profile.title ?? null,
      insert: !!room.insert && !!seg && takesInsert(seg.profile),
    };
  });

  // points first in drawing order, then line lights — numbered in that order
  const lighting = [...(room.lighting ?? [])].sort((a, b) => +(a.kind === 'path') - +(b.kind === 'path'));
  const lights: CrewLight[] = lighting.map((l, k) => {
    const at = l.kind === 'point' ? { x: l.x, y: l.y } : l.points[0] ?? { x: 0, y: 0 };
    return {
      n: k + 1, id: l.id, title: l.catalogItem.title, path: l.kind === 'path',
      ...(l.kind === 'path' ? { lengthM: l.lengthM } : {}),
      at, anchors: anchorsFor(room, at),
    };
  });

  const niches: CrewNiche[] = (room.selectedNiches ?? []).map(nc => {
    if (nc.kind === 'count') return { title: nc.niche.title, kind: nc.kind, walls: [], lengthM: 0, caps: 0, pcs: nc.quantity };
    const m = nicheMetrics(room, nc);
    const along = nc.kind === 'wall' ? nc.edges.map(e => wallName(labels, e))
      : nc.kind === 'cross' ? [wallName(labels, nc.a.edge), wallName(labels, nc.b.edge)] : [];
    return { title: nc.niche.title, kind: nc.kind, walls: along, lengthM: m?.lengthM ?? 0, caps: m?.caps ?? 0 };
  });

  // what to bring: the fabric, then the workshop's list less the services (work, not things)
  const materials: CrewMaterial[] = [
    ...(room.fabric ? [{ title: room.fabric.title, qty: room.areaSqm, unit: 'm2' }] : []),
    ...workshopItems([room]).filter(it => !it.key.startsWith('s:')).map(it => ({ title: it.title, qty: it.total, unit: it.unit })),
    ...niches.filter(n => n.lengthM > 0 || n.pcs).map(n => n.pcs
      ? { title: n.title, qty: n.pcs, unit: 'pcs' }
      : { title: n.title, qty: Math.round(n.lengthM * 100) / 100, unit: 'm' }),
  ];

  return { walls, lights, niches, materials };
}
