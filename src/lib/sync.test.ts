import { describe, expect, it } from 'vitest';
import {
  Change, FILE_CONCURRENCY, KV, LIST_KEYS, PushResult, RemoteDoc, SCHEMA_VERSION, Transport,
  LocalUnreadable, SyncAborted, diff, guarded, hash, loadDeleted, loadState, mapPool, pendingCount, readLocal, recordDeletion,
  recoverUnreadable, rememberFiles, syncBacklog, syncRound, toWire,
} from './sync';

// ── fakes ──

const memKV = (init: Record<string, unknown> = {}): KV & { dump: () => Record<string, string> } => {
  const m = new Map<string, string>(Object.entries(init).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return {
    get: k => m.get(k) ?? null,
    set: (k, v) => { m.set(k, v); },
    remove: k => { m.delete(k); },
    dump: () => Object.fromEntries(m),
  };
};

/** A UUID like the server's StoredFile ids, stable for the same bytes. */
const fileId = (url: string) => {
  const hex = [...hash(url)].map(c => c.charCodeAt(0).toString(16)).join('').padEnd(32, '0').slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};
const AI1 = '00000000-0000-4000-8000-0000000000a1';

/** Same rules as roomline_backend's SyncPush/SyncPull, in memory. */
class FakeServer {
  docs = new Map<string, RemoteDoc & { at: string; seq: number }>();
  files = new Map<string, string>();
  seq = 0;
  uploads = 0;
  downloads = 0;

  transport(): Transport {
    return {
      push: async changes => changes.map(c => this.push(c)),
      pull: async since => {
        const from = Number(since || 0);
        const list = [...this.docs.values()].filter(d => d.seq > from).sort((a, b) => a.seq - b.seq);
        return { changes: list.map(({ at: _a, seq: _s, ...d }) => d), next: String(list.at(-1)?.seq ?? from), more: false };
      },
      upload: async url => { this.uploads++; const id = fileId(url); this.files.set(id, url); return id; },
      download: async id => { this.downloads++; return this.files.get(id)!; },
    };
  }

  /** ids the server refuses as too large */
  tooLarge = new Set<string>();

  push(c: Change): PushResult {
    if (this.tooLarge.has(c.id) && !c.deleted) return { id: c.id, status: 'rejected', version: 0, error: 'too_large' };
    const doc = this.docs.get(c.id);
    const write = (): PushResult => {
      const version = (doc?.version ?? 0) + 1;
      this.docs.set(c.id, { id: c.id, kind: c.kind, data: c.deleted ? null : c.data, deleted: !!c.deleted,
        version, schema_version: c.schema_version, at: c.client_updated_at, seq: ++this.seq });
      return { id: c.id, status: 'ok', version };
    };
    if (!doc) return c.deleted ? { id: c.id, status: 'ok', version: 0 } : write();
    if (c.base_version === doc.version || c.client_updated_at >= doc.at) return write();
    const { at: _a, seq: _s, ...server } = doc;
    return { id: c.id, status: 'conflict', version: doc.version, document: server };
  }
}

const project = (id: string, over: Record<string, unknown> = {}) => ({
  id, clientName: 'Иванов', address: '', phone: '', notes: '', rooms: [],
  createdAt: '2026-11-25T10:00:00.000Z', updatedAt: '2026-11-25T10:00:00.000Z', status: 'approval', ...over,
});
const projects = (kv: KV) => JSON.parse(kv.get(LIST_KEYS.project) ?? '[]');
const IMG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';

// ── tests ──

describe('diff', () => {
  it('sends new documents once, then nothing until they change', async () => {
    const server = new FakeServer();
    const kv = memKV({ [LIST_KEYS.project]: [project('p1')], [LIST_KEYS.fabric]: [{ id: 'f1', title: 'Мат' }], ceiling_shrink_pct: '7' });
    expect(diff(readLocal(kv), loadState(kv)).map(c => c.id).sort()).toEqual(['f1', 'p1', 'settings']);

    const r = await syncRound(kv, server.transport());
    expect(r.pushed).toBe(3);
    expect(pendingCount(kv)).toBe(0);

    kv.set(LIST_KEYS.project, JSON.stringify([project('p1', { clientName: 'Петров', updatedAt: '2026-11-25T11:00:00.000Z' })]));
    const [c] = diff(readLocal(kv), loadState(kv));
    expect(c).toMatchObject({ id: 'p1', base_version: 1, schema_version: SCHEMA_VERSION, client_updated_at: '2026-11-25T11:00:00.000Z' });
  });

  it('sends a deletion with the kind of what was deleted', async () => {
    const server = new FakeServer();
    const kv = memKV({ [LIST_KEYS.fabric]: [{ id: 'f1', title: 'Мат' }] });
    await syncRound(kv, server.transport());
    kv.set(LIST_KEYS.fabric, '[]');
    recordDeletion(kv, 'fabric', 'f1');
    expect(diff(readLocal(kv), loadState(kv), new Date(), loadDeleted(kv))).toMatchObject([{ id: 'f1', kind: 'fabric', deleted: true, base_version: 1 }]);
    await syncRound(kv, server.transport());
    expect(server.docs.get('f1')?.deleted).toBe(true);
    expect(loadState(kv).docs.f1).toBeUndefined();
    expect(loadDeleted(kv)).toEqual({});
  });

  it('sends project totals for the server lists', () => {
    const kv = memKV({ [LIST_KEYS.project]: [project('p1')] });
    expect(diff(readLocal(kv), loadState(kv))[0].meta).toEqual({ total_client: 0, total_worker: 0 });
  });
});

describe('two devices', () => {
  it('a project made on one phone appears on the other, edits come back', async () => {
    const server = new FakeServer();
    const a = memKV({ [LIST_KEYS.project]: [project('p1')] });
    const b = memKV();
    await syncRound(a, server.transport());
    const rb = await syncRound(b, server.transport());
    expect(rb.pulled).toBe(1);
    expect(projects(b)[0].clientName).toBe('Иванов');
    expect(pendingCount(b)).toBe(0);

    b.set(LIST_KEYS.project, JSON.stringify([project('p1', { clientName: 'Петров', updatedAt: '2026-11-25T12:00:00.000Z' })]));
    await syncRound(b, server.transport());
    await syncRound(a, server.transport());
    expect(projects(a)[0].clientName).toBe('Петров');
  });

  it('deleting on one phone deletes on the other', async () => {
    const server = new FakeServer();
    const a = memKV({ [LIST_KEYS.project]: [project('p1'), project('p2')] });
    const b = memKV();
    await syncRound(a, server.transport());
    await syncRound(b, server.transport());
    a.set(LIST_KEYS.project, JSON.stringify([project('p2')]));
    recordDeletion(a, 'project', 'p1');
    await syncRound(a, server.transport());
    await syncRound(b, server.transport());
    expect(projects(b).map((p: { id: string }) => p.id)).toEqual(['p2']);
  });

  it('edits made offline on both phones: the later one wins everywhere', async () => {
    const server = new FakeServer();
    const a = memKV({ [LIST_KEYS.project]: [project('p1')] });
    const b = memKV();
    await syncRound(a, server.transport());
    await syncRound(b, server.transport());

    a.set(LIST_KEYS.project, JSON.stringify([project('p1', { clientName: 'A', updatedAt: '2026-11-25T12:00:00.000Z' })]));
    b.set(LIST_KEYS.project, JSON.stringify([project('p1', { clientName: 'B', updatedAt: '2026-11-25T11:00:00.000Z' })]));
    await syncRound(a, server.transport());
    await syncRound(b, server.transport()); // B is older: the server keeps A and hands it back
    await syncRound(a, server.transport());

    expect(projects(a)[0].clientName).toBe('A');
    expect(projects(b)[0].clientName).toBe('A');
    expect(pendingCount(b)).toBe(0);
  });

  it("a pull never overwrites this phone's unsynced edit", async () => {
    const server = new FakeServer();
    const a = memKV({ [LIST_KEYS.project]: [project('p1')] });
    const b = memKV();
    await syncRound(a, server.transport());
    await syncRound(b, server.transport());
    a.set(LIST_KEYS.project, JSON.stringify([project('p1', { clientName: 'A', updatedAt: '2026-11-25T12:00:00.000Z' })]));
    await syncRound(a, server.transport());

    // B edited later, before hearing about A's edit
    b.set(LIST_KEYS.project, JSON.stringify([project('p1', { clientName: 'B', updatedAt: '2026-11-25T13:00:00.000Z' })]));
    await syncRound(b, server.transport());
    expect(projects(b)[0].clientName).toBe('B');
    await syncRound(a, server.transport());
    expect(projects(a)[0].clientName).toBe('B');
  });
});

describe('images', () => {
  const withImage = (id: string) => project(id, { rooms: [{ id: 'r1', visualization: { versions: [{ id: 'v1', image: IMG, prompt: '', createdAt: '' }] } }] });

  it('go to the server as file refs, uploaded once', async () => {
    const server = new FakeServer();
    const kv = memKV({ [LIST_KEYS.project]: [withImage('p1'), withImage('p2')] });
    await syncRound(kv, server.transport());
    expect(server.uploads).toBe(1);
    const sent = server.docs.get('p1')!.data;
    expect(JSON.stringify(sent)).not.toContain('data:image');
    expect(sent.rooms[0].visualization.versions[0].image).toMatch(/^file:/);
    expect(projects(kv)[0].rooms[0].visualization.versions[0].image).toBe(IMG);
  });

  it('come back as data URLs on another phone, and are not re-uploaded from there', async () => {
    const server = new FakeServer();
    const a = memKV({ [LIST_KEYS.project]: [withImage('p1')] });
    const b = memKV();
    await syncRound(a, server.transport());
    await syncRound(b, server.transport());
    expect(projects(b)[0].rooms[0].visualization.versions[0].image).toBe(IMG);
    expect(server.downloads).toBe(1);
    expect(pendingCount(b)).toBe(0);
    await syncRound(b, server.transport());
    expect(server.uploads).toBe(1);
  });

  it('the server already has: referred to by id, never uploaded', async () => {
    const server = new FakeServer();
    server.files.set(AI1, IMG);
    const kv = memKV({ [LIST_KEYS.project]: [withImage('p1')] });
    rememberFiles(kv, [[IMG, AI1]]);
    await syncRound(kv, server.transport());
    expect(server.uploads).toBe(0);
    expect(server.docs.get('p1')!.data.rooms[0].visualization.versions[0].image).toBe(`file:${AI1}`);
  });

  it('wait in the document until uploaded', () => {
    const kv = memKV({ [LIST_KEYS.project]: [withImage('p1')] });
    expect(JSON.stringify(toWire(readLocal(kv)[0].data, {}))).toContain('pending:');
    expect(diff(readLocal(kv), loadState(kv))).toEqual([]);
  });
});

describe('versions', () => {
  it('a document from a newer app is left alone and asks to update', async () => {
    const server = new FakeServer();
    server.docs.set('p9', { id: 'p9', kind: 'project', data: project('p9'), deleted: false, version: 1,
      schema_version: SCHEMA_VERSION + 1, at: '', seq: 1 });
    server.seq = 1;
    const kv = memKV();
    await syncRound(kv, server.transport());
    expect(projects(kv)).toEqual([]);
    expect(loadState(kv).needsUpgrade).toBe(true);
  });
});

describe('a phone joining the account', () => {
  it("takes the account's profile and price list instead of its own defaults", async () => {
    const server = new FakeServer();
    const a = memKV({
      [LIST_KEYS.fabric]: [{ id: 'fa', title: 'Мат А' }],
      ceiling_master_profile: { name: 'Иван', company: 'Потолки', phone: '+79120000000', city: '', email: '' },
      [LIST_KEYS.project]: [project('p1')],
    });
    await syncRound(a, server.transport());

    // fresh install: seeded catalog, profile with just the phone, one project made before sign-in
    const b = memKV({
      [LIST_KEYS.fabric]: [{ id: 'fb', title: 'Мат (по умолчанию)', seed: true }],
      [LIST_KEYS.lighting]: [{ id: 'lb', title: 'Спот' }],
      ceiling_master_profile: { name: '', company: '', phone: '+79120000000', city: '', email: '' },
      [LIST_KEYS.project]: [project('p2')],
    });
    await syncRound(b, server.transport());

    expect(JSON.parse(b.get(LIST_KEYS.fabric)!).map((f: { id: string }) => f.id)).toEqual(['fa']);
    // the account had no lighting yet: the phone's own stays and goes up
    expect(JSON.parse(b.get(LIST_KEYS.lighting)!).map((f: { id: string }) => f.id)).toEqual(['lb']);
    expect(JSON.parse(b.get('ceiling_master_profile')!).name).toBe('Иван');
    expect(projects(b).map((p: { id: string }) => p.id).sort()).toEqual(['p1', 'p2']);
    expect(server.docs.has('fb')).toBe(false);
    expect(server.docs.get('master_profile')!.data.name).toBe('Иван');
  });
});

describe('a big account on a new phone', () => {
  const img = (n: number) => `data:image/jpeg;base64,${btoa(`photo-${n}`)}`;
  const withPhotos = (id: string, ...n: number[]) =>
    project(id, { rooms: n.map(i => ({ id: `r${i}`, visualization: { versions: [{ id: `v${i}`, image: img(i), prompt: '', createdAt: '' }] } })) });

  it('writes each list once per page and downloads the images a few at a time, each once', async () => {
    const server = new FakeServer();
    const a = memKV({ [LIST_KEYS.project]: Array.from({ length: 30 }, (_, i) => withPhotos(`p${i}`, i % 10, 100 + i)) });
    await syncRound(a, server.transport());

    const b = memKV();
    const sets: string[] = [];
    const counted: KV = { get: k => b.get(k), set: (k, v) => { sets.push(k); b.set(k, v); }, remove: k => b.remove(k) };
    let running = 0, most = 0;
    const t = server.transport();
    const slow: Transport = {
      ...t,
      download: async id => {
        most = Math.max(most, ++running);
        await new Promise(r => setTimeout(r, 1));
        running--;
        return t.download(id);
      },
    };
    const r = await syncRound(counted, slow);

    expect(r.pulled).toBe(30);
    expect(projects(b)).toHaveLength(30);
    expect(projects(b).find((p: { id: string }) => p.id === 'p13').rooms[1].visualization.versions[0].image).toBe(img(113));
    expect(sets.filter(k => k === LIST_KEYS.project)).toHaveLength(1);
    expect(server.downloads).toBe(40); // 10 shared + 30 own
    expect(most).toBeGreaterThan(1);
    expect(most).toBeLessThanOrEqual(FILE_CONCURRENCY);
    expect(r.pending).toBe(0);
    expect(pendingCount(b)).toBe(0);
  });

  it('counts what still waits the same way pendingCount does', async () => {
    const server = new FakeServer();
    const t = server.transport();
    const kv = memKV({ [LIST_KEYS.project]: [withPhotos('p1', 1), project('p2')] });
    // the server refuses the image: p1 waits, p2 goes up
    const r = await syncRound(kv, { ...t, upload: async () => { throw new Error('refused'); } });
    expect(r.pending).toBe(pendingCount(kv));
    expect(server.docs.has('p2')).toBe(true);
  });
});

describe('audit: storage that went wrong never deletes the cloud', () => {
  it('a list that cannot be read stops the round; the server keeps everything', async () => {
    const server = new FakeServer();
    const kv = memKV({ [LIST_KEYS.project]: [project('p1'), project('p2')] });
    await syncRound(kv, server.transport());
    kv.set(LIST_KEYS.project, '[{"id":"p1",');
    await expect(syncRound(kv, server.transport())).rejects.toBeInstanceOf(LocalUnreadable);
    expect([...server.docs.values()].filter(d => d.deleted)).toEqual([]);
    expect(kv.get(LIST_KEYS.project)).toBe('[{"id":"p1",'); // nothing written over it

    // restoring puts it aside and takes the cloud's copy
    recoverUnreadable(kv);
    expect(kv.get(`${LIST_KEYS.project}_broken`)).toBe('[{"id":"p1",');
    await syncRound(kv, server.transport());
    expect(projects(kv).map((p: { id: string }) => p.id).sort()).toEqual(['p1', 'p2']);
  });

  it('a lost key sends no deletions and the projects come back', async () => {
    const server = new FakeServer();
    const kv = memKV({ [LIST_KEYS.project]: [project('p1'), project('p2')] });
    await syncRound(kv, server.transport());
    kv.remove(LIST_KEYS.project);
    expect(diff(readLocal(kv), loadState(kv), new Date(), loadDeleted(kv))).toEqual([]);
    await syncRound(kv, server.transport());
    expect([...server.docs.values()].filter(d => d.deleted)).toEqual([]);
    expect(projects(kv)).toHaveLength(2);
  });

  it('deleting the last project on purpose still reaches the server', async () => {
    const server = new FakeServer();
    const kv = memKV({ [LIST_KEYS.project]: [project('p1')] });
    await syncRound(kv, server.transport());
    kv.set(LIST_KEYS.project, '[]');
    recordDeletion(kv, 'project', 'p1');
    await syncRound(kv, server.transport());
    expect(server.docs.get('p1')?.deleted).toBe(true);
    expect(projects(kv)).toEqual([]);
  });
});

describe('audit: work done during a round', () => {
  it('a project saved while photos download is not written over', async () => {
    const server = new FakeServer();
    const a = memKV({ [LIST_KEYS.project]: [project('p1', { rooms: [{ id: 'r', visualization: { versions: [{ image: IMG }] } }] })] });
    await syncRound(a, server.transport());
    const b = memKV({ [LIST_KEYS.project]: [] });
    const t = server.transport();
    const slow: Transport = {
      ...t,
      download: async id => {
        // the master saves another project while the photo is on its way
        b.set(LIST_KEYS.project, JSON.stringify([project('mine'), ...projects(b)]));
        return t.download(id);
      },
    };
    await syncRound(b, slow);
    expect(projects(b).map((p: { id: string }) => p.id).sort()).toEqual(['mine', 'p1']);
    expect(server.docs.has('mine')).toBe(true);
  });

  it('a round of a session that ended writes nothing', async () => {
    const server = new FakeServer();
    const kv = memKV({ [LIST_KEYS.project]: [project('p1')] });
    let alive = true;
    const t = server.transport();
    const g = guarded(kv, { ...t, pull: async since => { alive = false; return t.pull(since); } }, () => alive);
    await expect(syncRound(g.kv, g.t)).rejects.toBeInstanceOf(SyncAborted);
    expect(kv.get('ceiling_sync')).toBeNull();
    expect(server.docs.size).toBe(0);
  });
});

describe('audit: what the cloud lacks is visible and comes back', () => {
  it('a document from a newer app is pulled again once this app can read it', async () => {
    const server = new FakeServer();
    server.docs.set('p9', { id: 'p9', kind: 'project', data: project('p9'), deleted: false, version: 1,
      schema_version: SCHEMA_VERSION + 1, at: '', seq: 1 });
    server.seq = 1;
    const kv = memKV();
    await syncRound(kv, server.transport());
    expect(loadState(kv).needsUpgrade).toBe(true);
    // the app is updated (the state was written by the older one); the record itself is not edited again
    const st = loadState(kv);
    kv.set('ceiling_sync', JSON.stringify({ ...st, skippedBy: SCHEMA_VERSION - 1 }));
    server.docs.get('p9')!.schema_version = SCHEMA_VERSION;
    await syncRound(kv, server.transport());
    expect(projects(kv).map((p: { id: string }) => p.id)).toEqual(['p9']);
    expect(loadState(kv).needsUpgrade).toBe(false);
  });

  it('a refused document is not counted as synced', async () => {
    const server = new FakeServer();
    server.tooLarge.add('big');
    const kv = memKV({ [LIST_KEYS.project]: [project('big'), project('ok')] });
    const r = await syncRound(kv, server.transport());
    expect(r.rejected).toBe(1);
    expect(syncBacklog(kv).rejected).toEqual([{ id: 'big', error: 'too_large' }]);
    expect(server.docs.has('big')).toBe(false);
    // changed content is tried again
    server.tooLarge.clear();
    kv.set(LIST_KEYS.project, JSON.stringify([project('big', { notes: 'короче' }), project('ok')]));
    await syncRound(kv, server.transport());
    expect(server.docs.has('big')).toBe(true);
    expect(syncBacklog(kv).rejected).toEqual([]);
  });

  it('a project waiting for a refused photo counts as pending', async () => {
    const server = new FakeServer();
    const t = server.transport();
    const kv = memKV({ [LIST_KEYS.project]: [project('p1', { rooms: [{ id: 'r', visualization: { versions: [{ image: IMG }] } }] })] });
    const r = await syncRound(kv, { ...t, upload: async () => { throw new Error('refused'); } });
    expect(r.pending).toBe(1);
    expect(pendingCount(kv)).toBe(1);
  });
});

describe('audit: text is text', () => {
  it('a note starting with "file:" or "pending:" syncs as it is', async () => {
    const server = new FakeServer();
    const a = memKV({ [LIST_KEYS.project]: [project('p1', { notes: 'file:замер' }), project('p2', { notes: 'pending: позвонить' })] });
    await syncRound(a, server.transport());
    expect(server.docs.has('p2')).toBe(true);
    const b = memKV();
    await syncRound(b, server.transport());
    expect(projects(b).map((p: { notes: string }) => p.notes).sort()).toEqual(['file:замер', 'pending: позвонить']);
  });

  it('a file the server lost does not stop the other projects', async () => {
    const server = new FakeServer();
    const a = memKV({ [LIST_KEYS.project]: [project('p1', { rooms: [{ id: 'r', visualization: { versions: [{ image: IMG }] } }] }), project('p2')] });
    await syncRound(a, server.transport());
    server.files.clear();
    const t = server.transport();
    const b = memKV();
    await syncRound(b, { ...t, download: async () => { throw new Error('404'); } });
    expect(projects(b)).toHaveLength(2);
  });

  it('the version that won a conflict is reported as pulled (the list refreshes)', async () => {
    const server = new FakeServer();
    const a = memKV({ [LIST_KEYS.project]: [project('p1')] });
    const b = memKV();
    await syncRound(a, server.transport());
    await syncRound(b, server.transport());
    a.set(LIST_KEYS.project, JSON.stringify([project('p1', { clientName: 'A', updatedAt: '2026-11-25T12:00:00.000Z' })]));
    await syncRound(a, server.transport());
    // B pulls first (its edit is unsynced, so the pull leaves it), then loses on push
    b.set(LIST_KEYS.project, JSON.stringify([project('p1', { clientName: 'B', updatedAt: '2026-11-25T11:00:00.000Z' })]));
    const r = await syncRound(b, server.transport());
    expect(projects(b)[0].clientName).toBe('A');
    expect(r.pulled).toBeGreaterThan(0);
  });
});

describe('mapPool', () => {
  const tick = () => new Promise(r => setTimeout(r, 1));

  it('keeps the order and the limit', async () => {
    let running = 0, most = 0;
    const out = await mapPool([5, 1, 4, 2, 3], 2, async n => {
      most = Math.max(most, ++running);
      await new Promise(r => setTimeout(r, n));
      running--;
      return n * 10;
    });
    expect(out).toEqual([50, 10, 40, 20, 30]);
    expect(most).toBe(2);
  });

  it('after an error starts nothing new and rethrows once the running ones are done', async () => {
    const done: number[] = [];
    const run = mapPool([1, 2, 3, 4, 5], 2, async n => {
      if (n === 1) throw new Error('boom');
      await tick();
      done.push(n);
      return n;
    });
    await expect(run).rejects.toThrow('boom');
    expect(done).toEqual([2]);
  });
});
