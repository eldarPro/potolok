// Sign-in by phone number with a confirmation call (same flow as optochka):
// the master enters their number, the server gets a number for them to call
// (GreenSMS «call/receive»), the master calls it — the call is dropped at once,
// free of charge — and the app polls the server until the call is confirmed.
//
// Server at VITE_AUTH_URL, the optochka_backend contract:
//   POST /auth/request_call { phone, mode: 'sign_in' } → { request_id, phone_to_call }
//   GET  /auth/call_status?request_id=…  → { status: 'pending' | 'expired' }
//                                         | { status: 'verified', token, trial_ends_at? }
// Without VITE_AUTH_URL the dev build uses a local stub (confirms the call after
// STUB_CONFIRM_MS) and a production build skips sign-in entirely, so a build
// without a backend never locks masters out of their projects.

export const TRIAL_DAYS = 7;
export const POLL_MS = 2000;
export const STUB_CONFIRM_MS = 5000;
const STUB_NUMBER = '+78005553535';

const AUTH_URL = import.meta.env.VITE_AUTH_URL?.replace(/\/+$/, '');
export const AUTH_MODE: 'server' | 'stub' | 'off' = AUTH_URL ? 'server' : import.meta.env.DEV ? 'stub' : 'off';

export interface AuthSession {
  /** E.164, e.g. +79123456789 */
  phone: string;
  token: string;
  trialEndsAt: string;
  signedInAt: string;
  /** the master closed the trial banner on the project list */
  bannerHidden?: boolean;
}

// ── Trial ──

const DAY = 86_400_000;

export const trialEnd = (from: Date, days = TRIAL_DAYS) => new Date(from.getTime() + days * DAY);

/** Whole days left, rounded up: 0 once the trial is over. */
export function trialDaysLeft(endsAt: string, now = new Date()): number {
  const ms = new Date(endsAt).getTime() - now.getTime();
  return ms > 0 ? Math.ceil(ms / DAY) : 0;
}

// ── Session storage ──

const KEY = 'ceiling_auth';

export function loadSession(): AuthSession | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return s && typeof s.phone === 'string' && typeof s.token === 'string' ? s : null;
  } catch {
    return null;
  }
}

export function saveSession(s: AuthSession | null): void {
  if (s) localStorage.setItem(KEY, JSON.stringify(s));
  else localStorage.removeItem(KEY);
}

// ── API ──

export class AuthError extends Error {
  constructor(public code: 'network' | 'server') { super(code); }
}

export interface CallRequest {
  requestId: string;
  /** E.164, the number the master has to call */
  phoneToCall: string;
}

export type CallStatus =
  | { status: 'pending' | 'expired' }
  | { status: 'verified'; session: AuthSession };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(AUTH_URL + path, { ...init, headers: { 'Content-Type': 'application/json' } });
  } catch {
    throw new AuthError('network');
  }
  if (!res.ok) throw new AuthError('server');
  return res.json() as Promise<T>;
}

// stub: request id → when the "call" counts as made
const stubCalls = new Map<string, number>();

export async function requestCall(phone: string): Promise<CallRequest> {
  if (AUTH_MODE !== 'server') {
    const requestId = String(Date.now());
    stubCalls.set(requestId, Date.now() + STUB_CONFIRM_MS);
    return { requestId, phoneToCall: STUB_NUMBER };
  }
  const r = await api<{ request_id: string; phone_to_call: string }>('/auth/request_call', {
    method: 'POST',
    body: JSON.stringify({ phone: phone.replace(/\D/g, ''), mode: 'sign_in' }),
  });
  return { requestId: r.request_id, phoneToCall: '+' + r.phone_to_call.replace(/\D/g, '') };
}

export async function checkCall(requestId: string, phone: string): Promise<CallStatus> {
  const signedInAt = new Date().toISOString();
  if (AUTH_MODE !== 'server') {
    const at = stubCalls.get(requestId);
    if (at === undefined) return { status: 'expired' };
    if (Date.now() < at) return { status: 'pending' };
    stubCalls.delete(requestId);
    return { status: 'verified', session: { phone, token: 'stub', trialEndsAt: trialEnd(new Date()).toISOString(), signedInAt } };
  }
  const r = await api<{ status: string; token?: string; trial_ends_at?: string }>(
    `/auth/call_status?request_id=${encodeURIComponent(requestId)}`,
  );
  if (r.status === 'verified' && r.token) {
    return {
      status: 'verified',
      // the server owns the trial; the local fallback only covers a server that doesn't send it yet
      session: { phone, token: r.token, trialEndsAt: r.trial_ends_at ?? trialEnd(new Date()).toISOString(), signedInAt },
    };
  }
  return { status: r.status === 'expired' ? 'expired' : 'pending' };
}
