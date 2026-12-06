import { describe, it, expect } from 'vitest';
import { pickFrame, lightScales, lightChains, chainLabels, chainOrdinates, snapLight, frameCoords } from './lightScales';
import { pxToCm } from './geometry';

const cm = (v: number) => v / pxToCm(1);
const P = (x: number, y: number) => ({ x: cm(x), y: cm(y) });

// 420×420 cm, top wall a–b skewed: only the corner d is square
const skew = [P(0, 0), P(423, -10), P(420, 420), P(0, 420)];
const grid = [P(105, 80), P(210, 80), P(315, 80), P(105, 245), P(210, 245), P(315, 245)];

describe('light scales', () => {
  it('counts from the square corner', () => {
    const f = pickFrame(skew, grid)!;
    expect(f.corner).toBe(3);
  });

  it('gives each row and column one number, read from the walls', () => {
    const f = pickFrame(skew, grid)!;
    const marks = lightScales(f, grid);
    const along = (w: 'u' | 'v') => marks.filter(m => m.wall === w).map(m => m.cm).sort((a, b) => a - b);
    // u: along d–a, distance from d–c; v: along d–c, distance from a–d
    expect(along('u')).toEqual([175, 340]);
    expect(along('v')).toEqual([105, 210, 315]);
    expect(marks.find(m => m.wall === 'v' && m.cm === 105)!.lights).toHaveLength(2);
  });

  it('a light off the rows just adds its own numbers', () => {
    const f = pickFrame(skew, grid)!;
    const marks = lightScales(f, [...grid, P(250, 345)]);
    expect(marks.filter(m => m.wall === 'v').map(m => m.cm)).toContain(250);
    expect(marks.filter(m => m.wall === 'u').map(m => m.cm)).toContain(75);
  });

  it('picks the corner that reaches every light in an L-shaped room', () => {
    // 600×450 with the 250×200 bottom-right cut out; the light sits in the wing
    const L = [P(0, 0), P(600, 0), P(600, 250), P(350, 250), P(350, 450), P(0, 450)];
    const f = pickFrame(L, [P(500, 100), P(100, 400)])!;
    for (const m of lightScales(f, [P(500, 100), P(100, 400)])) {
      const d = frameCoords(f, m.at);
      expect(Math.min(d.u, d.v)).toBeLessThan(1); // the mark is on a wall
    }
    expect(f.corner).toBe(0); // a: from b or f a light is past the end of a wall
  });

  it('snaps a new light into its neighbour row, else to a round 5 cm', () => {
    const f = pickFrame(skew, grid)!;
    const s = snapLight(f, P(318, 252), grid, 10);
    expect([s.u, s.v]).toEqual(['light', 'light']);
    const c = frameCoords(f, s.at);
    expect(Math.round(c.u)).toBe(175);
    expect(Math.round(c.v)).toBe(315);
    const free = frameCoords(f, snapLight(f, P(43, 200), grid, 10).at);
    expect(Math.round(free.u)).toBe(220);
    expect(Math.round(free.v)).toBe(45);
  });

  it('snaps to the middle of the room', () => {
    const f = pickFrame(skew, grid)!;
    const s = snapLight(f, P(205, 300), [], 10, { u: 210, v: 210 });
    expect(s.v).toBe('centre');
    expect(Math.round(frameCoords(f, s.at).v)).toBe(210);
  });

  it('among square corners the first letter wins', () => {
    // every corner within a fraction of a degree of 90°: count from a
    const box = [P(0, 0), P(420, 0.3), P(420, 420.3), P(0, 420)];
    expect(pickFrame(box, [P(100, 100)])!.corner).toBe(0);
  });
});

