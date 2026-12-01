import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { authApi } from '../services/endpoints';
import { ApiClientError, setUnauthorizedHandler } from '../services/api';
import type { User } from '../types/api';

type Status = 'loading' | 'authenticated' | 'anonymous';
interface AuthState {
  status: Status;
  user: User | null;
  login: (googleCredential: string) => Promise<User>;
  logout: () => Promise<void>;
  refresh: () => Promise<User | null>;
  setUser: (u: User) => void;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [user, setUserState] = useState<User | null>(null);
  const [status, setStatus] = useState<Status>('loading');

  const setUser = useCallback((u: User) => { setUserState(u); setStatus('authenticated'); }, []);
  const clear = useCallback(() => { setUserState(null); setStatus('anonymous'); qc.clear(); }, [qc]);

  const refresh = useCallback(async () => {
    try {
      const { user: u } = await authApi.me();
      setUser(u);
      return u;
    } catch (e) {
      // Only an explicit 401 means "signed out"; a network blip should not log anyone out
      if (e instanceof ApiClientError && e.status === 401) clear();
      else if (status === 'loading') setStatus('anonymous');
      return null;
    }
  }, [clear, setUser, status]);

  // Restore the session once on startup
  useEffect(() => {
    let active = true;
    authApi.me().then(({ user: u }) => { if (active) setUser(u); }).catch(() => { if (active) setStatus('anonymous'); });
    return () => { active = false; };
  }, [setUser]);
  useEffect(() => { setUnauthorizedHandler(clear); return () => setUnauthorizedHandler(null); }, [clear]);

  const login = useCallback(async (credential: string) => {
    const { user: u } = await authApi.google(credential);
    setUser(u);
    return u;
  }, [setUser]);

  const logout = useCallback(async () => {
    try { await authApi.logout(); } finally { clear(); }
  }, [clear]);

  const value = useMemo(() => ({ status, user, login, logout, refresh, setUser }), [status, user, login, logout, refresh, setUser]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}

export const homePathFor = (u: User): string => {
  if (u.role === 'student') return u.verificationStatus === 'verified' ? '/student' : '/setup';
  return '/admin';
};
