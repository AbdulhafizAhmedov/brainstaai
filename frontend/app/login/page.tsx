'use client';

import React, { useState, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ThemeToggle } from '../../components/ThemeToggle';
import { Footer } from '../../components/Footer';
import { useAuth } from '../../context/AuthProvider';
import PhoneInput from '../../components/PhoneInput';
import OtpCardView from '../../components/OtpCardView';
import AppleHello from '../../components/AppleHello';
import { getApiUrl, safeJson } from '../../lib/apiClient';
import { getTelegramInitData, openTelegramUrl } from '../../lib/telegram';
import { useTelegramAutoLogin } from '../../hooks/useTelegramAutoLogin';
import TelegramConfirmModal from '../../components/TelegramConfirmModal';

export default function LoginPage() {
  const [loginMode, setLoginMode] = useState<'phone' | 'email'>('phone');

  const [phoneStep, setPhoneStep] = useState<'input' | 'otp'>('input');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [isInitiatingTelegram, setIsInitiatingTelegram] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const { login } = useAuth();
  const router = useRouter();

  const handleAutoLogin = useCallback(() => {
    router.replace('/');
  }, [router]);

  const {
    detectedAccount,
    isConfirmOpen,
    isConfirming,
    confirmError,
    confirmLogin,
    cancelLogin,
  } = useTelegramAutoLogin(handleAutoLogin);

  const linkTelegramIfAvailable = async (token?: string) => {
    const initData = getTelegramInitData();
    if (!initData) return;

    try {
      await fetch(getApiUrl('/api/auth/link-telegram'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: 'include',
        body: JSON.stringify({ initData }),
      });
    } catch {
      // Non-blocking: login already succeeded
    }
  };

  const handlePhoneSubmit = async (e?: React.FormEvent<HTMLFormElement>) => {
    e?.preventDefault();
    if (phoneDigits.length < 9 || isInitiatingTelegram) return;

    setError('');
    setIsInitiatingTelegram(true);

    try {
      const normalizedPhone = `+998${phoneDigits}`;
      const res = await fetch(getApiUrl('/api/auth/initiate-phone-auth'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ phoneNumber: normalizedPhone }),
      });

      const data = await safeJson(res);
      if (!res.ok) {
        setError(data?.error || data?.message || 'Telefon orqali kirishda xatolik yuz berdi.');
        return;
      }

      if (data?.telegramLink) {
        openTelegramUrl(data.telegramLink);
      }

      if (data?.sessionId) {
        setSessionId(data.sessionId);
        setPhoneStep('otp');
        return;
      }

      if (data?.user) {
        const accessToken = data.accessToken || data.token;
        login(accessToken, data.user);
        await linkTelegramIfAvailable(accessToken);
        router.replace('/');
      }
    } catch (err: any) {
      console.error('Phone login error:', err);
      setError(
        err?.message && err.message !== 'Failed to fetch'
          ? err.message
          : 'Server bilan bog‘lanib bo‘lmadi.'
      );
    } finally {
      setIsInitiatingTelegram(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (loading) return;

    setError('');
    setLoading(true);

    try {
      const res = await fetch(getApiUrl('/api/auth/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email, password }),
      });

      const data = await safeJson(res);
      if (!res.ok) {
        setError(data?.error || data?.message || 'Email yoki parol noto‘g‘ri.');
        return;
      }

      const accessToken = data.accessToken || data.token;
      login(accessToken, data.user);
      await linkTelegramIfAvailable(accessToken);
      router.replace('/');
    } catch (err: any) {
      console.error('Email login error:', err);
      setError(
        err?.message && err.message !== 'Failed to fetch'
          ? err.message
          : 'Server bilan bog‘lanib bo‘lmadi.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = () => {
    setError('');
    try {
      const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '';
      if (typeof window !== 'undefined' && (window as any).google?.accounts?.id) {
        (window as any).google.accounts.id.initialize({
          client_id: googleClientId,
          callback: async (response: any) => {
            if (!response.credential) {
              setError('Google tokeni olinmadi.');
              return;
            }
            try {
              setLoading(true);
              const res = await fetch(getApiUrl('/api/auth/google'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ idToken: response.credential }),
              });
              const data = await safeJson(res);
              if (!res.ok) {
                throw new Error(
                  data?.error || data?.message || 'Google orqali kirishda xatolik yuz berdi.'
                );
              }
              const accessToken = data.accessToken || data.token;
              login(accessToken, data.user);
              await linkTelegramIfAvailable(accessToken);
              router.replace('/');
            } catch (err: any) {
              setError(
                err?.message && err.message !== 'Failed to fetch'
                  ? err.message
                  : 'Server bilan bog‘lanib bo‘lmadi.'
              );
            } finally {
              setLoading(false);
            }
          },
        });
        (window as any).google.accounts.id.prompt((notification: any) => {
          if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
            // Fallback prompt
          }
        });
      } else {
        setError("Google xizmati yuklanmadi. Sahifani qayta yuklab ko'ring.");
      }
    } catch (e: any) {
      setError(e?.message || 'Google orqali kirishda xatolik yuz berdi.');
    }
  };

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
        <div className="bg-white/90 dark:bg-dark-surface/90 backdrop-blur-xl rounded-3xl shadow-soft-xl border border-slate-200/80 dark:border-dark-border p-6 sm:p-8 space-y-5 transition-all">
          {!(loginMode === 'phone' && phoneStep === 'otp') && (
            <div className="text-center space-y-1">
              <div className="h-20 sm:h-24 flex items-center justify-center -my-2">
                <AppleHello />
              </div>
              <h1 className="text-4xl sm:text-5xl font-black font-display text-slate-900 dark:text-white tracking-tight mb-2">
                Tizimga kirish
              </h1>
              {loginMode === 'email' && (
                <p className="text-xs sm:text-sm text-slate-500 dark:text-dark-muted font-medium">
                  Email va parolingiz orqali profilingizga kiring
                </p>
              )}
            </div>
          )}

          {error && (
            <div className="bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs sm:text-sm font-semibold p-3.5 rounded-2xl text-center border border-rose-200/70 dark:border-rose-900/60 animate-shake flex items-center justify-center gap-2">
              <i className="fa-solid fa-circle-exclamation text-rose-500"></i>
              <span>{error}</span>
            </div>
          )}

          {/* 1. PHONE LOGIN */}
          {loginMode === 'phone' && (
            <div>
              {phoneStep === 'otp' ? (
                <OtpCardView
                  phoneDigits={phoneDigits}
                  sessionId={sessionId}
                  onBack={() => {
                    setError('');
                    setPhoneStep('input');
                  }}
                />
              ) : (
                <form onSubmit={handlePhoneSubmit} className="space-y-4 animate-slide-left">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700 dark:text-dark-text">
                      Telefon raqamingiz:
                    </label>
                    <PhoneInput
                      value={phoneDigits}
                      onChange={setPhoneDigits}
                      onEnter={() => {
                        if (phoneDigits.length === 9) void handlePhoneSubmit();
                      }}
                      autoFocus
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={phoneDigits.length < 9 || isInitiatingTelegram}
                    className="w-full py-4 bg-[#2AABEE] hover:bg-[#229ED9] text-white font-bold rounded-2xl text-sm sm:text-base shadow-soft-md hover:shadow-glow-brand transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2.5 font-display tracking-wide"
                  >
                    {isInitiatingTelegram ? (
                      <i className="fa-solid fa-circle-notch fa-spin text-lg"></i>
                    ) : (
                      <i className="fa-brands fa-telegram text-xl"></i>
                    )}
                    <span>{isInitiatingTelegram ? 'Telegram ochilmoqda...' : 'Telegram orqali kirish'}</span>
                  </button>

                  <div className="relative flex items-center gap-3 py-1">
                    <div className="flex-1 h-px bg-slate-200 dark:bg-dark-border"></div>
                    <span className="text-xs font-medium text-slate-400 dark:text-dark-muted whitespace-nowrap">
                      Yoki shu bilan davom eting
                    </span>
                    <div className="flex-1 h-px bg-slate-200 dark:bg-dark-border"></div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setLoginMode('email');
                    }}
                    className="w-full py-3 px-4 bg-slate-50 dark:bg-dark-secondary hover:bg-slate-100 dark:hover:bg-dark-border/60 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-dark-border rounded-2xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-98"
                  >
                    <i className="fa-solid fa-envelope text-slate-500"></i>
                    <span>Email orqali kirish</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleGoogleLogin}
                    className="w-full py-3.5 bg-slate-50 dark:bg-dark-secondary hover:bg-slate-100 dark:hover:bg-dark-border/60 text-slate-700 dark:text-dark-text border border-slate-200 dark:border-dark-border font-bold rounded-2xl text-xs sm:text-sm shadow-soft-sm transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2.5"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24">
                      <path fill="#EA4335" d="M12 5c1.6 0 3 .6 4.1 1.7l3.1-3.1C17.3 1.8 14.8 1 12 1 7.5 1 3.7 3.6 1.9 7.3l3.7 2.9C6.5 7.4 9 5 12 5z" />
                      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.7-.2-2.3H12v4.6h6.5c-.3 1.5-1.1 2.8-2.4 3.7l3.7 2.9c2.2-2 3.7-5 3.7-8.9z" />
                      <path fill="#FBBC05" d="M5.6 14.8c-.2-.7-.4-1.5-.4-2.3s.2-1.6.4-2.3L1.9 7.3C.7 9.7 0 12.3 0 15.1s.7 5.4 1.9 7.8l3.7-2.9z" />
                      <path fill="#34A853" d="M12 23.5c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3 0-5.5-2.4-6.4-5.2L1.9 16.5C3.7 20.2 7.5 23.5 12 23.5z" />
                    </svg>
                    <span>Google orqali kirish</span>
                  </button>
                </form>
              )}
            </div>
          )}

          {/* 2. EMAIL LOGIN */}
          {loginMode === 'email' && (
            <form onSubmit={handleEmailSubmit} className="space-y-4 animate-in fade-in duration-200">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-dark-text">
                  Email Manzil:
                </label>
                <div className="relative">
                  <i className="fa-solid fa-envelope absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 dark:text-dark-muted text-xs"></i>
                  <input
                    type="email"
                    required
                    autoFocus
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ismingiz@example.com"
                    className="w-full pl-11 pr-4 py-3 bg-slate-50/80 dark:bg-dark-secondary border border-slate-200 dark:border-dark-border text-slate-900 dark:text-dark-text rounded-2xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 dark:focus:border-brand-400 font-medium transition-all placeholder:text-slate-400 dark:placeholder:text-dark-muted"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-dark-text">
                  Parol:
                </label>
                <div className="relative">
                  <i className="fa-solid fa-lock absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 dark:text-dark-muted text-xs"></i>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-11 pr-11 py-3 bg-slate-50/80 dark:bg-dark-secondary border border-slate-200 dark:border-dark-border text-slate-900 dark:text-dark-text rounded-2xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 dark:focus:border-brand-400 font-medium transition-all placeholder:text-slate-400 dark:placeholder:text-dark-muted"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1.5 text-sm transition-colors flex items-center justify-center"
                  >
                    <i className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 bg-gradient-to-r from-brand-600 via-indigo-600 to-violet-600 hover:from-brand-700 hover:to-violet-700 text-white font-bold rounded-2xl text-xs sm:text-sm shadow-soft-md hover:shadow-glow-brand transition-all active:scale-95 disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2 font-display"
              >
                {loading && <i className="fa-solid fa-circle-notch fa-spin"></i>}
                <span>{loading ? 'Tekshirilmoqda...' : 'Kirish'}</span>
                {!loading && <i className="fa-solid fa-arrow-right text-xs"></i>}
              </button>

              <div className="relative flex items-center gap-3 py-1">
                <div className="flex-1 h-px bg-slate-200 dark:bg-dark-border"></div>
                <span className="text-xs font-medium text-slate-400 dark:text-dark-muted whitespace-nowrap">
                  Yoki shu bilan davom eting
                </span>
                <div className="flex-1 h-px bg-slate-200 dark:bg-dark-border"></div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setError('');
                  setLoginMode('phone');
                }}
                className="w-full py-3 px-4 bg-[#2AABEE]/10 hover:bg-[#2AABEE]/20 text-[#2AABEE] dark:text-sky-400 border border-[#2AABEE]/30 font-bold rounded-2xl text-xs sm:text-sm transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2"
              >
                <i className="fa-brands fa-telegram text-base"></i>
                <span>Telegram orqali kirish</span>
              </button>

              <button
                type="button"
                onClick={handleGoogleLogin}
                className="w-full py-3.5 bg-slate-50 dark:bg-dark-secondary hover:bg-slate-100 dark:hover:bg-dark-border/60 text-slate-700 dark:text-dark-text border border-slate-200 dark:border-dark-border font-bold rounded-2xl text-xs sm:text-sm shadow-soft-sm transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2.5"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24">
                  <path fill="#EA4335" d="M12 5c1.6 0 3 .6 4.1 1.7l3.1-3.1C17.3 1.8 14.8 1 12 1 7.5 1 3.7 3.6 1.9 7.3l3.7 2.9C6.5 7.4 9 5 12 5z" />
                  <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.7-.2-2.3H12v4.6h6.5c-.3 1.5-1.1 2.8-2.4 3.7l3.7 2.9c2.2-2 3.7-5 3.7-8.9z" />
                  <path fill="#FBBC05" d="M5.6 14.8c-.2-.7-.4-1.5-.4-2.3s.2-1.6.4-2.3L1.9 7.3C.7 9.7 0 12.3 0 15.1s.7 5.4 1.9 7.8l3.7-2.9z" />
                  <path fill="#34A853" d="M12 23.5c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3 0-5.5-2.4-6.4-5.2L1.9 16.5C3.7 20.2 7.5 23.5 12 23.5z" />
                </svg>
                <span>Google orqali kirish</span>
              </button>
            </form>
          )}

          <div className="text-center text-xs text-slate-500 dark:text-dark-muted pt-3 border-t border-slate-100 dark:border-dark-border">
            Hisobingiz yo&apos;qmi?{' '}
            <Link href="/signup" className="text-brand-600 dark:text-brand-400 font-bold hover:underline">
              Ro&apos;yxatdan o&apos;ting
            </Link>
          </div>
        </div>
      </div>

      <TelegramConfirmModal
        isOpen={isConfirmOpen}
        account={detectedAccount}
        isConfirming={isConfirming}
        error={confirmError}
        onConfirm={confirmLogin}
        onCancel={cancelLogin}
      />

      <Footer compact className="max-w-6xl mx-auto" />
    </div>
  );
}