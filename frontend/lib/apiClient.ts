export const BACKEND_URL = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/$/, '');

const isLocalUrl = (url: string) =>
  /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(url);

const isLocalHost = (hostname: string) =>
  hostname === 'localhost' || hostname === '127.0.0.1';

export function getApiUrl(path: string): string {
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }
  const cleanPath = path.startsWith('/') ? path : `/${path}`;

  // When accessed through a tunnel (e.g. ngrok) while NEXT_PUBLIC_API_URL points to localhost,
  // use a relative path so Next.js rewrites (/api/:path*) proxy the request to the backend.
  if (
    typeof window !== 'undefined' &&
    BACKEND_URL &&
    isLocalUrl(BACKEND_URL) &&
    !isLocalHost(window.location.hostname)
  ) {
    return cleanPath;
  }

  return BACKEND_URL ? `${BACKEND_URL}${cleanPath}` : cleanPath;
}

export async function safeJson<T = any>(res: Response): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      return await res.json();
    } catch {
      // ignore and fallback
    }
  }
  const text = await res.text().catch(() => '');
  if (!res.ok) {
    if (res.status === 404) {
      throw new Error("API server topilmadi (404 Not Found). Vercel sozlamalarida NEXT_PUBLIC_API_URL to'g'ri ko'rsatilganligini tekshiring.");
    }
    throw new Error(`Server xatosi (${res.status}): ${text.slice(0, 100) || 'Noma\'lum xatolik'}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    return {} as T;
  }
}

const ACCESS_TOKEN_KEY = 'token';
const USER_KEY = 'user';

type LogoutListener = () => void;

const logoutListeners = new Set<LogoutListener>();

export function onLogout(listener: LogoutListener): () => void {
  logoutListeners.add(listener);
  return () => {
    logoutListeners.delete(listener);
  };
}

let refreshPromise: Promise<boolean> | null = null;

async function refreshAccessToken(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const res = await fetch(getApiUrl('/api/auth/refresh'), {
        method: 'POST',
        credentials: 'include',
      });

      if (!res.ok) return false;

      const data = await res.json();
      localStorage.setItem(ACCESS_TOKEN_KEY, data.accessToken);
      return true;
    } catch {
      return false;
    }
  })();

  try {
    return await refreshPromise;
  } finally {
    refreshPromise = null;
  }
}

export async function authFetch(
  url: string,
  options: RequestInit = {}
): Promise<Response> {
  const fullUrl = getApiUrl(url);
  const token = localStorage.getItem(ACCESS_TOKEN_KEY);
  const headers = new Headers(options.headers || {});

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(fullUrl, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (res.status === 401) {
    if (token) {
      const refreshed = await refreshAccessToken();
      if (refreshed) {
        const newToken = localStorage.getItem(ACCESS_TOKEN_KEY);
        headers.set('Authorization', `Bearer ${newToken}`);
        const retryRes = await fetch(fullUrl, {
          ...options,
          headers,
          credentials: 'include',
        });
        if (retryRes.status !== 401) {
          return retryRes;
        }
      }
    }

    // 401 bo'lganda (foydalanuvchi bazadan o'chirilgan yoki sessiya eskirgan):
    authClient.logout();
    if (typeof window !== 'undefined') {
      const pathname = window.location.pathname;
      if (pathname !== '/login' && !pathname.startsWith('/signup')) {
        window.location.href = '/login?expired=true';
      }
    }
  }

  return res;
}

export const authClient = {
  setAccessToken(accessToken: string) {
    localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
  },

  getAccessToken(): string | null {
    return localStorage.getItem(ACCESS_TOKEN_KEY);
  },

  setUser(user: any) {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  },

  getUser(): any {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  isLoggedIn(): boolean {
    return !!localStorage.getItem(ACCESS_TOKEN_KEY);
  },

  logout() {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem('vocabmaster_font_scale');
    localStorage.removeItem('app-font-scale');
    if (typeof document !== 'undefined') {
      document.documentElement.style.setProperty('--app-font-scale', '1.0');
    }
    logoutListeners.forEach((fn) => fn());
    fetch(getApiUrl('/api/auth/logout'), {
      method: 'POST',
      credentials: 'include',
    }).catch(() => {});
  },
};