describe('set-out chains', () => {
  const box = [P(0, 0), P(200, 0), P(200, 150), P(0, 150)];
  // the lights of the screenshot: a row of three and one off it
  const lights = [P(40, 35), P(85, 35), P(135, 35), P(165, 75)];
  const chainOf = (w: 'u' | 'v', ls = lights, f = pickFrame(box, ls)!) => lightChains(f, ls).find(c => c.wall === w)!;
  const cms = (w: 'u' | 'v', ls = lights) => chainOf(w, ls).stops.map(s => s.cm);

  it('runs wall to wall through every row of lights', () => {
    const f = pickFrame(box, lights)!;
    expect(f.corner).toBe(0);
    // u along a–b: distances from the left wall; v along a–d: from the top wall
    expect(cms('u')).toEqual([0, 40, 85, 135, 165, 200]);
    expect(cms('v')).toEqual([0, 35, 75, 150]);
    expect(chainOf('v').stops[1].lights).toHaveLength(3);
  });

  it('reads the gaps between ticks, adding up to the wall', () => {
    const labels = chainLabels(chainOf('u'));
    expect(labels.map(l => l.text)).toEqual(['40', '45', '50', '30', '35']);
    expect(labels.every(l => l.tone === 'plain')).toBe(true);
  });

  it('folds an even step between lights into one number', () => {
    const row = [40, 100, 160, 220].map(x => P(x, 45));
    const f = pickFrame([P(0, 0), P(260, 0), P(260, 140), P(0, 140)], row)!;
    const u = lightChains(f, row).find(c => c.wall === 'u')!;
    expect(chainLabels(u).map(l => l.text)).toEqual(['40', '3 × 60', '40']);
  });

  it('lights the gaps beside the light in hand, green when it keeps the step', () => {
    expect(chainLabels(chainOf('u'), 3).map(l => [l.text, l.tone])).toEqual([
      ['40', 'plain'], ['45', 'plain'], ['50', 'plain'], ['30', 'active'], ['35', 'active'],
    ]);
    // a fourth light in the row at the same 50 step as the two before it
    const row = [P(40, 35), P(90, 35), P(140, 35), P(190, 35)];
    const f = pickFrame([P(0, 0), P(230, 0), P(230, 150), P(0, 150)], row)!;
    const u = lightChains(f, row).find(c => c.wall === 'u')!;
    expect(chainLabels(u, 3).map(l => [l.text, l.tone])).toEqual([
      ['40', 'plain'], ['2 × 50', 'plain'], ['50', 'snap'], ['40', 'active'],
    ]);
  });

  it('a light in the middle lights both halves green', () => {
    const one = [P(100, 60)];
    const u = lightChains(pickFrame(box, one)!, one).find(c => c.wall === 'u')!;
    expect(chainLabels(u, 0).map(l => [l.text, l.tone])).toEqual([['100', 'snap'], ['100', 'snap']]);
  });
});

describe('set-out numbers from the corner', () => {
  const box = [P(0, 0), P(200, 0), P(200, 150), P(0, 150)];
  const lights = [P(40, 35), P(85, 35), P(135, 35), P(165, 75)];
  const chain = (w: 'u' | 'v') => lightChains(pickFrame(box, lights)!, lights).find(c => c.wall === w)!;

  it('reads each tick off a tape hooked in the corner', () => {
    expect(chainOrdinates(chain('u')).map(l => l.text)).toEqual(['0', '40', '85', '135', '165', '200']);
    expect(chainOrdinates(chain('u')).every(l => l.from === l.to)).toBe(true);
  });

  it('lights the number of the light in hand', () => {
    expect(chainOrdinates(chain('u'), 3).map(l => l.tone)).toEqual(['plain', 'plain', 'plain', 'plain', 'active', 'plain']);
    // in line with the row
    expect(chainOrdinates(chain('v'), 0).map(l => l.tone)).toEqual(['plain', 'snap', 'plain', 'plain']);
    // on the middle of the room
    expect(chainOrdinates(chain('v'), 3, 75).map(l => l.tone)).toEqual(['plain', 'plain', 'snap', 'plain']);
  });
});

describe('nudging a light', () => {
  it('changes one set-out number by 1 cm and keeps the other', async () => {
    const { nudgeLight } = await import('./roomEdit');
    const item = { id: 's', title: '', type: 'spot', placement: 'point', unit: 'pcs', symbol: '', price: 0, priceInstall: 0, color: '', description: '' } as const;
    const room = { points: skew, lighting: [{ id: 'l', kind: 'point', catalogItemId: 's', catalogItem: item, ...P(105, 80) }] } as never;
    const f = pickFrame(skew, [P(105, 80)])!;
    const before = frameCoords(f, P(105, 80));
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const moved = (nudgeLight(room, 'l', dx, dy).lighting as { x: number; y: number }[])[0];
      const c = frameCoords(f, moved);
      const du = Math.round(c.u - before.u), dv = Math.round(c.v - before.v);
      expect(Math.abs(du) + Math.abs(dv)).toBe(1);
    }
  });
});
