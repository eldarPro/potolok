import { GRID_SIZE, CM_PER_GRID } from './geometry';

export type Direction = 'E' | 'S' | 'W' | 'N';

export interface WallEntry { lengthM: number; dir: Direction }

export const DIR_LABEL: Record<Direction, string> = { E: '→', S: '↓', W: '←', N: '↑' };

export function turnRight(d: Direction): Direction {
  return ({ E: 'S', S: 'W', W: 'N', N: 'E' } as Record<Direction, Direction>)[d];
}
export function turnLeft(d: Direction): Direction {
  return ({ E: 'N', N: 'W', W: 'S', S: 'E' } as Record<Direction, Direction>)[d];
}

// meters → canvas pixels
export function mToPx(m: number): number {
  return (m * 100 * GRID_SIZE) / CM_PER_GRID;
}

// Build polygon points from walls (all right-angle corners assumed)
export function buildPolygon(walls: WallEntry[], canvasW: number, canvasH: number) {
  let x = 0, y = 0;
  const pts: { x: number; y: number }[] = [{ x: 0, y: 0 }];
  for (const { lengthM, dir } of walls) {
    const px = mToPx(lengthM);
    if (dir === 'E') x += px;
    else if (dir === 'W') x -= px;
    else if (dir === 'S') y += px;
    else y -= px;
    pts.push({ x, y });
  }
  // Centre on canvas
  const xs = pts.map(p => p.x);
  const ys = pts.map(p => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const ox = (canvasW - (maxX - minX)) / 2 - minX;
  const oy = (canvasH - (maxY - minY)) / 2 - minY;
  return pts.map(p => ({ x: p.x + ox, y: p.y + oy }));
}

// Wall-by-wall path in cm, starting at (0,0); no centring
export function wallPathCm(walls: WallEntry[]): { x: number; y: number }[] {
  let x = 0, y = 0;
  const pts = [{ x, y }];
  for (const { lengthM, dir } of walls) {
    const cm = lengthM * 100;
    if (dir === 'E') x += cm;
    else if (dir === 'W') x -= cm;
    else if (dir === 'S') y += cm;
    else y -= cm;
    pts.push({ x, y });
  }
  return pts;
}

/** An outline in cm → canvas px, centred on a canvas of W×H px */
export function centredOnCanvas(cm: { x: number; y: number }[], canvasW: number, canvasH: number) {
  const xs = cm.map(p => p.x), ys = cm.map(p => p.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  return cm.map(p => ({ x: canvasW / 2 + mToPx((p.x - cx) / 100), y: canvasH / 2 + mToPx((p.y - cy) / 100) }));
}

// ── Parametric room shapes ───────────────────────────────────────────────
// Outlines in cm, clockwise from the top-left corner. labels[i] belongs to the edge
// pts[i] → pts[i+1]: a param key (entered by the user) or a '= …' formula (computed).

type CmPt = { x: number; y: number };

export interface ShapeParam { key: string; hint: string; def: number } // hint: t(`shape.hint.${hint}`), def in cm

export interface ShapeDim { from: number; to: number; key: string } // extra dimension between two vertices

export interface ShapeTemplate {
  /** name on screen: t(`shape.${id}`) */
  id: string;
  params: ShapeParam[];
  build: (v: Record<string, number>) => { pts: CmPt[]; labels: string[]; dims?: ShapeDim[] } | null; // null = sizes don't fit
}

const w = (cm: number, dir: Direction): WallEntry => ({ lengthM: cm / 100, dir });

// Right-angle outline from walls; null if any wall comes out non-positive
const fromWalls = (walls: WallEntry[], labels: string[]) =>
  walls.every(x => x.lengthM > 0) ? { pts: wallPathCm(walls).slice(0, -1), labels } : null;

export const SHAPE_TEMPLATES: ShapeTemplate[] = [
  {
    id: 'rect',
    params: [{ key: 'a', hint: 'width', def: 400 }, { key: 'b', hint: 'length', def: 300 }],
    build: ({ a, b }) => fromWalls([w(a, 'E'), w(b, 'S'), w(a, 'W'), w(b, 'N')], ['a', 'b', '= a', '= b']),
  },
  {
    id: 'L',
    params: [
      { key: 'a', hint: 'top', def: 400 }, { key: 'b', hint: 'right', def: 250 },
      { key: 'c', hint: 'step', def: 150 }, { key: 'd', hint: 'bump', def: 150 },
    ],
    build: ({ a, b, c, d }) => fromWalls(
      [w(a, 'E'), w(b, 'S'), w(c, 'W'), w(d, 'S'), w(a - c, 'W'), w(b + d, 'N')],
      ['a', 'b', 'c', 'd', '= a−c', '= b+d'],
    ),
  },
  {
    id: 'U',
    params: [
      { key: 'a', hint: 'width', def: 400 }, { key: 'b', hint: 'length', def: 350 },
      { key: 'c', hint: 'cutout', def: 160 }, { key: 'd', hint: 'depth', def: 150 },
      { key: 'e', hint: 'offset', def: 120 },
    ],
    build: ({ a, b, c, d, e }) => fromWalls(
      [w(e, 'E'), w(d, 'S'), w(c, 'E'), w(d, 'N'), w(a - e - c, 'E'), w(b, 'S'), w(a, 'W'), w(b, 'N')],
      ['e', 'd', 'c', '= d', '= a−c−e', 'b', 'a', '= b'],
    ),
  },
  {
    id: 'T',
    params: [
      { key: 'a', hint: 'top', def: 400 }, { key: 'b', hint: 'sides', def: 150 },
      { key: 'c', hint: 'bottom', def: 120 }, { key: 'd', hint: 'stem', def: 250 },
    ],
    build: ({ a, b, c, d }) => {
      const s = (a - c) / 2;
      return fromWalls(
        [w(a, 'E'), w(b, 'S'), w(s, 'W'), w(d, 'S'), w(c, 'W'), w(d, 'N'), w(s, 'W'), w(b, 'N')],
        ['a', 'b', '= (a−c)/2', 'd', 'c', '= d', '= (a−c)/2', '= b'],
      );
    },
  },
  {
    id: 'bump',
    params: [
      { key: 'a', hint: 'width', def: 400 }, { key: 'b', hint: 'length', def: 300 },
      { key: 'c', hint: 'bump', def: 140 }, { key: 'd', hint: 'depth', def: 60 },
      { key: 'e', hint: 'offset', def: 130 },
    ],
    build: ({ a, b, c, d, e }) => fromWalls(
      [w(a, 'E'), w(b, 'S'), w(e, 'W'), w(d, 'N'), w(c, 'W'), w(d, 'S'), w(a - e - c, 'W'), w(b, 'N')],
      ['a', 'b', 'e', 'd', 'c', '= d', '= a−c−e', '= b'],
    ),
  },
  {
    id: 'trap',
    params: [
      { key: 'a', hint: 'top', def: 280 }, { key: 'b', hint: 'bottom', def: 400 },
      { key: 'c', hint: 'sides', def: 306 },
    ],
    build: ({ a, b, c }) => {
      const dx = (b - a) / 2;
      if (!(a > 0 && b > 0 && c > Math.abs(dx))) return null;
      const h = Math.sqrt(c * c - dx * dx);
      const x0 = Math.max(0, dx);
      return {
        pts: [{ x: x0, y: 0 }, { x: x0 + a, y: 0 }, { x: x0 + a + dx, y: h }, { x: x0 - dx, y: h }],
        labels: ['a', 'c', 'b', '= c'],
      };
    },
  },
  {
    id: 'hex',
    params: [
      { key: 'a', hint: 'topBottom', def: 200 }, { key: 'c', hint: 'bevels', def: 180 },
      { key: 'b', hint: 'width', def: 400 },
    ],
    build: ({ a, b, c }) => {
      const dx = (b - a) / 2;
      if (!(a > 0 && dx > 0 && c > dx)) return null;
      const hh = Math.sqrt(c * c - dx * dx);
      return {
        pts: [
          { x: dx, y: 0 }, { x: dx + a, y: 0 }, { x: b, y: hh },
          { x: dx + a, y: 2 * hh }, { x: dx, y: 2 * hh }, { x: 0, y: hh },
        ],
        labels: ['a', 'c', '= c', '= a', '= c', '= c'],
        dims: [{ from: 5, to: 2, key: 'b' }],
      };
    },
  },
  {
    id: 'cut',
    params: [
      { key: 'a', hint: 'top', def: 300 }, { key: 'd', hint: 'left', def: 300 },
      { key: 'b', hint: 'right', def: 100 }, { key: 'c', hint: 'bevels', def: 141 },
    ],
    build: ({ a, b, c, d }) => {
      const dy = (d - b) / 2;
      if (!(a > 0 && b > 0 && dy > 0 && c > dy)) return null;
      const dx = Math.sqrt(c * c - dy * dy);
      return {
        pts: [
          { x: 0, y: 0 }, { x: a, y: 0 }, { x: a + dx, y: dy },
          { x: a + dx, y: dy + b }, { x: a, y: d }, { x: 0, y: d },
        ],
        labels: ['a', 'c', 'b', '= c', '= a', 'd'],
      };
    },
  },
];

// Rotate 90° clockwise
export function rotatePts(pts: CmPt[]): CmPt[] {
  return pts.map(p => ({ x: -p.y, y: p.x }));
}

// Mirror top↔bottom (outline becomes counter-clockwise; labels stay per edge)
export function mirrorPts(pts: CmPt[]): CmPt[] {
  return pts.map(p => ({ x: p.x, y: -p.y }));
}
