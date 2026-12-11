import { describe, it, expect } from 'vitest';
import { NicheItem, Room, RoomNicheElement, RoomNicheInside } from '../types';
import {
  circlePoints, rectPoints, insideMetrics, insideSizes, setInsideSizes, gapWalls, wallGapCm, setWallGap,
  centreInside, insideCentre, insideFits, newInsideNiche, turnInside, insideTurns, fitInside, fitInsideShrunk, insideCurveM,
  newLineNiche, snapToWall, isCentred,
} from './nicheInside';
import { nicheMetrics } from './nicheGeometry';
import { nicheStripLine } from './nicheLight';
import { roomCorners, roomItems, nicheCost } from './pricing';
import { reshapedRoom } from './roomEdit';

// 500×400 cm (0.8 px per cm): a–b along the top, then b–c, c–d, d–a
const px = (cm: number) => cm * 0.8;
const room = (niches: RoomNicheElement[] = []): Room => ({
  id: 'r', name: 'r',
  points: [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 320 }, { x: 0, y: 320 }],
  fabricId: null, fabric: null, profileSegments: [], lighting: [], selectedAccessories: [], selectedServices: [],
  selectedNiches: niches, areaSqm: 20, perimeterM: 18, visualization: null,
});
const item: NicheItem = { id: 'n', title: 'Парящая', unit: 'perimeter', type: 'cornice', price: 1500, priceInstall: 500, priceCorner: 300, description: '' };
const inside = (shape: RoomNicheInside['shape'], points: RoomNicheInside['points']): RoomNicheInside =>
  ({ id: 'i', kind: 'inside', nicheId: 'n', niche: item, shape, points, cornice: false });
// ⌀120 cm, its edge 140 cm from d–a (left) and 120 cm from a–b (top)
const round = (o: object) => Object.fromEntries(Object.entries(o as Record<string, number>).map(([k, v]) => [k, Math.round(v * 100) / 100]));
const circle = () => inside('circle', circlePoints({ x: px(200), y: px(180) }, 120));

