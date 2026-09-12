'use client';

import React from 'react';

interface PhoneInputProps {
  value: string; // Clean local 9-digit string or formatted string
  onChange: (rawDigits: string) => void;
  onEnter?: () => void;
  disabled?: boolean;
  autoFocus?: boolean;
  className?: string;
}

// Formats raw digits e.g. "901234567" -> "90 123 45 67" (Pattern: XX XXX XX XX)
export function formatPhoneDigits(digits: string): string {
  const cleaned = digits.replace(/\D/g, '').slice(0, 9);
  let formatted = '';
  if (cleaned.length > 0) {
    formatted += cleaned.slice(0, 2);
  }
  if (cleaned.length > 2) {
    formatted += ' ' + cleaned.slice(2, 5);
  }
  if (cleaned.length > 5) {
    formatted += ' ' + cleaned.slice(5, 7);
  }
  if (cleaned.length > 7) {
    formatted += ' ' + cleaned.slice(7, 9);
  }
  return formatted;
}

export function extractRawDigits(formatted: string): string {
  return formatted.replace(/\D/g, '').slice(0, 9);
}

export default function PhoneInput({
  value,
  onChange,
  onEnter,
  disabled = false,
  autoFocus = false,
  className = '',
}: PhoneInputProps) {
  const rawDigits = extractRawDigits(value);
  const formattedValue = formatPhoneDigits(rawDigits);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, '').slice(0, 9);
    onChange(raw);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && onEnter && rawDigits.length === 9) {
      e.preventDefault();
      onEnter();
    }
  };

  return (
    <div
      className={`h-12 sm:h-14 flex items-center bg-slate-50 dark:bg-dark-secondary border border-slate-200 dark:border-dark-border rounded-2xl px-4 transition-all focus-within:ring-2 focus-within:ring-[#2AABEE]/25 focus-within:border-[#2AABEE] focus-within:bg-white dark:focus-within:bg-dark-surface shadow-soft-sm min-w-0 ${className}`}
    >
      {/* Prefix Badge */}
      <span className="text-slate-500 dark:text-slate-400 font-semibold text-base sm:text-lg select-none pr-2.5 flex-shrink-0 font-mono">
        +998
      </span>

      {/* Input Field */}
      <input
        type="tel"
        inputMode="numeric"
        autoFocus={autoFocus}
        disabled={disabled}
        value={formattedValue}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder="90 123 45 67"
        maxLength={12} // 9 digits + 3 spaces
        className="w-full bg-transparent text-slate-900 dark:text-white font-mono text-base sm:text-lg tracking-normal focus:outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500"
      />
    </div>
  );
}
