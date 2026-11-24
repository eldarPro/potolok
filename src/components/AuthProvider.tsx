import React, { createContext, useCallback, useContext, useState } from 'react';
import { AUTH_MODE, AuthSession, loadSession, saveSession } from '../lib/auth';
import { loadMasterProfile, saveMasterProfile } from '../lib/storage';
import { formatE164 } from '../lib/phone';
import Welcome from '../pages/Welcome';

interface AuthCtx {
  /** null only when sign-in is off (a production build without a backend) */
  session: AuthSession | null;
  update: (patch: Partial<AuthSession>) => void;
  signOut: () => void;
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

  const signOut = useCallback(() => set(null), [set]);

  if (AUTH_MODE !== 'off' && !session) return <Welcome onSignedIn={signIn} />;

  return <Ctx.Provider value={{ session, update, signOut }}>{children}</Ctx.Provider>;
};

export default AuthProvider;