describe('niche inside the room', () => {
  it('a circle is one smooth line: its length is the circumference, no corners', () => {
    const m = insideMetrics(circle())!;
    expect(m.lengthM).toBeCloseTo(Math.PI * 1.2, 3);
    expect(m.turns).toBe(0);
    expect(m.caps).toBe(0);
    expect(insideSizes(circle()).d).toBeCloseTo(120);
  });

  it('a rectangle has four corners, of the niche and of the canvas cut round it', () => {
    const r = inside('rect', rectPoints({ x: 200, y: 160 }, 200, 80));
    expect(insideMetrics(r)).toMatchObject({ turns: 4, caps: 0 });
    expect(insideMetrics(r)!.lengthM).toBeCloseTo(5.6);
    expect(roomCorners(room([r]))).toBe(8);
    expect(roomCorners(room([circle()]))).toBe(4);
  });

  it('a side bent into an arc meets its straight neighbours at corners', () => {
    const d = [{ x: 0, y: 0 }, { x: 100, y: 0, bulge: 0.5 }, { x: 100, y: 80 }, { x: 0, y: 80 }];
    expect(insideTurns(d)).toBe(4);
  });

  it('is billed by its length and corners, like any drawn niche', () => {
    const items = roomItems(room([inside('rect', rectPoints({ x: 200, y: 160 }, 200, 80))]));
    const n = items.find(i => i.itemId === 'n')!;
    expect(n.qty).toBeCloseTo(5.6);
    expect(n.corners).toBe(4);
    expect(nicheMetrics(room(), circle())!.lengthM).toBeCloseTo(Math.PI * 1.2, 3);
  });

  it('is measured from the two nearest walls that cross, up to its edge', () => {
    const r = room(), c = circle();
    expect(gapWalls(r, c)).toEqual([0, 3]);
    expect(wallGapCm(r, c, 0)).toBeCloseTo(120, 0);
    expect(wallGapCm(r, c, 3)).toBeCloseTo(140, 0);
  });

  it('a gap typed in moves the niche square to that wall only', () => {
    const r = room(), moved = setWallGap(r, circle(), 3, 50);
    expect(wallGapCm(r, moved, 3)).toBeCloseTo(50, 0);
    expect(wallGapCm(r, moved, 0)).toBeCloseTo(120, 0);
  });

  it('new sizes keep the centre; a rectangle keeps its turn', () => {
    const c = setInsideSizes(circle(), { d: 60 });
    expect(insideSizes(c).d).toBeCloseTo(60);
    expect(insideCentre(c).x).toBeCloseTo(px(200));
    const r = turnInside(inside('rect', rectPoints({ x: 200, y: 160 }, 200, 80)));
    const wider = setInsideSizes(r, { width: 100 });
    expect(round(insideSizes(wider))).toMatchObject({ length: 200, width: 100 });
    expect(Math.abs(wider.points[1].x - wider.points[0].x)).toBeCloseTo(0);
  });

  it('goes to the middle of the room and checks it fits', () => {
    const c = centreInside(room(), circle());
    expect(round(insideCentre(c))).toEqual({ x: 200, y: 160 });
    expect(insideFits(room(), c)).toBe(true);
    expect(insideFits(room(), inside('circle', circlePoints({ x: 10, y: 10 }, 120)))).toBe(false);
  });

  it('a new one takes the size of the last of its shape in the room', () => {
    const r = room([setInsideSizes(circle(), { d: 80 })]);
    expect(insideSizes(newInsideNiche(r, item, 'circle', { x: 100, y: 100 })).d).toBeCloseTo(80);
    expect(round(insideSizes(newInsideNiche(room(), item, 'rect', { x: 100, y: 100 })))).toMatchObject({ length: 200, width: 80 });
  });

  it('a strip in it runs round the whole contour', () => {
    const line = nicheStripLine(room(), circle())!;
    expect(line[0]).toMatchObject(line[line.length - 1]);
    expect(line.length).toBeGreaterThan(40);
  });

  it('moves whole, keeping its size, when the walls are reshaped', () => {
    const r = room([circle()]);
    const wider = r.points.map(p => (p.x > 0 ? { ...p, x: p.x + 80 } : p));
    const out = reshapedRoom(r, wider).selectedNiches![0] as RoomNicheInside;
    expect(insideSizes(out).d).toBeCloseTo(120);
    expect(insideCentre(out).x).toBeGreaterThan(px(200));
  });

  it('one put against a wall is pushed back inside, one too big is not put at all', () => {
    const r = room(), poking = inside('circle', circlePoints({ x: px(100), y: px(20) }, 120));
    const fitted = fitInside(r, poking)!;
    expect(insideFits(r, fitted)).toBe(true);
    expect(wallGapCm(r, fitted, 0)).toBeGreaterThanOrEqual(0);
    expect(wallGapCm(r, fitted, 0)).toBeLessThan(2);
    expect(fitInside(r, inside('circle', circlePoints({ x: px(250), y: px(200) }, 600)))).toBeNull();
  });

  it('one too big for the room is made smaller until it fits; one that fits keeps its size', () => {
    // 200×100 cm room, the default 120 cm circle and 200×80 rectangle
    const narrow: Room = { ...room(), points: [{ x: 0, y: 0 }, { x: px(200), y: 0 }, { x: px(200), y: px(100) }, { x: 0, y: px(100) }] };
    const c = fitInsideShrunk(narrow, inside('circle', circlePoints({ x: px(100), y: px(50) }, 120)))!;
    expect(insideFits(narrow, c)).toBe(true);
    expect(insideSizes(c).d).toBeLessThan(100);
    expect(insideSizes(c).d).toBeGreaterThanOrEqual(80);
    const r = fitInsideShrunk(narrow, inside('rect', rectPoints({ x: px(100), y: px(50) }, 200, 80, 0)))!;
    expect(insideFits(narrow, r)).toBe(true);
    expect(insideSizes(r).length).toBeLessThan(200);
    const ok = fitInsideShrunk(room(), inside('circle', circlePoints({ x: px(250), y: px(200) }, 120)))!;
    expect(insideSizes(ok).d).toBeCloseTo(120);
    // a 30 cm wide room: even the smallest circle doesn't go in
    const slot: Room = { ...room(), points: [{ x: 0, y: 0 }, { x: px(200), y: 0 }, { x: px(200), y: px(15) }, { x: 0, y: px(15) }] };
    expect(fitInsideShrunk(slot, inside('circle', circlePoints({ x: px(100), y: px(7) }, 120)))).toBeNull();
  });

  it('in an L-shaped room it is measured only from walls it faces', () => {
    // 520×410 with the corner 160×120 cut off bottom right (the «Зал»)
    const L: Room = { ...room(), points: [[0, 0], [520, 0], [520, 290], [360, 290], [360, 410], [0, 410]].map(([x, y]) => ({ x: px(x), y: px(y) })) };
    const c = inside('circle', circlePoints({ x: px(250), y: px(230) }, 120));
    const walls = gapWalls(L, c);
    expect(walls).not.toContain(2);  // c–d runs beyond x 360 — not in front of the circle
    expect(walls.length).toBe(2);
  });

  it('curved work is billed extra, by the length of its arcs only', () => {
    const curved: NicheItem = { ...item, priceCurve: 500, priceInstallCurve: 200 };
    const c = { ...circle(), niche: curved };
    const d = { ...inside('points', [{ x: 0, y: 0 }, { x: 100, y: 0, bulge: 0.5 }, { x: 100, y: 80 }, { x: 0, y: 80 }]), niche: curved };
    expect(insideCurveM(c.points)).toBeCloseTo(Math.PI * 1.2, 3);
    expect(insideCurveM(d.points)).toBeGreaterThan(1);                  // the bent side only
    expect(insideCurveM(d.points)).toBeLessThan(insideMetrics(d)!.lengthM - 2.4);
    const line = roomItems(room([c])).find(i => i.part === 'curve')!;
    expect(line.itemId).toBe('n:curve');
    expect(line.qty).toBeCloseTo(3.77, 2);
    expect(line.prices).toMatchObject({ price: 500, priceInstall: 200 });
    expect(nicheCost(room(), c).total).toBeCloseTo(3.7699 * 2000, 0);
    // a rectangle has no arcs — no curve line
    expect(roomItems(room([{ ...inside('rect', rectPoints({ x: 200, y: 160 }, 200, 80)), niche: curved }])).some(i => i.part === 'curve')).toBe(false);
  });
});

