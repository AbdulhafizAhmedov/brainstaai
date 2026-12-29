import React from 'react';
import './globals.css';
import { ThemeProvider } from '../components/ThemeProvider';
import { AuthProvider } from '../context/AuthProvider';
import type { Viewport, Metadata } from 'next';
import Script from 'next/script';

export const metadata: Metadata = {
  title: 'Brainsta AI - Smart Vocabulary & Spaced Repetition',
  description: "Ingliz tili so'zlarini AI va Ebbinghaus oraliqli takrorlash usuli orqali oson va mustahkam o'rganing.",
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F3F5F9' },
    { media: '(prefers-color-scheme: dark)', color: '#0A0E17' },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="uz" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&family=Outfit:wght@400;500;600;700;800;900&family=Plus+Jakarta+Sans:ital,wght@0,400;0,500;0,600;0,700;0,800;1,400;1,600&family=Poppins:wght@400;500;600;700&family=Roboto:wght@400;500;700&display=swap"
          rel="stylesheet"
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var storedTheme = localStorage.getItem('vocabmaster_theme') || 'system';
                  var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
                  if (storedTheme === 'dark' || (storedTheme === 'system' && prefersDark)) {
                    document.documentElement.classList.add('dark');
                  } else {
                    document.documentElement.classList.remove('dark');
                  }

                  var token = localStorage.getItem('token');
                  var storedScale = parseFloat(localStorage.getItem('vocabmaster_font_scale') || '1.0');
                  if (token && !isNaN(storedScale) && storedScale >= 0.7 && storedScale <= 1.5) {
                    document.documentElement.style.setProperty('--app-font-scale', String(storedScale));
                  } else {
                    document.documentElement.style.setProperty('--app-font-scale', '1.0');
                  }

                  var storedFont = localStorage.getItem('vocabmaster_font') || 'jakarta';
                  document.documentElement.classList.add('font-' + storedFont);
                } catch (e) {}
              })();
            `,
          }}
        />
        <link
          rel="stylesheet"
          href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css"
          crossOrigin="anonymous"
          referrerPolicy="no-referrer"
        />
        <script src="https://accounts.google.com/gsi/client" async defer></script>
      </head>
      <body className="min-h-screen antialiased bg-[#F3F5F9] text-slate-900 dark:bg-dark-bg dark:text-dark-text transition-colors duration-200 selection:bg-brand-500/20 selection:text-brand-700 dark:selection:bg-brand-500/30 dark:selection:text-brand-300 scalable-typography">
        <Script
          src="https://telegram.org/js/telegram-web-app.js"
          strategy="beforeInteractive"
        />
        <ThemeProvider>
          <AuthProvider>
            {children}
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
