// Cloud sync with the line backend (roomline_backend, /sync/push + /sync/pull).
//
// No per-write outbox: every round compares what is stored now with what was last
// synced (a hash per document), so any write — upsert, seed, a direct saveList —
// is picked up without storage.ts having to remember to mark it.
//
// Images stay data URLs on the phone. On the wire they are "file:<id>" refs to
// uploaded files, so documents stay small and another device downloads them.

import { Project } from '../types';
import { ApiError, api, apiDataUrl, apiUpload } from './api';
import { projectEstimate } from './pricing';

/** Format of stored documents. Bump together with a migration in storage.ts. */
// 2: niches inside the room (kind 'inside') — older apps can't read them
// 3: insert strips — a price-list kind and a room's pick older apps would drop
// 4: currencies — the master's in settings, each project's own; older apps would drop them
export const SCHEMA_VERSION = 4;

export const STATE_KEY = 'ceiling_sync';

export type ListKind = 'project' | 'fitting' | 'fabric' | 'profile' | 'lighting' | 'service' | 'accessory' | 'niche' | 'insert';
export type DocKind = ListKind | 'master_profile' | 'settings';

export const LIST_KEYS: Record<ListKind, string> = {
  project: 'ceiling_projects',
  fitting: 'ceiling_fittings',
  fabric: 'ceiling_fabrics',
  profile: 'ceiling_profiles',
  lighting: 'ceiling_lightings',
  service: 'ceiling_services',
  accessory: 'ceiling_accessories',
  niche: 'ceiling_niches',
  insert: 'ceiling_inserts',
};
export const PROFILE_KEY = 'ceiling_master_profile';
/** single-value settings synced as one document; device settings (language) are not */
export const SETTINGS_KEYS = ['ceiling_shrink_pct', 'ceiling_currency', 'ceiling_units', 'ceiling_imperial_style', 'ceiling_inch_precision', 'ceiling_metric_style'];
const PROFILE_ID = 'master_profile';
const SETTINGS_ID = 'settings';

// ── Storage access (localStorage in the app, a Map in tests) ──