describe('a niche drawn by points and left open', () => {
  const pts = room().points;

  it('runs from wall to wall round a corner: length, one turn, no caps', () => {
    // from the top wall 100 cm in, down 200 cm, then right to the right wall
    const n = newLineNiche(pts, item, [{ x: px(100), y: 0 }, { x: px(100), y: px(200) }, { x: px(500), y: px(200) }]);
    expect(n.kind).toBe('path');
    expect(n.lengthM).toBeCloseTo(6, 2);
    expect(n.caps).toBe(0);
    expect(nicheMetrics(room([n]), n)).toEqual({ lengthM: n.lengthM, curveM: 0, turns: 1, caps: 0 });
  });

  it('caps each end that stops short of a wall', () => {
    const one = newLineNiche(pts, item, [{ x: 0, y: px(100) }, { x: px(250), y: px(100) }]);
    expect(one.caps).toBe(1);
    const both = newLineNiche(pts, item, [{ x: px(50), y: px(100) }, { x: px(250), y: px(100) }]);
    expect(both.caps).toBe(2);
  });

  it('snaps a tap near a wall onto it, leaves one far from walls alone', () => {
    expect(snapToWall(pts, { x: px(200), y: 3 }, 8)).toEqual({ x: px(200), y: 0 });
    expect(snapToWall(pts, { x: px(200), y: px(100) }, 8)).toBeNull();
  });
});

describe('isCentred', () => {
  it('is true only once the niche is moved to the middle of the room', () => {
    const r = room();
    const off = newInsideNiche(r, item, 'circle', { x: px(100), y: px(100) });
    expect(isCentred(r, off)).toBe(false);
    expect(isCentred(r, centreInside(r, off))).toBe(true);
  });
});
