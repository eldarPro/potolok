import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { cloudUploadOutline } from 'ionicons/icons';
import { AUTH_MODE, AuthSession, accessPatch, fetchAccess, loadSession, saveSession, signOutRemote } from '../lib/auth';
import { ApiError } from '../lib/api';
import { DELETED_KEY, STATE_KEY as SYNC_STATE_KEY, loadState, localStorageKV } from '../lib/sync';
import { OWNER_KEY, forgetAccount, ownerOf, prepareAccount, resolveUnowned } from '../lib/accountData';
import { loadMasterProfile, saveMasterProfile, seedCatalog } from '../lib/storage';
import { formatE164 } from '../lib/phone';
import { useT } from '../lib/i18n';
import { useConfirm } from './Dialogs';
import Welcome from '../pages/Welcome';

interface AuthCtx {
  /** null only when sign-in is off (a production build without a backend) */
  session: AuthSession | null;
  /**
   * The account whose data is in storage now. Unset while that isn't settled yet
   * (a session from an older version waiting for /me): sync waits for it.
   */
  accountId?: string;
  update: (patch: Partial<AuthSession>) => void;
  /** remote: false when the server already dropped the session (account deleted) */
  signOut: (opts?: { remote?: boolean }) => void;
  /** after the account was deleted on the server: its data leaves the phone too */
  forgetDeleted: () => void;
}

const Ctx = createContext<AuthCtx>({ session: null, update: () => {}, signOut: () => {}, forgetDeleted: () => {} });

export const useAuth = () => useContext(Ctx);

const kv = localStorageKV;

/** The stub has no accounts: the phone number stands in for one. */
const accountOf = (s: AuthSession): string | undefined =>
  s.accountId ?? (AUTH_MODE === 'server' ? undefined : `stub:${s.phone}`);

/** Shows the welcome slides with sign-in until there is a session, then the app. */
const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t } = useT();
  const confirm = useConfirm();
  const [session, setSession] = useState<AuthSession | null>(loadSession);
  const [owner, setOwner] = useState<string | null>(() => ownerOf(kv));
  const asking = useRef(false);

  const set = useCallback((s: AuthSession | null) => { saveSession(s); setSession(s); }, []);

  /**
   * Puts this account's data in storage; 'ask' leaves the choice to the master.
   * Returns whether other data is in storage now ('busy' = a choice is already open).
   */
  const takeOver = useCallback(async (accountId: string, legacy: boolean): Promise<'same' | 'changed' | 'busy'> => {
    const before = ownerOf(kv);
    let changed = !!before && before !== accountId;
    if (prepareAccount(kv, accountId, { legacy }) === 'ask') {
      if (asking.current) return 'busy';
      asking.current = true;
      // Data on the phone that belongs to no known account goes into this one only
      // when the master says so; otherwise it stays on the phone, apart.
      const take = await confirm({
        title: t('acct.importTitle'), message: t('acct.importMsg'),
        confirmText: t('acct.importYes'), icon: cloudUploadOutline,
      });
      asking.current = false;
      resolveUnowned(kv, accountId, take ? 'import' : 'aside');
      changed = !take;
    }
    seedCatalog();
    setOwner(ownerOf(kv));
    return changed ? 'changed' : 'same';
  }, [confirm, t]);

  const signIn = async (s: AuthSession) => {
    let accountId = accountOf(s);
    if (!accountId) {
      // a server that doesn't name the account at sign-in: ask it before touching the data
      const a = await fetchAccess(s.token).catch(() => null);
      if (a?.accountId) { s = { ...s, ...accessPatch(a) }; accountId = a.accountId; }
    }
    if (accountId && (await takeOver(accountId, false)) === 'busy') return;
    // the master's phone goes into estimates — fill it in if the profile has none yet
    const profile = loadMasterProfile();
    if (!profile.phone.trim()) saveMasterProfile({ ...profile, phone: formatE164(s.phone) });
    set(s);
  };

  const update = useCallback((patch: Partial<AuthSession>) => {
    setSession(prev => {
      const next = prev && { ...prev, ...patch };
      saveSession(next);
      return next;
    });
  }, []);

  /** The data stays on the phone with its account, and comes back when it signs in again. */
  const leave = useCallback(() => {
    const id = session && accountOf(session);
    if (!ownerOf(kv)) {
      if (id) kv.set(OWNER_KEY, id);
      else {
        // whose data this is was never learned: forget what was synced, so the next
        // account to sign in is asked before anything goes up
        kv.remove(SYNC_STATE_KEY);
        kv.remove(DELETED_KEY);
      }
    }
    setOwner(ownerOf(kv));
    set(null);
  }, [session, set]);

  const signOut = useCallback((opts?: { remote?: boolean }) => {
    if (session && opts?.remote !== false) void signOutRemote(session.token);
    leave();
  }, [session, leave]);

  const forgetDeleted = useCallback(() => {
    const id = session && accountOf(session);
    if (id) forgetAccount(kv, id);
    setOwner(ownerOf(kv));
    set(null);
  }, [session, set]);

  // The server owns the trial: refresh it on start. A revoked session (signed out
  // elsewhere, account deleted) sends the master back to sign-in; offline changes nothing.
  const token = session?.token;
  useEffect(() => {
    if (!token) return;
    let alive = true;
    const refresh = () => {
      fetchAccess(token)
        .then(a => { if (alive && a) update(accessPatch(a)); })
        .catch(e => { if (alive && e instanceof ApiError && e.code === 'unauthorized') leave(); });
    };
    refresh();
    // started offline: the access is asked again once the network is back
    window.addEventListener('online', refresh);
    return () => { alive = false; window.removeEventListener('online', refresh); };
    // leave changes with the session; the check runs once per token
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, update]);

  // A session from an older version learns its account from /me: then its data is
  // tied to it (it was syncing with it already when the phone has a sync cursor).
  const sessionAccount = session ? accountOf(session) : undefined;
  useEffect(() => {
    if (!sessionAccount || ownerOf(kv) === sessionAccount) return;
    const legacy = !ownerOf(kv) && !!loadState(kv).cursor;
    void takeOver(sessionAccount, legacy).then(r => {
      // other data is in storage now: open screens must read it again
      if (r === 'changed') window.location.reload();
    });
  }, [sessionAccount, takeOver]);

  if (AUTH_MODE !== 'off' && !session) return <Welcome onSignedIn={s => { void signIn(s); }} />;

  const accountId = sessionAccount && owner === sessionAccount ? sessionAccount : undefined;
  return <Ctx.Provider value={{ session, accountId, update, signOut, forgetDeleted }}>{children}</Ctx.Provider>;
};

export default AuthProvider;
