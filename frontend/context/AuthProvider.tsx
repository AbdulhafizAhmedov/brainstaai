'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authClient, authFetch, onLogout } from '../lib/apiClient';

interface UserInfo {
  id?: string;
  name?: string;
  email?: string;
  phoneNumber?: string;
  avatar?: string | null;
  telegramId?: string | null;
}

interface AuthContextValue {
  isLoggedIn: boolean;
  user: UserInfo | null;
  login: (accessToken: string, user: UserInfo) => void;
  logout: () => void;
  updateUser: (user: Partial<UserInfo>) => void;
}

const AuthContext = createContext<AuthContextValue>({
  isLoggedIn: false,
  user: null,
  login: () => {},
  logout: () => {},
  updateUser: () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [user, setUser] = useState<UserInfo | null>(null);

  useEffect(() => {
    if (authClient.isLoggedIn()) {
      setIsLoggedIn(true);
      setUser(authClient.getUser());
    }
  }, []);

  useEffect(() => {
    return onLogout(() => {
      setIsLoggedIn(false);
      setUser(null);
    });
  }, []);

  // Har 30 soniyada foydalanuvchi holatini tekshirish (boshqa qurilmada o'chirilgan yoki sessiya tugagan bo'lsa darhol logout bo'lishi uchun)
  useEffect(() => {
    if (!isLoggedIn) return;

    const interval = setInterval(async () => {
      try {
        await authFetch('/api/user/profile');
      } catch {
        // authFetch 401 bo'lganda avtomatik logout qiladi va /login sahifasiga yo'naltiradi
      }
    }, 30000); // 30000 ms = 30 soniya

    return () => clearInterval(interval);
  }, [isLoggedIn]);

  const login = useCallback(
    (accessToken: string, userData: UserInfo) => {
      authClient.setAccessToken(accessToken);
      authClient.setUser(userData);
      setIsLoggedIn(true);
      setUser(userData);
    },
    []
  );

  const logout = useCallback(() => {
    authClient.logout();
    setIsLoggedIn(false);
    setUser(null);
  }, []);

  const updateUser = useCallback((updatedFields: Partial<UserInfo>) => {
    setUser((prev) => {
      const updated = { ...(prev || {}), ...updatedFields };
      authClient.setUser(updated);
      return updated;
    });
  }, []);

  return (
    <AuthContext.Provider value={{ isLoggedIn, user, login, logout, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
