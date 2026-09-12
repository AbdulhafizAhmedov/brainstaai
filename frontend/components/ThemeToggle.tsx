'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useTheme, Theme } from './ThemeProvider';

export function ThemeToggle() {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent | TouchEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('touchstart', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isOpen]);

  const options: { id: Theme; label: string; icon: string; desc: string }[] = [
    { id: 'light', label: 'Yorug\u2018 (Light)', icon: 'fa-sun text-amber-500', desc: "Ko'zga qulay yumshoq rang" },
    { id: 'dark', label: 'Tungi (Dark)', icon: 'fa-moon text-indigo-400', desc: "Tungi vaqt uchun qorong'u" },
    { id: 'system', label: 'Tizim (Auto)', icon: 'fa-desktop text-slate-400 dark:text-dark-muted', desc: "Qurilma sozlamasiga mos" },
  ];

  return (
    <div ref={dropdownRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen(prev => !prev)}
        title={`Mavzu: ${theme === 'system' ? 'Tizim' : theme === 'dark' ? 'Tungi' : 'Yorug'}`}
        aria-label="Mavzuni o'zgartirish"
        className="w-10 h-10 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-slate-600 dark:text-dark-muted hover:bg-slate-100 dark:hover:bg-dark-secondary hover:text-slate-900 dark:hover:text-dark-text transition-all border border-slate-200/90 dark:border-dark-border cursor-pointer shadow-soft-sm active:scale-95 bg-white/80 dark:bg-dark-surface/80 backdrop-blur-xs"
      >
        {resolvedTheme === 'dark' ? (
          <i className="fa-solid fa-moon text-indigo-400 text-sm sm:text-base transition-transform duration-200"></i>
        ) : (
          <i className="fa-solid fa-sun text-amber-500 text-sm sm:text-base transition-transform duration-200"></i>
        )}
      </button>

      {isOpen && (
        <div
          className="fixed sm:absolute inset-x-3 sm:inset-auto sm:right-0 sm:mt-2.5 top-14 sm:top-auto w-[calc(100vw-24px)] sm:w-52 max-w-sm bg-white dark:bg-dark-surface border border-slate-200/80 dark:border-dark-border rounded-2xl shadow-soft-xl p-1.5 z-[60] sm:z-50 animate-in fade-in zoom-in-95 duration-150 backdrop-blur-md"
        >
          <div className="px-3 py-1.5 text-[10px] font-extrabold text-slate-400 dark:text-dark-muted uppercase tracking-wider border-b border-slate-100 dark:border-dark-border/60 mb-1 flex items-center justify-between">
            <span>Mavzu ko&apos;rinishi</span>
            <i className="fa-solid fa-palette text-slate-400"></i>
          </div>
          {options.map(opt => {
            const isSelected = theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setTheme(opt.id);
                  setIsOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer text-left ${
                  isSelected
                    ? 'bg-brand-50/80 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 font-bold shadow-xs'
                    : 'text-slate-700 dark:text-dark-muted hover:bg-slate-50 dark:hover:bg-dark-secondary hover:text-slate-900 dark:hover:text-dark-text'
                }`}
              >
                <div className="flex items-center space-x-2.5 min-w-0">
                  <div className="w-6 h-6 rounded-lg bg-slate-100 dark:bg-dark-secondary flex items-center justify-center flex-shrink-0">
                    <i className={`fa-solid ${opt.icon} text-xs`}></i>
                  </div>
                  <div className="truncate">
                    <p className="truncate leading-tight font-medium">{opt.label}</p>
                    <p className="text-[10px] text-slate-400 dark:text-dark-subtle font-normal truncate">{opt.desc}</p>
                  </div>
                </div>
                {isSelected && (
                  <i className="fa-solid fa-check text-xs text-brand-600 dark:text-brand-400 flex-shrink-0 ml-1.5"></i>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
