import { Project, ProjectPricing, Room, CatalogItem, LightingCatalogItem, AdditionalService, Accessory, NicheItem, MasterProfile, Fitting, InsertItem } from '../types';
import { uuid } from './uuid';
import { refreshLooks } from './catalogSync';
import { CM_PER_GRID } from './geometry';
import { notifyChanged } from './dataEvents';
import { linkNicheLights, syncNicheLights } from './nicheLight';
import { DocKind, localStorageKV, recordDeletion } from './sync';
import { CURRENCY_KEY, ensureRegionDefaults, hasLegacyData, loadCurrency, phoneTags } from './currency';
import { ensureAppLang } from './lang';
import { stringOf } from './i18n';
import { scaleSample } from './samplePrices';

const KEY = 'ceiling_projects';

// Legacy rooms stored a per-room `scale` (cm per grid cell, user-adjustable
// 10–200) that calibrated every canvas-px coordinate on that room. Now the
// px↔cm ratio is the fixed CM_PER_GRID for all rooms, so an old room drawn at
// a different scale must have its stored px coordinates rescaled once on
// load to keep the real-world size it was drawn at.
function migrateRoomScale(room: any): Room {
  const legacyScale = room.scale;
  if (typeof legacyScale !== 'number' || legacyScale === CM_PER_GRID) {
    const { scale, ...rest } = room;
    return rest;
  }
  const ratio = legacyScale / CM_PER_GRID;
  const scalePt = (p: { x: number; y: number }) => ({ ...p, x: p.x * ratio, y: p.y * ratio });
  const { scale, ...rest } = room;
  return {
    ...rest,
    points: (room.points ?? []).map(scalePt),
    lighting: (room.lighting ?? []).map((el: any) =>
      el.kind === 'point' ? { ...el, x: el.x * ratio, y: el.y * ratio } : { ...el, points: el.points.map(scalePt) }
    ),
    selectedNiches: (room.selectedNiches ?? []).map((el: any) =>
      el.kind === 'path' ? { ...el, points: el.points.map(scalePt) } : el
    ),
  };
}

// One room the newer load steps can't read stays as it is stored, instead of
// taking every project with it: an empty list here gets saved over the real one
// by the next edit.
function loadRoom(r: any, fabrics: CatalogItem[], lightings: LightingCatalogItem[], profiles: CatalogItem[], inserts: InsertItem[]): Room {
  let room: Room;
  try { room = refreshLooks(migrateRoomScale(r), fabrics, lightings, profiles, inserts); } catch { return r; }
  // strips added in a niche before they were tied to it get tied now
  try { return syncNicheLights(linkNicheLights(room)); } catch { return room; }
}

/** Where projects that couldn't be read go before anything is saved over them */
export const BROKEN_KEY = 'ceiling_projects_broken';

function readProjects(): any[] {
  const raw = localStorage.getItem(KEY);
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    if (Array.isArray(list)) return list;
  } catch { /* kept below */ }
  if (!localStorage.getItem(BROKEN_KEY)) localStorage.setItem(BROKEN_KEY, raw);
  return [];
}

export function loadProjects(): Project[] {
  const projects = readProjects();
  // rooms show the price list's current look of what they use (their prices stay their own)
  const fabrics = loadFabrics(), lightings = loadLightings(), profiles = loadProfiles(), inserts = loadInserts();
  return projects.filter(p => p && typeof p === 'object').map((p: any) => ({
    ...p,
    rooms: Array.isArray(p.rooms) ? p.rooms.map((r: any) => loadRoom(r, fabrics, lightings, profiles, inserts)) : [],
  }));
}

export function saveProjects(projects: Project[]): void {
  // a stored list that can't be read is kept aside, never silently replaced
  readProjects();
  localStorage.setItem(KEY, JSON.stringify(projects));
  notifyChanged();
}

export function getProject(id: string): Project | null {
  return loadProjects().find(p => p.id === id) ?? null;
}

