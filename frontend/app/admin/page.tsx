// app/admin/page.tsx
'use client';

import { useEffect, useMemo, useState } from 'react';
import { authClient, authFetch, safeJson } from '../../lib/apiClient';

export default function AdminDashboard() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!authClient.isLoggedIn()) {
      setError('Avval tizimga kiring');
      return;
    }

    authFetch('/api/admin/overview')
      .then(async (r) => {
        const body = await safeJson(r);
        if (!r.ok) {
          throw new Error(body?.error || body?.message || 'Ruxsat yo‘q');
        }
        return body;
      })
      .then(setData)
      .catch((e) => setError(e?.message || 'Xatolik yuz berdi'));
  }, []);

  const filteredUsers = useMemo(() => {
    const users = data?.users ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return users;

    return users.filter((u: any) => {
      const name = String(u.name || '').toLowerCase();
      const email = String(u.email || '').toLowerCase();
      const phone = String(u.phoneNumber || '').toLowerCase();
      const telegramId = String(u.telegramId || '').toLowerCase();
      return name.includes(q) || email.includes(q) || phone.includes(q) || telegramId.includes(q);
    });
  }, [data, search]);

  if (error) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-slate-900/90 border border-rose-500/30 text-rose-300 rounded-2xl p-6 text-sm font-medium">
          {error}
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center p-6">
        <div className="text-sm flex items-center gap-2">
          <i className="fa-solid fa-spinner fa-spin text-brand-400"></i>
          <span>Yuklanmoqda...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-brand-500/10 border border-brand-500/20 text-brand-400 text-[11px] font-bold uppercase tracking-wider mb-2">
              <i className="fa-solid fa-shield-halved"></i> Admin Panel
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white">
              Foydalanuvchilar Statistikasi
            </h1>
          </div>

          <a
            href="/"
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/70 text-xs font-semibold text-slate-200 transition"
          >
            Dashboardga qaytish
          </a>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-5 bg-slate-900/80 border border-slate-800 rounded-2xl flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-400 font-medium">Jami foydalanuvchilar</p>
              <p className="text-3xl font-extrabold text-white mt-1">{data.totalUsers}</p>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-brand-500/15 text-brand-400 flex items-center justify-center text-xl">
              <i className="fa-solid fa-users"></i>
            </div>
          </div>

          <div className="p-5 bg-slate-900/80 border border-slate-800 rounded-2xl flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-400 font-medium">Tasdiqlangan (OTP)</p>
              <p className="text-3xl font-extrabold text-emerald-400 mt-1">{data.verifiedUsers}</p>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center text-xl">
              <i className="fa-solid fa-circle-check"></i>
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
          <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h2 className="text-sm font-bold text-slate-100">Ro‘yxatdan o‘tgan foydalanuvchilar</h2>
              <span className="text-xs text-slate-400">{filteredUsers.length} ta yozuv</span>
            </div>

            <div className="relative w-full sm:w-72">
              <i className="fa-solid fa-magnifying-glass text-slate-500 text-xs absolute left-3.5 top-1/2 -translate-y-1/2"></i>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Ism, email, tel yoki Telegram ID..."
                className="w-full pl-9 pr-8 py-2 rounded-xl bg-slate-950/80 border border-slate-700/80 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-brand-500"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="text-slate-500 hover:text-slate-300 text-xs absolute right-3 top-1/2 -translate-y-1/2"
                  title="Tozalash"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-950/70 border-b border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="p-4 w-14">№</th>
                  <th className="p-4">Ism</th>
                  <th className="p-4">Email</th>
                  <th className="p-4">Telefon</th>
                  <th className="p-4">Telegram ID</th>
                  <th className="p-4 text-center">OTP</th>
                  <th className="p-4 text-center">So‘zlar</th>
                  <th className="p-4 text-right">Sana</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-xs text-slate-400">
                      Qidiruv bo‘yicha foydalanuvchi topilmadi.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u: any, idx: number) => (
                    <tr key={u.id} className="hover:bg-slate-800/50 transition-colors">
                      <td className="p-4 font-mono text-xs text-slate-400">{idx + 1}</td>
                      <td className="p-4 font-semibold text-white">{u.name || '-'}</td>
                      <td className="p-4 text-slate-300">{u.email || '-'}</td>
                      <td className="p-4 font-mono text-xs text-slate-300">{u.phoneNumber || '-'}</td>
                      <td className="p-4 font-mono text-xs text-slate-300">{u.telegramId || '-'}</td>
                      <td className="p-4 text-center">
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                            u.isPhoneVerified
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                              : 'bg-slate-800 text-slate-400 border border-slate-700'
                          }`}
                        >
                          {u.isPhoneVerified ? 'Ha' : 'Yo‘q'}
                        </span>
                      </td>
                      <td className="p-4 text-center">
                        <span className="px-3 py-1 bg-brand-500/15 text-brand-300 border border-brand-500/30 rounded-full text-xs font-bold">
                          {u._count?.words ?? 0}
                        </span>
                      </td>
                      <td className="p-4 text-right text-slate-400">
                        {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}