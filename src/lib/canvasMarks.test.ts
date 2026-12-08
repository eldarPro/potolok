import { describe, expect, it } from 'vitest';
import { NicheItem, Room, RoomLightingPoint, RoomNicheWall } from '../types';
import { capBar, nicheSizePills, setOutChains } from './canvasMarks';
import { pickFrame } from './lightScales';

// 500×400 cm (0.8 px per cm): a–b along the top, then b–c, c–d, d–a
const points = [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 320 }, { x: 0, y: 320 }];
const room = (extra: Partial<Room> = {}): Room => ({
  id: 'r', name: 'r', points,
  fabricId: null, fabric: null, profileSegments: [], lighting: [], selectedAccessories: [], selectedServices: [],
  selectedNiches: [], areaSqm: 20, perimeterM: 18, visualization: null, ...extra,
});
const item: NicheItem = { id: 'n', title: 'ПК-5', unit: 'perimeter', type: 'curtain', price: 1000, priceInstall: 0, description: '' };

describe('capBar', () => {
  it('is a bar across the line, as long as it is wide', () => {
    expect(capBar({ x: 0, y: 0 }, { x: 10, y: 0 }, 4)).toEqual([0, 2, 0, -2]);
  });
});

describe('nicheSizePills', () => {
  it('a wall niche shows the gap to each corner and its own length', () => {
    const el: RoomNicheWall = { id: 'e', kind: 'wall', nicheId: 'n', niche: item, edges: [0], depthCm: 15, startCm: 50, endCm: 150 };
    const pills = nicheSizePills(room({ selectedNiches: [el] }), el, 1);
    expect(pills.map(p => [p.text, p.main])).toEqual([['50', false], ['300', true], ['150', false]]);
    // inside the room is +y for the top wall: the numbers sit outside it
    expect(pills.every(p => p.at.y < 0)).toBe(true);
  });
  it('nothing picked — no numbers', () => {
    expect(nicheSizePills(room(), undefined, 1)).toEqual([]);
  });
});

describe('setOutChains', () => {
  const spot = (id: string, x: number, y: number): RoomLightingPoint => ({
    id, kind: 'point', x, y, catalogItemId: 's',
    catalogItem: { id: 's', title: 'Спот', type: 'spot', placement: 'point', unit: 'pcs', symbol: '⊙', price: 0, priceInstall: 0, color: '#fff', description: '' },
  });
  const els = [spot('l1', 100, 160), spot('l2', 300, 160)];
  const base = {
    points, els, groupId: null, lastPlacedId: undefined, placing: false, drag: null,
    fromCorner: false, toScreen: (p: { x: number; y: number }) => p,
  };

  it('shows nothing until a light is in hand', () => {
    const frame = pickFrame(points, els)!;
    expect(setOutChains({ ...base, frame, pickedId: null })).toEqual({ lines: [], pills: [], walls: [] });
  });

  it('a picked light: two chains whose gaps add up to the walls, its own gaps lit', () => {
    const frame = pickFrame(points, els)!;
    const v = setOutChains({ ...base, frame, pickedId: 'l1' });
    expect(v.walls).toHaveLength(2);
    // along the 500 cm wall: 125 + 250 + 125, and across: 200 + 200
    const nums = v.pills.map(p => Number(p.text)).sort((a, b) => a - b);
    expect(nums).toEqual([125, 125, 200, 200, 250]);
    expect(v.pills.some(p => p.tone !== 'plain')).toBe(true);
  });
});
