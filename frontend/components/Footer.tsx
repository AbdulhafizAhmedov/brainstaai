import React from 'react';
import Link from 'next/link';
import { LEGAL_AND_CONTACT_CONFIG } from '../config/legalAndContact';

interface FooterProps {
  compact?: boolean;
  hasBottomNav?: boolean;
  className?: string;
}

export function Footer({ compact = false, hasBottomNav = false, className = '' }: FooterProps) {
  const { brandName, copyrightSuffix, terms, contact } = LEGAL_AND_CONTACT_CONFIG;
  const year = new Date().getFullYear();

  return (
    <footer
      className={`w-full mt-12 md:mt-16 border-t border-slate-200/80 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 ${
        compact
          ? 'py-3 px-4 md:py-4 md:px-0'
          : 'max-w-7xl mx-auto py-3 px-4 md:py-5 md:px-6'
      } ${hasBottomNav ? 'mb-20 md:mb-0' : ''} ${className}`}
    >
      <div className="grid grid-cols-1 md:grid-cols-3 items-center gap-2 md:gap-4">
        <p className="text-center md:text-left leading-snug">
          &copy; {year} {brandName}. {copyrightSuffix}
        </p>

        <nav
          aria-label="Footer navigatsiyasi"
          className="flex items-center justify-center gap-4 sm:gap-5"
        >
          <Link
            href={terms.href}
            className="font-semibold text-slate-600 dark:text-slate-300 hover:text-brand-600 dark:hover:text-brand-400 transition-colors whitespace-nowrap"
          >
            {terms.label}
          </Link>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
            &bull;
          </span>
          <a
            href={contact.url}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-slate-600 dark:text-slate-300 hover:text-brand-600 dark:hover:text-brand-400 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <span>{contact.label}</span>
            <i className="fa-solid fa-arrow-up-right-from-square text-[10px] opacity-75"></i>
          </a>
        </nav>

        <div className="hidden md:block" aria-hidden="true" />
      </div>
    </footer>
  );
}
