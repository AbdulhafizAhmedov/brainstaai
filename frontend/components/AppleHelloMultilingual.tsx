'use client';

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

interface Greeting {
  id: string;
  text: string;
  lang: string;
  isRtl?: boolean;
}

const GREETINGS: Greeting[] = [
  { id: 'en', text: 'Hello', lang: 'English' },
  { id: 'uz', text: 'Salom', lang: 'Uzbek' },
  { id: 'ar', text: 'مرحباً', lang: 'Arabic', isRtl: true },
  { id: 'ru', text: 'Привет', lang: 'Russian' },
];

export default function AppleHelloMultilingual({ className = '' }: { className?: string }) {
  const [currentIndex, setCurrentIndex] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % GREETINGS.length);
    }, 3200);

    return () => clearInterval(timer);
  }, []);

  const current = GREETINGS[currentIndex];

  return (
    <div className={`relative flex items-center justify-center h-14 w-48 sm:w-56 select-none ${className}`}>
      {/* Subtle background ambient aura */}
      <div className="absolute inset-0 bg-gradient-to-r from-purple-500/10 via-sky-500/10 to-indigo-500/10 blur-lg rounded-full -z-10 pointer-events-none" />

      <AnimatePresence mode="wait">
        <motion.div
          key={current.id}
          initial={{ opacity: 0, y: 4, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4, scale: 0.95 }}
          transition={{ duration: 0.35, ease: 'easeInOut' }}
          className="w-full h-full flex items-center justify-center"
          dir={current.isRtl ? 'rtl' : 'ltr'}
        >
          <svg
            viewBox="0 0 240 60"
            className="w-full h-full overflow-visible"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              {/* Apple Elegant Subtle Slate/Indigo Gradient */}
              <linearGradient id="appleMultilingualGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#A855F7" /> {/* Purple-500 */}
                <stop offset="50%" stopColor="#EC4899" /> {/* Pink-500 */}
                <stop offset="100%" stopColor="#6366F1" /> {/* Indigo-500 */}
              </linearGradient>

              <linearGradient id="appleMultilingualDarkGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#E2E8F0" />
                <stop offset="50%" stopColor="#CBD5E1" />
                <stop offset="100%" stopColor="#94A3B8" />
              </linearGradient>

              <filter id="softPenGlow" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="1.5" result="blur" />
                <feComposite in="SourceGraphic" in2="blur" operator="over" />
              </filter>
            </defs>

            {/* Stroke Drawing Path Simulation */}
            <motion.text
              x="50%"
              y="58%"
              textAnchor="middle"
              dominantBaseline="middle"
              fill="none"
              stroke="url(#appleMultilingualGrad)"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              filter="url(#softPenGlow)"
              initial={{ pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{
                pathLength: { duration: 1.1, ease: [0.4, 0, 0.2, 1] },
                opacity: { duration: 0.25 },
              }}
              style={{
                fontFamily: current.isRtl
                  ? "'Amiri', 'Traditional Arabic', 'Scheherazade New', cursive, serif"
                  : "'Brush Script MT', 'Dancing Script', 'Caveat', 'Segoe Script', 'Apple Chancery', cursive",
                fontSize: current.isRtl ? '34px' : '36px',
                fontStyle: current.isRtl ? 'normal' : 'italic',
                fontWeight: '600',
                letterSpacing: current.isRtl ? '0px' : '1px',
              }}
            >
              {current.text}
            </motion.text>

            {/* Smooth Fill Color Blend */}
            <motion.text
              x="50%"
              y="58%"
              textAnchor="middle"
              dominantBaseline="middle"
              fill="url(#appleMultilingualGrad)"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{
                delay: 0.5,
                duration: 0.6,
                ease: 'easeOut',
              }}
              style={{
                fontFamily: current.isRtl
                  ? "'Amiri', 'Traditional Arabic', 'Scheherazade New', cursive, serif"
                  : "'Brush Script MT', 'Dancing Script', 'Caveat', 'Segoe Script', 'Apple Chancery', cursive",
                fontSize: current.isRtl ? '34px' : '36px',
                fontStyle: current.isRtl ? 'normal' : 'italic',
                fontWeight: '600',
                letterSpacing: current.isRtl ? '0px' : '1px',
              }}
            >
              {current.text}
            </motion.text>
          </svg>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