export function upsertProject(project: Project): void {
  const all = loadProjects();
  const idx = all.findIndex(p => p.id === project.id);
  if (idx >= 0) all[idx] = project;
  else all.unshift(project);
  saveProjects(all);
}

/** Saves the project's pricing and returns the updated project */
export function saveProjectPricing(project: Project, pricing: ProjectPricing): Project {
  // over the stored project: a screen's copy may predate a change synced from another phone
  const updated = { ...(getProject(project.id) ?? project), pricing, updatedAt: new Date().toISOString() };
  upsertProject(updated);
  return updated;
}

/**
 * Puts the room into the project as it is stored now, not into the copy an open
 * screen holds: edits of the client, the advance or other rooms that arrived from
 * another phone meanwhile stay. Returns the saved project (null: it's gone).
 */
export function saveRoomInProject(projectId: string, room: Room): Project | null {
  const current = getProject(projectId);
  if (!current) return null;
  const updated = withRoom(current, room);
  upsertProject(updated);
  return updated;
}

export function removeRoomFromProject(projectId: string, roomId: string): void {
  const current = getProject(projectId);
  if (!current) return;
  upsertProject({ ...current, rooms: current.rooms.filter(r => r.id !== roomId), updatedAt: new Date().toISOString() });
}

/** The project with this room put in: replaces the room with the same id, else adds it at the end */
export function withRoom(project: Project, room: Room): Project {
  const has = project.rooms.some(r => r.id === room.id);
  return {
    ...project,
    rooms: has ? project.rooms.map(r => r.id === room.id ? room : r) : [...project.rooms, room],
    updatedAt: new Date().toISOString(),
  };
}

export function deleteProject(id: string): void {
  // the explicit deletion is what cloud sync sends; a project merely missing never is
  recordDeletion(localStorageKV, 'project', id);
  saveProjects(loadProjects().filter(p => p.id !== id));
}

export function createProject(partial: Omit<Project, 'id' | 'createdAt' | 'updatedAt' | 'rooms' | 'status'>): Project {
  const now = new Date().toISOString();
  return {
    id: uuid(),
    createdAt: now,
    updatedAt: now,
    rooms: [],
    status: 'approval',
    currency: loadCurrency(),
    ...partial,
  };
}

/**
 * The master switches to another currency. Projects that never stored theirs were
 * priced in the old one: they keep it, so their estimates don't change label.
 */
export function saveCurrency(currency: string): void {
  const prev = loadCurrency();
  if (prev === currency) return;
  const all = readProjects();
  if (all.some(p => p && typeof p === 'object' && !p.currency)) {
    saveProjects(loadProjects().map(p => (p.currency ? p : { ...p, currency: prev })));
  }
  localStorage.setItem(CURRENCY_KEY, currency);
  notifyChanged();
}

// --- Fittings (visualizations without a project) ---

const FITTINGS_KEY = 'ceiling_fittings';

export const loadFittings  = () => loadList<Fitting>(FITTINGS_KEY);
export const getFitting    = (id: string) => loadFittings().find(f => f.id === id) ?? null;
export const deleteFitting = (id: string) => deleteListItem(FITTINGS_KEY, id, 'fitting');
export const upsertFitting = (item: Fitting) => upsertListItem(FITTINGS_KEY, item);

// --- Price list catalog ---

const FABRICS_KEY     = 'ceiling_fabrics';
const PROFILES_KEY    = 'ceiling_profiles';
const LIGHTINGS_KEY   = 'ceiling_lightings';
const SERVICES_KEY    = 'ceiling_services';
const ACCESSORIES_KEY = 'ceiling_accessories';
const NICHES_KEY      = 'ceiling_niches';
const INSERTS_KEY     = 'ceiling_inserts';

function loadList<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    const list = raw ? JSON.parse(raw) : [];
    if (Array.isArray(list)) return list;
  } catch { /* kept aside below */ }
  keepBroken(key);
  return [];
}

