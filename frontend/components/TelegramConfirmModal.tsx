'use client';

import React, { useEffect } from 'react';

export type TelegramAccountDisplayType = 'phone' | 'google' | 'email';

export interface TelegramDetectedAccount {
  id: string;
  name?: string | null;
  avatar?: string | null;
  displayType: TelegramAccountDisplayType;
  displayValue: string;
}

interface TelegramConfirmModalProps {
  isOpen: boolean;
  account: TelegramDetectedAccount | null;
  isConfirming: boolean;
  error?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

const METHOD_META: Record<
  TelegramAccountDisplayType,
  { label: string; icon: string; badgeClass: string }
> = {
  phone: {
    label: 'Telefon',
    icon: 'fa-solid fa-phone',
    badgeClass:
      'bg-[#2AABEE]/10 text-[#229ED9] dark:text-sky-400 border-[#2AABEE]/25',
  },
  google: {
    label: 'Google',
    icon: 'fa-brands fa-google',
    badgeClass:
      'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
  },
  email: {
    label: 'Email',
    icon: 'fa-solid fa-envelope',
    badgeClass:
      'bg-brand-500/10 text-brand-600 dark:text-brand-400 border-brand-500/20',
  },
};

export default function TelegramConfirmModal({
  isOpen,
  account,
  isConfirming,
  error,
  onConfirm,
  onCancel,
}: TelegramConfirmModalProps) {
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isConfirming) {
        onCancel();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isConfirming, onCancel]);

  if (!isOpen || !account) return null;

  const meta = METHOD_META[account.displayType] || METHOD_META.email;
  const initial = (account.name?.trim() || account.displayValue || 'U').charAt(0).toUpperCase();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="telegram-confirm-title"
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
        onClick={() => {
          if (!isConfirming) onCancel();
        }}
      />

      {/* Modal Card */}
      <div className="relative w-full max-w-sm bg-white dark:bg-dark-surface rounded-3xl shadow-2xl border border-slate-200/80 dark:border-dark-border p-6 sm:p-7 space-y-5 animate-in zoom-in-95 duration-200">
        {/* Avatar / Icon */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="relative">
            {account.avatar ? (
              <img
                src={account.avatar}
                alt={account.name || 'Akkaunt'}
                className="w-16 h-16 rounded-2xl object-cover border-2 border-[#2AABEE]/40 shadow-soft-md"
              />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-[#2AABEE] to-indigo-600 text-white flex items-center justify-center text-2xl font-black font-display shadow-soft-md">
                {initial}
              </div>
            )}
            <span className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-xl bg-white dark:bg-dark-surface border border-slate-200 dark:border-dark-border shadow-sm flex items-center justify-center text-[#2AABEE]">
              <i className="fa-brands fa-telegram text-sm"></i>
            </span>
          </div>

          <div className="space-y-1">
            <h2
              id="telegram-confirm-title"
              className="text-xl font-black font-display text-slate-900 dark:text-white tracking-tight"
            >
              Akkaunt topildi
            </h2>
            {account.name && (
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                {account.name}
              </p>
            )}
          </div>

          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-bold ${meta.badgeClass}`}
          >
            <i className={`${meta.icon} text-[11px]`}></i>
            <span>{meta.label}</span>
          </span>
        </div>

        {/* Exact Uzbek confirmation question */}
        <p className="text-sm sm:text-[15px] text-center text-slate-600 dark:text-slate-300 leading-relaxed font-medium">
          {account.displayType === 'phone' ? (
            <>
              «<span className="font-bold text-slate-900 dark:text-white whitespace-nowrap">{account.displayValue}</span>{' '}
              raqamiga bog‘langan akkaunt bilan davom etishni xohlaysizmi?
            </>
          ) : (
            <>
              <span className="font-bold text-slate-900 dark:text-white break-all">{account.displayValue}</span>{' '}
              akkaunt bilan davom etishni xohlaysizmi?
            </>
          )}
        </p>

        {error && (
          <div className="bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-semibold p-3 rounded-2xl text-center border border-rose-200/70 dark:border-rose-900/60 flex items-center justify-center gap-2">
            <i className="fa-solid fa-circle-exclamation text-rose-500"></i>
            <span>{error}</span>
          </div>
        )}

        {/* Action Buttons */}
        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={onConfirm}
            disabled={isConfirming}
            className="w-full py-3.5 bg-[#2AABEE] hover:bg-[#229ED9] text-white font-bold rounded-2xl text-sm sm:text-base shadow-soft-md hover:shadow-glow-brand transition-all active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2 font-display"
          >
            {isConfirming ? (
              <i className="fa-solid fa-circle-notch fa-spin text-base"></i>
            ) : (
              <i className="fa-solid fa-check text-sm"></i>
            )}
            <span>{isConfirming ? 'Kirilmoqda...' : 'Ha, davom etish'}</span>
          </button>

          <button
            type="button"
            onClick={onCancel}
            disabled={isConfirming}
            className="w-full py-3 bg-slate-100 dark:bg-dark-secondary hover:bg-slate-200 dark:hover:bg-dark-border text-slate-700 dark:text-slate-300 font-bold rounded-2xl text-sm transition-all active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            Bekor qilish
          </button>
        </div>
      </div>
    </div>
  );
}
