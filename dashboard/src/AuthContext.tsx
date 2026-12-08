import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { login as apiLogin, setUnauthorizedHandler, tokenStore } from './api';

interface AuthState {
  token: string | null;
  email: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => tokenStore.get());
  const [email, setEmail] = useState<string | null>(() => tokenStore.email());

  const logout = useCallback(() => {
    tokenStore.clear();
    setToken(null);
    setEmail(null);
  }, []);

  const login = useCallback(async (emailInput: string, password: string) => {
    const res = await apiLogin(emailInput, password);
    tokenStore.set(res.token, res.email);
    setToken(res.token);
    setEmail(res.email);
  }, []);

  // Any 401 from the API (expired or invalid token) sends the user back to the login screen
  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  const value = useMemo(() => ({ token, email, login, logout }), [token, email, login, logout]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
