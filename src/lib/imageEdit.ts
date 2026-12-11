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
import { downscaleDataUrl } from './image';
import { httpTransport, knownFileId, localStorageKV, rememberFiles } from './sync';

const PROXY_URL = import.meta.env.VITE_IMAGE_EDIT_PROXY_URL;

export type ImageEditErrorCode = 'no-proxy' | 'blocked' | 'http' | 'no-image' | 'network' | 'limit' | 'expired';

export const AI_POLL_MS = 2000;
const AI_POLL_MAX_MS = 5000;
const AI_TIMEOUT_MS = 180_000;

/** A generation takes 10–60 s: asked often at first, then less, so a long one isn't asked 90 times. */
export const aiPollDelay = (attempt: number) => Math.min(AI_POLL_MAX_MS, AI_POLL_MS + attempt * 500);

export class ImageEditError extends Error {
  code: ImageEditErrorCode;
  constructor(message: string, code: ImageEditErrorCode) {
    super(message);
    this.code = code;
  }
}

/**
 * Asks for `n` variants of the same edit (run in parallel); resolves to 1..n images,
 * sized to be kept on the phone.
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
  return Promise.all(images.map(img => downscaleDataUrl(img)));
}

type AiEdit = {
  id: string;
  status: 'queued' | 'running' | 'done' | 'blocked' | 'failed';
  image_paths?: string[];
  /** the variants are files the server sized for the phone */
  file_ids?: string[];
};

function editError(e: unknown): ImageEditError {
  const status = e instanceof ApiError ? e.status : 0;
  if (status === 429) return new ImageEditError('daily limit', 'limit');
  if (status === 402) return new ImageEditError('trial over', 'expired');
  return new ImageEditError(`HTTP ${status}`, e instanceof ApiError && e.code === 'network' ? 'network' : 'http');
}

/**
 * The photo's file id on the server: known from sync, or uploaded now (it goes up
 * with the project anyway, and the next edit of it sends just the id).
 * undefined: the server refused it as a file, so it goes inline.
 */
async function photoFileId(token: string, image: string): Promise<string | undefined> {
  const known = knownFileId(localStorageKV, image);
  if (known) return known;
  try {
    const id = await httpTransport(token).upload(image);
    rememberFiles(localStorageKV, [[image, id]]);
    return id;
  } catch (e) {
    if (e instanceof ApiError && e.code === 'network') throw editError(e);
    return undefined;
  }
}

async function generateViaServer(
  token: string, image: string, prompt: string, n: number, layout?: LayoutBox[],
): Promise<string[]> {
  const call = async <T,>(path: string, body?: unknown): Promise<T> => {
    try {
      return await api<T>(path, body === undefined ? { token } : { method: 'POST', body, token });
    } catch (e) {
      throw editError(e);
    }
  };

  const request = { prompt, n, layout };
  const fileId = await photoFileId(token, image);
  let job: AiEdit;
  try {
    job = await api<AiEdit>('/ai/edits', { method: 'POST', body: fileId ? { ...request, image_file: fileId } : { ...request, image }, token });
  } catch (e) {
    // 404: the server no longer has that file; 400: a server from before image_file
    if (!(fileId && e instanceof ApiError && (e.status === 404 || e.status === 400))) throw editError(e);
    job = await call<AiEdit>('/ai/edits', { ...request, image });
  }

  const deadline = Date.now() + AI_TIMEOUT_MS;
  for (let attempt = 0; job.status === 'queued' || job.status === 'running'; attempt++) {
    if (Date.now() > deadline) throw new ImageEditError('timed out', 'http');
    await new Promise(r => setTimeout(r, aiPollDelay(attempt)));
    // inline=0: the variants come as paths, not megabytes of base64 in every reply
    job = await call<AiEdit>(`/ai/edits/${encodeURIComponent(job.id)}?inline=0`);
  }
  if (job.status === 'blocked') throw new ImageEditError('blocked', 'blocked');
  const paths = job.image_paths;
  if (job.status !== 'done' || !paths?.length) throw new ImageEditError('generation failed', 'no-image');
  let images: string[];
  try {
    images = await Promise.all(paths.map(p => apiDataUrl(p, token)));
  } catch (e) {
    throw new ImageEditError('download failed', e instanceof ApiError && e.code === 'network' ? 'network' : 'http');
  }
  const ids = job.file_ids;
  if (ids?.length === images.length) {
    // already sized: kept as they are, and sync refers to them instead of uploading them back
    rememberFiles(localStorageKV, images.map((img, i): [string, string] => [img, ids[i]]));
    return images;
  }
  return Promise.all(images.map(img => downscaleDataUrl(img)));
}
