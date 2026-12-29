'use client';

export interface TelegramWebApp {
  initData?: string;
  ready?: () => void;
  expand?: () => void;
  openTelegramLink?: (url: string) => void;
  openLink?: (url: string) => void;
}

export function getTelegramWebApp(): TelegramWebApp | null {
  if (typeof window === 'undefined') return null;
  return ((window as any)?.Telegram?.WebApp as TelegramWebApp) || null;
}

/**
 * Returns non-empty Telegram Mini App `initData` only when running inside
 * Telegram Mini App. Returns empty string in regular web browsers.
 */
export function getTelegramInitData(): string {
  const tg = getTelegramWebApp();
  const raw = tg?.initData;
  return typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : '';
}

export function isTelegramMiniApp(): boolean {
  return getTelegramInitData().length > 0;
}

/**
 * Opens a t.me bot link safely in both Telegram Mini App and regular web browsers.
 */
export function openTelegramUrl(url: string): void {
  if (typeof window === 'undefined' || !url) return;

  const tg = getTelegramWebApp();
  if (tg?.openTelegramLink && isTelegramMiniApp() && /^https:\/\/t\.me\//i.test(url)) {
    try {
      tg.openTelegramLink(url);
      return;
    } catch {
      // Fallback to window.open below
    }
  }

  window.open(url, '_blank', 'noopener,noreferrer');
}
