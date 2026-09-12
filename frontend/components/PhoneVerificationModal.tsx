'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../context/AuthProvider';
import PhoneInput, { formatPhoneDigits } from './PhoneInput';
import { getApiUrl, safeJson } from '../lib/apiClient';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  initialPhone?: string;
  isSignupFlow?: boolean;
  onSuccess?: (phone: string, sessionId?: string) => void;
}

type Step = 'phone' | 'telegram' | 'otp' | 'name_prompt';

const SESSION_TTL_SECONDS = 5 * 60;
const RESEND_COOLDOWN_SECONDS = 60;

export default function PhoneVerificationModal({
  isOpen,
  onClose,
  initialPhone = '',
  isSignupFlow = false,
  onSuccess,
}: Props) {
  const { login } = useAuth();

  const [step, setStep] = useState<Step>('phone');
  const [phoneDigits, setPhoneDigits] = useState(initialPhone.replace(/[^0-9]/g, '').slice(-9));
  const [telegramLink, setTelegramLink] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [userName, setUserName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Temporary auth token storage when waiting for name input on new signup
  const [pendingAuthData, setPendingAuthData] = useState<{ accessToken: string; user: any } | null>(null);

  const [ttlSeconds, setTtlSeconds] = useState(SESSION_TTL_SECONDS);
  const [resendCooldown, setResendCooldown] = useState(0);

  const otpRefs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (isOpen) {
      if (initialPhone) {
        setPhoneDigits(initialPhone.replace(/[^0-9]/g, '').slice(-9));
      }
    } else {
      setStep('phone');
      setPhoneDigits('');
      setTelegramLink('');
      setSessionId('');
      setOtpDigits(['', '', '', '', '', '']);
      setUserName('');
      setError('');
      setLoading(false);
      setPendingAuthData(null);
      setTtlSeconds(SESSION_TTL_SECONDS);
      setResendCooldown(0);
    }
  }, [isOpen, initialPhone]);

  useEffect(() => {
    if (step !== 'telegram' && step !== 'otp') return;
    if (ttlSeconds <= 0) {
      setError("Seans muddati tugadi. Qaytadan urinib ko'ring.");
      return;
    }
    const timer = setInterval(() => {
      setTtlSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setError("Seans muddati tugadi. Qaytadan urinib ko'ring.");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [step, ttlSeconds]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const getFullPhoneNumber = () => `+998${phoneDigits}`;

  const initiatePhoneAuth = useCallback(async () => {
    if (phoneDigits.length < 9) {
      setError("To'liq telefon raqamini kiriting (9 ta raqam).");
      return;
    }

      const fullNumber = getFullPhoneNumber();
    setError('');
    setLoading(true);

    try {
      const res = await fetch(getApiUrl('/api/auth/initiate-phone-auth'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ phoneNumber: fullNumber }),
      });

      const data = await safeJson(res);
      if (!res.ok) throw new Error(data?.error || 'Xatolik yuz berdi.');

      setTelegramLink(data.telegramLink);
      setSessionId(data.sessionId);
      setTtlSeconds(SESSION_TTL_SECONDS);
      setResendCooldown(RESEND_COOLDOWN_SECONDS);

      // Direct Telegram Bot Redirect (Skip intermediate screen)
      if (data.telegramLink) {
        window.open(data.telegramLink, '_blank');
      }
      setStep('otp');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [phoneDigits]);

  const handleResend = useCallback(async () => {
    if (resendCooldown > 0 || ttlSeconds <= 0) return;
    setError('');
    setLoading(true);

    try {
      const res = await fetch(getApiUrl('/api/auth/initiate-phone-auth'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ phoneNumber: getFullPhoneNumber() }),
      });

      const data = await safeJson(res);
      if (!res.ok) throw new Error(data?.error || 'Xatolik yuz berdi.');

      setTelegramLink(data.telegramLink);
      setSessionId(data.sessionId);
      setResendCooldown(RESEND_COOLDOWN_SECONDS);

      // Direct Telegram Bot Redirect
      if (data.telegramLink) {
        window.open(data.telegramLink, '_blank');
      }
      setStep('otp');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [phoneDigits, resendCooldown, ttlSeconds]);

  const distributeCode = useCallback((raw: string) => {
    const digitsOnly = raw.replace(/[^0-9]/g, '').slice(0, 6);
    if (!digitsOnly) return;

    const newSlots = ['', '', '', '', '', ''];
    for (let i = 0; i < 6; i++) {
      newSlots[i] = digitsOnly[i] || '';
    }
    setOtpDigits(newSlots);

    const targetFocusIndex = Math.min(digitsOnly.length, 5);
    setTimeout(() => {
      otpRefs.current[targetFocusIndex]?.focus();
    }, 20);
  }, []);

  const handleOtpChange = (index: number, value: string) => {
    const cleaned = value.replace(/[^0-9]/g, '');

    if (cleaned.length > 1) {
      distributeCode(cleaned);
      return;
    }

    const singleDigit = cleaned.slice(-1);
    const newDigits = [...otpDigits];
    newDigits[index] = singleDigit;
    setOtpDigits(newDigits);

    if (singleDigit && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  // Robust paste handler for all input fields: distributes all 6 digits and focuses the last input
  const handleOtpPaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const rawData = e.clipboardData.getData('text');
    distributeCode(rawData);
  };

  const verifyOtp = useCallback(async () => {
    const code = otpDigits.join('');
    if (code.length !== 6) {
      setError("6 xonali kodni to'liq kiriting.");
      return;
    }

    setError('');
    setLoading(true);

    try {
      const res = await fetch(getApiUrl('/api/auth/verify-phone-otp'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          sessionId: sessionId || undefined,
          phoneNumber: getFullPhoneNumber(),
          code,
        }),
      });

      const data = await safeJson(res);
      if (!res.ok) {
        if (res.status === 409) {
          setError("Ushbu telefon raqami allaqachon boshqa hisobga biriktirilgan.");
        } else if (res.status === 410 || res.status === 403) {
          setError(data?.error || "Seans muddati tugadi. Qaytadan urinib ko'ring.");
        } else {
          throw new Error(data?.error || 'Tasdiqlashda xatolik.');
        }
        return;
      }

      // If called from Profile phone binding modal
      if (onSuccess) {
        onSuccess(getFullPhoneNumber(), data.sessionId || sessionId);
        onClose();
        return;
      }

      // If NEW user: prompt for Name to complete registration
      // If user ALREADY exists: log in directly and issue session tokens (DO NOT ask for name)
      if (data.isNewUser) {
        setPendingAuthData({
          accessToken: data.accessToken,
          user: data.user,
        });
        setStep('name_prompt');
        return;
      }

      // Existing user: direct login
      login(data.accessToken, data.user);
      window.location.href = '/';
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [otpDigits, phoneDigits, isSignupFlow, onSuccess, onClose, login]);

  const handleCompleteNameRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingAuthData) return;

    setLoading(true);
    setError('');

    try {
      if (userName.trim()) {
        await fetch(getApiUrl('/api/user/profile'), {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${pendingAuthData.accessToken}`,
          },
          credentials: 'include',
          body: JSON.stringify({ name: userName.trim() }),
        });
      }

      const finalUser = {
        ...pendingAuthData.user,
        name: userName.trim() || pendingAuthData.user.name,
      };

      login(pendingAuthData.accessToken, finalUser);
      window.location.href = '/';
    } catch (err: any) {
      setError(err.message || 'Xatolik yuz berdi.');
    } finally {
      setLoading(false);
    }
  };

  const formatTTL = (seconds: number): string => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const stepIndex = step === 'phone' ? 0 : step === 'telegram' ? 1 : step === 'otp' ? 2 : 3;

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div
        className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
        onClick={onClose}
      />

      <div className="relative bg-white dark:bg-dark-surface rounded-3xl shadow-2xl border border-slate-200/80 dark:border-dark-border w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
        {/* Progress Bar */}
        <div className="flex items-center gap-1 px-5 sm:px-7 pt-5 pb-2">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className={`h-1.5 flex-1 rounded-full transition-all duration-500 ${
                i <= stepIndex
                  ? 'bg-gradient-to-r from-[#2AABEE] to-[#229ED9]'
                  : 'bg-slate-200 dark:bg-dark-border'
              }`}
            />
          ))}
        </div>

        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 w-9 h-9 sm:w-8 sm:h-8 rounded-xl bg-slate-100 dark:bg-dark-secondary text-slate-500 dark:text-dark-muted hover:text-slate-700 dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <i className="fa-solid fa-xmark text-sm"></i>
        </button>

        <div className="p-5 sm:p-8 space-y-5">
          {error && (
            <div className="bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs sm:text-sm font-semibold p-3.5 rounded-2xl text-center border border-rose-200/70 dark:border-rose-900/60 flex items-center justify-center gap-2 animate-shake">
              <i className="fa-solid fa-circle-exclamation text-rose-500"></i>
              <span>{error}</span>
            </div>
          )}

          {/* Step 1: Phone Input */}
          {step === 'phone' && (
            <>
              <div className="text-center space-y-2">
                <div className="w-14 h-14 mx-auto bg-gradient-to-tr from-[#2AABEE] to-[#229ED9] rounded-2xl flex items-center justify-center shadow-soft-md">
                  <i className="fa-brands fa-telegram text-white text-2xl"></i>
                </div>
                <h3 className="text-xl sm:text-2xl font-black font-display text-slate-900 dark:text-white">
                  Telefon raqami
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-dark-muted font-medium">
                  Telegram orqali xavfsiz tasdiqlash kodini olasiz
                </p>
              </div>

              <div className="space-y-2">
                <label className="block text-xs sm:text-sm font-bold text-slate-700 dark:text-dark-text">
                  Telefon raqamingiz:
                </label>
                <PhoneInput
                  value={phoneDigits}
                  onChange={setPhoneDigits}
                  onEnter={initiatePhoneAuth}
                  autoFocus
                />
              </div>

              <button
                onClick={initiatePhoneAuth}
                disabled={loading || phoneDigits.length < 9}
                className="w-full py-4 bg-[#2AABEE] hover:bg-[#229ED9] text-white font-bold rounded-2xl text-sm sm:text-base shadow-soft-md hover:shadow-glow-brand transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2 font-display tracking-wide"
              >
                {loading ? (
                  <i className="fa-solid fa-circle-notch fa-spin text-base"></i>
                ) : (
                  <i className="fa-brands fa-telegram text-lg"></i>
                )}
                <span>{loading ? 'Yuborilmoqda...' : 'Telegram orqali kod olish'}</span>
              </button>
            </>
          )}

          {/* Step 2: Telegram Link */}
          {step === 'telegram' && (
            <>
              <div className="text-center space-y-1.5">
                <div className="w-14 h-14 mx-auto bg-gradient-to-tr from-[#2AABEE] to-[#229ED9] rounded-2xl flex items-center justify-center shadow-soft-md animate-bounce-slow">
                  <i className="fa-brands fa-telegram text-white text-2xl"></i>
                </div>
                <h3 className="text-xl font-black font-display text-slate-900 dark:text-white">
                  Telegram Botga o'ting
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-dark-muted font-medium">
                  +998 {formatPhoneDigits(phoneDigits)}
                </p>
              </div>

              <div className="bg-sky-50 dark:bg-sky-950/30 rounded-2xl p-4 sm:p-5 border border-sky-200/70 dark:border-sky-900/40 space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-6 h-6 rounded-lg bg-sky-100 dark:bg-sky-900/50 flex items-center justify-center flex-shrink-0 mt-0.5 text-xs font-black text-sky-700 dark:text-sky-300">
                    1
                  </div>
                  <p className="text-xs sm:text-sm text-sky-900 dark:text-sky-100 font-medium leading-relaxed">
                    Quyidagi tugmani bosib botga o'ting va <strong>Start</strong> bosing.
                  </p>
                </div>
                <div className="flex items-start gap-3">
                  <div className="w-6 h-6 rounded-lg bg-sky-100 dark:bg-sky-900/50 flex items-center justify-center flex-shrink-0 mt-0.5 text-xs font-black text-sky-700 dark:text-sky-300">
                    2
                  </div>
                  <p className="text-xs sm:text-sm text-sky-900 dark:text-sky-100 font-medium leading-relaxed">
                    <strong>"📱 Telefon raqamni ulashish"</strong> tugmasini bosing.
                  </p>
                </div>
                <div className="flex items-start gap-3">
                  <div className="w-6 h-6 rounded-lg bg-sky-100 dark:bg-sky-900/50 flex items-center justify-center flex-shrink-0 mt-0.5 text-xs font-black text-sky-700 dark:text-sky-300">
                    3
                  </div>
                  <p className="text-xs sm:text-sm text-sky-900 dark:text-sky-100 font-medium leading-relaxed">
                    Bot yuborgan 6 xonali kodni keyingi sahifada kiriting.
                  </p>
                </div>
              </div>

              <a
                href={telegramLink}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setStep('otp')}
                className="w-full py-4 bg-[#2AABEE] hover:bg-[#229ED9] text-white font-bold rounded-2xl text-sm sm:text-base shadow-soft-md hover:shadow-glow-brand transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2 font-display"
              >
                <i className="fa-brands fa-telegram text-lg"></i>
                <span>Telegram Botga o'tish</span>
              </a>

              <div className="flex items-center justify-between text-xs sm:text-sm pt-1">
                <div
                  className={`flex items-center gap-1.5 font-bold ${
                    ttlSeconds <= 60
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-500 dark:text-dark-muted'
                  }`}
                >
                  <i className="fa-solid fa-clock"></i>
                  <span>{formatTTL(ttlSeconds)}</span>
                </div>
                <button
                  onClick={handleResend}
                  disabled={resendCooldown > 0}
                  className="text-[#2AABEE] font-bold hover:underline disabled:text-slate-400 dark:disabled:text-dark-muted disabled:no-underline cursor-pointer disabled:cursor-not-allowed text-xs sm:text-sm"
                >
                  {resendCooldown > 0 ? `Qayta yuborish (${resendCooldown}s)` : 'Kodni qayta yuborish'}
                </button>
              </div>
            </>
          )}

          {/* Step 3: OTP Verification - Modern Subtle Telegram Badge & Paste Support */}
          {step === 'otp' && (
            <>
              <div className="text-center space-y-2">
                {/* Modern subtle Telegram SVG badge */}
                <div className="w-16 h-16 mx-auto bg-gradient-to-tr from-[#2AABEE]/15 to-[#229ED9]/25 dark:from-[#2AABEE]/20 dark:to-[#229ED9]/30 border-2 border-[#2AABEE]/40 dark:border-[#2AABEE]/50 rounded-3xl flex items-center justify-center shadow-lg shadow-[#2AABEE]/15 text-[#2AABEE]">
                  <svg className="w-9 h-9" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.562 8.161c-.18.735-1.077 4.97-1.543 7.078-.198.892-.527 1.19-.844 1.22-.689.063-1.212-.455-1.879-.892-1.044-.685-1.634-1.111-2.648-1.779-1.172-.773-.412-1.198.256-1.892.175-.181 3.208-2.94 3.267-3.19.007-.032.014-.15-.056-.213-.071-.063-.175-.041-.251-.024-.107.024-1.815 1.154-5.122 3.388-.485.333-.924.496-1.317.487-.434-.009-1.269-.246-1.89-.448-.762-.248-1.368-.379-1.315-.801.028-.22.33-.445.908-.677 3.56-1.55 5.936-2.573 7.127-3.068 3.398-1.413 4.104-1.659 4.565-1.666.102-.002.328.024.475.144.123.1.157.235.174.33.016.096.037.313.021.483z" />
                  </svg>
                </div>
                <h3 className="text-xl sm:text-2xl font-black font-display text-slate-900 dark:text-white">
                  Kodni kiriting
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-dark-muted font-medium">
                  Telegram bot yuborgan 6 xonali tasdiqlash kodini kiriting
                </p>
              </div>

              {/* Large, touch-friendly 6-digit OTP Inputs with comprehensive onPaste handler */}
              <div className="flex justify-center gap-2 sm:gap-3 my-3">
                {otpDigits.map((digit, index) => (
                  <input
                    key={index}
                    ref={(el) => {
                      otpRefs.current[index] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={digit}
                    onPaste={handleOtpPaste}
                    onChange={(e) => handleOtpChange(index, e.target.value)}
                    onInput={(e: any) => {
                      if (e.target.value && e.target.value.length > 1) {
                        handleOtpChange(index, e.target.value);
                      }
                    }}
                    onKeyDown={(e) => handleOtpKeyDown(index, e)}
                    className={`w-12 h-14 sm:w-14 sm:h-16 text-center text-2xl sm:text-3xl font-black bg-slate-50 dark:bg-dark-secondary border-2 rounded-2xl focus:outline-none transition-all shadow-soft-sm ${
                      digit
                        ? 'border-[#2AABEE] dark:border-[#2AABEE] text-[#2AABEE] bg-[#2AABEE]/10 dark:bg-[#2AABEE]/15 shadow-glow-brand'
                        : 'border-slate-200 dark:border-dark-border text-slate-900 dark:text-white'
                    } focus:ring-2 focus:ring-[#2AABEE]/25 focus:border-[#2AABEE]`}
                    disabled={loading || ttlSeconds <= 0}
                  />
                ))}
              </div>

              <div className="flex items-center justify-between text-xs sm:text-sm">
                <div
                  className={`flex items-center gap-1.5 font-bold ${
                    ttlSeconds <= 60
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-500 dark:text-dark-muted'
                  }`}
                >
                  <i className="fa-solid fa-clock"></i>
                  <span>{formatTTL(ttlSeconds)}</span>
                </div>
                <button
                  onClick={handleResend}
                  disabled={resendCooldown > 0}
                  className="text-brand-600 dark:text-brand-400 font-bold hover:underline disabled:text-slate-400 dark:disabled:text-dark-muted disabled:no-underline cursor-pointer disabled:cursor-not-allowed"
                >
                  {resendCooldown > 0 ? `Qayta yuborish (${resendCooldown}s)` : 'Kodni qayta yuborish'}
                </button>
              </div>

              <button
                onClick={verifyOtp}
                disabled={loading || otpDigits.join('').length !== 6 || ttlSeconds <= 0}
                className="w-full py-4 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white font-bold rounded-2xl text-sm sm:text-base shadow-soft-md hover:shadow-glow-emerald transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2 font-display"
              >
                {loading ? (
                  <i className="fa-solid fa-circle-notch fa-spin text-base"></i>
                ) : (
                  <i className="fa-solid fa-check text-base"></i>
                )}
                <span>{loading ? 'Tasdiqlanmoqda...' : 'Tasdiqlash'}</span>
              </button>
            </>
          )}

          {/* Step 4: Name prompt for new users */}
          {step === 'name_prompt' && (
            <form onSubmit={handleCompleteNameRegistration} className="space-y-4">
              <div className="text-center space-y-1.5">
                <div className="w-14 h-14 mx-auto bg-gradient-to-tr from-brand-600 to-violet-600 rounded-2xl flex items-center justify-center shadow-soft-md text-white text-2xl">
                  <i className="fa-solid fa-user-check"></i>
                </div>
                <h3 className="text-xl sm:text-2xl font-black font-display text-slate-900 dark:text-white">
                  Xush kelibsiz!
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-dark-muted font-medium">
                  Profilingiz uchun ismingizni kiriting
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs sm:text-sm font-bold text-slate-700 dark:text-dark-text">
                  Ismingiz:
                </label>
                <div className="relative">
                  <i className="fa-solid fa-user absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 dark:text-dark-muted text-xs"></i>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={userName}
                    onChange={(e) => setUserName(e.target.value)}
                    placeholder="Masalan: Sardor"
                    className="w-full pl-11 pr-4 py-3.5 bg-slate-50 dark:bg-dark-secondary border border-slate-200 dark:border-dark-border text-slate-900 dark:text-dark-text rounded-2xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 font-bold transition-all"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || !userName.trim()}
                className="w-full py-4 bg-gradient-to-r from-brand-600 via-indigo-600 to-violet-600 hover:from-brand-700 hover:to-violet-700 text-white font-bold rounded-2xl text-sm shadow-soft-md transition-all active:scale-95 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2 font-display"
              >
                {loading ? <i className="fa-solid fa-circle-notch fa-spin"></i> : <i className="fa-solid fa-arrow-right"></i>}
                <span>{loading ? 'Saqlanmoqda...' : 'Davom etish'}</span>
              </button>
            </form>
          )}

          {/* Back buttons */}
          {step === 'otp' && (
            <button
              onClick={() => {
                setStep('phone');
                setError('');
              }}
              className="w-full py-2.5 text-slate-500 dark:text-dark-muted hover:text-slate-700 dark:hover:text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <i className="fa-solid fa-arrow-left text-[11px]"></i>
              <span>Orqaga</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
