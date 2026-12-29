'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ThemeToggle } from '../../components/ThemeToggle';
import { Footer } from '../../components/Footer';
import { useAuth } from '../../context/AuthProvider';
import PhoneInput from '../../components/PhoneInput';
import OtpCardView from '../../components/OtpCardView';
import AppleHello from '../../components/AppleHello';
import { getApiUrl, safeJson } from '../../lib/apiClient';
import { getTelegramInitData, getTelegramWebApp, openTelegramUrl } from '../../lib/telegram';

export default function SignupPage() {
  // Mode toggle: 'phone' (default) or 'email'
  const [signupMode, setSignupMode] = useState<'phone' | 'email'>('phone');

  // Phone view sub-step: 'input' or 'otp'
  const [phoneStep, setPhoneStep] = useState<'input' | 'otp'>('input');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [isInitiatingTelegram, setIsInitiatingTelegram] = useState(false);

  // Email flow state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const router = useRouter();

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
        setError(data?.error || data?.message || "Telefon orqali ro'yxatdan o'tishda xatolik.");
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
    } catch (err: any) {
      console.error('Telegram signup error:', err);
      setError(
        err?.message && err.message !== 'Failed to fetch'
          ? err.message
          : 'Server bilan bog‘lanib bo‘lmadi.'
      );
    } finally {
      setIsInitiatingTelegram(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    if (password !== confirmPassword) {
      setError('Parollar mos kelmadi!');
      setLoading(false);
      return;
    }

    if (password.length < 6) {
      setError("Parol kamida 6 ta belgidan iborat bo'lishi kerak!");
      setLoading(false);
      return;
    }

    try {
      getTelegramWebApp()?.ready?.();
      const initData = getTelegramInitData();

      const res = await fetch(getApiUrl('/api/auth/register'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          name,
          email,
          password,
          ...(initData ? { initData } : {}),
        }),
      });

      const data = await safeJson(res);

      if (!res.ok) {
        throw new Error(data?.error || data?.message || "Ro'yxatdan o'tishda xatolik yuz berdi");
      }

      const accessToken = data.accessToken || data.token;
      login(accessToken, data.user);
      window.location.href = '/';
    } catch (err: any) {
      setError(
        err?.message && err.message !== 'Failed to fetch'
          ? err.message
          : 'Server bilan bog‘lanib bo‘lmadi.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignup = () => {
    setError('');
    try {
      const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '';
      if (typeof window !== 'undefined' && (window as any).google?.accounts?.id) {
        (window as any).google.accounts.id.initialize({
          client_id: googleClientId,
          callback: async (response: any) => {
            if (!response.credential) {
              setError("Google tokeni olinmadi.");
              return;
            }
            try {
              setLoading(true);
              getTelegramWebApp()?.ready?.();
              const initData = getTelegramInitData();

              const res = await fetch(getApiUrl('/api/auth/google'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({
                  idToken: response.credential,
                  ...(initData ? { initData } : {}),
                }),
              });
              const data = await safeJson(res);
              if (!res.ok) throw new Error(data?.error || data?.message || "Google orqali ro'yxatdan o'tishda xatolik yuz berdi");
              login(data.accessToken || data.token, data.user);
              window.location.href = '/';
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
      setError(e.message || "Google orqali ro'yxatdan o'tishda xatolik yuz berdi");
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
          {/* Header */}
          {(! (signupMode === 'phone' && phoneStep === 'otp')) && (
            <div className="text-center space-y-1">
              <div className="h-20 sm:h-24 flex items-center justify-center -my-2">
                <AppleHello />
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                Yangi hisob yaratish
              </h2>
              {signupMode === 'email' && (
                <p className="text-xs sm:text-sm text-slate-500 dark:text-dark-muted font-medium">
                  Email va parolingiz bilan shaxsiy hisob oching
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

          {/* =========================================================================
              1. PRIMARY PHONE SIGNUP VIEW (Card Slide Carousel)
              ========================================================================= */}
          {signupMode === 'phone' && (
            <div>
              {phoneStep === 'otp' ? (
                <OtpCardView
                  phoneDigits={phoneDigits}
                  sessionId={sessionId}
                  isSignupFlow={true}
                  onBack={() => {
                    setError('');
                    setPhoneStep('input');
                  }}
                />
              ) : (
                <form onSubmit={handlePhoneSubmit} className="space-y-4 animate-slide-left">
                  {/* Main Input Method */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700 dark:text-dark-text">
                      Telefon raqamingiz:
                    </label>
                    <PhoneInput
                      value={phoneDigits}
                      onChange={setPhoneDigits}
                      onEnter={() => {
                        if (phoneDigits.length === 9) handlePhoneSubmit();
                      }}
                      autoFocus
                    />
                  </div>

                  {/* Primary Telegram Signup Button */}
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
                    <span>{isInitiatingTelegram ? 'Telegram ochilmoqda...' : 'Telegram orqali ro\'yxatdan o\'tish'}</span>
                  </button>

                  {/* Secondary Divider: Yoki shu bilan davom eting */}
                  <div className="relative flex items-center gap-3 py-1">
                    <div className="flex-1 h-px bg-slate-200 dark:bg-dark-border"></div>
                    <span className="text-xs font-medium text-slate-400 dark:text-dark-muted whitespace-nowrap">
                      Yoki shu bilan davom eting
                    </span>
                    <div className="flex-1 h-px bg-slate-200 dark:bg-dark-border"></div>
                  </div>

                  {/* Authentication Mode Toggle Button */}
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setSignupMode('email');
                    }}
                    className="w-full py-3 px-4 bg-slate-50 dark:bg-dark-secondary hover:bg-slate-100 dark:hover:bg-dark-border/60 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-dark-border rounded-2xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-98"
                  >
                    <i className="fa-solid fa-envelope text-slate-500"></i>
                    <span>Email orqali ro'yxatdan o'tish</span>
                  </button>

                  {/* Google Signup Button */}
                  <button
                    type="button"
                    onClick={handleGoogleSignup}
                    className="w-full py-3.5 bg-slate-50 dark:bg-dark-secondary hover:bg-slate-100 dark:hover:bg-dark-border/60 text-slate-700 dark:text-dark-text border border-slate-200 dark:border-dark-border font-bold rounded-2xl text-xs sm:text-sm shadow-soft-sm transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2.5"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24">
                      <path
                        fill="#EA4335"
                        d="M12 5c1.6 0 3 .6 4.1 1.7l3.1-3.1C17.3 1.8 14.8 1 12 1 7.5 1 3.7 3.6 1.9 7.3l3.7 2.9C6.5 7.4 9 5 12 5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M23.5 12.3c0-.8-.1-1.7-.2-2.3H12v4.6h6.5c-.3 1.5-1.1 2.8-2.4 3.7l3.7 2.9c2.2-2 3.7-5 3.7-8.9z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.6 14.8c-.2-.7-.4-1.5-.4-2.3s.2-1.6.4-2.3L1.9 7.3C.7 9.7 0 12.3 0 15.1s.7 5.4 1.9 7.8l3.7-2.9z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23.5c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3 0-5.5-2.4-6.4-5.2L1.9 16.5C3.7 20.2 7.5 23.5 12 23.5z"
                      />
                    </svg>
                    <span>Google orqali ro'yxatdan o'tish</span>
                  </button>
                </form>
              )}
            </div>
          )}

          {/* =========================================================================
              2. EMAIL SIGNUP VIEW (SECONDARY MODE)
              Order: [Main Form Input] -> ["Yoki shu bilan davom eting" Divider] -> [Toggle Mode Button] -> [Google Login Button]
              ========================================================================= */}
          {signupMode === 'email' && (
            <form onSubmit={handleEmailSubmit} className="space-y-4 animate-in fade-in duration-200">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-dark-text">
                  Ismingiz:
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
                    className="w-full pl-11 pr-4 py-3 bg-slate-50/80 dark:bg-dark-secondary border border-slate-200 dark:border-dark-border text-slate-900 dark:text-dark-text rounded-2xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 dark:focus:border-brand-400 font-medium transition-all placeholder:text-slate-400 dark:placeholder:text-dark-muted"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-dark-text">
                  Email Manzil:
                </label>
                <div className="relative">
                  <i className="fa-solid fa-envelope absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 dark:text-dark-muted text-xs"></i>
                  <input
                    type="email"
                    required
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
                    placeholder="Kamida 6 ta belgi"
                    className="w-full pl-11 pr-11 py-3 bg-slate-50/80 dark:bg-dark-secondary border border-slate-200 dark:border-dark-border text-slate-900 dark:text-dark-text rounded-2xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 dark:focus:border-brand-400 font-medium transition-all placeholder:text-slate-400 dark:placeholder:text-dark-muted"
                  />
                  {/* Vertically Centered Eye Icon Toggle */}
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1.5 text-sm transition-colors flex items-center justify-center"
                  >
                    <i className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-dark-text">
                  Parolni tasdiqlang:
                </label>
                <div className="relative">
                  <i className="fa-solid fa-shield-halved absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 dark:text-dark-muted text-xs"></i>
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Parolni qayta kiriting"
                    className="w-full pl-11 pr-11 py-3 bg-slate-50/80 dark:bg-dark-secondary border border-slate-200 dark:border-dark-border text-slate-900 dark:text-dark-text rounded-2xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 dark:focus:border-brand-400 font-medium transition-all placeholder:text-slate-400 dark:placeholder:text-dark-muted"
                  />
                  {/* Vertically Centered Eye Icon Toggle */}
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1.5 text-sm transition-colors flex items-center justify-center"
                  >
                    <i className={`fa-solid ${showConfirmPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 bg-gradient-to-r from-brand-600 via-indigo-600 to-violet-600 hover:from-brand-700 hover:to-violet-700 text-white font-bold rounded-2xl text-xs sm:text-sm shadow-soft-md hover:shadow-glow-brand transition-all active:scale-95 disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2 font-display"
              >
                {loading && <i className="fa-solid fa-circle-notch fa-spin"></i>}
                <span>{loading ? 'Yaratilmoqda...' : "Ro'yxatdan o'tish"}</span>
                {!loading && <i className="fa-solid fa-sparkles text-xs text-amber-300"></i>}
              </button>

              {/* Secondary Divider: Yoki shu bilan davom eting */}
              <div className="relative flex items-center gap-3 py-1">
                <div className="flex-1 h-px bg-slate-200 dark:bg-dark-border"></div>
                <span className="text-xs font-medium text-slate-400 dark:text-dark-muted whitespace-nowrap">
                  Yoki shu bilan davom eting
                </span>
                <div className="flex-1 h-px bg-slate-200 dark:bg-dark-border"></div>
              </div>

              {/* Authentication Mode Toggle Button (Sits between Divider and Google button) */}
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setSignupMode('phone');
                }}
                className="w-full py-3 px-4 bg-[#2AABEE]/10 hover:bg-[#2AABEE]/20 text-[#2AABEE] dark:text-sky-400 border border-[#2AABEE]/30 font-bold rounded-2xl text-xs sm:text-sm transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2"
              >
                <i className="fa-brands fa-telegram text-base"></i>
                <span>Telegram orqali ro'yxatdan o'tish</span>
              </button>

              {/* Google Signup Button */}
              <button
                type="button"
                onClick={handleGoogleSignup}
                className="w-full py-3.5 bg-slate-50 dark:bg-dark-secondary hover:bg-slate-100 dark:hover:bg-dark-border/60 text-slate-700 dark:text-dark-text border border-slate-200 dark:border-dark-border font-bold rounded-2xl text-xs sm:text-sm shadow-soft-sm transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2.5"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24">
                  <path
                    fill="#EA4335"
                    d="M12 5c1.6 0 3 .6 4.1 1.7l3.1-3.1C17.3 1.8 14.8 1 12 1 7.5 1 3.7 3.6 1.9 7.3l3.7 2.9C6.5 7.4 9 5 12 5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M23.5 12.3c0-.8-.1-1.7-.2-2.3H12v4.6h6.5c-.3 1.5-1.1 2.8-2.4 3.7l3.7 2.9c2.2-2 3.7-5 3.7-8.9z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.6 14.8c-.2-.7-.4-1.5-.4-2.3s.2-1.6.4-2.3L1.9 7.3C.7 9.7 0 12.3 0 15.1s.7 5.4 1.9 7.8l3.7-2.9z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23.5c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3 0-5.5-2.4-6.4-5.2L1.9 16.5C3.7 20.2 7.5 23.5 12 23.5z"
                  />
                </svg>
                <span>Google orqali ro'yxatdan o'tish</span>
              </button>
            </form>
          )}

          <div className="text-center text-xs text-slate-500 dark:text-dark-muted pt-3 border-t border-slate-100 dark:border-dark-border">
            Allaqachon hisobingiz bormi?{' '}
            <Link href="/login" className="text-brand-600 dark:text-brand-400 font-bold hover:underline">
              Kirish
            </Link>
          </div>
        </div>
      </div>

      {/* Footer */}
      <Footer compact className="max-w-6xl mx-auto" />
    </div>
  );
}
