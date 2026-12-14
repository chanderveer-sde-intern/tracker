import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  changePassword as apiChangePassword,
  login as apiLogin,
  setUnauthorizedHandler,
  tokenStore,
} from './api';
import type { AuthSession, UserRole } from './api';

interface AuthState {
  token: string | null;
  email: string | null;
  role: UserRole | null;
  projectId: string | null;
  projectName: string | null;
  mustChangePassword: boolean;
  login: (email: string, password: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  logout: () => void;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(() => tokenStore.getSession());

  const logout = useCallback(() => {
    tokenStore.clear();
    setSession(null);
  }, []);

  const login = useCallback(async (emailInput: string, password: string) => {
    const res = await apiLogin(emailInput, password);
    tokenStore.set(res);
    setSession(res);
  }, []);

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    const res = await apiChangePassword(currentPassword, newPassword);
    tokenStore.set(res);
    setSession(res);
  }, []);

  // Any 401 from the API (expired or invalid token) sends the user back to the login screen
  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  const value = useMemo<AuthState>(
    () => ({
      token: session?.token ?? null,
      email: session?.email ?? null,
      role: session?.role ?? null,
      projectId: session?.projectId ?? null,
      projectName: session?.projectName ?? null,
      mustChangePassword: Boolean(session?.mustChangePassword),
      login,
      changePassword,
      logout,
    }),
    [session, login, changePassword, logout],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
