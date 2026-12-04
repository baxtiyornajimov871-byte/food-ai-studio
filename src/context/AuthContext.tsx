import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiFetch, hydrateTimestamps, setSessionToken } from '../lib/api';
import type { AuthUser, RestaurantAdmin } from '../types/food';

interface AuthContextValue {
  user: AuthUser | null;
  adminRecord: RestaurantAdmin | null;
  adminChecked: boolean;
  loading: boolean;
  isSuperAdmin: boolean;
  signInWithPassword: (login: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshClaims: () => Promise<void>;
  authError: string | null;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [adminRecord, setAdminRecord] = useState<RestaurantAdmin | null>(null);
  const [adminChecked, setAdminChecked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadSession = async () => {
    try {
      const data = await apiFetch<{
        user: AuthUser | null;
        adminRecord: RestaurantAdmin | null;
      }>('/api/auth/me');

      if (!data.user) {
        setSessionToken(null);
      }
      setUser(data.user || null);
      setAdminRecord(data.adminRecord ? hydrateTimestamps(data.adminRecord) : null);
    } catch {
      setUser(null);
      setAdminRecord(null);
    } finally {
      setAdminChecked(true);
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSession();
  }, []);

  const signInWithPassword = async (login: string, password: string) => {
    setAuthError(null);
    const trimmed = login.trim();
    if (!trimmed) {
      const msg = 'Loginni kiriting.';
      setAuthError(msg);
      throw new Error(msg);
    }
    try {
      const res = await apiFetch<{
        token: string;
        user: AuthUser;
        adminRecord: RestaurantAdmin | null;
      }>('/api/auth/login', {
        method: 'POST',
        body: { login: trimmed, password },
      });
      setSessionToken(res.token);
      setUser(res.user);
      setAdminRecord(res.adminRecord ? hydrateTimestamps(res.adminRecord) : null);
      setAdminChecked(true);
      setAuthError(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Login yoki parol noto‘g‘ri.';
      setAuthError(message);
      throw new Error(message);
    }
  };

  const signOut = async () => {
    setAuthError(null);
    setSessionToken(null);
    setUser(null);
    setAdminRecord(null);
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout network error after clearing client session
    }
  };

  const refreshClaims = async () => {
    await loadSession();
  };

  const clearAuthError = () => setAuthError(null);

  const isSuperAdmin = Boolean(user?.role === 'super_admin');

  return (
    <AuthContext.Provider
      value={{
        user,
        adminRecord,
        adminChecked,
        loading,
        isSuperAdmin,
        signInWithPassword,
        signOut,
        refreshClaims,
        authError,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth AuthProvider ichida ishlatilishi kerak.');
  return ctx;
}
