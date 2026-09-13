'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { authFetch } from '../lib/apiClient';

interface TicketMessage {
  id: string;
  ticketId: string;
  senderType: 'USER' | 'ADMIN';
  content: string;
  createdAt: string;
}

interface TicketInfo {
  id: string;
  subject: string;
  status: 'OPEN' | 'RESOLVED' | 'CLOSED' | string;
  createdAt: string;
  updatedAt: string;
}

interface SupportChatModalProps {
  isOpen: boolean;
  ticketId: string | null;
  onClose: () => void;
  onTicketStatusChange?: () => void;
}

export default function SupportChatModal({
  isOpen,
  ticketId,
  onClose,
  onTicketStatusChange,
}: SupportChatModalProps) {
  const [ticket, setTicket] = useState<TicketInfo | null>(null);
  const [messages, setMessages] = useState<TicketMessage[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const loadMessages = useCallback(async (showLoading = true) => {
    if (!ticketId) return;
    if (showLoading) setLoading(true);
    setError('');

    try {
      const res = await authFetch(`/api/support/tickets/${ticketId}/messages`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Xabarlarni yuklashda xatolik yuz berdi');
      }
      const data = await res.json();
      setTicket(data.ticket);
      setMessages(data.messages || []);
    } catch (err: any) {
      setError(err.message || 'Xabarlarni yuklab bo\'lmadi');
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [ticketId]);

  useEffect(() => {
    if (isOpen && ticketId) {
      loadMessages(true);

      // Auto poll new messages every 3 seconds while modal is open
      const interval = setInterval(() => {
        loadMessages(false);
      }, 3000);

      return () => clearInterval(interval);
    } else {
      setTicket(null);
      setMessages([]);
      setNewMessage('');
    }
  }, [isOpen, ticketId, loadMessages]);

  useEffect(() => {
    if (messages.length > 0) {
      scrollToBottom();
    }
  }, [messages]);

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!newMessage.trim() || !ticketId || sending) return;

    const contentToSend = newMessage.trim();
    setSending(true);
    setError('');

    try {
      const res = await authFetch(`/api/support/tickets/${ticketId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: contentToSend }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Xabarni yuborib bo\'lmadi');
      }

      const data = await res.json();
      setNewMessage('');
      setMessages((prev) => [...prev, data.message]);
      if (ticket && ticket.status === 'RESOLVED') {
        setTicket({ ...ticket, status: 'OPEN' });
        onTicketStatusChange?.();
      }
      scrollToBottom();
    } catch (err: any) {
      setError(err.message || 'Xatolik yuz berdi');
    } finally {
      setSending(false);
    }
  };

  const formatTime = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  const formatDate = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
    } catch {
      return '';
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="relative w-full max-w-lg bg-white dark:bg-dark-surface rounded-3xl shadow-soft-2xl border border-slate-200/90 dark:border-dark-border flex flex-col h-[85vh] max-h-[640px] overflow-hidden">
        {/* Modal Header */}
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-dark-border flex items-center justify-between bg-slate-50/80 dark:bg-dark-secondary/80 flex-shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-brand-600 to-violet-600 text-white flex items-center justify-center text-base flex-shrink-0 shadow-soft-sm">
              <i className="fa-solid fa-headset"></i>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-slate-900 dark:text-dark-text text-sm sm:text-base truncate">
                  {ticket?.subject || 'Murojaat Chat'}
                </h3>
                {ticket && (
                  <span
                    className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border ${
                      ticket.status === 'RESOLVED'
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800'
                        : 'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800'
                    }`}
                  >
                    {ticket.status === 'RESOLVED' ? 'Hal qilindi' : 'Ochiq'}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-dark-muted truncate">
                {ticket ? `Murojaat #${ticket.id.slice(0, 8)} • ${formatDate(ticket.createdAt)}` : 'Yuklanmoqda...'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label="Yopish"
            className="w-8 h-8 rounded-xl text-slate-400 dark:text-dark-muted hover:text-rose-500 hover:bg-slate-200/60 dark:hover:bg-dark-border flex items-center justify-center transition cursor-pointer"
          >
            <i className="fa-solid fa-xmark text-sm"></i>
          </button>
        </div>

        {/* Chat Messages Body */}
        <div className="flex-1 p-4 sm:p-5 overflow-y-auto space-y-3.5 bg-slate-50/40 dark:bg-dark-secondary/20">
          {loading ? (
            <div className="h-full flex flex-col items-center justify-center gap-2 text-slate-400 dark:text-dark-muted">
              <i className="fa-solid fa-circle-notch fa-spin text-2xl text-brand-600"></i>
              <span className="text-xs font-medium">Xabarlar yuklanmoqda...</span>
            </div>
          ) : error ? (
            <div className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-2xl text-center text-xs text-rose-600 dark:text-rose-400">
              <p>{error}</p>
              <button
                onClick={() => loadMessages(true)}
                className="mt-2 text-[11px] font-bold underline hover:no-underline"
              >
                Qaytadan urinish
              </button>
            </div>
          ) : messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 text-slate-400 dark:text-dark-muted">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-dark-secondary flex items-center justify-center text-xl mb-2 text-slate-400">
                <i className="fa-regular fa-comments"></i>
              </div>
              <p className="text-xs font-bold text-slate-600 dark:text-dark-text">Hozircha xabarlar yo'q</p>
              <p className="text-[11px]">Qo'llab-quvvatlash xizmatiga savolingizni yozib qoldiring.</p>
            </div>
          ) : (
            messages.map((msg) => {
              const isAdmin = msg.senderType === 'ADMIN';
              return (
                <div
                  key={msg.id}
                  className={`flex items-end gap-2 ${isAdmin ? 'justify-start' : 'justify-end'}`}
                >
                  {isAdmin && (
                    <div className="w-7 h-7 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-600 text-white flex items-center justify-center text-[11px] font-black flex-shrink-0 shadow-soft-xs">
                      A
                    </div>
                  )}

                  <div
                    className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-xs sm:text-[13px] leading-relaxed shadow-soft-xs relative ${
                      isAdmin
                        ? 'bg-white dark:bg-dark-surface text-slate-800 dark:text-dark-text border border-slate-200/90 dark:border-dark-border rounded-bl-xs'
                        : 'bg-gradient-to-r from-brand-600 to-violet-600 text-white rounded-br-xs'
                    }`}
                  >
                    {isAdmin && (
                      <span className="block text-[10px] font-bold text-emerald-600 dark:text-emerald-400 mb-0.5">
                        <i className="fa-solid fa-shield-check mr-1"></i> Qo'llab-quvvatlash
                      </span>
                    )}
                    <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                    <span
                      className={`block text-[9px] mt-1 text-right ${
                        isAdmin ? 'text-slate-400 dark:text-dark-muted' : 'text-white/75'
                      }`}
                    >
                      {formatTime(msg.createdAt)}
                    </span>
                  </div>

                  {!isAdmin && (
                    <div className="w-7 h-7 rounded-xl bg-gradient-to-tr from-brand-600 to-violet-600 text-white flex items-center justify-center text-[11px] font-black flex-shrink-0 shadow-soft-xs">
                      <i className="fa-solid fa-user text-[9px]"></i>
                    </div>
                  )}
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Chat Input Footer */}
        <form
          onSubmit={handleSendMessage}
          className="p-3 sm:p-4 border-t border-slate-100 dark:border-dark-border bg-white dark:bg-dark-surface flex items-center gap-2 flex-shrink-0"
        >
          <input
            type="text"
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            placeholder="Javobingizni yozing..."
            disabled={sending}
            className="flex-1 px-4 py-2.5 bg-slate-50 dark:bg-dark-secondary border border-slate-200/80 dark:border-dark-border rounded-2xl text-xs sm:text-sm text-slate-900 dark:text-dark-text focus:outline-hidden focus:ring-2 focus:ring-brand-500/30 transition disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!newMessage.trim() || sending}
            className="w-10 h-10 rounded-2xl bg-gradient-to-r from-brand-600 to-violet-600 hover:from-brand-700 hover:to-violet-700 text-white flex items-center justify-center shadow-soft-sm transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer active:scale-95 flex-shrink-0"
          >
            {sending ? (
              <i className="fa-solid fa-circle-notch fa-spin text-xs"></i>
            ) : (
              <i className="fa-solid fa-paper-plane text-xs"></i>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