/** A stored list that can't be read is copied aside before anything is saved over it */
function keepBroken(key: string): void {
  const raw = localStorage.getItem(key);
  if (raw && !localStorage.getItem(`${key}_broken`)) localStorage.setItem(`${key}_broken`, raw);
}

function saveList<T>(key: string, items: T[]): void {
  localStorage.setItem(key, JSON.stringify(items));
  notifyChanged();
}

/** An app sample the master edited is theirs: it loses the sample mark */
function unseed<T>(item: T): T {
  if (!item || typeof item !== 'object' || !('seed' in item)) return item;
  const rest = { ...item } as T & { seed?: boolean };
  delete rest.seed;
  return rest;
}

function upsertListItem<T extends { id: string }>(key: string, item: T): void {
  const all = loadList<T>(key);
  item = unseed(item);
  const idx = all.findIndex(i => i.id === item.id);
  if (idx >= 0) all[idx] = item; else all.unshift(item);
  saveList(key, all);
}

function deleteListItem(key: string, id: string, kind: DocKind): void {
  recordDeletion(localStorageKV, kind, id);
  saveList(key, loadList<{ id: string }>(key).filter(i => i.id !== id));
}

export const loadFabrics  = () => loadList<CatalogItem>(FABRICS_KEY);
export const deleteFabric = (id: string) => deleteListItem(FABRICS_KEY, id, 'fabric');
export function upsertFabric(item: CatalogItem): void {
  let all = loadFabrics();
  item = unseed(item);
  if (item.isDefault) all = all.map(i => ({ ...i, isDefault: false }));
  const idx = all.findIndex(i => i.id === item.id);
  if (idx >= 0) all[idx] = item; else all.unshift(item);
  saveList(FABRICS_KEY, all);
}

export const loadProfiles  = () => loadList<CatalogItem>(PROFILES_KEY);
export const deleteProfile = (id: string) => deleteListItem(PROFILES_KEY, id, 'profile');
export function upsertProfile(item: CatalogItem): void {
  let all = loadProfiles();
  item = unseed(item);
  if (item.isDefault) all = all.map(i => ({ ...i, isDefault: false }));
  const idx = all.findIndex(i => i.id === item.id);
  if (idx >= 0) all[idx] = item; else all.unshift(item);
  saveList(PROFILES_KEY, all);
}

export const loadLightings  = () => loadList<LightingCatalogItem>(LIGHTINGS_KEY);
export const upsertLighting = (item: LightingCatalogItem) => upsertListItem(LIGHTINGS_KEY, item);
export const deleteLighting = (id: string) => deleteListItem(LIGHTINGS_KEY, id, 'lighting');

export const loadServices   = () => loadList<AdditionalService>(SERVICES_KEY);
export const upsertService  = (item: AdditionalService) => upsertListItem(SERVICES_KEY, item);
export const deleteService  = (id: string) => deleteListItem(SERVICES_KEY, id, 'service');

export const loadAccessories  = () => loadList<Accessory>(ACCESSORIES_KEY);
export const upsertAccessory  = (item: Accessory) => upsertListItem(ACCESSORIES_KEY, item);
export const deleteAccessory  = (id: string) => deleteListItem(ACCESSORIES_KEY, id, 'accessory');

export const loadNiches   = () => loadList<NicheItem>(NICHES_KEY);
export const upsertNiche  = (item: NicheItem) => upsertListItem(NICHES_KEY, item);
export const deleteNiche  = (id: string) => deleteListItem(NICHES_KEY, id, 'niche');

export const loadInserts  = () => loadList<InsertItem>(INSERTS_KEY);
export const deleteInsert = (id: string) => deleteListItem(INSERTS_KEY, id, 'insert');
export function upsertInsert(item: InsertItem): void {
  let all = loadInserts();
  item = unseed(item);
  if (item.isDefault) all = all.map(i => ({ ...i, isDefault: false }));
  const idx = all.findIndex(i => i.id === item.id);
  if (idx >= 0) all[idx] = item; else all.unshift(item);
  saveList(INSERTS_KEY, all);
}

