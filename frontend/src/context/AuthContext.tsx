import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { refreshSession, setAccessToken, setAuthLostHandler } from '../services/api';
import { authApi } from '../services/endpoints';
import type { AuthUser, Role } from '../types';

interface Ctx {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string, portal?: Role) => Promise<AuthUser>;
  register: (b: { name: string; email: string; password: string; department?: string }) => Promise<AuthUser>;
  logout: () => Promise<void>;
  reloadUser: () => Promise<void>;
  can: (permission: string) => boolean;
}
const AuthCtx = createContext<Ctx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  // Restore the session from the httpOnly refresh cookie. The access token itself lives only in memory.
  useEffect(() => {
    let alive = true;
    (async () => {
      const token = await refreshSession();
      if (token) {
        try {
          const me = await authApi.me();
          if (alive) setUser(me);
        } catch { /* fall through to logged-out */ }
      }
      if (alive) setLoading(false);
    })();
    setAuthLostHandler(() => { setAccessToken(null); setUser(null); });
    return () => { alive = false; setAuthLostHandler(null); };
  }, []);

  const login = useCallback(async (email: string, password: string, portal?: Role) => {
    const r = await authApi.login({ email, password, portal });
    setAccessToken(r.accessToken);
    setUser(r.user);
    return r.user;
  }, []);

  const register = useCallback(async (b: { name: string; email: string; password: string; department?: string }) => {
    const r = await authApi.register(b);
    setAccessToken(r.accessToken);
    setUser(r.user);
    return r.user;
  }, []);

  const logout = useCallback(async () => {
    try { await authApi.logout(); } catch { /* the cookie may already be gone */ }
    setAccessToken(null);
    setUser(null);
  }, []);

  const reloadUser = useCallback(async () => { setUser(await authApi.me()); }, []);
  const can = useCallback((p: string) => !!user?.permissions.includes(p), [user]);

  const value = useMemo(() => ({ user, loading, login, register, logout, reloadUser, can }), [user, loading, login, register, logout, reloadUser, can]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const c = useContext(AuthCtx);
  if (!c) throw new Error('useAuth must be used inside AuthProvider');
  return c;
}
