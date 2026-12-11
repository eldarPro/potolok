import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const PHOTO = `data:image/jpeg;base64,${btoa('photo')}`;
const asDataUrl = (s: string) => `data:image/jpeg;base64,${btoa(s)}`;

interface Call { method: string; path: string; type?: string; body?: Record<string, unknown> }

/** The backend as fetch sees it: answers by method and path, records what was asked. */
function fakeServer(routes: Record<string, (c: Call) => { status?: number; json?: unknown; bytes?: string }>) {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const headers = (init.headers ?? {}) as Record<string, string>;
    const c: Call = {
      method: init.method ?? 'GET', path: url.replace('https://api.test/api/v1', ''), type: headers['Content-Type'],
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    calls.push(c);
    const route = routes[`${c.method} ${c.path}`];
    const r = route ? route(c) : { status: 404 };
    const status = r.status ?? 200;
    return {
      ok: status < 400, status,
      json: async () => r.json,
      blob: async () => new Blob([r.bytes ?? ''], { type: 'image/jpeg' }),
    };
  });
  return calls;
}

describe('generation through the server', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('VITE_AUTH_URL', 'https://api.test/api/v1');
    localStorage.clear();
    localStorage.setItem('ceiling_auth', JSON.stringify({ phone: '+79120000000', token: 't' }));
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  const done = { id: 'g1', status: 'done', image_paths: ['/files/r1', '/files/r2'], file_ids: ['r1', 'r2'] };

  it('uploads the photo once as bytes, then sends its id; sized variants are kept and known to sync', async () => {
    const calls = fakeServer({
      'POST /files': () => ({ status: 201, json: { id: 'f1' } }),
      'POST /ai/edits': () => ({ status: 202, json: done }),
      'GET /files/r1': () => ({ bytes: 'one' }),
      'GET /files/r2': () => ({ bytes: 'two' }),
    });
    const { generateCeilingImages } = await import('./imageEdit');
    const { knownFileId, localStorageKV } = await import('./sync');

    const images = await generateCeilingImages(PHOTO, 'белый мат', 2);
    expect(images).toEqual([asDataUrl('one'), asDataUrl('two')]);
    expect(calls.find(c => c.path === '/files' && c.method === 'POST')?.type).toBe('image/jpeg');
    const edit = calls.find(c => c.path === '/ai/edits')!.body!;
    expect(edit.image_file).toBe('f1');
    expect(edit.image).toBeUndefined();
    expect(knownFileId(localStorageKV, PHOTO)).toBe('f1');
    expect(knownFileId(localStorageKV, images[1])).toBe('r2');

    // editing a variant again: nothing to upload, just its id
    calls.length = 0;
    await generateCeilingImages(images[0], 'темнее', 2);
    expect(calls.filter(c => c.method === 'POST').map(c => c.path)).toEqual(['/ai/edits']);
    expect(calls[0].body!.image_file).toBe('r1');
  });

  it('sends the photo itself when the server no longer has the file', async () => {
    const calls = fakeServer({
      'POST /ai/edits': c => (c.body!.image_file ? { status: 404 } : { status: 202, json: done }),
      'GET /files/r1': () => ({ bytes: 'one' }),
      'GET /files/r2': () => ({ bytes: 'two' }),
    });
    const { generateCeilingImages } = await import('./imageEdit');
    const { localStorageKV, rememberFiles } = await import('./sync');
    rememberFiles(localStorageKV, [[PHOTO, 'gone']]);

    await generateCeilingImages(PHOTO, 'x', 2);
    expect(calls.filter(c => c.path === '/ai/edits').map(c => c.body!.image_file ?? c.body!.image)).toEqual(['gone', PHOTO]);
  });

  it('asks less often as a generation goes on', async () => {
    const { aiPollDelay, AI_POLL_MS } = await import('./imageEdit');
    expect(aiPollDelay(0)).toBe(AI_POLL_MS);
    const first60s = (() => { let t = 0, n = 0; while (t < 60_000) t += aiPollDelay(n++); return n; })();
    expect(first60s).toBeLessThan(20); // was 30 at a flat 2 s
    expect(aiPollDelay(100)).toBe(5000);
  });
});
