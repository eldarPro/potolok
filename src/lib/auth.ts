import { API_URL, APP_CODE, ApiError, api as apiCall } from './api';

// Sign-in by phone number with a confirmation call (same flow as optochka):
// the master enters their number, the server gets a number for them to call
// (GreenSMS «call/receive»), the master calls it — the call is dropped at once,
// free of charge — and the app polls the server until the call is confirmed.
//
// Server at VITE_AUTH_URL (roomline_backend, same contract as optochka_backend):
//   POST /auth/request_call { phone, mode: 'sign_in', app } → { request_id, phone_to_call }
//   GET  /auth/call_status?request_id=…  → { status: 'pending' | 'expired' }
//                                         | { status: 'verified', token, trial_ends_at? }
// Without VITE_AUTH_URL the dev build uses a local stub (confirms the call after
// STUB_CONFIRM_MS) and a production build skips sign-in entirely, so a build
// without a backend never locks masters out of their projects.

export const TRIAL_DAYS = 7;
export const POLL_MS = 2000;
export const STUB_CONFIRM_MS = 5000;
const STUB_NUMBER = '+78005553535';

export const AUTH_MODE: 'server' | 'stub' | 'off' = API_URL ? 'server' : import.meta.env.DEV ? 'stub' : 'off';

export interface AuthSession {
  /** E.164, e.g. +79123456789 */
  phone: string;
  token: string;
  trialEndsAt: string;
  /** set by the server once the master has paid */
  paidUntil?: string | null;
  /** subscription plan code ('month' | 'year'), when paid */
  plan?: string | null;
  autoRenew?: boolean;
  /** «Карта *4242» — what auto-renewal charges */
  paymentMethod?: string | null;
  signedInAt: string;
  /** the unlimited plan given in /admin: everything open, no subscription shown */
  unlimited?: boolean;
  /** false = subscriptions are off on the server: no trial, no plans, nothing locked */
  billingEnabled?: boolean;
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

async function api<T>(path: string, init: { method?: 'POST'; body?: unknown } = {}): Promise<T> {
  try {
    return await apiCall<T>(path, init);
  } catch (e) {
    throw new AuthError(e instanceof ApiError && e.code === 'network' ? 'network' : 'server');
  }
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
    body: { phone: phone.replace(/\D/g, ''), mode: 'sign_in', app: APP_CODE },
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

// ── Account on the server ──

export interface Access {
  trialEndsAt: string;
  paidUntil: string | null;
  state: 'trial' | 'paid' | 'expired' | 'unlimited';
  plan: string | null;
  autoRenew: boolean;
  paymentMethod: string | null;
  unlimited: boolean;
  billingEnabled: boolean;
}

export interface ServerAccess {
  trial_ends_at: string; paid_until: string | null; state: Access['state'];
  plan?: string | null; auto_renew?: boolean; payment_method?: string | null;
  unlimited?: boolean; billing_enabled?: boolean;
}

export const toAccess = (a: ServerAccess): Access => ({
  trialEndsAt: a.trial_ends_at, paidUntil: a.paid_until, state: a.state,
  plan: a.plan ?? null, autoRenew: !!a.auto_renew, paymentMethod: a.payment_method ?? null,
  // an older server sends neither: subscriptions on, nothing unlimited
  unlimited: !!a.unlimited, billingEnabled: a.billing_enabled !== false,
});

/** The part of the session that mirrors the server's access */
export const accessPatch = (a: Access): Partial<AuthSession> => ({
  trialEndsAt: a.trialEndsAt, paidUntil: a.paidUntil, plan: a.plan, autoRenew: a.autoRenew, paymentMethod: a.paymentMethod,
  unlimited: a.unlimited, billingEnabled: a.billingEnabled,
});

/**
 * Trial and payment as the server sees them (it owns them; the phone only caches).
 * null = nothing to check (no server) or no network; ApiError('unauthorized') = the
 * session was revoked or the account deleted on another device.
 */
export async function fetchAccess(token: string): Promise<Access | null> {
  if (AUTH_MODE !== 'server') return null;
  try {
    const r = await apiCall<{ access: ServerAccess }>('/me', { token });
    return toAccess(r.access);
  } catch (e) {
    if (e instanceof ApiError && e.code === 'unauthorized') throw e;
    return null;
  }
}

/** Best effort: the token is forgotten locally even if the server can't be reached. */
export async function signOutRemote(token: string): Promise<void> {
  if (AUTH_MODE !== 'server') return;
  try { await apiCall('/auth/session', { method: 'DELETE', token }); } catch { /* offline: the session idles out */ }
}
