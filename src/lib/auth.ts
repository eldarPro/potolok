import { API_URL, APP_CODE, ApiError, api as apiCall, apiHeaders } from './api';

// Sign-in by phone number:
//   push   — the operator's window on the SIM, the master taps «OK». Only for
//            numbers whose operator shows it (the server knows);
//   choose — otherwise, or when the window was not confirmed (reason
//            'push_failed'), the master picks how to get a code:
//   telegram / whatsapp — our code in a message; flash_call — a call comes in,
//            the code is the last digits of the calling number;
//   sms    — SmsGold servers only (its own code after the window).
//
// Server at VITE_AUTH_URL (roomline_backend, AuthController):
//   POST /auth/request_code { phone, mode: 'sign_in', app } → state
//   GET  /auth/status?request_id=…            → state | { status: 'expired' } | verified
//   POST /auth/send_code { request_id, channel } → state (+ error too_early | limit | code_unavailable)
//   POST /auth/verify_code { request_id, code } → verified | state + status 'wrong' | expired
//   state = { request_id, status: 'pending', channel, reason, channels, code_length, attempts_left,
//             resend_in, call_in, retry_in }
// Without VITE_AUTH_URL the dev build uses a local stub with every path (see
// `stubStart`) and a production build skips sign-in entirely, so a build
// without a backend never locks masters out of their projects.

export const TRIAL_DAYS = 7;
export const POLL_MS = 2000;
export const STUB_CONFIRM_MS = 5000;
export const STUB_CALL_CODE = '4567';
/** the stub's code in Telegram or WhatsApp */
export const STUB_SMS_CODE = '1234';
/** the stub's wait before «ещё раз», shorter than the server's for testing by hand */
export const STUB_RESEND_S = 10;
/** the stub's codes per attempt: messages and calls apart, small to reach the limit by hand */
export const STUB_MAX_MESSAGES = 3;
export const STUB_MAX_CALLS = 2;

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

/** Channels that send a code the master types. */
export type CodeChannel = 'telegram' | 'whatsapp' | 'flash_call' | 'sms';
export type Channel = 'push' | 'choose' | CodeChannel;

export const isCodeChannel = (c: Channel | null | undefined): c is CodeChannel =>
  c === 'telegram' || c === 'whatsapp' || c === 'flash_call' || c === 'sms';

export interface CodeState {
  requestId: string;
  channel: Channel;
  /** 'push_failed': the choice after an unconfirmed window; 'undelivered': the code can't get through */
  reason: 'push_failed' | 'undelivered' | null;
  /** what the master may pick now; empty once the codes are used up */
  channels: CodeChannel[];
  /** digits to type; null in the window and in the choice */
  codeLength: number | null;
  /** tries left for the current code; null when nothing is typed */
  attemptsLeft: number | null;
  /** seconds until the same channel may be sent again */
  resendIn: number;
  /** seconds until a call may be made again */
  callIn: number;
  /** when `channels` is empty: seconds until any code */
  retryIn: number | null;
}

export type SendError = 'too_early' | 'limit' | 'code_unavailable' | 'unknown_channel';

export type CodeStatus =
  | { status: 'pending' | 'wrong'; state: CodeState; error?: SendError }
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
  status: string; request_id?: string; channel?: Channel; reason?: CodeState['reason'];
  channels?: CodeChannel[]; code_length?: number | null; attempts_left?: number | null;
  resend_in?: number; call_in?: number; retry_in?: number | null; error?: string;
  token?: string; trial_ends_at?: string; access?: ServerAccess; account?: { id: string };
}

const SEND_ERRORS: SendError[] = ['too_early', 'limit', 'code_unavailable', 'unknown_channel'];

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
    const out: CodeStatus = {
      status: r.status,
      state: {
        requestId: r.request_id, channel: r.channel, reason: r.reason ?? null, channels: r.channels ?? [],
        codeLength: r.code_length ?? null, attemptsLeft: r.attempts_left ?? null,
        resendIn: Math.max(0, r.resend_in ?? 0), callIn: Math.max(0, r.call_in ?? 0), retryIn: r.retry_in ?? null,
      },
    };
    const error = SEND_ERRORS.find(e => e === r.error);
    return error ? { ...out, error } : out;
  }
  return { status: 'expired' };
}

// ── Stub: every path without a server ──
//   +79… — the window: confirmed after STUB_CONFIRM_MS; on numbers ending in 0
//          it fails then instead (the choice with «Окно не пришло»);
//   other numbers — the choice at once;
//   codes: call STUB_CALL_CODE, Telegram and WhatsApp STUB_SMS_CODE;
//   STUB_MAX_MESSAGES / STUB_MAX_CALLS per attempt, then «Слишком много кодов».

interface StubAttempt {
  phone: string; channel: Channel; reason: CodeState['reason']; at: number; started: number;
  tries: number; messages: number; calls: number; callAt: number; done: boolean;
}
const stubs = new Map<string, StubAttempt>();
const STUB_MAX_TRIES = 3;
const STUB_TTL_S = 15 * 60;
const STUB_CHANNELS: CodeChannel[] = ['telegram', 'whatsapp', 'flash_call'];