export interface KV {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

export const localStorageKV: KV = {
  get: k => localStorage.getItem(k),
  set: (k, v) => localStorage.setItem(k, v),
  remove: k => localStorage.removeItem(k),
};

// ── State ──

export interface Entry {
  /** server version this phone last saw */
  v: number;
  /** hash of the document as it was last pushed or pulled (wire form) */
  h: string;
  /** kind, needed to send its deletion once it's gone from the phone */
  k: DocKind;
}

export interface SyncState {
  cursor: string;
  docs: Record<string, Entry>;
  /** image hash → uploaded file id */
  files: Record<string, string>;
  lastSyncAt?: string;
  /** a document came from a newer app version: this one has to update */
  needsUpgrade?: boolean;
  /** the first full pull is done (a cursor rewound to '' must not count as a new phone) */
  joined?: boolean;
  /** documents from a newer app, left alone: id → their schema version */
  skipped?: Record<string, number>;
  /** where the pull goes back to once this app can read the skipped documents */
  resumeCursor?: string;
  /** SCHEMA_VERSION of the app that skipped them: an updated app pulls them again */
  skippedBy?: number;
  /** content the server refused (too large, invalid): not resent until it changes */
  rejected?: Record<string, { h: string; error: string }>;
}

export const emptyState = (): SyncState => ({ cursor: '', docs: {}, files: {} });

export function loadState(kv: KV): SyncState {
  try {
    const s = JSON.parse(kv.get(STATE_KEY) ?? 'null');
    return s && typeof s === 'object' ? { ...emptyState(), ...s } : emptyState();
  } catch {
    return emptyState();
  }
}

export const saveState = (kv: KV, s: SyncState) => kv.set(STATE_KEY, JSON.stringify(s));

// ── Deletions ──

/**
 * Deletions the master made on this phone (id → kind). Only these go to the server:
 * a document merely missing from storage (a list that failed to load, a lost key)
 * never turns into a deletion.
 */
export const DELETED_KEY = 'ceiling_deleted';

export function loadDeleted(kv: KV): Record<string, DocKind> {
  try {
    const d = JSON.parse(kv.get(DELETED_KEY) ?? 'null');
    return d && typeof d === 'object' && !Array.isArray(d) ? d : {};
  } catch {
    return {};
  }
}

export function recordDeletion(kv: KV, kind: DocKind, id: string): void {
  const d = loadDeleted(kv);
  d[id] = kind;
  kv.set(DELETED_KEY, JSON.stringify(d));
}

function forgetDeletions(kv: KV, ids: string[]): void {
  if (!ids.length) return;
  const d = loadDeleted(kv);
  for (const id of ids) delete d[id];
  if (Object.keys(d).length) kv.set(DELETED_KEY, JSON.stringify(d)); else kv.remove(DELETED_KEY);
}

// ── Local documents ──

export interface LocalDoc {
  id: string;
  kind: DocKind;
  data: any;
}

function parse(raw: string | null): any {
  try { return raw ? JSON.parse(raw) : null; } catch { return null; }
}

const LIST_KINDS = Object.keys(LIST_KEYS) as ListKind[];
const isListKind = (k: DocKind): k is ListKind => k in LIST_KEYS;

/** A stored list that exists but can't be read: sync stops rather than guess. */
export class LocalUnreadable extends Error {
  constructor(public kind: ListKind) { super(`unreadable ${kind}`); }
}

/** null = the key isn't there; throws LocalUnreadable when it is there but broken. */
function readList(kv: KV, kind: ListKind): any[] | null {
  const raw = kv.get(LIST_KEYS[kind]);
  if (raw === null) return null;
  const list = parse(raw);
  if (!Array.isArray(list)) throw new LocalUnreadable(kind);
  return list;
}

/** Lists on this phone that are stored but can't be read. */
export function unreadableLists(kv: KV): ListKind[] {
  return LIST_KINDS.filter(kind => {
    try { readList(kv, kind); return false; } catch { return true; }
  });
}

function listDocs(kind: ListKind, list: any[] | null): LocalDoc[] {
  const out: LocalDoc[] = [];
  for (const item of list ?? []) if (item && typeof item.id === 'string') out.push({ id: item.id, kind, data: item });
  return out;
}

export function readLocal(kv: KV): LocalDoc[] {
  return [...LIST_KINDS.flatMap(kind => listDocs(kind, readList(kv, kind))), ...readSingletons(kv)];
}

function readSingletons(kv: KV): LocalDoc[] {
  const out: LocalDoc[] = [];
  const profile = parse(kv.get(PROFILE_KEY));
  if (profile && typeof profile === 'object') out.push({ id: PROFILE_ID, kind: 'master_profile', data: profile });
  const settings: Record<string, string> = {};
  for (const k of SETTINGS_KEYS) {
    const v = kv.get(k);
    if (v !== null) settings[k] = v;
  }
  if (Object.keys(settings).length) out.push({ id: SETTINGS_ID, kind: 'settings', data: settings });
  return out;
}

/** Writes one document into its place in localStorage; data null = deleted. */
export function writeLocal(kv: KV, kind: DocKind, id: string, data: any | null): void {
  if (kind === 'master_profile') {
    if (data) kv.set(PROFILE_KEY, JSON.stringify(data)); else kv.remove(PROFILE_KEY);
    return;
  }
  if (kind === 'settings') {
    for (const k of SETTINGS_KEYS) {
      const v = data?.[k];
      if (typeof v === 'string') kv.set(k, v); else kv.remove(k);
    }
    return;
  }
  const list = readList(kv, kind) ?? [];
  putInList(list, id, data);
  kv.set(LIST_KEYS[kind], JSON.stringify(list));
}

const docHash = (data: unknown): string => (data ? hash(JSON.stringify(data)) : '-');

function putInList(list: any[], id: string, data: any | null): void {
  const idx = list.findIndex(i => i?.id === id);
  if (!data) {
    if (idx >= 0) list.splice(idx, 1);
  } else if (idx >= 0) {
    list[idx] = data;
  } else {
    list.unshift(data);
  }
}

/**
 * The phone's documents while a batch from the server is applied: each list is
 * parsed once and written back once by flush(). Lists hold every image as base64,
 * so doing that per document made a first sync quadratic.
 *
 * Images download between reading and flush(), and the master keeps working
 * meanwhile: flush() re-reads every list and puts in only the documents it wrote,
 * and only those nobody changed on the phone in between (returned, so the caller
 * can leave them unsynced).
 */
export class LocalDocs {
  private byId = new Map<string, LocalDoc>();
  /** what each written document looked like when read (to notice a local edit since) */
  private seen = new Map<string, string>();
  private pending = new Map<ListKind, Map<string, unknown>>();

