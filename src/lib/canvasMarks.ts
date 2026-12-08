// Numbers drawn over the room: sizes of the picked niche, lengths of light
// runs, and the set-out chains of point lights. Pure: what to draw and where;
// CeilingCanvas draws it.

import { Point, dist, pxToCm, pointInPolygon } from './geometry';
import { Room, RoomLightingElement, RoomLightingPoint, RoomNicheElement, RoomNicheInside } from '../types';
import { insideContour, gapWalls } from './nicheInside';
import { nicheShape, nicheSpan, pointAlongChain, inwardNormal, chainLengthCm, crossLine } from './nicheGeometry';
import { LightGuide, pathLabelAnchor } from './lightGuides';
import { ScaleFrame, GapTone, lightChains, chainLabels, chainOrdinates } from './lightScales';
import { lightColor } from './lighting';

/** End cap of a niche end left free of a wall: a bar across the line, as long as the line is wide */
export function capBar(end: Point, toward: Point, width: number): number[] {
  const dx = toward.x - end.x, dy = toward.y - end.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len * width / 2, ny = dx / len * width / 2;
  return [end.x + nx, end.y + ny, end.x - nx, end.y - ny];
}

/** A number on the drawing, world position; `main` — the niche's own length */
export interface SizePill { at: Point; text: string; main: boolean }

/** Size chain along walls: the gap to each corner and the part between (cm along the chain) */
export function chainSizes(points: Point[], edges: number[], from: number, to: number, scale: number): SizePill[] {
  const total = chainLengthCm(points, edges);
  const out: SizePill[] = [];
  const part = (a: number, b: number, main: boolean) => {
    if (b - a < 0.5) return;
    const { point, edge } = pointAlongChain(points, edges, (a + b) / 2);
    const nr = inwardNormal(points, edge);
    const off = 22 / scale;
    out.push({ at: { x: point.x - nr.x * off, y: point.y - nr.y * off }, text: `${Math.round(b - a)}`, main });
  };
  part(0, from, false); part(from, to, true); part(to, total, false);
  return out;
}

/** A niche inside the room, its gaps to the two walls it is measured from: square from each wall to its nearest edge */
export function insideGaps(room: Room, el: RoomNicheInside) {
  const points = room.points;
  const contour = insideContour(el);
  return gapWalls(room, el).map(edge => {
    const a = points[edge], nr = inwardNormal(points, edge);
    const depth = (p: Point) => (p.x - a.x) * nr.x + (p.y - a.y) * nr.y;
    const near = contour.reduce((b, p) => depth(p) < depth(b) ? p : b, contour[0]);
    const d = depth(near), foot = { x: near.x - nr.x * d, y: near.y - nr.y * d };
    return { edge, from: foot, to: near, mid: { x: (foot.x + near.x) / 2, y: (foot.y + near.y) / 2 }, cm: pxToCm(d) };
  });
}

/** The numbers the picked niche's card edits, on the drawing (an inside niche as it is being moved) */
export function nicheSizePills(room: Room, el: RoomNicheElement | undefined, scale: number): SizePill[] {
  const points = room.points;
  if (el?.kind === 'wall' && nicheShape(room, el)) {
    const { from, to } = nicheSpan(room, el);
    return chainSizes(points, el.edges, from, to, scale);
  }
  if (el?.kind === 'inside') return insideGaps(room, el).map(g => {
    // a short gap: its number sits on the wall, clear of the niche's handles
    const text = `${Math.round(g.cm)}`;
    const fits = dist(g.from, g.to) * scale > text.length * 7.5 + 28;
    return { at: fits ? g.mid : g.from, text, main: false };
  });
  // across the room: each end's gaps to its wall's corners, and its length
  const line = el?.kind === 'cross' ? crossLine(room, el) : null;
  if (el?.kind === 'cross' && line) {
    const mid = { x: (line[0].x + line[1].x) / 2, y: (line[0].y + line[1].y) / 2 };
    return [
      ...chainSizes(points, [el.a.edge], el.a.cm, el.a.cm, scale),
      ...chainSizes(points, [el.b.edge], el.b.cm, el.b.cm, scale),
      { at: mid, text: `${Math.round(pxToCm(dist(line[0], line[1])))}`, main: true },
    ];
  }
  return [];
}