const stubAllowed = (a: StubAttempt, c: CodeChannel) =>
  c === 'flash_call' ? a.calls < STUB_MAX_CALLS : a.messages < STUB_MAX_MESSAGES;

const secsLeft = (until: number) => Math.max(0, Math.ceil((until - Date.now()) / 1000));

function stubState(id: string, a: StubAttempt): CodeState {
  const coded = isCodeChannel(a.channel);
  const left = coded ? Math.max(0, STUB_MAX_TRIES - a.tries) : null;
  const channels = STUB_CHANNELS.filter(c => stubAllowed(a, c));
  return {
    requestId: id, channel: a.channel, reason: a.reason, channels,
    codeLength: coded ? 4 : null, attemptsLeft: left,
    resendIn: coded && left ? secsLeft(a.at + STUB_RESEND_S * 1000) : 0,
    callIn: a.callAt ? secsLeft(a.callAt + STUB_RESEND_S * 1000) : 0,
    retryIn: channels.length ? null : secsLeft(a.started + STUB_TTL_S * 1000),
  };
}

function stubSession(phone: string): CodeStatus {
  return { status: 'verified', session: { phone, token: 'stub', trialEndsAt: trialEnd(new Date()).toISOString(), signedInAt: new Date().toISOString() } };
}

/** The stub's first step for a number (exported for tests). */
export const stubStart = (phone: string): Channel => /^\+79\d{9}$/.test(phone) ? 'push' : 'choose';

// ── API ──

export async function requestCode(phone: string): Promise<CodeState> {
  if (AUTH_MODE !== 'server') {
    const id = String(Date.now() + Math.random());
    const now = Date.now();
    const a: StubAttempt = { phone, channel: stubStart(phone), reason: null, at: now, started: now, tries: 0, messages: 0, calls: 0, callAt: 0, done: false };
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

/** Polled while the sheet is open: the window may be confirmed or turn into the choice. */
export async function pollCode(requestId: string, phone: string): Promise<CodeStatus> {
  if (AUTH_MODE !== 'server') {
    const a = stubs.get(requestId);
    if (!a || a.done) return { status: 'expired' };
    if (a.channel === 'push' && Date.now() >= a.at + STUB_CONFIRM_MS) {
      if (!a.phone.endsWith('0')) { a.done = true; return stubSession(a.phone); }
      Object.assign(a, { channel: 'choose', reason: 'push_failed' });
    }
    return { status: 'pending', state: stubState(requestId, a) };
  }
  return toStatus(await api<ServerCode>(`/auth/status?request_id=${encodeURIComponent(requestId)}`), phone);
}

export async function verifyCode(requestId: string, phone: string, code: string): Promise<CodeStatus> {
  if (AUTH_MODE !== 'server') {
    const a = stubs.get(requestId);
    if (!a || a.done) return { status: 'expired' };
    const coded = isCodeChannel(a.channel);
    const ok = coded && a.tries < STUB_MAX_TRIES && code === (a.channel === 'flash_call' ? STUB_CALL_CODE : STUB_SMS_CODE);
    if (coded && a.tries < STUB_MAX_TRIES) a.tries++;
    if (ok) { a.done = true; return stubSession(a.phone); }
    return { status: 'wrong', state: stubState(requestId, a) };
  }
  return toStatus(await api<ServerCode>('/auth/verify_code', { method: 'POST', body: { request_id: requestId, code } }), phone);
}

/**
 * The master picked how to get a code (or «ещё раз»). Refusals come back with
 * the current state and `error`: too early, the limit, or the provider failed.
 */
export async function sendCode(requestId: string, phone: string, channel: CodeChannel): Promise<CodeStatus> {
  if (AUTH_MODE !== 'server') {
    const a = stubs.get(requestId);
    if (!a || a.done) return { status: 'expired' };
    const s = stubState(requestId, a);
    const refuse = (error: SendError): CodeStatus => ({ status: 'pending', state: s, error });
    if (!STUB_CHANNELS.includes(channel)) return refuse('unknown_channel');
    if ((channel === a.channel && s.resendIn > 0) || (channel === 'flash_call' && s.callIn > 0)) return refuse('too_early');
    if (!stubAllowed(a, channel)) return refuse('limit');
    const now = Date.now();
    const call = channel === 'flash_call';
    Object.assign(a, {
      channel, reason: null, at: now, tries: 0,
      messages: a.messages + (call ? 0 : 1), calls: a.calls + (call ? 1 : 0), callAt: call ? now : a.callAt,
    });
    return { status: 'pending', state: stubState(requestId, a) };
  }
  // a refusal still carries the state, so the body is read on 4xx/5xx too
  let res: Response;
  try {
    res = await fetch(`${API_URL}/auth/send_code`, {
      method: 'POST', headers: apiHeaders(), body: JSON.stringify({ request_id: requestId, channel }),
    });
  } catch {
    throw new AuthError('network');
  }
  const body = await res.json().catch(() => null) as ServerCode | null;
  // an answer without the state (the IP's request limit, a proxy error) is not «expired»
  if (!body || (!res.ok && !body.request_id)) throw new AuthError('server');
  return toStatus(body, phone);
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