  constructor(private kv: KV) {
    for (const kind of LIST_KINDS) for (const d of listDocs(kind, readList(kv, kind))) this.byId.set(d.id, d);
    for (const d of readSingletons(kv)) this.byId.set(d.id, d);
  }

  get(id: string): LocalDoc | undefined {
    return this.byId.get(id);
  }

  /** data null = deleted. Lists reach storage on flush(); the profile and settings at once. */
  write(kind: DocKind, id: string, data: any | null): void {
    if (!isListKind(kind)) {
      writeLocal(this.kv, kind, id, data);
      this.byId.delete(id);
      for (const d of readSingletons(this.kv)) if (d.id === id) this.byId.set(id, d);
      return;
    }
    if (!this.seen.has(id)) this.seen.set(id, docHash(this.byId.get(id)?.data));
    let m = this.pending.get(kind);
    if (!m) this.pending.set(kind, m = new Map());
    m.set(id, data);
    if (data) this.byId.set(id, { id, kind, data }); else this.byId.delete(id);
  }

  /** Writes the batch; returns ids left out because they changed on the phone meanwhile. */
  flush(): string[] {
    const kept: string[] = [];
    for (const [kind, writes] of this.pending) {
      const list = readList(this.kv, kind) ?? [];
      for (const [id, data] of writes) {
        const now = list.find(i => i?.id === id);
        if (docHash(now) !== this.seen.get(id)) { kept.push(id); continue; }
        putInList(list, id, data);
      }
      this.kv.set(LIST_KEYS[kind], JSON.stringify(list));
    }
    this.pending.clear();
    this.seen.clear();
    return kept;
  }
}

// ── Hashing and images ──

/** cyrb53: fast, good enough to notice a changed document */
export function hash(str: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// Image hashes for the sync round in progress: a round hashes every image on the
// phone several times (megabytes of base64), and a Map lookup is native and fast.
let roundImageHashes: Map<string, string> | null = null;

export function imageHash(img: string): string {
  if (!roundImageHashes) return hash(img);
  let h = roundImageHashes.get(img);
  if (h === undefined) roundImageHashes.set(img, h = hash(img));
  return h;
}

export const isImage = (s: unknown): s is string => typeof s === 'string' && s.startsWith('data:image/');
// Only the server's file ids (UUIDs) count: a note that happens to start with "file:" is text.
const FILE_REF = /^file:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isFileRef = (s: unknown): s is string => typeof s === 'string' && FILE_REF.test(s);

/** Deep copy with every string passed through fn. */
export function mapStrings(v: any, fn: (s: string) => string): any {
  if (typeof v === 'string') return fn(v);
  if (Array.isArray(v)) return v.map(x => mapStrings(x, fn));
  if (v && typeof v === 'object') {
    const out: any = {};
    for (const k of Object.keys(v)) out[k] = mapStrings(v[k], fn);
    return out;
  }
  return v;
}

export function collectStrings(v: any, pred: (s: string) => boolean, out: string[] = []): string[] {
  if (typeof v === 'string') { if (pred(v)) out.push(v); }
  else if (Array.isArray(v)) v.forEach(x => collectStrings(x, pred, out));
  else if (v && typeof v === 'object') Object.values(v).forEach(x => collectStrings(x, pred, out));
  return out;
}

/** The document as it goes to the server: images replaced by file refs. */
export function toWire(data: any, files: Record<string, string>): any {
  return wireOf(data, files).wire;
}

/** pending = an image in it isn't uploaded yet (decided here, not by scanning the text) */
function wireOf(data: unknown, files: Record<string, string>): { wire: unknown; pending: boolean } {
  let pending = false;
  const wire = mapStrings(data, s => {
    if (!isImage(s)) return s;
    const h = imageHash(s);
    const id = files[h];
    if (id) return `file:${id}`;
    pending = true;
    return `pending:${h}`;
  });
  return { wire, pending };
}

export const wireHash = (data: any, files: Record<string, string>) => hash(JSON.stringify(toWire(data, files)));

// ── Push ──

export interface Change {
  id: string;
  kind: DocKind;
  data?: any;
  deleted?: boolean;
  base_version: number;
  schema_version: number;
  client_updated_at: string;
  meta?: Record<string, number>;
}

/** Totals for the server's lists (it never recalculates the estimate itself). */
export function projectMeta(data: Project): Record<string, number> | undefined {
  try {
    const e = projectEstimate({ ...data, rooms: data.rooms ?? [] });
    return { total_client: Math.round(e.clientTotal * 100) / 100, total_worker: Math.round(e.workerTotal * 100) / 100 };
  } catch {
    return undefined;
  }
}

export interface Outstanding {
  changes: Change[];
  /** documents that wait for an image upload */
  waiting: string[];
  /** documents whose current content the server refused */
  rejected: { id: string; error: string }[];
}

/**
 * What has to go to the server: documents that changed since the last sync and
 * deletions the master made of documents the server knows. A document with an
 * image that isn't uploaded yet waits for the next round.
 */
export function diff(local: LocalDoc[], state: SyncState, now = new Date(), deleted: Record<string, DocKind> = {}): Change[] {
  return outstanding(local, state, now, deleted).changes;
}

export function outstanding(local: LocalDoc[], state: SyncState, now = new Date(), deleted: Record<string, DocKind> = {}): Outstanding {
  const changes: Change[] = [];
  const waiting: string[] = [];
  const rejected: Outstanding['rejected'] = [];
  const seen = new Set<string>();
  for (const d of local) {
    seen.add(d.id);
    const { wire, pending } = wireOf(d.data, state.files);
    const h = hash(JSON.stringify(wire));
    const entry = state.docs[d.id];
    if (entry && entry.h === h) continue;
    if (pending) { waiting.push(d.id); continue; }
    const refused = state.rejected?.[d.id];
    if (refused && refused.h === h) { rejected.push({ id: d.id, error: refused.error }); continue; }
    changes.push({
      id: d.id,
      kind: d.kind,
      data: wire,
      base_version: entry?.v ?? 0,
      schema_version: SCHEMA_VERSION,
      client_updated_at: typeof d.data?.updatedAt === 'string' ? d.data.updatedAt : now.toISOString(),
      meta: d.kind === 'project' ? projectMeta(d.data) : undefined,
    });
  }
  for (const id of Object.keys(deleted)) {
    const entry = state.docs[id];
    if (seen.has(id) || !entry) continue;
    changes.push({ id, kind: entry.k, deleted: true, base_version: entry.v, schema_version: SCHEMA_VERSION, client_updated_at: now.toISOString() });
  }
  return { changes, waiting, rejected };
}

export interface PushResult {
  id: string;
  status: 'ok' | 'conflict' | 'rejected' | 'upgrade';
  version: number;
  error?: string;
  overwrote?: boolean;
  document?: RemoteDoc;
}

/** Records what the server accepted. Returns the server versions that won conflicts. */
export function applyPushResults(state: SyncState, changes: Change[], results: PushResult[]): RemoteDoc[] {
  const won: RemoteDoc[] = [];
  const byId = new Map(changes.map(c => [c.id, c]));
  for (const r of results) {
    const c = byId.get(r.id);
    if (!c) continue;
    if (r.status !== 'rejected' && state.rejected) delete state.rejected[r.id];
    if (r.status === 'ok') {
      if (c.deleted) delete state.docs[r.id];
      else state.docs[r.id] = { v: r.version, h: hash(JSON.stringify(c.data)), k: c.kind };
    } else if (r.status === 'conflict' && r.document) {
      won.push(r.document);
    } else if (r.status === 'upgrade') {
      state.needsUpgrade = true;
    } else if (r.status === 'rejected' && !c.deleted) {
      // Not resent until it changes, but never counted as synced: the master sees
      // that the cloud has no copy, and why.
      (state.rejected ??= {})[r.id] = { h: hash(JSON.stringify(c.data)), error: r.error ?? 'rejected' };
    }
  }
  return won;
}

// ── Pull ──

export interface RemoteDoc {
  id: string;
  kind: DocKind;
  data: any | null;
  version: number;
  schema_version: number;
  deleted: boolean;
}

/**
 * Applies a document from the server unless this phone has its own unsynced edit
 * of it (that edit goes up next round and the server settles it). force = the
 * server already settled a conflict in its favour.
 * fetchFile turns "file:<id>" into a data URL (from this phone or downloaded).
 */
export async function applyRemote(
  kv: KV, state: SyncState, doc: RemoteDoc,
  fetchFile: (id: string) => Promise<string>,
  opts: ApplyOptions = {},
): Promise<boolean> {
  const entry = state.docs[doc.id];
  if (!opts.force && entry && doc.version <= entry.v) return false;
  if (doc.schema_version > SCHEMA_VERSION) {
    // remembered, so the pull comes back for it once the app can read it
    (state.skipped ??= {})[doc.id] = doc.schema_version;
    state.needsUpgrade = true;
    return false;
  }
  if (state.skipped) delete state.skipped[doc.id];

  // without a batch of its own, the document goes straight to storage
  const local = opts.local ?? new LocalDocs(kv);
  if (!willApply(state, doc, local, opts)) return false;

  if (doc.deleted || !doc.data) {
    local.write(doc.kind, doc.id, null);
    delete state.docs[doc.id];
  } else {
    const refs = [...new Set(collectStrings(doc.data, isFileRef))];
    const urls = await mapPool(refs, FILE_CONCURRENCY, ref => fetchFileOrKeep(fetchFile, ref));
    const byRef = new Map<string, string>();
    refs.forEach((ref, i) => {
      if (urls[i] === null) return; // a file the server lost: the rest of the document still comes
      byRef.set(ref, urls[i]!);
      state.files[imageHash(urls[i]!)] = ref.slice(5);
    });
    const data = mapStrings(doc.data, s => byRef.get(s) ?? s);
    local.write(doc.kind, doc.id, data);
    state.docs[doc.id] = { v: doc.version, h: wireHash(data, state.files), k: doc.kind };
  }
  if (!opts.local) local.flush();
  return true;
}

export interface ApplyOptions {
  force?: boolean;
  /** a phone joining the account takes its profile and settings over local defaults */
  adopt?: boolean;
  /** the batch being applied; written to storage by the caller's flush() */
  local?: LocalDocs;
}

/** Whether applyRemote writes this document (it also downloads its images then). */
export function willApply(state: SyncState, doc: RemoteDoc, local: LocalDocs, { force = false, adopt = false }: ApplyOptions = {}): boolean {
  const entry = state.docs[doc.id];
  if (!force && entry && doc.version <= entry.v) return false;
  if (doc.schema_version > SCHEMA_VERSION) return false;
  if (force || adopt) return true;
  const mine = local.get(doc.id);
  const dirty = mine ? !entry || wireHash(mine.data, state.files) !== entry.h : !!entry;
  return !dirty;
}

// ── Files ──

/** null = the server can't give this one file; a lost network or session still stops the round */
async function fetchFileOrKeep(fetchFile: (id: string) => Promise<string>, ref: string): Promise<string | null> {
  try {
    return await fetchFile(ref.slice(5));
  } catch (e) {
    if (e instanceof ApiError && (e.code === 'network' || e.code === 'unauthorized')) throw e;
    return null;
  }
}

/** Uploads and downloads at once: enough to fill the line, few enough for a phone. */
export const FILE_CONCURRENCY = 4;

/**
 * fn over items, at most `limit` running at a time; results in order. After the
 * first error nothing new starts, and it is rethrown once the running ones settle
 * (so none of them writes the sync state after the round has ended).
 */
export async function mapPool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  const errors: unknown[] = [];
  let next = 0;
  const worker = async () => {
    while (!errors.length && next < items.length) {
      const i = next++;
      try { out[i] = await fn(items[i]); } catch (e) { errors.push(e); }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  if (errors.length) throw errors[0];
  return out;
}

// ── One full round ──

export interface SyncReport {
  pushed: number;
  pulled: number;
  rejected: number;
  /** what still waits after the round, as pendingCount() would say */
  pending: number;
}

/** The session the round ran for has ended: it stopped without touching storage. */
export class SyncAborted extends Error {
  constructor() { super('sync aborted'); }
}

/**
 * Storage and transport that stop working once alive() turns false (signed out,
 * another account signed in): a round still waiting for the network can't write
 * the old account's answers into the new account's storage.
 */
export function guarded(kv: KV, t: Transport, alive: () => boolean): { kv: KV; t: Transport } {
  const check = () => { if (!alive()) throw new SyncAborted(); };
  const after = async <R>(p: Promise<R>): Promise<R> => { const r = await p; check(); return r; };
  return {
    kv: {
      get: k => kv.get(k),
      set: (k, v) => { check(); kv.set(k, v); },
      remove: k => { check(); kv.remove(k); },
    },
    t: {
      push: changes => { check(); return after(t.push(changes)); },
      pull: since => { check(); return after(t.pull(since)); },
      upload: url => { check(); return after(t.upload(url)); },
      download: id => { check(); return after(t.download(id)); },
    },
  };
}

export interface Transport {
  push(changes: Change[]): Promise<PushResult[]>;
  pull(since: string): Promise<{ changes: RemoteDoc[]; next: string; more: boolean }>;
  upload(dataUrl: string): Promise<string>;
  download(id: string): Promise<string>;
}

const PUSH_BATCH = 100;

const SINGLETONS: DocKind[] = ['master_profile', 'settings'];
/** price-list kinds every phone seeds with its own defaults on first start */
export const CATALOG_KINDS: ListKind[] = ['fabric', 'profile', 'lighting', 'service', 'accessory', 'niche', 'insert'];

/**
 * First sync of a phone that joins an account: where the account already has a
 * price list, the phone's never-synced defaults go (otherwise every device would
 * add its own copy). Projects and fittings are never dropped.
 */
export function dropUnsyncedSeeds(kv: KV, state: SyncState, serverKinds: Set<DocKind>): void {
  for (const kind of CATALOG_KINDS) {
    if (!serverKinds.has(kind)) continue;
    const list = parse(kv.get(LIST_KEYS[kind]));
    if (!Array.isArray(list)) continue;
    // only the app's untouched samples go; anything the master made stays and goes up
    const keep = list.filter(i => state.docs[i?.id] || !i?.seed);
    if (keep.length !== list.length) kv.set(LIST_KEYS[kind], JSON.stringify(keep));
  }
}

/** Upload new images → pull what other devices did → push this phone's changes. */
export async function syncRound(kv: KV, t: Transport): Promise<SyncReport> {
  const outer = roundImageHashes;
  roundImageHashes = outer ?? new Map();
  try {
    return await round(kv, t);
  } finally {
    roundImageHashes = outer;
  }
}

async function round(kv: KV, t: Transport): Promise<SyncReport> {
  // A list that can't be read would look like "everything deleted" and be filled
  // from the server over what is still in it: nothing happens until it is sorted out.
  const broken = unreadableLists(kv);
  if (broken.length) throw new LocalUnreadable(broken[0]);

  const state = loadState(kv);
  const report: SyncReport = { pushed: 0, pulled: 0, rejected: 0, pending: 0 };

  // Documents the server knows that are gone from the phone without the master
  // deleting them (a lost key, a reset list) come back from the server.
  if (state.cursor && state.joined === undefined) state.joined = true; // a phone synced before this field
  const deleted = loadDeleted(kv);
  const present = new Set(readLocal(kv).map(d => d.id));
  let lost = false;
  for (const id of Object.keys(state.docs)) {
    if (present.has(id) || deleted[id]) continue;
    delete state.docs[id];
    lost = true;
  }
  // skipped documents this version can read now, and lost ones: pull again from
  // where they were (already applied documents are passed over by their version)
  const skipped = Object.values(state.skipped ?? {});
  const readable = skipped.length > 0 && (state.skippedBy !== SCHEMA_VERSION || skipped.some(v => v <= SCHEMA_VERSION));
  if (lost) {
    state.cursor = '';
    state.skipped = {};
    state.resumeCursor = undefined;
  } else if (readable) {
    state.cursor = state.resumeCursor ?? '';
    state.skipped = {};
    state.resumeCursor = undefined;
  }
  state.needsUpgrade = false;

  // images on this phone by hash, so a "file:" ref to our own upload never downloads
  const ownImages = new Map<string, string>();
  for (const d of readLocal(kv)) for (const img of collectStrings(d.data, isImage)) ownImages.set(imageHash(img), img);

  const toUpload = [...ownImages].filter(([h]) => !state.files[h]);
  await mapPool(toUpload, FILE_CONCURRENCY, async ([h, img]) => {
    try {
      state.files[h] = await t.upload(img);
      saveState(kv, state);
    } catch (e) {
      if (e instanceof SyncAborted) throw e;
      if (e instanceof ApiError && (e.code === 'network' || e.code === 'unauthorized')) throw e;
      // a file the server refuses: its document waits (and is counted), everything else goes on
    }
  });
  const byFileId = new Map(Object.entries(state.files).map(([h, id]) => [id, h]));
  const downloads = new Map<string, Promise<string>>();
  const fetchFile = (id: string): Promise<string> => {
    const own = ownImages.get(byFileId.get(id) ?? '');
    if (own) return Promise.resolve(own);
    let p = downloads.get(id);
    if (!p) downloads.set(id, p = t.download(id));
    return p;
  };

  // Pull first: a fresh phone takes the account's profile and price list instead of
  // pushing its own defaults over them.
  const firstSync = !state.cursor && !state.joined;
  const serverKinds = new Set<DocKind>();
  for (;;) {
    const since = state.cursor;
    const page = await t.pull(since);
    const local = new LocalDocs(kv);
    const opts = (doc: RemoteDoc): ApplyOptions => ({ adopt: firstSync && SINGLETONS.includes(doc.kind), local });

    // the page's images first, several at a time
    const ids = new Set<string>();
    for (const doc of page.changes) {
      if (doc.deleted || !doc.data || !willApply(state, doc, local, opts(doc))) continue;
      for (const ref of collectStrings(doc.data, isFileRef)) ids.add(ref.slice(5));
    }
    await mapPool([...ids], FILE_CONCURRENCY, id => fetchFileOrKeep(fetchFile, `file:${id}`));

    const skippedBefore = Object.keys(state.skipped ?? {}).length;
    for (const doc of page.changes) {
      if (!doc.deleted) serverKinds.add(doc.kind);
      if (await applyRemote(kv, state, doc, fetchFile, opts(doc))) report.pulled++;
    }
    // storage and sync state change together: never a document applied but not recorded
    for (const id of local.flush()) delete state.docs[id]; // edited meanwhile: goes up as the master's
    if (Object.keys(state.skipped ?? {}).length > skippedBefore) {
      if (state.resumeCursor === undefined) state.resumeCursor = since;
      state.skippedBy = SCHEMA_VERSION;
    }
    state.cursor = page.next;
    saveState(kv, state);
    if (!page.more) break;
  }
  state.joined = true;
  if (firstSync) dropUnsyncedSeeds(kv, state, serverKinds);

  const changes = diff(readLocal(kv), state, new Date(), deleted);
  for (let i = 0; i < changes.length; i += PUSH_BATCH) {
    const batch = changes.slice(i, i + PUSH_BATCH);
    const results = await t.push(batch);
    const won = applyPushResults(state, batch, results);
    if (won.length) {
      const local = new LocalDocs(kv);
      for (const doc of won) if (await applyRemote(kv, state, doc, fetchFile, { force: true, local })) report.pulled++;
      for (const id of local.flush()) delete state.docs[id];
    }
    const done = new Set(results.filter(r => r.status === 'ok').map(r => r.id));
    forgetDeletions(kv, batch.filter(c => c.deleted && done.has(c.id)).map(c => c.id));
    report.pushed += done.size;
    report.rejected += results.filter(r => r.status === 'rejected').length;
    saveState(kv, state);
  }
  // deletions of what the server never had: nothing left to send
  const onPhone = new Set(readLocal(kv).map(d => d.id));
  forgetDeletions(kv, Object.keys(loadDeleted(kv)).filter(id => !state.docs[id] || onPhone.has(id)));
  if (Object.keys(state.skipped ?? {}).length) state.needsUpgrade = true;

  state.lastSyncAt = new Date().toISOString();
  saveState(kv, state);
  const left = outstanding(readLocal(kv), state, new Date(), loadDeleted(kv));
  report.pending = left.changes.length + left.waiting.length;
  report.rejected = left.rejected.length;
  return report;
}

/** Documents changed on this phone and not on the server yet (for "waiting for network · N"). */
export function pendingCount(kv: KV): number {
  return syncBacklog(kv).pending;
}

/** pending: not in the cloud yet; rejected: refused by the server, with the reason. */
export function syncBacklog(kv: KV): { pending: number; rejected: { id: string; error: string }[] } {
  try {
    const state = loadState(kv);
    const left = outstanding(readLocal(kv), state, new Date(), loadDeleted(kv));
    return { pending: left.changes.length + left.waiting.length, rejected: left.rejected };
  } catch {
    return { pending: 0, rejected: [] };
  }
}

/**
 * A list that can't be read is put aside (kept under <key>_broken) and the copy
 * from the cloud is pulled again on the next round.
 */
export function recoverUnreadable(kv: KV): ListKind[] {
  const broken = unreadableLists(kv);
  for (const kind of broken) {
    const key = LIST_KEYS[kind];
    const aside = `${key}_broken`;
    if (kv.get(aside) === null) kv.set(aside, kv.get(key)!);
    kv.remove(key);
  }
  return broken;
}

// ── Files the server has, outside a round ──

/** The server's file id for an image on this phone, if it has one. */
export function knownFileId(kv: KV, img: string): string | undefined {
  return loadState(kv).files[hash(img)];
}

/**
 * Images the server already has (an AI variant it made, a photo uploaded for it):
 * the next round refers to them instead of uploading them. A round running right
 * now may save its state over this; then the image only goes up once more, and the
 * server keeps one copy anyway.
 */
export function rememberFiles(kv: KV, files: [img: string, id: string][]): void {
  const state = loadState(kv);
  for (const [img, id] of files) state.files[hash(img)] = id;
  saveState(kv, state);
}

// ── HTTP transport ──

export function httpTransport(token: string): Transport {
  return {
    push: async changes => (await api<{ results: PushResult[] }>('/sync/push', { method: 'POST', body: { changes }, token })).results,
    pull: since => api(`/sync/pull?since=${encodeURIComponent(since)}`, { token }),
    upload: async dataUrl => {
      try {
        return (await apiUpload<{ id: string }>('/files', dataUrl, token)).id;
      } catch (e) {
        // 400: a server from before raw uploads wants the data URL in JSON
        if (!(e instanceof ApiError && e.status === 400)) throw e;
      }
      return (await api<{ id: string }>('/files', { method: 'POST', body: { data_url: dataUrl }, token })).id;
    },
    download: id => apiDataUrl(`/files/${encodeURIComponent(id)}`, token),
  };
}
