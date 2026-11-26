import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AUTH_MODE, AuthSession, accessPatch, fetchAccess, loadSession, saveSession, signOutRemote } from '../lib/auth';
import { ApiError } from '../lib/api';
import { STATE_KEY as SYNC_STATE_KEY } from '../lib/sync';
import { loadMasterProfile, saveMasterProfile } from '../lib/storage';
import { formatE164 } from '../lib/phone';
import Welcome from '../pages/Welcome';

interface AuthCtx {
  /** null only when sign-in is off (a production build without a backend) */
  session: AuthSession | null;
  update: (patch: Partial<AuthSession>) => void;
  /** remote: false when the server already dropped the session (account deleted) */
  signOut: (opts?: { remote?: boolean }) => void;
}

const Ctx = createContext<AuthCtx>({ session: null, update: () => {}, signOut: () => {} });

export const useAuth = () => useContext(Ctx);

/** Shows the welcome slides with sign-in until there is a session, then the app. */
const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<AuthSession | null>(loadSession);

  const set = useCallback((s: AuthSession | null) => { saveSession(s); setSession(s); }, []);

  const signIn = (s: AuthSession) => {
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

  const signOut = useCallback((opts?: { remote?: boolean }) => {
    if (session && opts?.remote !== false) void signOutRemote(session.token);
    // data stays on the phone; what was synced with that account is forgotten
    localStorage.removeItem(SYNC_STATE_KEY);
    set(null);
  }, [session, set]);

  // The server owns the trial: refresh it on start. A revoked session (signed out
  // elsewhere, account deleted) sends the master back to sign-in; offline changes nothing.
  const token = session?.token;
  useEffect(() => {
    if (!token) return;
    let alive = true;
    fetchAccess(token)
      .then(a => { if (alive && a) update(accessPatch(a)); })
      .catch(e => { if (alive && e instanceof ApiError && e.code === 'unauthorized') set(null); });
    return () => { alive = false; };
  }, [token, update, set]);

  if (AUTH_MODE !== 'off' && !session) return <Welcome onSignedIn={signIn} />;

  return <Ctx.Provider value={{ session, update, signOut }}>{children}</Ctx.Provider>;
};

export default AuthProvider;