export interface LightPill { at: Point; text: string; color: string; bold?: boolean; tone?: GapTone }

/**
 * Set-out numbers of the light in hand (its guides), and the length of each
 * picked light run — beside the run, on the room's side
 */
export function lightPills(
  guides: (LightGuide & { centre?: boolean })[], lighting: RoomLightingElement[],
  picked: { light: string | null; group: string | null }, outline: Point[], scale: number,
  style: { guide: string; unitM: string },
): LightPill[] {
  const out: LightPill[] = guides.map(g => ({
    at: { x: (g.from.x + g.to.x) / 2, y: (g.from.y + g.to.y) / 2 }, text: `${Math.round(g.cm)}`, color: style.guide, bold: true,
    tone: g.centre ? 'snap' : 'active',
  }));
  for (const e of lighting) {
    // a run's length only while it is picked — the «Свет» panel has the totals
    if (e.kind !== 'path' || (e.id !== picked.light && e.catalogItemId !== picked.group)) continue;
    const a = pathLabelAnchor(e.points);
    if (!a) continue;
    // the other side is often the wall and its length
    const off = 16 / scale;
    const left = { x: a.at.x + a.dir.y * off, y: a.at.y - a.dir.x * off };
    const right = { x: a.at.x - a.dir.y * off, y: a.at.y + a.dir.x * off };
    out.push({
      at: pointInPolygon(left, outline) ? left : right,
      text: `${e.lengthM.toFixed(1)} ${style.unitM}`,
      color: e.catalogItem.type === 'line' ? '#fff' : lightColor(e.catalogItem.color),
      bold: e.id === picked.light,
    });
  }
  return out;
}

/** One stroke of a set-out chain, in screen px */
export interface ScaleLine { pts: Point[]; tone: GapTone | 'ext' | 'tick'; dash?: boolean; w: number }
export interface ScalePill { at: Point; text: string; w: number; tone: GapTone }

export interface SetOutInput {
  frame: ScaleFrame;
  points: Point[];
  /** point lights that get set-out numbers */
  els: RoomLightingPoint[];
  /** the picked light, the picked group (lighting section), the last light placed */
  pickedId: string | null;
  groupId: string | null;
  lastPlacedId: string | undefined;
  placing: boolean;
  /** a light under the finger: a new one (id null) or a placed one being moved */
  drag: { id: string | null; at: Point } | null;
  /** numbers read off a tape hooked in the corner instead of gaps between ticks */
  fromCorner: boolean;
  centre?: { u: number; v: number };
  toScreen: (p: Point) => Point;
}

/**
 * Set-out chains: along two walls, just outside the room, a tick where each
 * row of point lights meets the wall and the gap between ticks as a number,
 * so they read wall → light → light → wall and add up to the wall. The light
 * in hand — being placed, moved or picked — has its gaps lit: orange, or
 * green when it keeps the step or stands midway. `walls` — walls whose own
 * length label the chain replaces.
 */
