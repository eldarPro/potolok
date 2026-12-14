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

describe('price list samples (audit P1-02, P1-03)', () => {
  beforeEach(() => localStorage.clear());

  it('are added once: a short or empty list survives a restart', async () => {
    const { seedCatalog, loadFabrics, loadNiches, upsertFabric, deleteFabric } = await import('./storage');
    seedCatalog();
    expect(loadFabrics()).toHaveLength(3);
    expect(loadFabrics().every(f => (f as { seed?: boolean }).seed)).toBe(true);
    const keep = loadFabrics().slice(0, 2).map(f => ({ ...f, price: 777 }));
    for (const f of loadFabrics()) deleteFabric(f.id);
    keep.forEach(upsertFabric);
    for (const n of loadNiches()) await import('./storage').then(s => s.deleteNiche(n.id));

    seedCatalog(); // the next start
    expect(loadFabrics().map(f => f.id).sort()).toEqual(keep.map(f => f.id).sort());
    expect(loadFabrics().every(f => f.price === 777 && !(f as { seed?: boolean }).seed)).toBe(true);
    expect(loadNiches()).toEqual([]);
  });

  it('are written in the phone’s language and priced for its market', async () => {
    const { seedCatalog, loadFabrics, loadAccessories } = await import('./storage');
    localStorage.setItem('app_lang', 'de');
    localStorage.setItem('ceiling_currency', 'EUR');
    localStorage.setItem('ceiling_units', 'metric');
    seedCatalog();
    const matte = loadFabrics().find(f => f.isDefault)!;
    expect(matte.title).toBe('Matt weiß');
    expect(matte.price).toBe(25);
    expect(loadAccessories()[0].unit).toBe('Stk.');
  });

  it('a fresh phone in Russia gets Russian roubles as before', async () => {
    const { seedCatalog, loadFabrics } = await import('./storage');
    localStorage.setItem('app_lang', 'ru');
    localStorage.setItem('ceiling_currency', 'RUB');
    localStorage.setItem('ceiling_units', 'metric');
    seedCatalog();
    expect(loadFabrics().find(f => f.isDefault)).toMatchObject({ title: 'Матовое белое', price: 500 });
  });

  it('an install from before the flag keeps its lists as they are', async () => {
    const { seedCatalog, loadFabrics } = await import('./storage');
    localStorage.setItem('ceiling_fabrics', JSON.stringify([{ id: 'own', title: 'Своё', price: 1 }]));
    seedCatalog();
    expect(loadFabrics().map(f => f.id)).toEqual(['own']);
  });

  it('deleting records the deletion for cloud sync', async () => {
    const { deleteProject } = await import('./storage');
    upsertProject(project('p1', []) as unknown as Project);
    deleteProject('p1');
    expect(JSON.parse(localStorage.getItem('ceiling_deleted')!)).toEqual({ p1: 'project' });
  });
});

describe('saving a room from an open editor (audit P1-04)', () => {
  beforeEach(() => localStorage.clear());

  it('keeps a client name that arrived from another phone meanwhile', async () => {
    const { getProject, saveRoomInProject } = await import('./storage');
    upsertProject(project('p', [room('r1'), room('r2')]) as unknown as Project);
    const open = getProject('p')!; // the editor's copy
    upsertProject({ ...open, clientName: 'Новый клиент' }); // sync wrote this
    saveRoomInProject('p', { ...open.rooms[0], name: 'Кухня' });
    const saved = getProject('p')!;
    expect(saved.clientName).toBe('Новый клиент');
    expect(saved.rooms.map(r => r.name)).toEqual(['Кухня', 'r2']);
  });
});
