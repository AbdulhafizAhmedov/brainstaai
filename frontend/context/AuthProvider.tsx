'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authClient, onLogout } from '../lib/apiClient';

interface UserInfo {
  id?: string;
  name?: string;
  email?: string;
  phoneNumber?: string;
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
