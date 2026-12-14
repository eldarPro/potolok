import { API_URL, APP_CODE, ApiError, api as apiCall } from './api';

// Sign-in by phone number. The server picks the channel and cascades:
//   push   — Mobile ID: the operator shows a dialog on the SIM, the master taps «OK»;
//   flash_call — a call comes in, the code is the last digits of the calling number;
//   sms    — a code by SMS (foreign numbers start here; Russian ones only on request).
//
// Server at VITE_AUTH_URL (roomline_backend, AuthController):
//   POST /auth/request_code { phone, mode: 'sign_in', app } → state
//   GET  /auth/status?request_id=…            → state | { status: 'expired' } | verified
//   POST /auth/verify_code { request_id, code } → verified | state + status 'wrong' | expired
//   POST /auth/next_channel { request_id }      → state (429 = too early / no SMS left)
//   state = { request_id, status: 'pending', channel, code_length, attempts_left, next_channel, next_in }
// Without VITE_AUTH_URL the dev build uses a local stub that walks every channel
// (push confirmed after STUB_CONFIRM_MS, call code STUB_CALL_CODE, SMS code
// STUB_SMS_CODE) and a production build skips sign-in entirely, so a build
// without a backend never locks masters out of their projects.

export const TRIAL_DAYS = 7;
export const POLL_MS = 2000;
export const STUB_CONFIRM_MS = 5000;
export const STUB_CALL_CODE = '4567';
export const STUB_SMS_CODE = '1234';
/** the stub's waits before «Прислать SMS» / «ещё раз», shorter than the server's for testing by hand */
export const STUB_SMS_AFTER_S = 10;

export const AUTH_MODE: 'server' | 'stub' | 'off' = API_URL ? 'server' : import.meta.env.DEV ? 'stub' : 'off';

