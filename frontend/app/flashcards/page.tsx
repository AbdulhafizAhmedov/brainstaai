'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ThemeToggle } from '../../components/ThemeToggle';
import { authClient, authFetch } from '../../lib/apiClient';

export default function FlashcardsPage() {
  const [words, setWords] = useState<any[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showMnemonic, setShowMnemonic] = useState(false);
  const [loading, setLoading] = useState(true);
  const [completed, setCompleted] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (!authClient.isLoggedIn()) {
      router.push('/login');
      return;
    }
    fetchDueWords();
  }, []);

  const fetchDueWords = async () => {
    try {
      const res = await authFetch('/api/words');
      if (res.ok) {
        const data = await res.json();
        setWords(data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const playPronunciation = (text: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'en-US';
      utterance.rate = 0.9;
      window.speechSynthesis.speak(utterance);
    }
  };

  const handleReview = async (remembered: boolean) => {
    if (words.length === 0) return;

    const currentWord = words[currentIndex];

    // UI reset for next card
    setIsFlipped(false);
    setShowMnemonic(false);

    try {
      await authFetch(`/api/words/${currentWord.id}/review`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ remembered })
      });

      if (currentIndex < words.length - 1) {
        setCurrentIndex(prev => prev + 1);
      } else {
        setCompleted(true);
      }
    } catch (err) {
      console.error(err);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F3F5F9] dark:bg-dark-bg text-slate-900 dark:text-dark-text flex items-center justify-center">
        <div className="text-center space-y-3">
          <i className="fa-solid fa-circle-notch fa-spin text-3xl text-brand-600 dark:text-brand-400"></i>
          <p className="text-sm font-semibold text-slate-500 dark:text-dark-muted">Kartochkalar tayyorlanmoqda...</p>
        </div>
      </div>
    );
  }

  const currentWord = words[currentIndex];

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#F3F5F9] via-[#EAF0F8] to-[#F1F5F9] dark:from-[#0A0E17] dark:via-[#101728] dark:to-[#0A0E17] text-slate-900 dark:text-dark-text flex flex-col items-center py-6 sm:py-10 px-4 transition-colors">
      <div className="max-w-xl w-full space-y-5 sm:space-y-6">
        {/* Header Bar */}
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="text-slate-600 dark:text-dark-muted hover:text-brand-600 dark:hover:text-brand-400 font-bold text-xs sm:text-sm flex items-center space-x-2 px-3 py-2 rounded-xl hover:bg-white/60 dark:hover:bg-dark-secondary/60 transition"
          >
            <i className="fa-solid fa-arrow-left"></i>
            <span>Asosiy panelga qaytish</span>
          </Link>
          <div className="flex items-center space-x-3">
            {words.length > 0 && !completed && (
              <span className="text-xs sm:text-sm font-extrabold px-3 py-1 bg-white dark:bg-dark-surface rounded-full border border-slate-200/80 dark:border-dark-border text-brand-600 dark:text-brand-400 shadow-soft-sm">
                {currentIndex + 1} / {words.length}
              </span>
            )}
            <ThemeToggle />
          </div>
        </div>

        {/* Empty or Completed State */}
        {words.length === 0 || completed ? (
          <div className="bg-white/90 dark:bg-dark-surface/90 backdrop-blur-md p-8 sm:p-12 rounded-3xl border border-slate-200/80 dark:border-dark-border text-center shadow-soft-xl space-y-4 transition-all">
            <div className="w-16 h-16 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 rounded-3xl flex items-center justify-center mx-auto text-3xl shadow-soft-md">
              <i className="fa-solid fa-trophy"></i>
            </div>
            <h2 className="text-2xl font-black font-display text-slate-900 dark:text-white">Ajoyib natija! 🎉</h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-dark-muted max-w-sm mx-auto">
              Barcha kartochkalarni ko'rib chiqdingiz. Spaced repetition jadvali bo'yicha keyingi muddat belgilandi.
            </p>
            <div className="pt-2 flex justify-center gap-3">
              <Link
                href="/"
                className="px-6 py-3 bg-gradient-to-r from-brand-600 to-violet-600 hover:from-brand-700 hover:to-violet-700 text-white rounded-2xl text-xs sm:text-sm font-bold shadow-soft-md transition cursor-pointer"
              >
                Bosh sahifaga qaytish
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-5 sm:space-y-6">
            {/* Progress Bar */}
            <div className="w-full bg-slate-200/80 dark:bg-dark-border rounded-full h-2 overflow-hidden">
              <div
                className="bg-gradient-to-r from-brand-600 to-violet-600 h-full rounded-full transition-all duration-300"
                style={{ width: `${((currentIndex + 1) / words.length) * 100}%` }}
              ></div>
            </div>

            {/* 3D Flashcard */}
            <div
              className="relative w-full aspect-[4/3] sm:aspect-[16/11] cursor-pointer card-flip select-none"
              onClick={() => setIsFlipped(!isFlipped)}
            >
              <div className={`absolute inset-0 w-full h-full card-inner shadow-soft-xl rounded-3xl ${isFlipped ? 'flipped' : ''}`}>
                {/* Front Side */}
                <div className="absolute inset-0 w-full h-full card-front bg-white/95 dark:bg-dark-surface/95 backdrop-blur-md rounded-3xl border-2 border-slate-200/90 dark:border-dark-border flex flex-col items-center justify-between p-6 sm:p-9 text-center transition-colors">
                  <div className="flex items-center justify-between w-full">
                    <span className="text-[10px] sm:text-xs font-black uppercase tracking-wider text-brand-700 dark:text-brand-300 bg-brand-50 dark:bg-brand-950/60 px-3 py-1 rounded-full border border-brand-200/70 dark:border-brand-900/60">
                      {currentWord.stage ? `${currentWord.stage}-bosqich` : '1-bosqich'}
                    </span>
                    {currentWord.cefr && (
                      <span className="text-[10px] sm:text-xs font-bold text-slate-500 dark:text-dark-muted bg-slate-100 dark:bg-dark-secondary px-2.5 py-0.5 rounded-lg border border-slate-200 dark:border-dark-border">
                        CEFR: {currentWord.cefr}
                      </span>
                    )}
                  </div>

                  <div className="w-full space-y-3">
                    <h2 className="flashcard-word font-black font-display text-slate-900 dark:text-white tracking-tight">
                      {currentWord.word}
                    </h2>
                    <button
                      onClick={(e) => playPronunciation(currentWord.word, e)}
                      title="Talaffuzni tinglash"
                      className="w-11 h-11 mx-auto rounded-2xl bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 hover:scale-110 active:scale-95 flex items-center justify-center text-lg transition shadow-soft-sm"
                    >
                      <i className="fa-solid fa-volume-high"></i>
                    </button>
                  </div>

                  <p className="text-[11px] sm:text-xs text-slate-400 dark:text-dark-muted flex items-center gap-1.5">
                    <i className="fa-solid fa-rotate text-[10px]"></i> Aylantirish uchun bosing
                  </p>
                </div>

                {/* Back Side */}
                <div className="absolute inset-0 w-full h-full card-back bg-gradient-to-tr from-[#0F172A] via-[#1E1B4B] to-[#1E293B] text-white rounded-3xl flex flex-col items-center justify-between p-6 sm:p-9 text-center border-2 border-indigo-950 shadow-2xl">
                  <span className="text-[10px] sm:text-xs font-bold text-amber-300 uppercase tracking-widest bg-white/10 px-3 py-1 rounded-full border border-white/10">
                    O'zbekcha Ma'nosi
                  </span>

                  <div className="space-y-3 max-w-md mx-auto">
                    <h2 className="text-2xl sm:text-4xl font-extrabold font-display text-amber-100">{currentWord.meaning}</h2>
                    {currentWord.example && (
                      <div className="p-3 bg-white/10 rounded-2xl backdrop-blur-md border border-white/10">
                        <p className="text-xs sm:text-sm italic text-slate-200 leading-relaxed">"{currentWord.example}"</p>
                      </div>
                    )}
                  </div>

                  <p className="text-[11px] text-white/60">Qanchalik eslab qoldingiz?</p>
                </div>
              </div>
            </div>

            {/* Mnemonic Hint */}
            {currentWord.mnemonic && (
              <div>
                <button
                  type="button"
                  onClick={() => setShowMnemonic(!showMnemonic)}
                  className="w-full py-2 px-3 bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 text-xs font-bold rounded-xl border border-purple-200/80 dark:border-purple-900/60 flex items-center justify-center gap-1.5 transition"
                >
                  <i className="fa-solid fa-lightbulb text-amber-500"></i>
                  <span>{showMnemonic ? 'Mnemonika maslahatini yashirish' : '💡 AI Mnemonik eslatmani ko\'rish'}</span>
                </button>
                {showMnemonic && (
                  <div className="mt-2 p-3.5 bg-purple-100/70 dark:bg-purple-950/50 rounded-2xl text-xs sm:text-sm text-purple-900 dark:text-purple-200 border border-purple-200 dark:border-purple-800">
                    {currentWord.mnemonic}
                  </div>
                )}
              </div>
            )}

            {/* Action Buttons */}
            <div className={`grid grid-cols-2 gap-3 sm:gap-4 transition-all duration-300 ${isFlipped ? 'opacity-100 translate-y-0' : 'opacity-85 translate-y-0'}`}>
              <button
                onClick={(e) => { e.stopPropagation(); handleReview(false); }}
                className="w-full py-3.5 sm:py-4 px-3 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 font-bold rounded-2xl transition-all flex items-center justify-center gap-2 border border-rose-200/80 dark:border-rose-900/60 cursor-pointer active:scale-95 text-xs sm:text-sm shadow-soft-sm"
              >
                <i className="fa-solid fa-xmark text-base"></i>
                <span>Eslay olmadim</span>
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); handleReview(true); }}
                className="w-full py-3.5 sm:py-4 px-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl transition-all flex items-center justify-center gap-2 border border-emerald-600 cursor-pointer active:scale-95 text-xs sm:text-sm shadow-soft-md hover:shadow-glow-emerald"
              >
                <i className="fa-solid fa-check text-base"></i>
                <span>Esladim (+1 Bosqich)</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
