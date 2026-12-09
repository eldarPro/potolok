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
