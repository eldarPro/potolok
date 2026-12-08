import { describe, it, expect } from 'vitest';
import { LightingCatalogItem, NicheItem, Room, RoomLightingPath, RoomNicheWall } from '../types';
import { nicheLight, setNicheLight, setNicheLightLength, syncNicheLights, linkNicheLights, nicheStripLine, defaultStrip } from './nicheLight';
import { setNicheSizes } from './nicheEdit';

// 500×400 cm (0.8 px per cm), niche along the top wall a–b
const item: NicheItem = { id: 'n', title: 'ПК-5', unit: 'perimeter', type: 'curtain', price: 1000, priceInstall: 0, description: '' };
const niche = (p: Partial<RoomNicheWall> = {}): RoomNicheWall =>
  ({ id: 'e', kind: 'wall', nicheId: 'n', niche: item, edges: [0], depthCm: 15, startCm: 0, endCm: 0, ...p });
const room = (niches: RoomNicheWall[] = [niche()], lighting: Room['lighting'] = []): Room => ({
  id: 'r', name: 'r',
  points: [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 320 }, { x: 0, y: 320 }],
  fabricId: null, fabric: null, profileSegments: [], lighting, selectedAccessories: [], selectedServices: [],
  selectedNiches: niches, areaSqm: 20, perimeterM: 18, visualization: null,
});
const strip: LightingCatalogItem = {
  id: 's', title: 'LED-лента', type: 'strip', placement: 'path', unit: 'meter', symbol: '—', price: 300, priceInstall: 120, color: '#fffde7', description: '',
};
const spot: LightingCatalogItem = { ...strip, id: 'p', title: 'Спот', type: 'spot', placement: 'point', unit: 'pcs' };

describe('LED strip in a niche', () => {
  it('runs the whole niche along its canvas edge', () => {
    const r = setNicheLight(room(), niche(), strip);
    const l = nicheLight(r, 'e')!;
    expect(l.lengthM).toBeCloseTo(5);
    expect(l.points[0].y).toBeCloseTo(12); // 15 cm off the wall
    expect(l.catalogItemId).toBe('s');
  });

  it('turning it off takes it out of the room', () => {
    const r = setNicheLight(setNicheLight(room(), niche(), strip), niche(), null);
    expect(r.lighting).toEqual([]);
  });

  it('follows the niche when it is resized', () => {
    const on = setNicheLight(room(), niche(), strip);
    const resized = setNicheSizes(on, on.selectedNiches[0] as RoomNicheWall, { start: 100 });
    const r = syncNicheLights({ ...on, selectedNiches: [resized] });
    const l = nicheLight(r, 'e')!;
    expect(l.lengthM).toBeCloseTo(4);
    expect(l.points[0].x).toBeCloseTo(80);
  });

  it('keeps a length typed by hand, and goes back to the whole niche', () => {
    const on = setNicheLight(room(), niche(), strip);
    const id = nicheLight(on, 'e')!.id;
    const typed = setNicheLightLength(on, id, 2.5);
    expect(nicheLight(typed, 'e')!.lengthM).toBe(2.5);
    const deeper = syncNicheLights({ ...typed, selectedNiches: [niche({ depthCm: 20 })] });
    expect(nicheLight(deeper, 'e')!.lengthM).toBe(2.5);
    expect(nicheLight(deeper, 'e')!.points[0].y).toBeCloseTo(16);
    expect(nicheLight(setNicheLightLength(deeper, id, null), 'e')!.lengthM).toBeCloseTo(5);
  });

  it('goes away with its niche', () => {
    const on = setNicheLight(room(), niche(), strip);
    expect(syncNicheLights({ ...on, selectedNiches: [] }).lighting).toEqual([]);
  });

  it('leaves other lights alone', () => {
    const free: RoomLightingPath = { id: 'f', kind: 'path', catalogItemId: 's', catalogItem: strip, points: [{ x: 0, y: 100 }, { x: 50, y: 100 }], lengthM: 0.6 };
    const r = room([], [free]);
    expect(syncNicheLights(r)).toBe(r);
  });

  it('picks an LED strip from the price list before other line lights', () => {
    const track = { ...strip, id: 't', type: 'track' as const };
    expect(defaultStrip([spot, track, strip])!.id).toBe('s');
    expect(defaultStrip([spot, track])!.id).toBe('t');
    expect(defaultStrip([spot])).toBeNull();
  });
});

describe('strips added before they were tied to a niche', () => {
  it('a copy of the niche line gets tied to that niche', () => {
    const line = nicheStripLine(room(), niche())!;
    const old: RoomLightingPath = { id: 'o', kind: 'path', catalogItemId: 's', catalogItem: strip, points: line.map(p => ({ ...p })), lengthM: 5 };
    expect(nicheLight(linkNicheLights(room([niche()], [old])), 'e')?.id).toBe('o');
  });

  it('a strip drawn elsewhere stays free', () => {
    const old: RoomLightingPath = { id: 'o', kind: 'path', catalogItemId: 's', catalogItem: strip, points: [{ x: 0, y: 100 }, { x: 50, y: 100 }], lengthM: 0.6 };
    const r = room([niche()], [old]);
    expect(linkNicheLights(r)).toBe(r);
  });
});
