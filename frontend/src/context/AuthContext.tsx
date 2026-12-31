'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { apiFetch, setMemoryAccessToken } from '@/lib/api';
import { User } from '@/lib/types';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  googleOAuthConfigured: boolean;
  accessToken: string | null;
  refreshUser: () => Promise<void>;
  login: (whatsappNumber: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [googleOAuthConfigured, setGoogleOAuthConfigured] = useState(false);
  const [accessToken, setAccessToken] = useState<string | null>(null);

  const refreshUser = useCallback(async () => {
    try {
      const data = await apiFetch<{ user: User; googleOAuthConfigured: boolean }>('/auth/me');
      setUser(data.user);
      setGoogleOAuthConfigured(data.googleOAuthConfigured);
    } catch {
      try {
        const refreshed = await apiFetch<{
          user: User;
          accessToken: string;
          googleOAuthConfigured: boolean;
        }>('/auth/refresh', { method: 'POST' });
        setMemoryAccessToken(refreshed.accessToken);
        setAccessToken(refreshed.accessToken);
        setUser(refreshed.user);
        setGoogleOAuthConfigured(refreshed.googleOAuthConfigured);
      } catch {
        setMemoryAccessToken(null);
        setAccessToken(null);
        setUser(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = useCallback(async (whatsappNumber: string, password: string) => {
    const data = await apiFetch<{
      user: User;
      accessToken: string;
      googleOAuthConfigured: boolean;
    }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ whatsappNumber, password }),
    });
    setMemoryAccessToken(data.accessToken);
    setAccessToken(data.accessToken);
    setUser(data.user);
    setGoogleOAuthConfigured(data.googleOAuthConfigured);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } finally {
      setMemoryAccessToken(null);
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        googleOAuthConfigured,
        accessToken,
        refreshUser,
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
