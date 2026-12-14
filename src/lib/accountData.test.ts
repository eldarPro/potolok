import { describe, expect, it } from 'vitest';
import { OWNER_KEY, forgetAccount, hasLocalWork, prepareAccount, resolveUnowned } from './accountData';
import { Change, KV, LIST_KEYS, PushResult, RemoteDoc, STATE_KEY, Transport, syncRound } from './sync';

const memKV = (init: Record<string, unknown> = {}): KV => {
  const m = new Map<string, string>(Object.entries(init).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return { get: k => m.get(k) ?? null, set: (k, v) => { m.set(k, v); }, remove: k => { m.delete(k); } };
};

/** One server, several accounts: each sees only its own documents. */
class Server {
  docs = new Map<string, Map<string, RemoteDoc & { seq: number }>>();
  uploads: string[] = [];
  seq = 0;
  for(account: string): Transport {
    const docs = this.docs.get(account) ?? new Map();
    this.docs.set(account, docs);
    return {
      push: async (changes: Change[]) => changes.map((c): PushResult => {
        const version = (docs.get(c.id)?.version ?? 0) + 1;
        docs.set(c.id, { id: c.id, kind: c.kind, data: c.deleted ? null : c.data, deleted: !!c.deleted, version, schema_version: c.schema_version, seq: ++this.seq });
        return { id: c.id, status: 'ok', version };
      }),
      pull: async since => {
        const list = [...docs.values()].filter(d => d.seq > Number(since || 0)).sort((a, b) => a.seq - b.seq);
        return { changes: list.map(d => { const c: Partial<typeof d> = { ...d }; delete c.seq; return c as RemoteDoc; }), next: String(list.at(-1)?.seq ?? (since || 0)), more: false };
      },
      upload: async url => { this.uploads.push(`${account}:${url}`); return '00000000-0000-4000-8000-000000000001'; },
      download: async () => 'data:image/png;base64,AA==',
    };
  }
}

const project = (id: string, clientName: string, photo?: string) => ({
  id, clientName, rooms: photo ? [{ id: 'r', visualization: { versions: [{ image: photo }] } }] : [],
  updatedAt: '2026-12-01T10:00:00.000Z',
});
const ids = (kv: KV) => JSON.parse(kv.get(LIST_KEYS.project) ?? '[]').map((p: { id: string }) => p.id);

describe('accounts on one phone', () => {
  it('A → B → A: B gets nothing of A, A gets its work back', async () => {
    const server = new Server();
    const kv = memKV();
    expect(prepareAccount(kv, 'A')).toBe('ready');
    kv.set(LIST_KEYS.project, JSON.stringify([project('pa', 'Клиент А', 'data:image/jpeg;base64,QQ==')]));
    await syncRound(kv, server.for('A'));

    // sign out (data stays), B signs in on the same phone
    expect(prepareAccount(kv, 'B')).toBe('ready');
    expect(ids(kv)).toEqual([]);
    await syncRound(kv, server.for('B'));
    expect(server.docs.get('B')!.size).toBe(0);
    expect(server.uploads.filter(u => u.startsWith('B:'))).toEqual([]);
    kv.set(LIST_KEYS.project, JSON.stringify([project('pb', 'Клиент Б')]));
    await syncRound(kv, server.for('B'));

    expect(prepareAccount(kv, 'A')).toBe('ready');
    expect(ids(kv)).toEqual(['pa']);
    // the sync state came back with it: nothing is resent or lost
    expect(JSON.parse(kv.get(STATE_KEY)!).docs.pa.v).toBe(1);
    expect([...server.docs.get('A')!.keys()]).toEqual(['pa']);
    expect(kv.get(OWNER_KEY)).toBe('A');
  });

  it('work of no known account is asked about; samples are not work', () => {
    const kv = memKV({ [LIST_KEYS.fabric]: [{ id: 'f', seed: true }] });
    expect(hasLocalWork(kv)).toBe(false);
    expect(prepareAccount(kv, 'A')).toBe('ready');

    const old = memKV({ [LIST_KEYS.project]: [project('p', 'Старый')] });
    expect(prepareAccount(old, 'B')).toBe('ask');
    expect(old.get(OWNER_KEY)).toBeNull();
    resolveUnowned(old, 'B', 'aside');
    expect(ids(old)).toEqual([]);
    expect(old.get('ceiling_acct:local:ceiling_projects')).toContain('Старый');

    const take = memKV({ [LIST_KEYS.project]: [project('p', 'Старый')], [STATE_KEY]: { cursor: '5', docs: { p: { v: 3, h: 'x', k: 'project' } }, files: {} } });
    expect(prepareAccount(take, 'C')).toBe('ask');
    resolveUnowned(take, 'C', 'import');
    expect(ids(take)).toEqual(['p']);
    expect(take.get(STATE_KEY)).toBeNull(); // goes up as new in C
  });

  it('a session that synced before this version keeps its data', () => {
    const kv = memKV({ [LIST_KEYS.project]: [project('p', 'Мой')], [STATE_KEY]: { cursor: '9', docs: {}, files: {} } });
    expect(prepareAccount(kv, 'A', { legacy: true })).toBe('ready');
    expect(ids(kv)).toEqual(['p']);
  });

  it('a deleted account: its projects stay on the phone, tied to nobody', () => {
    const kv = memKV();
    prepareAccount(kv, 'A');
    kv.set(LIST_KEYS.project, JSON.stringify([project('pa', 'А')]));
    prepareAccount(kv, 'B');
    kv.set(LIST_KEYS.project, JSON.stringify([project('pb', 'Б')]));
    kv.set(STATE_KEY, JSON.stringify({ cursor: '1', docs: { pb: { v: 1, h: 'x', k: 'project' } }, files: {} }));
    forgetAccount(kv, 'A');
    expect(kv.get('ceiling_acct:A:ceiling_projects')).toBeNull();
    expect(ids(kv)).toEqual(['pb']);
    forgetAccount(kv, 'B');
    expect(ids(kv)).toEqual(['pb']);
    expect(kv.get(STATE_KEY)).toBeNull();
    expect(kv.get(OWNER_KEY)).toBeNull();
    // the next account is asked before they go up
    expect(prepareAccount(kv, 'C')).toBe('ask');
  });
});