export function setOutChains(input: SetOutInput): { lines: ScaleLine[]; pills: ScalePill[]; walls: number[] } {
  const { frame: f, points, els: all, pickedId, groupId, lastPlacedId, placing, drag, fromCorner, centre, toScreen } = input;
  const none = { lines: [] as ScaleLine[], pills: [] as ScalePill[], walls: [] as number[] };
  const picked = all.find(e => e.id === pickedId);
  const group = groupId && !placing && !drag ? groupId : null;
  if (!(placing || drag || picked || group)) return none;
  // a picked group shows only its own numbers
  const els = group ? all.filter(e => e.catalogItemId === group) : all;
  if (group && !els.length) return none;
  const lights = els.map(e => drag?.id === e.id ? drag.at : { x: e.x, y: e.y });
  let active = -1;
  if (drag?.id === null) { lights.push(drag.at); active = lights.length - 1; }
  else if (drag) active = els.findIndex(e => e.id === drag.id);
  else if (picked) active = els.indexOf(picked);
  // while placing, the last one put down keeps its numbers lit
  else if (placing) active = lastPlacedId ? els.findIndex(e => e.id === lastPlacedId) : -1;
  if (!lights.length) return none;
  // the line clears the corner letters; a number clears the line
  const OFF = 18, H = 18, n = points.length;
  const lines: ScaleLine[] = [], pills: ScalePill[] = [], walls: number[] = [];
  for (const chain of lightChains(f, lights)) {
    const ss = chain.stops.map(st => toScreen(st.at));
    const a = ss[0], b = ss[ss.length - 1];
    const dl = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = (b.x - a.x) / dl, uy = (b.y - a.y) / dl;
    // out of the room: away from the chain's other wall
    const into = chain.wall === 'u' ? f.ev : f.eu;
    const s0 = toScreen(f.o), si = toScreen({ x: f.o.x + into.x * 50, y: f.o.y + into.y * 50 });
    const side = Math.sign((si.x - s0.x) * -uy + (si.y - s0.y) * ux) || 1;
    const nx = uy * side, ny = -ux * side;
    const off = (p: Point, d: number) => ({ x: p.x + nx * d, y: p.y + ny * d });
    const lit = active < 0 ? -1 : chain.stops.findIndex(st => st.lights.includes(active));
    const labels = fromCorner ? chainOrdinates(chain, active, centre?.[chain.wall]) : chainLabels(chain, active);
    lines.push({ pts: [off(a, OFF), off(b, OFF)], tone: 'plain', w: 1 });
    // lit: the gaps beside the light in hand, or the tape from the corner to it
    for (const l of labels) {
      if (l.tone !== 'plain') lines.push({ pts: [off(ss[fromCorner ? 0 : l.from], OFF), off(ss[l.to], OFF)], tone: l.tone, w: 2.2 });
    }
    chain.stops.forEach((st, i) => {
      const p = ss[i];
      const tone = i !== lit ? null : st.lights.length > 1 ? 'snap' : 'active';
      // from the row's far light to the wall, through every light of the row
      if (st.from) lines.push({ pts: [toScreen(st.from), p], tone: tone ?? 'ext', dash: true, w: tone ? 1.3 : 1 });
      lines.push({ pts: [p, off(p, OFF + 5)], tone: tone ?? 'plain', w: 1 });
      const c = off(p, OFF), tx = (ux + nx) * 3.5, ty = (uy + ny) * 3.5;
      lines.push({ pts: [{ x: c.x - tx, y: c.y - ty }, { x: c.x + tx, y: c.y + ty }], tone: tone ?? 'tick', w: 1.6 });
    });
    // a number too wide for its gap (or running into the one before, read
    // from the corner) steps out a tier, on a short leader
    let prevTier = 0, prevEnd = -Infinity;
    for (const l of labels) {
      const p = ss[l.from], q = ss[l.to];
      const w = l.text.length * 7 + 12;
      const along = Math.abs(ux) * w + Math.abs(uy) * H, across = Math.abs(nx) * w + Math.abs(ny) * H;
      const t = ((p.x + q.x) / 2 - a.x) * ux + ((p.y + q.y) / 2 - a.y) * uy;
      const fits = fromCorner ? t - along / 2 >= prevEnd + 3 : along + 4 <= Math.hypot(q.x - p.x, q.y - p.y);
      const tier = fits ? 0 : prevTier === 1 ? 2 : 1;
      if (!tier) prevEnd = t + along / 2;
      prevTier = tier;
      const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
      const d = OFF + 4 + across / 2 + tier * (across + 4);
      if (tier) lines.push({ pts: [off(mid, OFF), off(mid, d - across / 2)], tone: 'plain', w: 1 });
      pills.push({ at: off(mid, d), text: l.text, w, tone: l.tone });
    }
    // the chain adds up to the wall — its length label would sit under the chain
    walls.push(chain.wall === 'u' ? f.corner : (f.corner - 1 + n) % n);
  }
  return { lines, pills, walls };
}
