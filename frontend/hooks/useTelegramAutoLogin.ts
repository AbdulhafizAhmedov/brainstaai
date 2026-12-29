'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { useAuth } from '../context/AuthProvider';
import { getApiUrl, safeJson, authClient } from '../lib/apiClient';
import { getTelegramWebApp, getTelegramInitData } from '../lib/telegram';
import type { TelegramDetectedAccount } from '../components/TelegramConfirmModal';

interface UseTelegramAutoLoginResult {
  detectedAccount: TelegramDetectedAccount | null;
  isConfirmOpen: boolean;
  isChecking: boolean;
  isConfirming: boolean;
  confirmError: string;
  confirmLogin: () => Promise<void>;
  cancelLogin: () => void;
}

/**
 * Inside Telegram Mini App, automatically checks whether the user's verified
 * Telegram ID matches an existing account in the database and opens a
 * confirmation modal. Never auto-logs in without explicit user confirmation,
 * and silently falls back to the normal login page when unlinked or in a browser.
 */
export function useTelegramAutoLogin(
  onSuccess?: (token: string) => void
): UseTelegramAutoLoginResult {
  const checkedRef = useRef(false);
  const readyRef = useRef(false);
  const initDataRef = useRef('');
  const { login } = useAuth();

  const [detectedAccount, setDetectedAccount] = useState<TelegramDetectedAccount | null>(null);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState('');

  useEffect(() => {
    if (checkedRef.current) return;

    const tg = getTelegramWebApp();
    if (!tg) return;

    if (!readyRef.current) {
      readyRef.current = true;
      tg.ready?.();
      tg.expand?.();
    }

    const initData = getTelegramInitData();
    if (!initData) {
      // Regular web browser: keep normal login page untouched.
      return;
    }

    if (authClient.isLoggedIn()) {
      return;
    }

    checkedRef.current = true;
    initDataRef.current = initData;
    setIsChecking(true);

    (async () => {
      try {
        const res = await fetch(getApiUrl('/api/auth/telegram-check'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ initData }),
        });

        if (!res.ok) {
          console.warn('[Telegram MiniApp] Account check status:', res.status);
          return;
        }

        const data = await safeJson(res);
        if (data?.found && data?.account) {
          setDetectedAccount(data.account as TelegramDetectedAccount);
          setIsConfirmOpen(true);
        }
      } catch (err) {
        console.warn('[Telegram MiniApp] Account check failed:', err);
      } finally {
        setIsChecking(false);
      }
    })();
  }, []);

  const confirmLogin = useCallback(async () => {
    const initData = initDataRef.current || getTelegramInitData();
    if (!initData || isConfirming) return;

    setConfirmError('');
    setIsConfirming(true);

    try {
      const res = await fetch(getApiUrl('/api/auth/telegram-miniapp'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ initData }),
      });

      const data = await safeJson(res);
      if (!res.ok) {
        setConfirmError(
          data?.error ||
            data?.message ||
            'Akkauntga kirishda xatolik yuz berdi. Qayta urinib ko‘ring.'
        );
        return;
      }

      const accessToken = data?.accessToken || data?.token;
      if (!accessToken || !data?.user) {
        setConfirmError('Server javobida token yoki foydalanuvchi topilmadi.');
        return;
      }

      login(accessToken, data.user);
      setIsConfirmOpen(false);
      onSuccess?.(accessToken);
    } catch (err: any) {
      setConfirmError(
        err?.message && err.message !== 'Failed to fetch'
          ? err.message
          : 'Server bilan bog‘lanib bo‘lmadi.'
      );
    } finally {
      setIsConfirming(false);
    }
  }, [isConfirming, login, onSuccess]);

  const cancelLogin = useCallback(() => {
    if (isConfirming) return;
    setIsConfirmOpen(false);
    setConfirmError('');
  }, [isConfirming]);

  return {
    detectedAccount,
    isConfirmOpen,
    isChecking,
    isConfirming,
    confirmError,
    confirmLogin,
    cancelLogin,
  };
}
