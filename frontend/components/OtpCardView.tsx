'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../context/AuthProvider';
import { formatPhoneDigits } from './PhoneInput';
import { getApiUrl, safeJson } from '../lib/apiClient';
import { openTelegramUrl } from '../lib/telegram';

interface OtpCardViewProps {
  phoneDigits: string;
  sessionId?: string;
  isSignupFlow?: boolean;
  onBack: () => void;
  onSuccess?: (phone: string) => void;
}

const SESSION_TTL_SECONDS = 5 * 60;
const RESEND_COOLDOWN_SECONDS = 60;

export default function OtpCardView({
  phoneDigits,
  sessionId,
  isSignupFlow = false,
  onBack,
  onSuccess,
}: OtpCardViewProps) {
  const { login } = useAuth();

  const [activeSessionId, setActiveSessionId] = useState(sessionId || '');
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const [ttlSeconds, setTtlSeconds] = useState(SESSION_TTL_SECONDS);
  const [resendCooldown, setResendCooldown] = useState(RESEND_COOLDOWN_SECONDS);

  const otpRefs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (sessionId) {
      setActiveSessionId(sessionId);
    }
  }, [sessionId]);

  const getFullPhoneNumber = () => `+998${phoneDigits}`;

  // Timer for session expiration
  useEffect(() => {
    if (ttlSeconds <= 0) {
      setError("Seans muddati tugadi. Qaytadan kod so'rang.");
      return;
    }
    const timer = setInterval(() => {
      setTtlSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setError("Seans muddati tugadi. Qaytadan kod so'rang.");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [ttlSeconds]);

  // Timer for resend cooldown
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

  // Autofocus first OTP input on mount
  useEffect(() => {
    const timer = setTimeout(() => {
      otpRefs.current[0]?.focus();
    }, 100);
    return () => clearTimeout(timer);
  }, []);

  // Distribute multi-digit string across all 6 slots (Fixes mobile autofill & desktop paste)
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

  // Handle single and multi-character changes (Mobile virtual keyboards & autofill)
  const handleInputChange = (index: number, val: string) => {
    const cleaned = val.replace(/[^0-9]/g, '');

    // Mobile Autofill or pasted multiple digits directly into one input
    if (cleaned.length > 1) {
      distributeCode(cleaned);
      return;
    }

    const singleDigit = cleaned.slice(-1);
    const newSlots = [...otpDigits];
    newSlots[index] = singleDigit;
    setOtpDigits(newSlots);

    if (singleDigit && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (!otpDigits[index] && index > 0) {
        otpRefs.current[index - 1]?.focus();
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const pastedText = e.clipboardData.getData('text');
    distributeCode(pastedText);
  };

  const handleResendCode = async () => {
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

      if (data.sessionId) {
        setActiveSessionId(data.sessionId);
      }
      setTtlSeconds(SESSION_TTL_SECONDS);
      setResendCooldown(RESEND_COOLDOWN_SECONDS);

      if (data.telegramLink) {
        openTelegramUrl(data.telegramLink);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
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
          sessionId: activeSessionId || undefined,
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

      if (onSuccess) {
        onSuccess(getFullPhoneNumber());
        return;
      }

      // If user is NEW: redirect to name entry page (/signup/name)
      if (data.isNewUser) {
        if (typeof window !== 'undefined') {
          sessionStorage.setItem('signupSessionId', data.sessionId || activeSessionId || '');
          sessionStorage.setItem('signupPhone', data.phoneNumber || getFullPhoneNumber());
        }
        window.location.href = '/signup/name';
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
  }, [otpDigits, phoneDigits, activeSessionId, onSuccess, login]);

  const formatTTL = (seconds: number): string => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="animate-slide-right space-y-4">
      {/* Header with Telegram Badge & Number */}
      <div className="text-center space-y-2">
        <div className="w-16 h-16 mx-auto bg-gradient-to-tr from-[#2AABEE]/15 to-[#229ED9]/25 dark:from-[#2AABEE]/20 dark:to-[#229ED9]/30 border-2 border-[#2AABEE]/40 dark:border-[#2AABEE]/50 rounded-3xl flex items-center justify-center shadow-lg shadow-[#2AABEE]/15 text-[#2AABEE] transition-transform hover:scale-105">
          <svg className="w-9 h-9" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.562 8.161c-.18.735-1.077 4.97-1.543 7.078-.198.892-.527 1.19-.844 1.22-.689.063-1.212-.455-1.879-.892-1.044-.685-1.634-1.111-2.648-1.779-1.172-.773-.412-1.198.256-1.892.175-.181 3.208-2.94 3.267-3.19.007-.032.014-.15-.056-.213-.071-.063-.175-.041-.251-.024-.107.024-1.815 1.154-5.122 3.388-.485.333-.924.496-1.317.487-.434-.009-1.269-.246-1.89-.448-.762-.248-1.368-.379-1.315-.801.028-.22.33-.445.908-.677 3.56-1.55 5.936-2.573 7.127-3.068 3.398-1.413 4.104-1.659 4.565-1.666.102-.002.328.024.475.144.123.1.157.235.174.33.016.096.037.313.021.483z" />
          </svg>
        </div>
        <h2 className="text-3xl sm:text-4xl font-black font-display text-slate-900 dark:text-white tracking-tight mt-3 mb-4">
          {isSignupFlow ? 'Yangi hisob yaratish' : 'Tasdiqlash'}
        </h2>
        <p className="text-sm sm:text-base text-slate-400 text-center mt-2 mb-6 leading-relaxed">
          Tasdiqlash kodi <span className="text-slate-900 dark:text-white font-semibold underline decoration-[#2AABEE]/50 decoration-2 underline-offset-4">+998 {formatPhoneDigits(phoneDigits)}</span> raqamiga yuborildi
        </p>
      </div>

      {error && (
        <div className="bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs sm:text-sm font-semibold p-3.5 rounded-2xl text-center border border-rose-200/70 dark:border-rose-900/60 animate-shake flex items-center justify-center gap-2">
          <i className="fa-solid fa-circle-exclamation text-rose-500"></i>
          <span>{error}</span>
        </div>
      )}

      {/* 6-Digit OTP Inputs with full mobile autofill attributes */}
      <div className="flex justify-center gap-2 sm:gap-3 my-4">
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
            onPaste={handlePaste}
            onChange={(e) => handleInputChange(index, e.target.value)}
            onInput={(e: any) => {
              if (e.target.value && e.target.value.length > 1) {
                handleInputChange(index, e.target.value);
              }
            }}
            onKeyDown={(e) => handleKeyDown(index, e)}
            className={`w-12 h-14 sm:w-14 sm:h-16 text-center text-2xl sm:text-3xl font-black bg-slate-50 dark:bg-dark-secondary border-2 rounded-2xl focus:outline-none transition-all shadow-soft-sm ${
              digit
                ? 'border-[#2AABEE] dark:border-[#2AABEE] text-[#2AABEE] bg-[#2AABEE]/10 dark:bg-[#2AABEE]/15 shadow-glow-brand'
                : 'border-slate-200 dark:border-dark-border text-slate-900 dark:text-white'
            } focus:ring-2 focus:ring-[#2AABEE]/25 focus:border-[#2AABEE]`}
            disabled={loading || ttlSeconds <= 0}
          />
        ))}
      </div>

      {/* Timer and Resend */}
      <div className="flex items-center justify-between text-xs sm:text-sm px-1">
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
          type="button"
          onClick={handleResendCode}
          disabled={resendCooldown > 0}
          className="text-[#2AABEE] font-bold hover:underline disabled:text-slate-400 dark:disabled:text-dark-muted disabled:no-underline cursor-pointer disabled:cursor-not-allowed text-xs"
        >
          {resendCooldown > 0 ? `Qayta yuborish (${resendCooldown}s)` : 'Kodni qayta yuborish'}
        </button>
      </div>

      {/* Verify Button */}
      <button
        type="button"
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

      {/* Back Button */}
      <button
        type="button"
        onClick={onBack}
        className="w-full py-2.5 text-slate-500 dark:text-dark-muted hover:text-slate-700 dark:hover:text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
      >
        <i className="fa-solid fa-arrow-left text-[11px]"></i>
        <span>Telefon raqamini o'zgartirish</span>
      </button>
    </div>
  );
}
