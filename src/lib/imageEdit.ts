// Calls our own Cloudflare Worker proxy (see /worker), which holds the
// DashScope credentials server-side and does the actual generation call.
// A direct client → DashScope call isn't possible at all: DashScope's REST
// API has no CORS support, so the browser blocks it at the preflight check
// regardless of credentials. Routing through a server we control sidesteps
// that (server-to-server calls aren't subject to CORS) and, as a bonus,
// keeps credentials off the device entirely.
//
// Set VITE_IMAGE_EDIT_PROXY_URL (in .env.local) to the deployed Worker URL.
//
// Signed in to the line backend, generation goes through it instead
// (POST /ai/edits, then polling): keys, costs and limits live there.

import type { LayoutBox } from './roomScene';
import { AUTH_MODE, loadSession } from './auth';
import { ApiError, api, apiDataUrl } from './api';

const PROXY_URL = import.meta.env.VITE_IMAGE_EDIT_PROXY_URL;

export type ImageEditErrorCode = 'no-proxy' | 'blocked' | 'http' | 'no-image' | 'network' | 'limit' | 'expired';

export const AI_POLL_MS = 2000;
const AI_TIMEOUT_MS = 180_000;

export class ImageEditError extends Error {
  code: ImageEditErrorCode;
  constructor(message: string, code: ImageEditErrorCode) {
    super(message);
    this.code = code;
  }
}

/** Asks for `n` variants of the same edit (the Worker runs them in parallel); resolves to 1..n images. */
/**
 * `layout` — fixture boxes in `baseImage` (from the 3D sketch); only providers that
 * understand boxes use it, the rest ignore it.
 */
export async function generateCeilingImages(
  baseImage: string, prompt: string, n = 1, layout?: LayoutBox[],
): Promise<string[]> {
  const session = AUTH_MODE === 'server' ? loadSession() : null;
  if (session) return generateViaServer(session.token, baseImage, prompt, n, layout);
  if (!PROXY_URL) throw new ImageEditError('proxy URL not configured', 'no-proxy');

  let res: Response;
  try {
    res = await fetch(PROXY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: baseImage, prompt, n, layout }),
    });
  } catch {
    throw new ImageEditError('network error', 'network');
  }

  const json = await res.json().catch(() => null) as { image?: string; images?: string[]; error?: string; detail?: string } | null;

  if (!res.ok) {
    if (res.status === 422 || json?.error === 'blocked') throw new ImageEditError('blocked', 'blocked');
    throw new ImageEditError(json?.detail || json?.error || `HTTP ${res.status}`, 'http');
  }
  // `images` from the variants-aware Worker; a single `image` from older deployments
  const images = json?.images?.length ? json.images : json?.image ? [json.image] : [];
  if (!images.length) throw new ImageEditError('no image in response', 'no-image');
  return images;
}

type AiEdit = { id: string; status: 'queued' | 'running' | 'done' | 'blocked' | 'failed'; image_paths?: string[] };

async function generateViaServer(
  token: string, image: string, prompt: string, n: number, layout?: LayoutBox[],
): Promise<string[]> {
  const call = async <T,>(path: string, body?: unknown): Promise<T> => {
    try {
      return await api<T>(path, body === undefined ? { token } : { method: 'POST', body, token });
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      if (status === 429) throw new ImageEditError('daily limit', 'limit');
      if (status === 402) throw new ImageEditError('trial over', 'expired');
      throw new ImageEditError(`HTTP ${status}`, e instanceof ApiError && e.code === 'network' ? 'network' : 'http');
    }
  };

  let job = await call<AiEdit>('/ai/edits', { image, prompt, n, layout });
  const deadline = Date.now() + AI_TIMEOUT_MS;
  while (job.status === 'queued' || job.status === 'running') {
    if (Date.now() > deadline) throw new ImageEditError('timed out', 'http');
    await new Promise(r => setTimeout(r, AI_POLL_MS));
    // inline=0: the variants come as paths, not megabytes of base64 in every reply
    job = await call<AiEdit>(`/ai/edits/${encodeURIComponent(job.id)}?inline=0`);
  }
  if (job.status === 'blocked') throw new ImageEditError('blocked', 'blocked');
  if (job.status !== 'done' || !job.image_paths?.length) throw new ImageEditError('generation failed', 'no-image');
  try {
    return await Promise.all(job.image_paths.map(p => apiDataUrl(p, token)));
  } catch (e) {
    throw new ImageEditError('download failed', e instanceof ApiError && e.code === 'network' ? 'network' : 'http');
  }
}
