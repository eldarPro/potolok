// Client for the shared line backend (roomline_backend). VITE_AUTH_URL is its
// /api/v1 base, e.g. https://api.example.ru/api/v1. Every request names the niche
// app, so one account works across the line with a separate trial per app.

export const APP_CODE = 'ceiling';

export const API_URL = import.meta.env.VITE_AUTH_URL?.replace(/\/+$/, '');

export type ApiErrorCode = 'network' | 'unauthorized' | 'upgrade' | 'server';

export class ApiError extends Error {
  constructor(public code: ApiErrorCode, public status = 0) { super(code); }
}

export interface ApiOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  token?: string;
}

export function apiHeaders(token?: string): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json', 'X-App': APP_CODE };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

export function errorFor(status: number): ApiError {
  if (status === 401) return new ApiError('unauthorized', status);
  if (status === 426) return new ApiError('upgrade', status);
  return new ApiError('server', status);
}

export async function api<T>(path: string, { method = 'GET', body, token }: ApiOptions = {}): Promise<T> {
  if (!API_URL) throw new ApiError('network');
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: apiHeaders(token),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('network');
  }
  if (!res.ok) throw errorFor(res.status);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

/** A base64 data URL as raw bytes; null when it isn't one. */
export function dataUrlBlob(dataUrl: string): Blob | null {
  const m = /^data:([\w/+.-]+);base64,/.exec(dataUrl);
  if (!m) return null;
  let bin: string;
  try { bin = atob(dataUrl.slice(m[0].length)); } catch { return null; }
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: m[1] });
}

/** Posts an image as its bytes, a third smaller than base64 in JSON. */
export async function apiUpload<T>(path: string, dataUrl: string, token: string): Promise<T> {
  if (!API_URL) throw new ApiError('network');
  const blob = dataUrlBlob(dataUrl);
  if (!blob) throw new ApiError('server', 422);
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method: 'POST',
      headers: { ...apiHeaders(token), 'Content-Type': blob.type },
      body: blob,
    });
  } catch {
    throw new ApiError('network');
  }
  if (!res.ok) throw errorFor(res.status);
  return await res.json() as T;
}

/** An image from the backend (a file, an AI variant) as a data URL, the way the app keeps images. */
export async function apiDataUrl(path: string, token: string): Promise<string> {
  if (!API_URL) throw new ApiError('network');
  let res: Response;
  try {
    res = await fetch(API_URL + path, { headers: apiHeaders(token) });
  } catch {
    throw new ApiError('network');
  }
  if (!res.ok) throw errorFor(res.status);
  const blob = await res.blob();
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new ApiError('server'));
    r.readAsDataURL(blob);
  });
}
