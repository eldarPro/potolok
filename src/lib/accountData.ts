// Each account's data on the phone is its own. The live keys (ceiling_projects…)
// hold the data of one account, named in OWNER_KEY; another account's data waits
// under ceiling_acct:<account id>:<key> until that account signs in again. So a
// second account signing in on the same phone never sees, nor syncs, the first
// one's projects and photos (they are data URLs inside the documents).

import { BROKEN_KEY, SEEDED_KEY } from './storage';
import { DELETED_KEY, KV, LIST_KEYS, PROFILE_KEY, SETTINGS_KEYS, STATE_KEY, loadState } from './sync';

export const OWNER_KEY = 'ceiling_owner';
/** data that was on the phone before accounts were kept apart, set aside at the master's choice */
export const LOCAL_OWNER = 'local';

const LIST_VALUES = Object.values(LIST_KEYS);

/** Everything that belongs to one account (device settings such as the language don't). */
export const ACCOUNT_KEYS: string[] = [
  ...LIST_VALUES,
  ...LIST_VALUES.map(k => `${k}_broken`).filter(k => k !== BROKEN_KEY), BROKEN_KEY,
  PROFILE_KEY, ...SETTINGS_KEYS, STATE_KEY, DELETED_KEY, SEEDED_KEY,
];

const stashKey = (owner: string, key: string) => `ceiling_acct:${owner}:${key}`;

export const ownerOf = (kv: KV): string | null => kv.get(OWNER_KEY);

function move(kv: KV, from: (k: string) => string, to: (k: string) => string): void {
  for (const key of ACCOUNT_KEYS) {
    const v = kv.get(from(key));
    const target = to(key);
    if (v === null) { kv.remove(target); continue; }
    kv.set(target, v);
    kv.remove(from(key));
  }
}

/** The live data goes aside under its owner. */
function stash(kv: KV, owner: string): void {
  // what an earlier visit left aside is replaced only by real data
  move(kv, k => k, k => stashKey(owner, k));
}

/** The account's data set aside earlier becomes the live data (nothing aside = a clean start). */
function restore(kv: KV, owner: string): void {
  move(kv, k => stashKey(owner, k), k => k);
}

/** Whether the live keys hold the master's own work (the app's untouched samples don't count). */
export function hasLocalWork(kv: KV): boolean {
  if (Object.keys(loadState(kv).docs).length) return true;
  for (const key of LIST_VALUES) {
    const raw = kv.get(key);
    if (raw === null) continue;
    let list: unknown;
    try { list = JSON.parse(raw); } catch { return true; } // unreadable: never assume it's empty
    if (!Array.isArray(list)) return true;
    if (list.some(i => i && typeof i === 'object' && !(i as { seed?: boolean }).seed)) return true;
  }
  if (kv.get(BROKEN_KEY) !== null) return true;
  try {
    const p = JSON.parse(kv.get(PROFILE_KEY) ?? 'null');
    if (p && (String(p.name ?? '').trim() || String(p.company ?? '').trim() || p.logo)) return true;
  } catch { return true; }
  return false;
}

export type Prepared = 'ready' | 'ask';

/**
 * Makes the live data the account's own before anything reads or syncs it.
 * 'ask' = the phone holds work of nobody known (from before accounts were kept
 * apart, or made before signing in): the master decides with resolveUnowned().
 * legacy = this account was already signed in and syncing before this version:
 * what is on the phone is its own.
 */
export function prepareAccount(kv: KV, accountId: string, { legacy = false } = {}): Prepared {
  const owner = ownerOf(kv);
  if (owner === accountId) return 'ready';
  if (owner) {
    stash(kv, owner);
    restore(kv, accountId);
    kv.set(OWNER_KEY, accountId);
    return 'ready';
  }
  if (legacy || !hasLocalWork(kv)) {
    kv.set(OWNER_KEY, accountId);
    return 'ready';
  }
  return 'ask';
}

/**
 * The master's answer about work on the phone that belongs to no known account:
 * 'import' moves it into this account (it goes up as new documents), 'aside'
 * keeps it on the phone, apart, and starts the account clean.
 */
export function resolveUnowned(kv: KV, accountId: string, choice: 'import' | 'aside'): void {
  if (choice === 'import') {
    // what was synced before belonged to some other account: here it's all new
    kv.remove(STATE_KEY);
    kv.remove(DELETED_KEY);
  } else {
    stash(kv, LOCAL_OWNER);
    restore(kv, accountId);
  }
  kv.set(OWNER_KEY, accountId);
}

/**
 * The account was deleted on the server. Its projects stay on the phone, but
 * belong to nobody now: what was synced is forgotten, and the next account to
 * sign in is asked before they go anywhere. A copy set aside for it goes.
 */
export function forgetAccount(kv: KV, accountId: string): void {
  for (const key of ACCOUNT_KEYS) kv.remove(stashKey(accountId, key));
  if (ownerOf(kv) === accountId) {
    kv.remove(STATE_KEY);
    kv.remove(DELETED_KEY);
    kv.remove(OWNER_KEY);
  }
}