export interface AuthSession {
  /** E.164, e.g. +79123456789 */
  phone: string;
  token: string;
  /** the server account the phone's data belongs to (lib/accountData.ts); unknown for sessions from older versions until /me answers */
  accountId?: string;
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

export type Channel = 'push' | 'flash_call' | 'sms';

export interface CodeState {
  requestId: string;
  channel: Channel;
  /** digits to type; null while waiting for the push */
  codeLength: number | null;
  /** tries left for the current code; null when nothing is typed */
  attemptsLeft: number | null;
  /** what «next» gives: a flash call after the push, an SMS after that; null once SMS are used up */
  nextChannel: Channel | null;
  /** seconds until «next» is allowed */
  nextIn: number;
}

export type CodeStatus =
  | { status: 'pending' | 'wrong'; state: CodeState }
  | { status: 'expired' }
  | { status: 'verified'; session: AuthSession };

async function api<T>(path: string, init: { method?: 'POST'; body?: unknown } = {}): Promise<T> {
  try {
    return await apiCall<T>(path, init);
  } catch (e) {
    throw new AuthError(e instanceof ApiError && e.code === 'network' ? 'network' : 'server');
  }
}

export interface ServerCode {
  status: string; request_id?: string; channel?: Channel; code_length?: number | null; attempts_left?: number | null;
  next_channel?: Channel | null; next_in?: number;
  token?: string; trial_ends_at?: string; access?: ServerAccess; account?: { id: string };
}

/** A Russian mobile can get the operator's push; everyone else starts with an SMS code. */
export const firstChannel = (phone: string): Channel => /^\+79\d{9}$/.test(phone) ? 'push' : 'sms';

/** The server's answer as the app sees it (exported for tests). */
export function toStatus(r: ServerCode, phone: string): CodeStatus {
  if (r.status === 'verified' && r.token) {
    // the server owns the trial; the local fallback only covers a server that doesn't send it yet
    const base: AuthSession = { phone, token: r.token, trialEndsAt: r.trial_ends_at ?? trialEnd(new Date()).toISOString(), signedInAt: new Date().toISOString() };
    if (r.account?.id) base.accountId = String(r.account.id);
    // the whole access at once: a paid account must not look expired until /me answers
    return { status: 'verified', session: r.access ? { ...base, ...accessPatch(toAccess(r.access)) } : base };
  }
  if ((r.status === 'pending' || r.status === 'wrong') && r.request_id && r.channel) {
    return {
      status: r.status,
      state: {
        requestId: r.request_id, channel: r.channel, codeLength: r.code_length ?? null, attemptsLeft: r.attempts_left ?? null,
        nextChannel: r.next_channel ?? null, nextIn: Math.max(0, r.next_in ?? 0),
      },
    };
  }
  return { status: 'expired' };
}

// ── Stub: every channel without a server ──

interface StubAttempt { phone: string; channel: Channel; at: number; tries: number; sms: number; done: boolean }
const stubs = new Map<string, StubAttempt>();
const STUB_MAX_TRIES = 3;
const STUB_MAX_SMS = 3;

function stubState(id: string, a: StubAttempt): CodeState {
  const coded = a.channel !== 'push';
  const next: Channel | null = a.channel === 'push' ? 'flash_call' : a.sms < STUB_MAX_SMS ? 'sms' : null;
  const left = coded ? Math.max(0, STUB_MAX_TRIES - a.tries) : null;
  const wait = a.channel === 'push' || left === 0 ? 0 : Math.ceil((a.at + STUB_SMS_AFTER_S * 1000 - Date.now()) / 1000);
  return { requestId: id, channel: a.channel, codeLength: coded ? 4 : null, attemptsLeft: left, nextChannel: next, nextIn: Math.max(0, wait) };
}

function stubSession(phone: string): CodeStatus {
  return { status: 'verified', session: { phone, token: 'stub', trialEndsAt: trialEnd(new Date()).toISOString(), signedInAt: new Date().toISOString() } };
}

// ── API ──

export async function requestCode(phone: string): Promise<CodeState> {
  if (AUTH_MODE !== 'server') {
    const id = String(Date.now() + Math.random());
    const channel = firstChannel(phone);
    const a = { phone, channel, at: Date.now(), tries: 0, sms: channel === 'sms' ? 1 : 0, done: false };
    stubs.set(id, a);
    return stubState(id, a);
  }
  const r = toStatus(await api<ServerCode>('/auth/request_code', {
    method: 'POST',
    body: { phone: phone.replace(/\D/g, ''), mode: 'sign_in', app: APP_CODE },
  }), phone);
  if (r.status !== 'pending') throw new AuthError('server');
  return r.state;
}

/** Polled while the sheet is open: the push may be confirmed, or the server may move on to the call. */
export async function pollCode(requestId: string, phone: string): Promise<CodeStatus> {
  if (AUTH_MODE !== 'server') {
    const a = stubs.get(requestId);
    if (!a || a.done) return { status: 'expired' };
    if (a.channel === 'push' && Date.now() >= a.at + STUB_CONFIRM_MS) { a.done = true; return stubSession(a.phone); }
    return { status: 'pending', state: stubState(requestId, a) };
  }
  return toStatus(await api<ServerCode>(`/auth/status?request_id=${encodeURIComponent(requestId)}`), phone);
}

export async function verifyCode(requestId: string, phone: string, code: string): Promise<CodeStatus> {
  if (AUTH_MODE !== 'server') {
    const a = stubs.get(requestId);
    if (!a || a.done) return { status: 'expired' };
    const ok = a.tries < STUB_MAX_TRIES && code === (a.channel === 'flash_call' ? STUB_CALL_CODE : STUB_SMS_CODE);
    if (a.channel !== 'push' && a.tries < STUB_MAX_TRIES) a.tries++;
    if (ok) { a.done = true; return stubSession(a.phone); }
    return { status: 'wrong', state: stubState(requestId, a) };
  }
  return toStatus(await api<ServerCode>('/auth/verify_code', { method: 'POST', body: { request_id: requestId, code } }), phone);
}

/** «Окно не пришло» / «Прислать SMS» / «ещё раз». Too early or no SMS left → just the current state. */
export async function nextChannel(requestId: string, phone: string): Promise<CodeStatus> {
  if (AUTH_MODE !== 'server') {
    const a = stubs.get(requestId);
    if (!a || a.done) return { status: 'expired' };
    const s = stubState(requestId, a);
    if (s.nextIn > 0 || !s.nextChannel) return { status: 'pending', state: s };
    Object.assign(a, { channel: s.nextChannel, at: Date.now(), tries: 0, sms: a.sms + (s.nextChannel === 'sms' ? 1 : 0) });
    return { status: 'pending', state: stubState(requestId, a) };
  }
  try {
    return toStatus(await apiCall<ServerCode>('/auth/next_channel', { method: 'POST', body: { request_id: requestId } }), phone);
  } catch (e) {
    if (e instanceof ApiError && e.status === 429) return pollCode(requestId, phone);
    throw new AuthError(e instanceof ApiError && e.code === 'network' ? 'network' : 'server');
  }
}

// ── Account on the server ──

export interface Access {
  /** from /me only: the account the session belongs to */
  accountId?: string;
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
  ...(a.accountId ? { accountId: a.accountId } : {}),
});

/**
 * Trial and payment as the server sees them (it owns them; the phone only caches).
 * null = nothing to check (no server) or no network; ApiError('unauthorized') = the
 * session was revoked or the account deleted on another device.
 */
export async function fetchAccess(token: string): Promise<Access | null> {
  if (AUTH_MODE !== 'server') return null;
  try {
    const r = await apiCall<{ access: ServerAccess; account?: { id: string } }>('/me', { token });
    const a = toAccess(r.access);
    return r.account?.id ? { ...a, accountId: String(r.account.id) } : a;
  } catch (e) {
    if (e instanceof ApiError && e.code === 'unauthorized') throw e;
    return null;
  }
}

/** Deletes the account with its cloud data and sessions on every device (and stops renewals). */
export async function deleteAccount(token: string): Promise<void> {
  if (AUTH_MODE !== 'server') return;
  await apiCall('/me', { method: 'DELETE', token });
}

/** Best effort: the token is forgotten locally even if the server can't be reached. */
export async function signOutRemote(token: string): Promise<void> {
  if (AUTH_MODE !== 'server') return;
  try { await apiCall('/auth/session', { method: 'DELETE', token }); } catch { /* offline: the session idles out */ }
}
