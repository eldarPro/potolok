import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AUTH_MODE } from '../lib/auth';
import { ApiError } from '../lib/api';
import { CHANGED_EVENT, notifyApplied } from '../lib/dataEvents';
import { httpTransport, loadState, localStorageKV, pendingCount, syncRound } from '../lib/sync';
import { useAuth } from './AuthProvider';

export type SyncStatus = 'off' | 'idle' | 'syncing' | 'offline' | 'error' | 'upgrade';

interface SyncCtx {
  status: SyncStatus;
  lastSyncAt?: string;
  /** documents changed here and not in the cloud yet */
  pending: number;
  syncNow: () => void;
}

const Ctx = createContext<SyncCtx>({ status: 'off', pending: 0, syncNow: () => {} });
export const useSync = () => useContext(Ctx);

const AFTER_EDIT_MS = 3000;
const EVERY_MS = 5 * 60_000;

/** Keeps this phone's data in the cloud: on start, after edits, on reconnect and on return to the app. */
const SyncProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { session, signOut } = useAuth();
  const token = AUTH_MODE === 'server' ? session?.token : undefined;

  const [status, setStatus] = useState<SyncStatus>(token ? 'idle' : 'off');
  const [lastSyncAt, setLastSyncAt] = useState(() => loadState(localStorageKV).lastSyncAt);
  const [pending, setPending] = useState(0);
  const running = useRef(false);
  const again = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const run = useCallback(async () => {
    if (!token) return;
    if (running.current) { again.current = true; return; }
    running.current = true;
    setStatus('syncing');
    let left: number | undefined;
    try {
      const r = await syncRound(localStorageKV, httpTransport(token));
      left = r.pending;
      if (r.pulled) notifyApplied();
      setStatus(loadState(localStorageKV).needsUpgrade ? 'upgrade' : 'idle');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'unauthorized') { signOut({ remote: false }); return; }
      setStatus(e instanceof ApiError && e.code === 'network' ? 'offline' : 'error');
    } finally {
      running.current = false;
      setLastSyncAt(loadState(localStorageKV).lastSyncAt);
      // a finished round already counted (with its image hashes); a failed one didn't
      setPending(left ?? pendingCount(localStorageKV));
      if (again.current) { again.current = false; schedule(AFTER_EDIT_MS); }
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
    void run();
    const onChange = () => { setPending(p => p || 1); schedule(AFTER_EDIT_MS); };
    const onOnline = () => schedule(0);
    const onVisible = () => { if (document.visibilityState === 'visible') schedule(0); };
    window.addEventListener(CHANGED_EVENT, onChange);
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    const every = setInterval(() => { void run(); }, EVERY_MS);
    return () => {
      window.removeEventListener(CHANGED_EVENT, onChange);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(every);
      clearTimeout(timer.current);
    };
  }, [token, run, schedule]);

  return <Ctx.Provider value={{ status, lastSyncAt, pending, syncNow: () => schedule(0) }}>{children}</Ctx.Provider>;
};

export default SyncProvider;
