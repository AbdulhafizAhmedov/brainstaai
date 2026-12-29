import React from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { ThemeToggle } from '../../components/ThemeToggle';
import { Footer } from '../../components/Footer';
import { LEGAL_AND_CONTACT_CONFIG } from '../../config/legalAndContact';

export const metadata: Metadata = {
  title: `${LEGAL_AND_CONTACT_CONFIG.terms.pageTitle} - ${LEGAL_AND_CONTACT_CONFIG.brandName}`,
  description: LEGAL_AND_CONTACT_CONFIG.terms.pageSubtitle,
};

export default function TermsPage() {
  const { brandName, terms, contact } = LEGAL_AND_CONTACT_CONFIG;

  return (
    <div className="min-h-screen bg-[#F3F5F9] dark:bg-dark-bg text-slate-900 dark:text-dark-text flex flex-col transition-colors">
      <header className="sticky top-0 z-30 bg-white/85 dark:bg-dark-surface/85 backdrop-blur-md border-b border-slate-200/80 dark:border-dark-border">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-600 dark:text-dark-muted hover:text-brand-600 dark:hover:text-brand-400 px-3 py-2 rounded-xl hover:bg-slate-100/80 dark:hover:bg-dark-secondary/80 transition-colors"
          >
            <i className="fa-solid fa-arrow-left"></i>
            <span>Asosiy sahifaga qaytish</span>
          </Link>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-900/60">
              {terms.billingBadge}
            </span>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
        {/* Page Title Card */}
        <section className="bg-white dark:bg-dark-surface rounded-3xl border border-slate-200/80 dark:border-dark-border p-6 sm:p-8 shadow-soft-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-brand-700 dark:text-brand-300 bg-brand-50 dark:bg-brand-950/60 px-3 py-1 rounded-full border border-brand-200/70 dark:border-brand-900/60">
              <i className="fa-solid fa-file-contract"></i>
              <span>{brandName}</span>
            </span>
            <span className="text-xs font-semibold text-slate-400 dark:text-dark-muted">
              Yangilangan: {terms.lastUpdated}
            </span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-black font-display text-slate-900 dark:text-white tracking-tight">
            {terms.pageTitle}
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-dark-muted leading-relaxed">
            {terms.pageSubtitle}
          </p>
        </section>

        {/* Terms Sections */}
        <div className="space-y-4">
          {terms.sections.map((section) => (
            <section
              key={section.id}
              className="bg-white dark:bg-dark-surface rounded-3xl border border-slate-200/80 dark:border-dark-border p-6 sm:p-7 shadow-soft-sm space-y-3.5"
            >
              <h2 className="text-base sm:text-lg font-extrabold font-display text-slate-900 dark:text-white">
                {section.title}
              </h2>
              <ul className="space-y-2.5">
                {section.points.map((point, index) => (
                  <li
                    key={index}
                    className="flex items-start gap-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed"
                  >
                    <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-brand-500 flex-shrink-0"></span>
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        {/* Contact Guidance Card */}
        <section className="bg-gradient-to-br from-brand-50/90 to-indigo-50/80 dark:from-brand-950/40 dark:to-dark-surface rounded-3xl border border-brand-200/80 dark:border-brand-900/60 p-6 sm:p-8 shadow-soft-sm space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-brand-600 text-white flex items-center justify-center text-lg shadow-soft-sm flex-shrink-0">
              <i className="fa-brands fa-telegram"></i>
            </div>
            <h2 className="text-base sm:text-lg font-extrabold font-display text-slate-900 dark:text-white">
              {contact.guidance.title}
            </h2>
          </div>

          <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
            {contact.guidance.intro}
          </p>

          <div className="p-4 rounded-2xl bg-white/80 dark:bg-dark-secondary/80 border border-slate-200/80 dark:border-dark-border text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed flex items-start gap-2.5">
            <i className="fa-solid fa-circle-info text-brand-500 mt-0.5 flex-shrink-0"></i>
            <span>{contact.guidance.tip}</span>
          </div>

          <div>
            <a
              href={contact.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white text-xs sm:text-sm font-bold shadow-soft-md transition-colors"
            >
              <i className="fa-brands fa-telegram text-base"></i>
              <span>
                {contact.guidance.ctaLabel} ({contact.handle})
              </span>
              <i className="fa-solid fa-arrow-up-right-from-square text-[11px] opacity-80"></i>
            </a>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
