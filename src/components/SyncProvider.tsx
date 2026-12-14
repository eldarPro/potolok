import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AUTH_MODE } from '../lib/auth';
import { ApiError } from '../lib/api';
import { CHANGED_EVENT, notifyApplied } from '../lib/dataEvents';
import {
  LocalUnreadable, SyncAborted, guarded, httpTransport, loadState, localStorageKV, recoverUnreadable, syncBacklog, syncRound,
} from '../lib/sync';
import { useAuth } from './AuthProvider';

/** broken = a list on the phone can't be read: nothing syncs until it is restored */
export type SyncStatus = 'off' | 'idle' | 'syncing' | 'offline' | 'error' | 'upgrade' | 'broken';

interface SyncCtx {
  status: SyncStatus;
  lastSyncAt?: string;
  /** documents changed here and not in the cloud yet (images not uploaded included) */
  pending: number;
  /** documents the server refused: the cloud has no copy of them */
  rejected: { id: string; error: string }[];
  syncNow: () => void;
  /** puts the unreadable list aside and takes the cloud's copy */
  restoreFromCloud: () => void;
}

const Ctx = createContext<SyncCtx>({ status: 'off', pending: 0, rejected: [], syncNow: () => {}, restoreFromCloud: () => {} });
export const useSync = () => useContext(Ctx);

const AFTER_EDIT_MS = 3000;
const EVERY_MS = 5 * 60_000;
/** a round that left something behind tries again sooner, backing off up to EVERY_MS */
const RETRY_MS = 15_000;

/** Keeps this phone's data in the cloud: on start, after edits, on reconnect and on return to the app. */
const SyncProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { session, accountId, signOut } = useAuth();
  // no sync until storage holds this account's data (lib/accountData.ts)
  const token = AUTH_MODE === 'server' && accountId ? session?.token : undefined;

  const [status, setStatus] = useState<SyncStatus>(token ? 'idle' : 'off');
  const [lastSyncAt, setLastSyncAt] = useState(() => loadState(localStorageKV).lastSyncAt);
  const [pending, setPending] = useState(0);
  const [rejected, setRejected] = useState<SyncCtx['rejected']>([]);
  const running = useRef(false);
  const again = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const retryMs = useRef(RETRY_MS);
  /** bumped when the session ends: a round of the old one can't write anything after that */
  const generation = useRef(0);

  const run = useCallback(async () => {
    if (!token) return;
    if (running.current) { again.current = true; return; }
    running.current = true;
    const gen = generation.current;
    const alive = () => generation.current === gen;
    setStatus('syncing');
    let left: number | undefined;
    let retry = false;
    try {
      const g = guarded(localStorageKV, httpTransport(token), alive);
      const r = await syncRound(g.kv, g.t);
      left = r.pending;
      retry = r.pending > 0;
      if (r.pulled) notifyApplied();
      setStatus(loadState(localStorageKV).needsUpgrade ? 'upgrade' : 'idle');
    } catch (e) {
      if (e instanceof SyncAborted || !alive()) return;
      if (e instanceof ApiError && e.code === 'unauthorized') { signOut({ remote: false }); return; }
      if (e instanceof LocalUnreadable) { setStatus('broken'); return; }
      retry = true;
      setStatus(e instanceof ApiError && e.code === 'network' ? 'offline' : 'error');
    } finally {
      running.current = false;
      if (alive()) {
        setLastSyncAt(loadState(localStorageKV).lastSyncAt);
        const backlog = syncBacklog(localStorageKV);
        // a finished round already counted (with its image hashes); a failed one didn't
        setPending(left ?? backlog.pending);
        setRejected(backlog.rejected);
        if (again.current) { again.current = false; schedule(AFTER_EDIT_MS); }
        else if (retry) {
          // a refused upload, a server error, no network: try again later, less and less often
          schedule(retryMs.current);
          retryMs.current = Math.min(retryMs.current * 2, EVERY_MS);
        } else retryMs.current = RETRY_MS;
      }
    }
    // schedule is stable (declared below with useCallback on run's deps)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, signOut]);

  const schedule = useCallback((ms: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { void run(); }, ms);
  }, [run]);

  useEffect(() => {
    if (!token) { setStatus('off'); return; }
    const backlog = syncBacklog(localStorageKV);
    setPending(backlog.pending);
    setRejected(backlog.rejected);
    void run();
    const onChange = () => { setPending(p => p || 1); schedule(AFTER_EDIT_MS); };
    const onOnline = () => schedule(0);
    const onVisible = () => { if (document.visibilityState === 'visible') schedule(0); };
    window.addEventListener(CHANGED_EVENT, onChange);
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    const every = setInterval(() => { void run(); }, EVERY_MS);
    return () => {
      // the session (or account) changed: the running round must not finish into storage
      generation.current++;
      running.current = false;
      again.current = false;
      window.removeEventListener(CHANGED_EVENT, onChange);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(every);
      clearTimeout(timer.current);
    };
  }, [token, run, schedule]);

  const restoreFromCloud = useCallback(() => {
    recoverUnreadable(localStorageKV);
    notifyApplied();
    schedule(0);
  }, [schedule]);

  return (
    <Ctx.Provider value={{ status, lastSyncAt, pending, rejected, syncNow: () => schedule(0), restoreFromCloud }}>
      {children}
    </Ctx.Provider>
  );
};

export default SyncProvider;
