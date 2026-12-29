'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ThemeToggle } from '../../../components/ThemeToggle';
import { Footer } from '../../../components/Footer';
import { useAuth } from '../../../context/AuthProvider';
import { formatPhoneDigits } from '../../../components/PhoneInput';
import { getApiUrl, safeJson } from '../../../lib/apiClient';
import { getTelegramInitData, getTelegramWebApp } from '../../../lib/telegram';

export default function SignupNamePage() {
  const router = useRouter();
  const { login } = useAuth();

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [phoneNumber, setPhoneNumber] = useState<string>('');
  const [name, setName] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [isInitializing, setIsInitializing] = useState<boolean>(true);

  // Mask phone e.g., "+998901234567" -> "+998 90 *** ** 67"
  const maskPhoneNumber = (phone: string): string => {
    const raw = phone.replace(/[^0-9]/g, '');
    if (raw.length >= 12) {
      // "+998" (3 digits) + 2 digits + 3 digits + 2 digits + 2 digits
      const local = raw.slice(3); // 9 digits
      const prefix = local.slice(0, 2);
      const suffix = local.slice(7, 9);
      return `+998 ${prefix} *** ** ${suffix}`;
    }
    if (raw.length >= 9) {
      const prefix = raw.slice(0, 2);
      const suffix = raw.slice(7, 9);
      return `+998 ${prefix} *** ** ${suffix}`;
    }
    return phone;
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const storedSessionId = sessionStorage.getItem('signupSessionId');
      const storedPhone = sessionStorage.getItem('signupPhone');

      if (!storedSessionId) {
        // No session found - redirect to login
        router.replace('/login');
        return;
      }

      setSessionId(storedSessionId);
      if (storedPhone) {
        setPhoneNumber(storedPhone);
      }
      setIsInitializing(false);
    }
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionId) {
      setError("Sessiya topilmadi. Qaytadan ro'yxatdan o'ting.");
      return;
    }

    const trimmedName = name.trim();
    if (trimmedName.length < 2 || trimmedName.length > 50) {
      setError("Ism 2 tadan 50 tagacha belgidan iborat bo'lishi kerak.");
      return;
    }

    setError('');
    setLoading(true);

    try {
      getTelegramWebApp()?.ready?.();
      const initData = getTelegramInitData();

      const res = await fetch(getApiUrl('/api/auth/complete-signup'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          sessionId,
          name: trimmedName,
          ...(initData ? { initData } : {}),
        }),
      });

      const data = await safeJson(res);

      if (!res.ok) {
        if (res.status === 403) {
          if (typeof window !== 'undefined') {
            sessionStorage.removeItem('signupSessionId');
            sessionStorage.removeItem('signupPhone');
          }
          setError(data?.error || "Sessiya muddati tugagan. Qaytadan ro'yxatdan o'ting.");
          setTimeout(() => {
            router.replace('/login');
          }, 2000);
          return;
        }

        if (res.status === 409) {
          setError(data?.error || "Ushbu telefon raqami allaqachon ro'yxatdan o'tgan.");
          return;
        }

        throw new Error(data?.error || "Ro'yxatdan o'tishda xatolik yuz berdi.");
      }

      // Cleanup session storage
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('signupSessionId');
        sessionStorage.removeItem('signupPhone');
      }

      // Authenticate & redirect
      login(data.accessToken, data.user);
      window.location.href = '/';
    } catch (err: any) {
      setError(err.message || 'Xatolik yuz berdi.');
    } finally {
      setLoading(false);
    }
  };

  if (isInitializing) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#F3F5F9] via-[#EBF0F7] to-[#F1F5F9] dark:from-[#0A0E17] dark:via-[#101726] dark:to-[#0D1322] flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-brand-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#F3F5F9] via-[#EBF0F7] to-[#F1F5F9] dark:from-[#0A0E17] dark:via-[#101726] dark:to-[#0D1322] text-slate-900 dark:text-dark-text flex flex-col justify-between p-4 sm:p-6 relative transition-colors guest-container">
      {/* Top Header */}
      <div className="max-w-6xl w-full mx-auto flex items-center justify-between">
        <Link href="/" className="inline-flex items-center space-x-2.5 group">
          <div className="bg-gradient-to-tr from-brand-600 to-violet-600 text-white w-10 h-10 rounded-2xl flex items-center justify-center shadow-soft-md group-hover:scale-105 transition-transform">
            <i className="fa-solid fa-brain text-lg"></i>
          </div>
          <span className="text-xl font-black font-display tracking-tight text-slate-900 dark:text-white">
            Brainsta <span className="text-brand-600 dark:text-brand-400">AI</span>
          </span>
        </Link>
        <ThemeToggle />
      </div>

      {/* Center Card */}
      <div className="max-w-md w-full mx-auto my-6 sm:my-8">
        <div className="bg-white/90 dark:bg-dark-surface/90 backdrop-blur-xl rounded-3xl shadow-soft-xl border border-slate-200/80 dark:border-dark-border p-6 sm:p-8 space-y-6 transition-all">
          {/* Header Icon & Title */}
          <div className="text-center space-y-2">
            <div className="w-16 h-16 mx-auto bg-gradient-to-tr from-brand-500/15 to-violet-500/25 border-2 border-brand-500/40 rounded-3xl flex items-center justify-center text-brand-500 text-2xl shadow-soft-sm transition-transform hover:scale-105">
              <i className="fa-solid fa-user-check"></i>
            </div>
            <h2 className="text-2xl sm:text-3xl font-black font-display text-slate-900 dark:text-white tracking-tight mt-3">
              Ismingizni kiriting
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-dark-muted font-medium">
              Hisobingizni yakunlash uchun ismingizni kiriting
            </p>

            {phoneNumber && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-slate-100 dark:bg-dark-secondary rounded-full text-xs font-mono font-semibold text-slate-700 dark:text-slate-300 mt-2">
                <i className="fa-solid fa-shield-halved text-emerald-500 text-[10px]"></i>
                <span>{maskPhoneNumber(phoneNumber)}</span>
              </div>
            )}
          </div>

          {/* Error Message */}
          {error && (
            <div className="bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs sm:text-sm font-semibold p-3.5 rounded-2xl text-center border border-rose-200/70 dark:border-rose-900/60 animate-shake flex items-center justify-center gap-2">
              <i className="fa-solid fa-circle-exclamation text-rose-500"></i>
              <span>{error}</span>
            </div>
          )}

          {/* Name Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 dark:text-dark-text">
                To'liq ismingiz:
              </label>
              <div className="relative">
                <i className="fa-solid fa-user absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 dark:text-dark-muted text-xs"></i>
                <input
                  type="text"
                  required
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Masalan: Sardor"
                  minLength={2}
                  maxLength={50}
                  className="w-full pl-11 pr-4 py-3.5 bg-slate-50 dark:bg-dark-secondary border border-slate-200 dark:border-dark-border text-slate-900 dark:text-dark-text rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 font-bold transition-all placeholder:text-slate-400 dark:placeholder:text-dark-muted"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || name.trim().length < 2}
              className="w-full py-4 bg-gradient-to-r from-brand-600 via-indigo-600 to-violet-600 hover:from-brand-700 hover:to-violet-700 text-white font-bold rounded-2xl text-sm shadow-soft-md hover:shadow-glow-brand transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2 font-display"
            >
              {loading ? (
                <i className="fa-solid fa-circle-notch fa-spin text-base"></i>
              ) : (
                <i className="fa-solid fa-arrow-right text-base"></i>
              )}
              <span>{loading ? 'Hisob yaratilmoqda...' : 'Davom etish'}</span>
            </button>
          </form>

          {/* Back to Login */}
          <div className="text-center pt-2">
            <Link
              href="/login"
              className="text-slate-500 dark:text-dark-muted hover:text-slate-700 dark:hover:text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              <i className="fa-solid fa-arrow-left text-[11px]"></i>
              <span>Boshqa raqam bilan kirish</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Footer */}
      <Footer compact className="max-w-6xl w-full mx-auto" />
    </div>
  );
}
