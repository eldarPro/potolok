import { beforeEach, describe, expect, it } from 'vitest';
import { BROKEN_KEY, loadProjects, upsertProject, withRoom } from './storage';
import { linkNicheLights, syncNicheLights } from './nicheLight';
import type { Project, Room } from '../types';

const sq = [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 300 }, { x: 0, y: 300 }];
const niche = { id: 'n', title: 'Ниша', price: 1, priceInstall: 1, unit: 'perimeter', type: 'plain' };
const strip = (extra: any = {}) => ({
  id: 'l', kind: 'path', catalogItemId: 's', catalogItem: { id: 's', title: 'Лента' },
  points: [{ x: 0, y: 0 }, { x: 10, y: 0 }], lengthM: 1, ...extra,
});
const room = (id: string, extra: any = {}) => ({
  id, name: id, points: sq, fabricId: null, fabric: null, profileSegments: [], lighting: [strip()],
  selectedAccessories: [], selectedServices: [], selectedNiches: [], areaSqm: 9, perimeterM: 12, visualization: null, ...extra,
});
const project = (id: string, rooms: any[]) => ({ id, clientName: id, address: '', phone: '', notes: '', createdAt: '', updatedAt: '', rooms });

// Rooms stored by older versions, each of which once broke loading every project
const OLD_ROOMS: Record<string, any> = {
  'cross niche with one `edge`': room('cross', { selectedNiches: [{ id: 'c', kind: 'cross', nicheId: 'n', niche, edge: 0 }] }),
  'wall niche without `edges`': room('wall', { selectedNiches: [{ id: 'w', kind: 'wall', nicheId: 'n', niche, edgeIndex: 0, depthCm: 10, startCm: 0, endCm: 100 }] }),
  'strip without points': room('nopts', { lighting: [strip({ points: undefined })], selectedNiches: [{ id: 'p', kind: 'path', nicheId: 'n', niche, points: [{ x: 0, y: 0 }, { x: 10, y: 0 }], lengthM: 1 }] }),
  'room without an outline': room('nopoints', { points: undefined }),
  'tied strip in an old cross niche': room('tied', { lighting: [strip({ nicheElementId: 'c' })], selectedNiches: [{ id: 'c', kind: 'cross', nicheId: 'n', niche, edge: 0 }] }),
};

describe('loading projects stored by older versions', () => {
  beforeEach(() => localStorage.clear());

  for (const [name, r] of Object.entries(OLD_ROOMS)) {
    it(`keeps every project when a room has a ${name}`, () => {
      localStorage.setItem('ceiling_projects', JSON.stringify([project('a', [r]), project('b', [room('ok')])]));
      const list = loadProjects();
      expect(list.map(p => p.id)).toEqual(['a', 'b']);
      expect(list[0].rooms[0].id).toBe(r.id);
    });
  }

  it('niche strip steps skip what they cannot read', () => {
    for (const r of Object.values(OLD_ROOMS)) {
      if (!r.points) continue;
      expect(syncNicheLights(linkNicheLights(r)).lighting).toHaveLength(1);
    }
  });

  it('keeps an unreadable list aside instead of saving over it', () => {
    localStorage.setItem('ceiling_projects', '[{"id":"a"');
    expect(loadProjects()).toEqual([]);
    upsertProject(project('new', []) as any);
    expect(localStorage.getItem(BROKEN_KEY)).toBe('[{"id":"a"');
    expect(loadProjects().map(p => p.id)).toEqual(['new']);
  });
});

describe('withRoom', () => {
  const asProject = (p: unknown) => p as Project;
  const asRoom = (r: unknown) => r as Room;
  it('replaces the room with the same id and keeps the order', () => {
    const p = asProject(project('p', [room('a'), room('b')]));
    const out = withRoom(p, { ...asRoom(room('a')), name: 'Кухня' });
    expect(out.rooms.map(r => r.name)).toEqual(['Кухня', 'b']);
    expect(out.updatedAt).not.toBe('');
    expect(p.rooms[0].name).toBe('a');
  });
  it('adds a room it does not have at the end', () => {
    const p = asProject(project('p', [room('a')]));
    expect(withRoom(p, asRoom(room('c'))).rooms.map(r => r.id)).toEqual(['a', 'c']);
  });
});