/** Set once the price list got its samples; never seeded again after that */
export const SEEDED_KEY = 'ceiling_seeded';

/**
 * Sample price list for a phone (or an account on it) that has none yet. Runs
 * once: a list the master shortened or emptied stays as it is.
 */
export function seedCatalog(): void {
  // before seeding: a phone with older data is told apart by its seeded price list
  const kv = { get: (k: string) => localStorage.getItem(k), set: (k: string, v: string) => localStorage.setItem(k, v) };
  const lang = ensureAppLang(kv, phoneTags(), hasLegacyData());
  ensureRegionDefaults(lang);
  if (localStorage.getItem(SEEDED_KEY)) return;
  // samples in the master's language, priced for their market
  const tr = (key: string) => stringOf(lang, `seed.${key}`);
  const currency = loadCurrency();
  // installs from before the flag: a list that is stored at all is the master's
  const fresh = (key: string) => localStorage.getItem(key) === null;
  // the mark lets the first sync of an account drop untouched samples (see dropUnsyncedSeeds)
  const seeded = <T extends object>(items: T[]) => items.map(i => ({ ...scaleSample(i, currency), seed: true }));
  if (fresh(FABRICS_KEY)) {
    saveList<CatalogItem>(FABRICS_KEY, seeded([
      { id: uuid(), title: tr('fabricMatte'), price: 500, priceCorner: 150, priceInstall: 200, priceInstallCorner: 50, isDefault: true,  color: '#f5f5f5', description: '', finish: 'matte' },
      { id: uuid(), title: tr('fabricGloss'), price: 650, priceCorner: 150, priceInstall: 220, priceInstallCorner: 50, isDefault: false, color: '#ddeeff', description: '', finish: 'gloss' },
      { id: uuid(), title: tr('fabricSatin'), price: 600, priceCorner: 150, priceInstall: 210, priceInstallCorner: 50, isDefault: false, color: '#e8e8e8', description: '', finish: 'satin' },
    ]));
  }
  if (fresh(PROFILES_KEY)) {
    saveList<CatalogItem>(PROFILES_KEY, seeded([
      { id: uuid(), title: tr('profileStd'), price: 150, priceCorner:  80, priceInstall:  60, priceInstallCorner: 30, isDefault: true,  color: '#ffffff', description: '', profileKind: 'standard', insertGroove: true },
      { id: uuid(), title: tr('profileAlu'), price: 250, priceCorner: 120, priceInstall:  80, priceInstallCorner: 40, isDefault: false, color: '#c0c0c0', description: '', profileKind: 'standard', insertGroove: true },
      { id: uuid(), title: tr('profileShadow'), price: 900, priceCorner: 300, priceInstall: 400, priceInstallCorner: 150, isDefault: false, color: '#1c1c1e', description: '', profileKind: 'shadow', insertGroove: false },
      { id: uuid(), title: tr('profileFloat'), price: 1400, priceCorner: 400, priceInstall: 600, priceInstallCorner: 200, isDefault: false, color: '#ffffff', description: '', profileKind: 'floating', insertGroove: false },
    ]));
  }
  if (fresh(LIGHTINGS_KEY)) {
    saveList<LightingCatalogItem>(LIGHTINGS_KEY, seeded([
      { id: uuid(), title: tr('lightSpot'), type: 'spot',       placement: 'point', unit: 'pcs',   symbol: '⊙', price: 150, priceInstall:  80, color: '#fff9c4', description: '' },
      { id: uuid(), title: tr('lightChandelier'), type: 'chandelier', placement: 'point', unit: 'pcs',   symbol: '✦', price: 500, priceInstall: 200, color: '#fff3e0', description: '' },
      { id: uuid(), title: tr('lightStrip'), type: 'strip',      placement: 'path',  unit: 'meter', symbol: '—', price: 300, priceInstall: 120, color: '#fffde7', description: '' },
      { id: uuid(), title: tr('lightTrack'), type: 'track',      placement: 'path',  unit: 'meter', symbol: '—', price: 400, priceInstall: 150, color: '#e3f2fd', description: '' },
    ]));
  }
  if (fresh(ACCESSORIES_KEY)) {
    saveList<Accessory>(ACCESSORIES_KEY, seeded([
      { id: uuid(), title: tr('accRing'), price:  50, priceInstall:  30, unit: stringOf(lang, 'unit.pcs'), description: '' },
      { id: uuid(), title: tr('accHatch'), price: 800, priceInstall: 200, unit: stringOf(lang, 'unit.pcs'), description: '' },
      { id: uuid(), title: tr('accPlatform'), price: 150, priceInstall: 100, unit: stringOf(lang, 'unit.pcs'), description: '' },
    ]));
  }
  if (fresh(INSERTS_KEY)) {
    saveList<InsertItem>(INSERTS_KEY, seeded([
      { id: uuid(), title: tr('insertWhite'), color: '#ffffff', price: 40, priceInstall: 20, isDefault: true,  description: '' },
      { id: uuid(), title: tr('insertBlack'), color: '#1c1c1c', price: 40, priceInstall: 20, isDefault: false, description: '' },
    ]));
  }
  if (fresh(NICHES_KEY)) {
    const niche = (n: Omit<NicheItem, 'id' | 'unit' | 'description'>): NicheItem =>
      ({ id: uuid(), unit: 'perimeter', description: '', ...n });
    saveList<NicheItem>(NICHES_KEY, seeded([
      niche({ title: tr('nichePk5'), type: 'curtain', price: 2800, priceInstall: 700, priceCap: 300, priceInstallCap: 100, priceCorner: 500, priceInstallCorner: 300 }),
      niche({ title: tr('nichePk15'), type: 'curtain', price: 2500, priceInstall: 700, priceCap: 300, priceInstallCap: 100, priceCorner: 500, priceInstallCorner: 300 }),
      niche({ title: tr('nichePk14'), type: 'curtain', price: 2600, priceInstall: 800, priceCap: 300, priceInstallCap: 100, priceCorner: 500, priceInstallCorner: 300 }),
      niche({ title: tr('nicheTimber'), type: 'cornice', price: 1200, priceInstall: 600, priceCap: 200, priceInstallCap: 100, priceCorner: 300, priceInstallCorner: 200, priceCornice: 700, priceInstallCornice: 300 }),
      niche({ title: tr('nicheSigma'), type: 'cornice', price: 2200, priceInstall: 700, priceCap: 250, priceInstallCap: 100, priceCorner: 400, priceInstallCorner: 250, priceCornice: 700, priceInstallCornice: 300 }),
    ]));
  }
  localStorage.setItem(SEEDED_KEY, '1');
}

// --- Master profile ---

const PROFILE_KEY = 'ceiling_master_profile';

const emptyProfile = (): MasterProfile => ({ name: '', company: '', phone: '', city: '', email: '' });

export function loadMasterProfile(): MasterProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    return raw ? { ...emptyProfile(), ...JSON.parse(raw) } : emptyProfile();
  } catch { return emptyProfile(); }
}

export function saveMasterProfile(profile: MasterProfile): void {
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  notifyChanged();
}

// ---

export function createRoom(name: string): Room {
  const defaultFabric = loadFabrics().find(i => i.isDefault) ?? null;
  return {
    id: uuid(),
    name,
    points: [],
    fabricId: defaultFabric ? defaultFabric.id : null,
    fabric:   defaultFabric ? { ...defaultFabric } : null,
    profileSegments: [],
    lighting: [],
    selectedAccessories: [],
    selectedServices: [],
    selectedNiches: [],
    areaSqm: 0,
    perimeterM: 0,
    visualization: null,
  };
}
