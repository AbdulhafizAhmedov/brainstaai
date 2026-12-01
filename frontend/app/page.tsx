'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ThemeToggle } from '../components/ThemeToggle';
import SupportChatModal from '../components/SupportChatModal';
import { authClient, authFetch } from '../lib/apiClient';
import { useAuth } from '../context/AuthProvider';

const BACKEND_URL = process.env.NEXT_PUBLIC_API_URL || '';

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function formatWordDate(dateString: string) {
  if (!dateString) return "";
  const date = new Date(dateString);
  return date.toLocaleString('uz-UZ', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function formatReviewDate(dateString: string) {
  if (!dateString) return "Belgilanmagan";
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = date.getTime() - now.getTime();

  if (diffMs <= 0) return "🔥 Hozir (takrorlash vaqti)";

  const diffMins = Math.round(diffMs / (1000 * 60));
  const diffHours = Math.round(diffMs / (1000 * 60 * 60));

  if (diffMins < 60) {
    const timeStr = date.toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' });
    return `🕒 ${diffMins} daqiqadan keyin (${timeStr})`;
  }

  const isToday = date.toDateString() === now.toDateString();
  const timeStr = date.toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' });
  if (isToday) {
    return `🕒 ${diffHours} soatdan keyin (${timeStr})`;
  }

  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const isTomorrow = date.toDateString() === tomorrow.toDateString();
  if (isTomorrow) {
    return `🕒 Ertaga (${timeStr})`;
  }

  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays > 1) {
    return `🕒 ${diffDays} kundan keyin (${date.toLocaleDateString('uz-UZ', { month: 'short', day: 'numeric' })})`;
  }

  return date.toLocaleDateString('uz-UZ');
}

export default function HomePage() {
  const { isLoggedIn, user: authUser, logout: authLogout } = useAuth();
  const [activeTab, setActiveTab] = useState('dictionary');
  const [words, setWords] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  // Notification state
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [notifPermission, setNotifPermission] = useState<string>('default');
  const [isSubscribingNotif, setIsSubscribingNotif] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [loadingNotifs, setLoadingNotifs] = useState(false);
  const [notifTab, setNotifTab] = useState<'notifications' | 'due'>('notifications');
  const [supportChatTicketId, setSupportChatTicketId] = useState<string | null>(null);
  const [isSupportChatOpen, setIsSupportChatOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  // Mobil AI menusi
  const [isAiMenuOpen, setIsAiMenuOpen] = useState(false);

  // User info
  const userInfo = authUser || null;

  // Yangi so'z qo'shish state-lari
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [word, setWord] = useState('');
  const [meaning, setMeaning] = useState('');
  const [example, setExample] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [isAutofilling, setIsAutofilling] = useState(false);

  // Edit Word Modal states
  const [editingWord, setEditingWord] = useState<any>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editMeaning, setEditMeaning] = useState('');
  const [editExample, setEditExample] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);

  // Bosqich / Interval ma'lumot modali state
  const [stageModalWord, setStageModalWord] = useState<any | null>(null);

  // Streak ma'lumot modali state
  const [isStreakModalOpen, setIsStreakModalOpen] = useState(false);

  // Filter & Search states
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStage, setFilterStage] = useState('all');
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Spaced Repetition Kunlik Filtrlari state ('all' yoki 1, 2, 3, 4, 5, 6)
  const [reviewDayFilter, setReviewDayFilter] = useState<'all' | number>('all');

  // Flashcards state
  const [flashcardIndex, setFlashcardIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showMnemonic, setShowMnemonic] = useState(false);

  // Match Game state
  const [gameWords, setGameWords] = useState<any[]>([]);
  const [selectedWord, setSelectedWord] = useState<string | null>(null);
  const [selectedMeaning, setSelectedMeaning] = useState<string | null>(null);
  const [errorPair, setErrorPair] = useState<{ wordId: string; meaningId: string } | null>(null);
  const [matchedPairs, setMatchedPairs] = useState<string[]>([]);
  const [matchScore, setMatchScore] = useState(0);
  const [shuffledMeanings, setShuffledMeanings] = useState<any[]>([]);

  // AI Quiz state
  const [quizData, setQuizData] = useState<any>(null);
  const [loadingQuiz, setLoadingQuiz] = useState(false);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [quizSubmitted, setQuizSubmitted] = useState(false);

  // AI Story state
  const [storyData, setStoryData] = useState<any>(null);
  const [loadingStory, setLoadingStory] = useState(false);

  // Toast feedback
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  const handleStartFree = () => {
    router.push('/login');
  };

  const handleLogout = () => {
    authLogout();
    setWords([]);
  };

  // 1. Initial Load & Auth Check
  useEffect(() => {
    if (authClient.isLoggedIn()) {
      fetchWords();
    } else {
      setLoading(false);
    }

    if (typeof window !== 'undefined' && 'Notification' in window) {
      setNotifPermission(Notification.permission);
    }
  }, []);

  // Tashqi bosilganda menyularni yopish
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setIsNotifOpen(false);
      }
    };

    if (isNotifOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('touchstart', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isNotifOpen]);

  const fetchNotifications = async () => {
    if (!isLoggedIn) return;
    setLoadingNotifs(true);
    try {
      const res = await authFetch('/api/notifications');
      if (res.ok) {
        const data = await res.json();
        setNotifications(data.notifications || []);
        setUnreadNotifCount(data.unreadCount || 0);
      }
    } catch (e) {
      console.error('Bildirishnomalarni yuklashda xatolik:', e);
    } finally {
      setLoadingNotifs(false);
    }
  };

  useEffect(() => {
    if (isLoggedIn) {
      fetchNotifications();
      const interval = setInterval(fetchNotifications, 20000);
      return () => clearInterval(interval);
    }
  }, [isLoggedIn]);

  const handleMarkAllNotifsRead = async () => {
    try {
      await authFetch('/api/notifications/read-all', { method: 'PUT' });
      setNotifications([]);
      setUnreadNotifCount(0);
    } catch (e) {
      console.error(e);
    }
  };

  const handleDeleteNotification = async (notifId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      authFetch(`/api/notifications/${notifId}`, { method: 'DELETE' }).catch(() => {});
      setNotifications((prev) => prev.filter((n) => n.id !== notifId));
      setUnreadNotifCount((prev) => Math.max(0, prev - 1));
    } catch (e) {
      console.error(e);
    }
  };

  const handleNotificationClick = async (notif: any) => {
    if (!notif.isRead) {
      authFetch(`/api/notifications/${notif.id}/read`, { method: 'PUT' }).catch(() => {});
      setNotifications((prev) => prev.filter((n) => n.id !== notif.id));
      setUnreadNotifCount((prev) => Math.max(0, prev - 1));
    }

    const tId = notif.ticketId || notif.ticket?.id;
    if (tId || notif.type === 'SUPPORT_REPLY' || notif.type === 'TICKET_RESOLVED') {
      if (tId) {
        setSupportChatTicketId(tId);
        setIsSupportChatOpen(true);
        setIsNotifOpen(false);
      }
    }
  };

  const fetchWords = async () => {
    setLoading(true);
    try {
      const res = await authFetch(`${BACKEND_URL}/api/words`);
      if (res.ok) {
        const data = await res.json();
        setWords(data);
      }
    } catch (e) {
      console.error('Serverga ulunish xatosi:', e);
    } finally {
      setLoading(false);
    }
  };

  // Due words calculation
  const dueWords = useMemo(() => {
    const now = new Date();
    return words.filter(w => new Date(w.nextReview || w.nextReviewAt) <= now);
  }, [words]);

  const masteredWords = useMemo(() => {
    return words.filter(w => w.stage >= 6);
  }, [words]);

  // Bosqichlar bo'yicha hisob
  const countDueAll = useMemo(() => dueWords.length, [dueWords]);
  const countStage1 = useMemo(() => words.filter(w => w.stage === 1).length, [words]);
  const countStage2 = useMemo(() => words.filter(w => w.stage === 2).length, [words]);
  const countStage3 = useMemo(() => words.filter(w => w.stage === 3).length, [words]);
  const countStage4 = useMemo(() => words.filter(w => w.stage === 4).length, [words]);
  const countStage5 = useMemo(() => words.filter(w => w.stage === 5).length, [words]);
  const countStage6 = useMemo(() => words.filter(w => w.stage === 6).length, [words]);

  // Spaced repetition muddatlari
  const stageDayMap: Record<number, string> = {
    0: 'Yangi',
    1: '1-Bosqich: 1-Soat',
    2: '2-Bosqich: 1-Kun',
    3: '3-Bosqich: 3-Kun',
    4: '4-Bosqich: 7-Kun (1 hafta)',
    5: '5-Bosqich: 14-Kun (2 hafta)',
    6: '6-Bosqich: 30-Kun (Mastered)'
  };

  // Retention score calculation
  const retentionScore = useMemo(() => {
    if (words.length === 0) return 0;
    const totalPoints = words.reduce((acc, w) => acc + (w.stage || 1), 0);
    const maxPoints = words.length * 6;
    return Math.round((totalPoints / maxPoints) * 100);
  }, [words]);

  // Takrorlash bo'limi filtrlangan so'zlar
  const filteredRepetitionWords = useMemo(() => {
    if (reviewDayFilter === 'all') {
      return dueWords;
    }
    return words.filter(w => w.stage === reviewDayFilter);
  }, [words, dueWords, reviewDayFilter]);

  // Match Game Setup
  useEffect(() => {
    if (activeTab === 'match' && words.length > 0) {
      initMatchGame();
    }
  }, [activeTab, words]);

  const initMatchGame = () => {
    if (words.length === 0) return;
    const shuffledPool = [...words].sort(() => Math.random() - 0.5);
    const sample = shuffledPool.slice(0, 4);

    const shuffledEn = [...sample].sort(() => Math.random() - 0.5);
    setGameWords(shuffledEn);

    const meanings = sample.map(w => ({ id: w.id, meaning: w.meaning }));
    meanings.sort(() => Math.random() - 0.5);
    setShuffledMeanings(meanings);

    setMatchedPairs([]);
    setSelectedWord(null);
    setSelectedMeaning(null);
  };

  const handleWordSelect = (wordId: string) => {
    if (matchedPairs.includes(wordId) || errorPair) return;
    setSelectedWord(wordId);
    if (selectedMeaning) {
      checkMatch(wordId, selectedMeaning);
    }
  };

  const handleMeaningSelect = (wordId: string) => {
    if (matchedPairs.includes(wordId) || errorPair) return;
    setSelectedMeaning(wordId);
    if (selectedWord) {
      checkMatch(selectedWord, wordId);
    }
  };

  const checkMatch = (wId: string, mId: string) => {
    if (wId === mId) {
      setMatchedPairs(prev => [...prev, wId]);
      setMatchScore(prev => prev + 1);
      showToast("To'g'ri moslashtirildi! 🎉");
      setSelectedWord(null);
      setSelectedMeaning(null);
    } else {
      setErrorPair({ wordId: wId, meaningId: mId });
      showToast("Noto'g'ri juftlik, qaytadan urinib ko'ring.", "error");
      setTimeout(() => {
        setErrorPair(null);
        setSelectedWord(null);
        setSelectedMeaning(null);
      }, 700);
    }
  };

  // 2. Notification Subscribing & Testing
  const handleEnableNotification = async () => {
    if (!authClient.isLoggedIn()) return showToast("Avval tizimga kiring!", "error");

    if (typeof window === 'undefined' || !('Notification' in window)) {
      return showToast("Brauzeringiz bildirishnomalarni qo'llab-quvvatlamaydi.", "error");
    }

    setIsSubscribingNotif(true);
    try {
      const permission = await Notification.requestPermission();
      setNotifPermission(permission);

      if (permission !== 'granted') {
        showToast("Bildirishnomalarga ruxsat berilmadi.", "error");
        setIsSubscribingNotif(false);
        return;
      }

      const keyRes = await fetch(`${BACKEND_URL}/api/notifications/vapid-public-key`);
      const { publicKey } = await keyRes.json();

      if ('serviceWorker' in navigator && publicKey) {
        const registration = await navigator.serviceWorker.register('/sw.js');
        await navigator.serviceWorker.ready;

        let subscription = await registration.pushManager.getSubscription();
        if (!subscription) {
          subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(publicKey)
          });
        }

        const subRes = await authFetch(`${BACKEND_URL}/api/notifications/subscribe`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(subscription.toJSON())
        });

        if (subRes.ok) {
          showToast("Bildirishnomalar muvaffaqiyatli yoqildi! 🔔");
        }
      }
    } catch (err: any) {
      console.error(err);
      showToast("Bildirishnomani ulashda xatolik: " + err.message, "error");
    } finally {
      setIsSubscribingNotif(false);
    }
  };

  const handleSendTestNotification = async () => {
    if (!authClient.isLoggedIn()) return showToast("Avval tizimga kiring!", "error");

    try {
      const res = await authFetch(`${BACKEND_URL}/api/notifications/test`, {
        method: 'POST',
      });
      const data = await res.json();
      if (res.ok) {
        showToast(data.message || "Test bildirishnoma yuborildi!");
        if (Notification.permission === 'granted') {
          new Notification("Brainsta AI Eslatmasi", {
            body: "Spaced Repetition: Bugungi so'zlaringizni takrorlash vaqti keldi!",
            icon: '/favicon.ico'
          });
        }
      } else {
        showToast(data.error || "Xatolik yuz berdi", "error");
      }
    } catch (e: any) {
      showToast("Xatolik: " + e.message, "error");
    }
  };

  // 3. AI Autofill
  const handleAutofill = async () => {
    if (!word.trim()) {
      showToast("Avval inglizcha so'zni yozing!", "error");
      return;
    }
    setIsAutofilling(true);

    try {
      const res = await authFetch(`${BACKEND_URL}/api/ai/autofill`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ word: word.trim() })
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "AI ma'lumot topa olmadi");
      }

      const data = await res.json();
      if (data.word) setWord(data.word);
      if (data.meaning) setMeaning(data.meaning);
      if (data.example) setExample(data.example);
      showToast("AI ma'lumotlarni to'ldirdi! ✨");
    } catch (err: any) {
      showToast(err.message || "AI bilan to'ldirishda xatolik", "error");
    } finally {
      setIsAutofilling(false);
    }
  };

  // 4. Add Word Handler
  const handleAddWord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authClient.isLoggedIn()) {
      showToast("Avval tizimga kiring!", "error");
      return;
    }

    setSubmitting(true);
    try {
      const res = await authFetch(`${BACKEND_URL}/api/words`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ word, meaning, example })
      });

      if (res.ok) {
        const addedWord = await res.json();
        setWords(prev => [addedWord, ...prev]);
        showToast(`"${addedWord.word}" muvaffaqiyatli qo'shildi! ✨`);
        setWord('');
        setMeaning('');
        setExample('');
        setIsModalOpen(false);
        fetchWords();
      } else {
        const errData = await res.json();
        showToast(errData.error || "So'z saqlashda xatolik", "error");
      }
    } catch (err: any) {
      showToast("Serverga ulanishda xatolik: " + err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  // 5. Delete Word
  const handleDeleteWord = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("Haqiqatan ham bu so'zni o'chirmoqchimisiz?")) return;

    if (!authClient.isLoggedIn()) return;

    try {
      const res = await authFetch(`${BACKEND_URL}/api/words/${id}`, {
        method: 'DELETE',
      });

      if (res.ok) {
        setWords(prev => prev.filter(w => w.id !== id));
        showToast("So'z o'chirildi.");
      } else {
        showToast("So'zni o'chirishda xatolik", "error");
      }
    } catch (e) {
      showToast("Serverga ulanishda xatolik", "error");
    }
  };

  // 6. Edit Word
  const openEditModal = (w: any, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingWord(w);
    setEditMeaning(w.meaning);
    setEditExample(w.example || '');
    setIsEditModalOpen(true);
  };

  const handleUpdateWord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authClient.isLoggedIn() || !editingWord) return;

    setIsUpdating(true);
    try {
      const res = await authFetch(`${BACKEND_URL}/api/words/${editingWord.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          meaning: editMeaning,
          example: editExample
        })
      });

      if (res.ok) {
        const updated = await res.json();
        setWords(prev => prev.map(w => (w.id === updated.id ? updated : w)));
        setIsEditModalOpen(false);
        showToast("So'z muvaffaqiyatli tahrirlandi! ✅");
      } else {
        showToast("Yangilashda xatolik", "error");
      }
    } catch (e: any) {
      showToast("Serverga ulanishda xatolik", "error");
    } finally {
      setIsUpdating(false);
    }
  };

  // 7. Spaced Repetition Review
  const handleReviewWord = async (wordId: string, remembered: boolean) => {
    if (!authClient.isLoggedIn()) return;

    try {
      const res = await authFetch(`${BACKEND_URL}/api/words/${wordId}/review`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ remembered })
      });

      if (res.ok) {
        const updated = await res.json();
        setWords(prev => prev.map(w => (w.id === updated.id ? updated : w)));
        setIsFlipped(false);
        setShowMnemonic(false);

        if (stageModalWord && stageModalWord.id === wordId) {
          setStageModalWord(updated);
        }

        if (remembered) {
          showToast(`Bosqich oshirildi: ${updated.stage}/6 🚀 (${stageDayMap[updated.stage] || ''})`);
        } else {
          showToast(`Takrorlash 1-bosqichga tushirildi (Darhol).`, "error");
        }

        if (flashcardIndex < words.length - 1) {
          setFlashcardIndex(prev => prev + 1);
        } else {
          setFlashcardIndex(0);
        }
      }
    } catch (e) {
      showToast("Xatolik yuz berdi", "error");
    }
  };

  // 8. Pronunciation Audio (SpeechSynthesis)
  const playPronunciation = (text: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'en-US';
      utterance.rate = 0.88;
      window.speechSynthesis.speak(utterance);
    }
  };

  // 9. AI Quiz generator
  const loadNewQuiz = async () => {
    if (!authClient.isLoggedIn()) return showToast("Avval tizimga kiring!", "error");
    if (words.length === 0) return showToast("Avval lug'atga so'z qo'shing!", "error");

    setLoadingQuiz(true);
    setSelectedOption(null);
    setQuizSubmitted(false);
    try {
      const res = await authFetch(`${BACKEND_URL}/api/ai/quiz`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (res.ok) {
        setQuizData(data);
      } else {
        showToast(data.error || "Viktorina yuklanmadi", "error");
      }
    } catch (e: any) {
      showToast("Xatolik: " + e.message, "error");
    } finally {
      setLoadingQuiz(false);
    }
  };

  // 10. AI Story generator
  const loadNewStory = async () => {
    if (!authClient.isLoggedIn()) return showToast("Avval tizimga kiring!", "error");
    if (words.length === 0) return showToast("Avval lug'atga so'z qo'shing!", "error");

    setLoadingStory(true);
    try {
      const res = await authFetch(`${BACKEND_URL}/api/ai/story`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (res.ok) {
        setStoryData(data);
      } else {
        showToast(data.error || "Hikoya yuklanmadi", "error");
      }
    } catch (e: any) {
      showToast("Xatolik: " + e.message, "error");
    } finally {
      setLoadingStory(false);
    }
  };

  // Filtered Words for Dictionary
  const filteredWords = useMemo(() => {
    return words.filter(w => {
      const matchesSearch =
        w.word.toLowerCase().includes(searchTerm.toLowerCase()) ||
        w.meaning.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (w.example && w.example.toLowerCase().includes(searchTerm.toLowerCase()));

      if (!matchesSearch) return false;

      if (filterStage === 'due') {
        return new Date(w.nextReview || w.nextReviewAt) <= new Date();
      }
      if (filterStage === 'new') {
        return w.stage === 0 || w.stage === 1;
      }
      if (filterStage === 'mastered') {
        return w.stage >= 6;
      }
      if (filterStage.startsWith('stage_')) {
        const s = parseInt(filterStage.replace('stage_', ''), 10);
        return w.stage === s;
      }
      return true;
    });
  }, [words, searchTerm, filterStage]);

  // Tab definitions
  const tabs = [
    { id: 'dictionary', label: "Barcha Lug'at", icon: 'fa-book', count: words.length },
    { id: 'repetition', label: 'Takrorlash', icon: 'fa-arrows-rotate', badge: dueWords.length },
    { id: 'match', label: "Birlashtirish", icon: 'fa-puzzle-piece' },
    { id: 'flashcards', label: 'Kartochkalar', icon: 'fa-layer-group' },
    { id: 'quiz', label: 'AI Viktorina', icon: 'fa-wand-magic-sparkles' },
    { id: 'story', label: 'AI Hikoya', icon: 'fa-book-open' },
  ];

  // Header Render
  const renderHeader = () => (
    <header className="bg-white/80 dark:bg-dark-surface/85 backdrop-blur-md border-b border-slate-200/80 dark:border-dark-border sticky top-0 z-30 shadow-soft-sm transition-colors">
      <div className="max-w-[1400px] mx-auto px-3 sm:px-5 h-16 flex items-center justify-between gap-2">
        {/* Logo */}
        <Link href="/" className="flex items-center space-x-2 sm:space-x-3 flex-shrink-0 group">
          <div className="bg-gradient-to-tr from-brand-600 via-indigo-600 to-violet-600 text-white w-9 h-9 sm:w-10 sm:h-10 rounded-2xl flex items-center justify-center shadow-soft-sm group-hover:scale-105 transition-transform flex-shrink-0">
            <i className="fa-solid fa-brain text-base sm:text-lg"></i>
          </div>
          <div className="leading-tight">
            <h1 className="text-base sm:text-lg font-black font-display text-slate-900 dark:text-white tracking-tight flex items-center gap-1.5">
              Brainsta <span className="text-[10px] bg-brand-50 dark:bg-brand-950/80 text-brand-700 dark:text-brand-300 px-2 py-0.5 rounded-full font-extrabold border border-brand-200/60 dark:border-brand-900/60">AI</span>
            </h1>
            <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-dark-muted font-medium hidden sm:block">Spaced Repetition Platformasi</p>
          </div>
        </Link>

        {/* Navigation Tabs - Desktop Only */}
        <nav className="hidden lg:flex flex-1 mx-2 justify-center min-w-0 overflow-hidden">
          <div className="flex items-center gap-1 bg-slate-100/80 dark:bg-dark-secondary/80 p-1 rounded-2xl border border-slate-200/70 dark:border-dark-border transition-colors whitespace-nowrap overflow-x-auto no-scrollbar max-w-full">
            {tabs.map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-2.5 py-1.5 xl:px-3.5 xl:py-2 rounded-xl text-xs xl:text-sm font-bold transition-all flex items-center space-x-1.5 cursor-pointer flex-shrink-0 whitespace-nowrap select-none ${
                  activeTab === tab.id
                    ? 'bg-white dark:bg-dark-surface text-brand-600 dark:text-brand-400 shadow-soft-sm scale-[1.02]'
                    : 'text-slate-600 dark:text-dark-muted hover:text-slate-900 dark:hover:text-dark-text hover:bg-white/50 dark:hover:bg-dark-surface/50'
                }`}
              >
                <i className={`fa-solid ${tab.icon} ${activeTab === tab.id ? 'text-brand-600 dark:text-brand-400' : 'text-slate-400 dark:text-dark-muted'} text-xs xl:text-sm`}></i>
                <span className="whitespace-nowrap">{tab.label}</span>
                {Boolean(tab.badge) && (
                  <span className="bg-amber-500 text-white text-[10px] px-1.5 py-0.2 rounded-full font-black animate-pulse flex-shrink-0">
                    {tab.badge}
                  </span>
                )}
              </button>
            ))}
          </div>
        </nav>

        {/* Right Actions: [ 🔥 Streak ] [ 🔔 Notification ] [ 🌙/☀️ Theme ] [ 👤 Profile (desktop) ] */}
        <div className="flex items-center gap-2 ml-auto sm:ml-0 flex-shrink-0">
          {/* Quick Streak Indicator */}
          <button
            onClick={() => setIsStreakModalOpen(true)}
            className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 bg-amber-50/80 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 rounded-xl border border-amber-200/70 dark:border-amber-900/50 text-xs font-bold shadow-soft-sm hover:scale-105 active:scale-95 transition-all cursor-pointer"
            title="Kunlik seriya haqida ma'lumot"
          >
            <i className="fa-solid fa-fire text-amber-500 animate-bounce-subtle"></i>
            <span>{words.length > 0 ? '1 kun' : '0 kun'}</span>
          </button>

          {/* Notification Button */}
          <div ref={notifRef} className="relative">
            <button
              onClick={() => {
                setIsNotifOpen((prev) => !prev);
                if (!isNotifOpen) fetchNotifications();
              }}
              title="Bildirishnomalar va Eslatmalar"
              aria-label="Bildirishnomalar"
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-slate-600 dark:text-dark-muted hover:bg-slate-100 dark:hover:bg-dark-secondary hover:text-slate-900 dark:hover:text-dark-text transition-all relative border border-slate-200/90 dark:border-dark-border cursor-pointer shadow-soft-sm active:scale-95 bg-white/70 dark:bg-dark-surface/70"
            >
              <i className="fa-solid fa-bell text-xs sm:text-sm"></i>
              {(unreadNotifCount > 0 || dueWords.length > 0) && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 bg-rose-500 text-white text-[9px] font-black rounded-full flex items-center justify-center border-2 border-white dark:border-dark-surface animate-pulse">
                  {unreadNotifCount > 0 ? (unreadNotifCount > 9 ? '9+' : unreadNotifCount) : dueWords.length}
                </span>
              )}
            </button>

            {/* Notification Popup Modal */}
            {isNotifOpen && (
              <>
                <div
                  className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 sm:hidden animate-in fade-in duration-200"
                  onClick={() => setIsNotifOpen(false)}
                />
                <div className="fixed inset-x-3 top-16 sm:absolute sm:inset-auto sm:top-14 sm:right-0 sm:w-96 max-w-sm sm:max-w-none mx-auto sm:mx-0 bg-white dark:bg-dark-surface rounded-3xl shadow-soft-xl border border-slate-200/90 dark:border-dark-border p-0 overflow-hidden z-50 animate-in fade-in zoom-in-95 duration-200 flex flex-col max-h-[calc(100vh-5.5rem)] sm:max-h-[85vh]">
                  {/* Header */}
                  <div className="p-3.5 sm:p-4 border-b border-slate-100 dark:border-dark-border flex items-center justify-between bg-slate-50/80 dark:bg-dark-secondary/80 flex-shrink-0">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 flex items-center justify-center text-xs">
                        <i className="fa-solid fa-bell"></i>
                      </div>
                      <h3 className="font-bold text-slate-900 dark:text-dark-text text-xs sm:text-sm">
                        Bildirishnomalar
                      </h3>
                      {unreadNotifCount > 0 && (
                        <span className="px-1.5 py-0.5 text-[9px] font-black bg-brand-600 text-white rounded-full">
                          {unreadNotifCount}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {unreadNotifCount > 0 && notifTab === 'notifications' && (
                        <button
                          onClick={handleMarkAllNotifsRead}
                          className="text-[10px] font-bold text-brand-600 dark:text-brand-400 hover:underline px-2 py-1 rounded-lg hover:bg-brand-50 dark:hover:bg-brand-950/40 transition cursor-pointer"
                        >
                          Barchasi o'qildi
                        </button>
                      )}
                      <button
                        onClick={() => setIsNotifOpen(false)}
                        aria-label="Yopish"
                        className="w-7 h-7 rounded-lg text-slate-400 dark:text-dark-muted hover:text-rose-500 hover:bg-slate-200/60 dark:hover:bg-dark-border flex items-center justify-center transition cursor-pointer"
                      >
                        <i className="fa-solid fa-xmark text-sm"></i>
                      </button>
                    </div>
                  </div>

                  {/* Segmented Tab Switcher */}
                  <div className="p-2 border-b border-slate-100 dark:border-dark-border bg-white dark:bg-dark-surface flex gap-1 flex-shrink-0">
                    <button
                      onClick={() => setNotifTab('notifications')}
                      className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                        notifTab === 'notifications'
                          ? 'bg-brand-50 dark:bg-brand-950/40 text-brand-600 dark:text-brand-400 border border-brand-200/60 dark:border-brand-800/40 shadow-soft-xs'
                          : 'text-slate-500 dark:text-dark-muted hover:bg-slate-50 dark:hover:bg-dark-secondary'
                      }`}
                    >
                      <i className="fa-solid fa-envelope-open-text text-[11px]"></i>
                      <span>Xabarlar</span>
                      {unreadNotifCount > 0 && (
                        <span className="w-2 h-2 rounded-full bg-rose-500"></span>
                      )}
                    </button>
                    <button
                      onClick={() => setNotifTab('due')}
                      className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                        notifTab === 'due'
                          ? 'bg-brand-50 dark:bg-brand-950/40 text-brand-600 dark:text-brand-400 border border-brand-200/60 dark:border-brand-800/40 shadow-soft-xs'
                          : 'text-slate-500 dark:text-dark-muted hover:bg-slate-50 dark:hover:bg-dark-secondary'
                      }`}
                    >
                      <i className="fa-solid fa-fire text-[11px]"></i>
                      <span>Takrorlash</span>
                      {dueWords.length > 0 && (
                        <span className="px-1.5 py-0.2 bg-amber-500 text-white rounded-full text-[9px] font-black">
                          {dueWords.length}
                        </span>
                      )}
                    </button>
                  </div>

                  {/* Body Content */}
                  <div className="p-3 sm:p-4 space-y-3 overflow-y-auto flex-1">
                    {notifTab === 'notifications' ? (
                      <div>
                        {loadingNotifs ? (
                          <div className="py-8 flex flex-col items-center justify-center text-slate-400 dark:text-dark-muted gap-2">
                            <i className="fa-solid fa-circle-notch fa-spin text-xl text-brand-600"></i>
                            <span className="text-xs">Yuklanmoqda...</span>
                          </div>
                        ) : notifications.length === 0 ? (
                          <div className="py-8 text-center space-y-2">
                            <div className="w-12 h-12 bg-slate-50 dark:bg-dark-secondary text-slate-400 dark:text-dark-muted rounded-2xl flex items-center justify-center mx-auto text-xl mb-2">
                              <i className="fa-regular fa-bell-slash"></i>
                            </div>
                            <p className="font-bold text-slate-800 dark:text-dark-text text-xs sm:text-sm">Yangi bildirishnomalar yo'q</p>
                            <p className="text-[11px] text-slate-400 dark:text-dark-muted max-w-xs mx-auto">Admin javoblari va muhim tizim yangiliklari shu yerda ko'rinadi.</p>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {notifications.map((notif) => {
                              const isSupport = notif.type === 'SUPPORT_REPLY' || notif.type === 'TICKET_RESOLVED' || !!notif.ticketId;
                              return (
                                <div
                                  key={notif.id}
                                  onClick={() => handleNotificationClick(notif)}
                                  className={`p-3 rounded-2xl border transition-all cursor-pointer relative ${
                                    !notif.isRead
                                      ? 'bg-brand-50/40 dark:bg-brand-950/20 border-brand-200/80 dark:border-brand-800/60 shadow-soft-xs hover:border-brand-400'
                                      : 'bg-white dark:bg-dark-secondary/50 border-slate-100 dark:border-dark-border hover:bg-slate-50 dark:hover:bg-dark-secondary'
                                  }`}
                                >
                                  <div className="flex items-start gap-3">
                                    <div
                                      className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs flex-shrink-0 ${
                                        notif.type === 'TICKET_RESOLVED'
                                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                                          : isSupport
                                          ? 'bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400'
                                          : 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                                      }`}
                                    >
                                      <i
                                        className={`fa-solid ${
                                          notif.type === 'TICKET_RESOLVED'
                                            ? 'fa-circle-check'
                                            : isSupport
                                            ? 'fa-comments'
                                            : 'fa-bell'
                                        }`}
                                      ></i>
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center justify-between gap-1">
                                        <h4 className="text-xs font-bold text-slate-900 dark:text-dark-text truncate">
                                          {notif.title}
                                        </h4>
                                        <div className="flex items-center gap-1.5 flex-shrink-0">
                                          {!notif.isRead && (
                                            <span className="w-2 h-2 rounded-full bg-brand-600 animate-pulse"></span>
                                          )}
                                          <button
                                            type="button"
                                            onClick={(e) => handleDeleteNotification(notif.id, e)}
                                            title="O'chirish"
                                            className="w-5 h-5 rounded-md text-slate-400 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-dark-border flex items-center justify-center transition cursor-pointer"
                                          >
                                            <i className="fa-solid fa-xmark text-[10px]"></i>
                                          </button>
                                        </div>
                                      </div>
                                      <p className="text-[11px] text-slate-600 dark:text-dark-muted mt-0.5 line-clamp-2">
                                        {notif.message}
                                      </p>
                                      {isSupport && (
                                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-brand-600 dark:text-brand-400 mt-1.5 hover:underline">
                                          <i className="fa-solid fa-up-right-from-square text-[9px]"></i> Chatni ochish
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {/* Web Push Notification Row */}
                        <div className="flex items-center justify-between gap-2 p-3 bg-slate-50 dark:bg-dark-secondary rounded-2xl border border-slate-100 dark:border-dark-border">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-8 h-8 rounded-xl bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 flex items-center justify-center text-xs flex-shrink-0">
                              <i className="fa-solid fa-satellite-dish"></i>
                            </div>
                            <span className="text-xs font-bold text-slate-800 dark:text-dark-text truncate">Web Push Eslatma</span>
                          </div>
                          <button
                            onClick={handleEnableNotification}
                            disabled={isSubscribingNotif || notifPermission === 'granted'}
                            className={`text-[11px] font-bold px-3 py-1.5 rounded-xl border transition-all cursor-pointer flex-shrink-0 active:scale-95 ${
                              notifPermission === 'granted'
                                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
                                : 'bg-brand-600 text-white border-brand-600 hover:bg-brand-700 shadow-soft-sm'
                            }`}
                          >
                            <i className={`fa-solid ${notifPermission === 'granted' ? 'fa-check' : 'fa-bell'} mr-1`}></i>
                            {notifPermission === 'granted' ? 'Yoqilgan' : isSubscribingNotif ? 'Ulanmoqda...' : 'Yoqish'}
                          </button>
                        </div>

                        {/* Due Words State */}
                        {dueWords.length > 0 ? (
                          <div className="space-y-3">
                            <div className="p-3.5 bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 rounded-2xl flex items-center gap-3">
                              <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-amber-500 to-orange-500 text-white flex items-center justify-center text-base flex-shrink-0 shadow-soft-sm">
                                <i className="fa-solid fa-fire"></i>
                              </div>
                              <div className="min-w-0 flex-1">
                                <h4 className="font-bold text-slate-900 dark:text-amber-200 text-xs sm:text-sm truncate">
                                  {dueWords.length} ta so'zni takrorlash vaqti!
                                </h4>
                                <p className="text-[11px] text-slate-500 dark:text-amber-300/70 font-medium">Bugungi oraliqli takrorlash jadvali bo'yicha.</p>
                              </div>
                            </div>

                            <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-dark-border pr-1">
                              {dueWords.slice(0, 6).map((w) => (
                                <div key={w.id} className="py-2.5 flex items-center justify-between text-xs gap-2">
                                  <span className="font-bold text-slate-800 dark:text-dark-text truncate">{w.word}</span>
                                  <span className="text-slate-500 dark:text-dark-muted truncate text-[11px] font-medium">{w.meaning}</span>
                                </div>
                              ))}
                            </div>

                            <button
                              onClick={() => {
                                setActiveTab('repetition');
                                setIsNotifOpen(false);
                              }}
                              className="w-full py-3 bg-gradient-to-r from-brand-600 to-violet-600 hover:from-brand-700 hover:to-violet-700 text-white rounded-2xl text-xs font-bold shadow-soft-md transition flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                            >
                              <i className="fa-solid fa-arrows-rotate"></i>
                              <span>Takrorlash bo'limiga o'tish</span>
                            </button>
                          </div>
                        ) : (
                          <div className="py-6 text-center space-y-2">
                            <div className="w-12 h-12 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 rounded-2xl flex items-center justify-center mx-auto text-xl mb-2">
                              <i className="fa-solid fa-circle-check"></i>
                            </div>
                            <p className="font-bold text-slate-800 dark:text-dark-text text-sm">Barcha so'zlar takrorlandi!</p>
                            <p className="text-xs text-slate-400 dark:text-dark-muted max-w-xs mx-auto">Bugungi jadval bo'yicha boshqa kechikkan so'z yo'q.</p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Theme Toggle */}
          <ThemeToggle />

          {/* Profile Button - Desktop/Tablet Only (Hidden on Mobile) */}
          <Link
            href="/profile"
            title="Profil"
            aria-label="Profil"
            className="hidden md:flex w-9 h-9 sm:w-10 sm:h-10 rounded-xl items-center justify-center text-slate-600 dark:text-dark-muted hover:bg-slate-100 dark:hover:bg-dark-secondary hover:text-slate-900 dark:hover:text-dark-text transition-all border border-slate-200/90 dark:border-dark-border cursor-pointer shadow-soft-sm active:scale-95 bg-white/70 dark:bg-dark-surface/70"
          >
            <div className="w-6 h-6 rounded-full bg-gradient-to-tr from-brand-600 to-violet-600 text-white flex items-center justify-center text-[11px] font-bold">
              {userInfo?.name ? userInfo.name.charAt(0).toUpperCase() : (userInfo?.email ? userInfo.email.charAt(0).toUpperCase() : 'U')}
            </div>
          </Link>
        </div>
      </div>
    </header>
  );

  // Motivational Gamified Interactive Stats Bar (All 4 cards are direct links)
  const renderStatsBar = () => (
    <div className="space-y-4 mb-6">
      {/* Top Welcome / Focus Card */}
      <div className="bg-gradient-to-r from-brand-900 via-indigo-900 to-violet-950 dark:from-[#0F172A] dark:via-[#1E1B4B] dark:to-[#171A2E] rounded-3xl p-4 sm:p-6 text-white shadow-soft-lg border border-white/10 relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-white/10 rounded-full text-xs font-bold text-amber-300 border border-white/10 backdrop-blur-sm">
              <i className="fa-solid fa-fire text-amber-400 animate-bounce-subtle"></i>
              <span>{userInfo?.name ? `Salom, ${userInfo.name}!` : "Xush kelibsiz!"}</span>
              <span className="text-white/40">&bull;</span>
              <span className="text-white/90">Ebbinghaus Xotira Tizimi</span>
            </div>
            <h2 className="text-lg sm:text-2xl font-black font-display tracking-tight text-white">
              {dueWords.length > 0
                ? `Bugun ${dueWords.length} ta so'zni mustahkamlash vaqti!`
                : "Bugungi barcha so'zlar mustahkamlandi! 🌟"}
            </h2>
            <p className="text-xs sm:text-sm text-indigo-200 dark:text-slate-300 font-medium">
              Ilmiy oraliqli takrorlash orqali yangi so'zlarni uzoq muddatli xotiraga o'tkazing.
            </p>
          </div>

          {/* Mastery Progress Badge */}
          <div className="bg-white/10 dark:bg-black/30 backdrop-blur-md p-3.5 sm:p-4 rounded-2xl border border-white/10 w-full md:w-auto flex items-center justify-between md:justify-start gap-4">
            <div>
              <p className="text-[10px] sm:text-xs font-bold text-indigo-200 dark:text-slate-400 uppercase tracking-wider">O'rganish Ko'rsatkichi</p>
              <div className="flex items-baseline gap-1.5 mt-0.5">
                <span className="text-2xl sm:text-3xl font-black font-display text-emerald-400">{retentionScore}%</span>
                <span className="text-xs text-white/70">Mastery</span>
              </div>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-400 text-xl flex-shrink-0">
              <i className="fa-solid fa-chart-line"></i>
            </div>
          </div>
        </div>
      </div>

      {/* 4 Interactive Clickable Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3 sm:gap-4">
        {/* 1. Total Words -> Link to Dictionary */}
        <div
          onClick={() => {
            setActiveTab('dictionary');
            setFilterStage('all');
            setSearchTerm('');
          }}
          title="Barcha lug'at ro'yxatiga o'tish"
          className="bg-white/90 dark:bg-dark-surface/90 p-4 sm:p-5 rounded-3xl border border-slate-200/80 dark:border-dark-border shadow-soft-sm flex items-center justify-between transition-all hover:scale-[1.02] hover:border-brand-400 dark:hover:border-brand-500 hover:shadow-soft-md cursor-pointer group select-none min-h-[90px] min-w-0 relative overflow-hidden"
        >
          <div className="flex items-center space-x-3 sm:space-x-3.5 min-w-0 flex-1">
            <div className="w-10 h-10 sm:w-12 sm:h-12 bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 rounded-2xl flex items-center justify-center text-base sm:text-xl font-bold flex-shrink-0 shadow-soft-sm group-hover:scale-110 transition-transform">
              <i className="fa-solid fa-book-bookmark"></i>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] sm:text-xs text-slate-500 dark:text-dark-muted font-bold flex items-center gap-1 leading-snug">
                <span className="whitespace-normal break-words">Jami Lug'at</span>
                <i className="fa-solid fa-arrow-right text-[9px] text-brand-500 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0"></i>
              </p>
              <p className="text-lg sm:text-2xl font-black font-display text-slate-900 dark:text-white leading-tight mt-0.5">{words.length}</p>
            </div>
          </div>
          <span className="text-[10px] font-bold text-brand-600 dark:text-brand-400 opacity-0 group-hover:opacity-100 transition-opacity hidden sm:inline absolute right-4 top-1/2 -translate-y-1/2 bg-white/95 dark:bg-dark-surface/95 px-1.5 py-0.5 rounded-lg shadow-soft-xs pointer-events-none">
            Ochish &rarr;
          </span>
        </div>

        {/* 2. Due Today -> Link to Repetition / Schedule */}
        <div
          onClick={() => {
            setActiveTab('repetition');
            setReviewDayFilter('all');
          }}
          title="Bugun takrorlanishi kerak bo'lgan so'zlar jadvaliga o'tish"
          className="bg-white/90 dark:bg-dark-surface/90 p-4 sm:p-5 rounded-3xl border border-slate-200/80 dark:border-dark-border shadow-soft-sm flex items-center justify-between transition-all hover:scale-[1.02] hover:border-amber-400 dark:hover:border-amber-500 hover:shadow-soft-md cursor-pointer group select-none min-h-[90px] min-w-0 relative overflow-hidden"
        >
          <div className="flex items-center space-x-3 sm:space-x-3.5 min-w-0 flex-1">
            <div className="w-10 h-10 sm:w-12 sm:h-12 bg-amber-50 dark:bg-amber-950/60 text-amber-500 dark:text-amber-400 rounded-2xl flex items-center justify-center text-base sm:text-xl font-bold flex-shrink-0 shadow-soft-sm group-hover:scale-110 transition-transform">
              <i className="fa-solid fa-clock-rotate-left"></i>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] sm:text-xs text-slate-500 dark:text-dark-muted font-bold flex items-center gap-1 leading-snug">
                <span className="whitespace-normal break-words">Bugun Takrorlash</span>
                <i className="fa-solid fa-arrow-right text-[9px] text-amber-500 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0"></i>
              </p>
              <p className="text-lg sm:text-2xl font-black font-display text-amber-600 dark:text-amber-400 leading-tight mt-0.5">{dueWords.length}</p>
            </div>
          </div>
          <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 opacity-0 group-hover:opacity-100 transition-opacity hidden sm:inline absolute right-4 top-1/2 -translate-y-1/2 bg-white/95 dark:bg-dark-surface/95 px-1.5 py-0.5 rounded-lg shadow-soft-xs pointer-events-none">
            Jadval &rarr;
          </span>
        </div>

        {/* 3. Mastered -> Link to Mastered Filter */}
        <div
          onClick={() => {
            setActiveTab('dictionary');
            setFilterStage('mastered');
          }}
          title="To'liq o'zlashtirilgan so'zlar ro'yxatiga o'tish"
          className="bg-white/90 dark:bg-dark-surface/90 p-4 sm:p-5 rounded-3xl border border-slate-200/80 dark:border-dark-border shadow-soft-sm flex items-center justify-between transition-all hover:scale-[1.02] hover:border-emerald-400 dark:hover:border-emerald-500 hover:shadow-soft-md cursor-pointer group select-none min-h-[90px] min-w-0 relative overflow-hidden"
        >
          <div className="flex items-center space-x-3 sm:space-x-3.5 min-w-0 flex-1">
            <div className="w-10 h-10 sm:w-12 sm:h-12 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-500 dark:text-emerald-400 rounded-2xl flex items-center justify-center text-base sm:text-xl font-bold flex-shrink-0 shadow-soft-sm group-hover:scale-110 transition-transform">
              <i className="fa-solid fa-trophy"></i>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] sm:text-xs text-slate-500 dark:text-dark-muted font-bold flex items-center gap-1 leading-snug">
                <span className="whitespace-normal break-words">O'zlashtirilgan</span>
                <i className="fa-solid fa-arrow-right text-[9px] text-emerald-500 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0"></i>
              </p>
              <p className="text-lg sm:text-2xl font-black font-display text-emerald-600 dark:text-emerald-400 leading-tight mt-0.5">{masteredWords.length}</p>
            </div>
          </div>
          <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 opacity-0 group-hover:opacity-100 transition-opacity hidden sm:inline absolute right-4 top-1/2 -translate-y-1/2 bg-white/95 dark:bg-dark-surface/95 px-1.5 py-0.5 rounded-lg shadow-soft-xs pointer-events-none">
            Ko'rish &rarr;
          </span>
        </div>

        {/* 4. Daily Streak -> Modal info or Match game */}
        <div
          onClick={() => setIsStreakModalOpen(true)}
          title="Kunlik seriya va motivatsiya ma'lumotlarini ochish"
          className="bg-white/90 dark:bg-dark-surface/90 p-4 sm:p-5 rounded-3xl border border-slate-200/80 dark:border-dark-border shadow-soft-sm flex items-center justify-between transition-all hover:scale-[1.02] hover:border-purple-400 dark:hover:border-purple-500 hover:shadow-soft-md cursor-pointer group select-none min-h-[90px] min-w-0 relative overflow-hidden"
        >
          <div className="flex items-center space-x-3 sm:space-x-3.5 min-w-0 flex-1">
            <div className="w-10 h-10 sm:w-12 sm:h-12 bg-purple-50 dark:bg-purple-950/60 text-purple-500 dark:text-purple-400 rounded-2xl flex items-center justify-center text-base sm:text-xl font-bold flex-shrink-0 shadow-soft-sm group-hover:scale-110 transition-transform">
              <i className="fa-solid fa-fire"></i>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] sm:text-xs text-slate-500 dark:text-dark-muted font-bold flex items-center gap-1 leading-snug">
                <span className="whitespace-normal break-words">Kunlik Streak</span>
                <i className="fa-solid fa-circle-info text-[9px] text-purple-500 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0"></i>
              </p>
              <p className="text-lg sm:text-2xl font-black font-display text-purple-600 dark:text-purple-400 leading-tight mt-0.5">{words.length > 0 ? '1 kun' : '0 kun'}</p>
            </div>
          </div>
          <span className="text-[10px] font-bold text-purple-600 dark:text-purple-400 opacity-0 group-hover:opacity-100 transition-opacity hidden sm:inline absolute right-4 top-1/2 -translate-y-1/2 bg-white/95 dark:bg-dark-surface/95 px-1.5 py-0.5 rounded-lg shadow-soft-xs pointer-events-none">
            Batafsil &rarr;
          </span>
        </div>
      </div>
    </div>
  );

  // Tab 1: Dictionary Section
  const renderDictionary = () => (
    <div className="space-y-4">
      {/* Filters & Actions Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Search Bar */}
        <div className="relative flex-1 max-w-lg">
          <i className="fa-solid fa-magnifying-glass absolute left-4 top-3.5 text-slate-400 dark:text-dark-muted text-xs"></i>
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder="So'z, ma'nosi yoki misol orqali qidiring..."
            className="w-full pl-11 pr-9 py-2.5 bg-white/90 dark:bg-dark-surface border border-slate-200/80 dark:border-dark-border rounded-2xl text-xs sm:text-sm text-slate-900 dark:text-dark-text placeholder:text-slate-400 dark:placeholder:text-dark-muted focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 shadow-soft-sm font-medium transition-all"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              title="Qidiruvni tozalash"
              className="absolute right-3.5 top-3 text-slate-400 hover:text-slate-600 dark:hover:text-dark-text text-xs p-0.5"
            >
              <i className="fa-solid fa-circle-xmark"></i>
            </button>
          )}
        </div>

        {/* Filter Controls */}
        <div className="flex items-center gap-2.5">
          <select
            value={filterStage}
            onChange={e => setFilterStage(e.target.value)}
            aria-label="Holatlar bo'yicha filter"
            className="px-3.5 py-2.5 bg-white/90 dark:bg-dark-surface border border-slate-200/80 dark:border-dark-border rounded-2xl text-xs sm:text-sm font-bold text-slate-800 dark:text-dark-text shadow-soft-sm outline-none cursor-pointer transition-colors truncate"
          >
            <option value="all">Barcha holatlar ({words.length})</option>
            <option value="due">🔥 Bugun takrorlash ({dueWords.length})</option>
            <option value="stage_1">1-Bosqich: 1-Soat ({countStage1})</option>
            <option value="stage_2">2-Bosqich: 1-Kun ({countStage2})</option>
            <option value="stage_3">3-Bosqich: 3-Kun ({countStage3})</option>
            <option value="stage_4">4-Bosqich: 7-Kun ({countStage4})</option>
            <option value="stage_5">5-Bosqich: 14-Kun ({countStage5})</option>
            <option value="stage_6">6-Bosqich: 30-Kun ({countStage6})</option>
            <option value="mastered">🏆 O'zlashtirilgan ({masteredWords.length})</option>
          </select>

          {/* Add Word Desktop Button */}
          <button
            onClick={() => setIsModalOpen(true)}
            className="hidden sm:flex px-4 py-2.5 bg-gradient-to-r from-brand-600 to-violet-600 hover:from-brand-700 hover:to-violet-700 text-white rounded-2xl text-xs sm:text-sm font-bold shadow-soft-md items-center space-x-2 transition active:scale-95 cursor-pointer flex-shrink-0"
          >
            <i className="fa-solid fa-plus text-xs"></i>
            <span>Yangi so'z</span>
          </button>
        </div>
      </div>

      {/* Words List */}
      {loading ? (
        <div className="bg-white/90 dark:bg-dark-surface rounded-3xl border border-slate-200/80 dark:border-dark-border p-14 text-center shadow-soft-sm">
          <i className="fa-solid fa-circle-notch fa-spin text-3xl text-brand-600 dark:text-brand-400 mb-3 block"></i>
          <p className="text-sm font-semibold text-slate-500 dark:text-dark-muted">Lug'at yuklanmoqda...</p>
        </div>
      ) : filteredWords.length === 0 ? (
        <div className="bg-white/90 dark:bg-dark-surface rounded-3xl border border-slate-200/80 dark:border-dark-border p-12 sm:p-16 text-center shadow-soft-sm space-y-4">
          <div className="w-16 h-16 bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 rounded-3xl flex items-center justify-center mx-auto text-2xl sm:text-3xl shadow-soft-sm">
            <i className="fa-solid fa-book-open"></i>
          </div>
          <h3 className="text-base sm:text-lg font-black font-display text-slate-900 dark:text-white">
            {words.length === 0 ? "Lug'atingiz hali bo'sh" : "Qidiruv bo'yicha so'z topilmadi"}
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-dark-muted max-w-md mx-auto">
            {words.length === 0
              ? "Yangi inglizcha so'z qo'shing va AI sizga tarjima hamda misol topishga yordam beradi."
              : "Boshqa so'z kiriting yoki filtrlarni tozalang."}
          </p>
          {words.length === 0 && (
            <button
              onClick={() => setIsModalOpen(true)}
              className="px-6 py-3 bg-gradient-to-r from-brand-600 to-violet-600 text-white rounded-2xl text-xs sm:text-sm font-bold shadow-soft-md hover:opacity-95 transition cursor-pointer"
            >
              + Birinchi so'zni qo'shish
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Mobile Word Cards View */}
          <div className="md:hidden space-y-3">
            {filteredWords.map(w => {
              const isDue = new Date(w.nextReview || w.nextReviewAt) <= new Date();
              return (
                <div
                  key={w.id}
                  className="bg-white/95 dark:bg-dark-surface p-4 rounded-3xl border border-slate-200/80 dark:border-dark-border shadow-soft-sm space-y-2.5 transition-all"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <h4 className="text-lg font-black font-display text-slate-900 dark:text-white tracking-tight">{w.word}</h4>
                      <button
                        onClick={e => playPronunciation(w.word, e)}
                        title="Talaffuzni tinglash"
                        aria-label={`Talaffuz: ${w.word}`}
                        className="w-7 h-7 rounded-xl bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 hover:scale-110 flex items-center justify-center text-xs transition flex-shrink-0 cursor-pointer active:scale-95"
                      >
                        <i className="fa-solid fa-volume-high"></i>
                      </button>
                      {w.cefr && (
                        <span className="text-[10px] font-extrabold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 rounded-lg border border-indigo-100 dark:border-indigo-900/60">
                          {w.cefr}
                        </span>
                      )}
                    </div>

                    {/* Interactive Stage Button (Mobile) */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setStageModalWord(w);
                      }}
                      title="Bosqich ma'lumotlarini ko'rish uchun bosing"
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-2xl text-[10px] font-bold border transition-all cursor-pointer hover:scale-105 active:scale-95 shadow-soft-sm ${
                        isDue
                          ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800/80 animate-pulse'
                          : w.stage >= 6
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800/80'
                          : 'bg-slate-100/90 dark:bg-dark-secondary text-slate-700 dark:text-dark-muted border-slate-300/80 dark:border-dark-border'
                      }`}
                    >
                      <i className="fa-solid fa-circle-info text-[9px] text-brand-500"></i>
                      <span>{w.stage}-bosqich</span>
                      <span className="opacity-60 underline text-[9px]">ko'rish</span>
                    </button>
                  </div>

                  <p className="text-sm font-bold text-brand-700 dark:text-brand-400">{w.meaning}</p>

                  {w.example && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 italic bg-slate-50 dark:bg-dark-secondary/60 p-2.5 rounded-2xl border border-slate-100 dark:border-dark-border/40">
                      "{w.example}"
                    </p>
                  )}

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-dark-border">
                    <span className="text-[11px] text-slate-400 dark:text-dark-muted font-medium flex items-center gap-1.5">
                      <i className="fa-solid fa-clock-rotate-left text-[10px]"></i>
                      {formatReviewDate(w.nextReview || w.nextReviewAt)}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={e => openEditModal(w, e)}
                        title="Tahrirlash"
                        className="w-8 h-8 rounded-xl text-slate-400 dark:text-dark-muted hover:text-brand-600 hover:bg-brand-50 dark:hover:bg-dark-secondary flex items-center justify-center transition cursor-pointer active:scale-95"
                      >
                        <i className="fa-solid fa-pen text-xs"></i>
                      </button>
                      <button
                        onClick={e => handleDeleteWord(w.id, e)}
                        title="O'chirish"
                        className="w-8 h-8 rounded-xl text-slate-400 dark:text-dark-muted hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center justify-center transition cursor-pointer active:scale-95"
                      >
                        <i className="fa-solid fa-trash text-xs"></i>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table View */}
          <div className="hidden md:block w-full bg-white/95 dark:bg-dark-surface border border-slate-200/80 dark:border-dark-border rounded-3xl shadow-soft-sm overflow-hidden transition-colors">
            <div className="w-full overflow-x-auto no-scrollbar">
              <table className="w-full text-left border-collapse min-w-[760px]">
                <thead>
                  <tr className="bg-slate-50/80 dark:bg-dark-secondary/80 border-b border-slate-200/80 dark:border-dark-border text-xs uppercase font-extrabold text-slate-500 dark:text-dark-muted tracking-wider">
                    <th className="px-4 py-3.5 w-[22%] whitespace-nowrap"><span className="text-brand-500 mr-2">●</span>1. SO'Z (WORD)</th>
                    <th className="px-4 py-3.5 w-[23%] whitespace-nowrap"><span className="text-violet-500 mr-2">●</span>2. MA'NOSI (MEANING)</th>
                    <th className="px-4 py-3.5 w-[33%] whitespace-nowrap"><span className="text-emerald-500 mr-2">●</span>3. MISOL (EXAMPLE)</th>
                    <th className="px-4 py-3.5 text-center whitespace-nowrap w-[14%]">BOSQICH / INTERVAL</th>
                    <th className="px-4 py-3.5 text-center whitespace-nowrap w-[8%]">AMALLAR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-dark-border">
                  {filteredWords.map(w => {
                    const isDue = new Date(w.nextReview || w.nextReviewAt) <= new Date();
                    return (
                      <tr key={w.id} className="hover:bg-slate-50/70 dark:hover:bg-dark-secondary/50 transition">
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2 font-black font-display text-slate-900 dark:text-white text-base">
                            <span className="truncate max-w-[150px]">{w.word}</span>
                            <button
                              onClick={e => playPronunciation(w.word, e)}
                              title="Talaffuzni tinglash"
                              className="w-7 h-7 rounded-xl bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 hover:scale-110 flex items-center justify-center text-xs transition cursor-pointer flex-shrink-0"
                            >
                              <i className="fa-solid fa-volume-high"></i>
                            </button>
                            {w.cefr && (
                              <span className="text-[10px] font-extrabold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 rounded-lg border border-indigo-100 dark:border-indigo-900/60 flex-shrink-0">
                                {w.cefr}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-brand-700 dark:text-brand-300 text-sm font-bold break-words">{w.meaning}</td>
                        <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300 text-xs sm:text-sm italic break-words">
                          {w.example ? `"${w.example}"` : <span className="text-slate-300 dark:text-slate-600">—</span>}
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          {/* Interactive Stage Info Pill Button */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setStageModalWord(w);
                            }}
                            title="Xotira bosqichi va takrorlash tafsilotlarini ko'rish uchun bosing"
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-2xl text-xs font-bold border transition-all cursor-pointer hover:scale-105 active:scale-95 shadow-soft-sm whitespace-nowrap ${
                              isDue
                                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800/80 animate-pulse hover:bg-amber-100'
                                : w.stage >= 6
                                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800/80 hover:bg-emerald-100'
                                : 'bg-slate-100/90 dark:bg-dark-secondary text-slate-700 dark:text-dark-muted border-slate-300/80 dark:border-dark-border hover:bg-slate-200/80 hover:text-slate-900'
                            }`}
                          >
                            <i className="fa-solid fa-circle-info text-[11px] text-brand-500"></i>
                            <span>{stageDayMap[w.stage] || `${w.stage}-bosqich`}</span>
                            <span className="text-[10px] font-medium opacity-60 underline ml-0.5">ko'rish</span>
                          </button>
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          <div className="flex items-center justify-center space-x-1">
                            <button
                              onClick={e => openEditModal(w, e)}
                              title="Tahrirlash"
                              className="p-2 text-slate-400 dark:text-dark-muted hover:text-brand-600 rounded-xl hover:bg-brand-50 dark:hover:bg-dark-secondary transition cursor-pointer"
                            >
                              <i className="fa-solid fa-pen text-xs"></i>
                            </button>
                            <button
                              onClick={e => handleDeleteWord(w.id, e)}
                              title="O'chirish"
                              className="p-2 text-slate-400 dark:text-dark-muted hover:text-rose-500 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/30 transition cursor-pointer"
                            >
                              <i className="fa-solid fa-trash text-xs"></i>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );

  // Tab 2: Spaced Repetition Roadmap & Practice
  const renderRepetition = () => (
    <div className="space-y-5 sm:space-y-6">
      {/* Ebbinghaus Interactive Banner */}
      <div className="bg-gradient-to-r from-[#141B2D] via-[#1E2746] to-[#251A4A] rounded-3xl p-5 sm:p-8 text-white shadow-soft-lg border border-white/10 relative overflow-hidden">
        <div className="relative z-10 max-w-4xl space-y-3">
          <div className="flex items-center gap-2">
            <span className="px-3 py-1 bg-amber-400/20 text-amber-300 border border-amber-400/30 text-[11px] font-black uppercase tracking-wider rounded-full flex items-center gap-1.5 backdrop-blur-sm">
              <i className="fa-solid fa-brain"></i> Ebbinghaus Xotira Qonuniyati
            </span>
          </div>
          <h2 className="text-lg sm:text-2xl lg:text-3xl font-black font-display leading-tight text-white">
            1, 2, 3, 7, 14 va 30-Kunlik Ilmiy Oraliqli Takrorlash
          </h2>
          <p className="text-indigo-200 dark:text-slate-300 text-xs sm:text-sm leading-relaxed">
            Inson xotirasi yangi so'zni dastlabki soatlarda 70% unutadi. Quyidagi 6 bosqichli takrorlash orqali unutilish ehtimoli 5% dan ham pasayadi:
          </p>
          
          {/* 6 Interval Stepper */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-[11px] font-medium pt-2">
            <div className="bg-white/10 p-2.5 rounded-2xl border border-white/10">
              <p className="font-bold text-amber-300">1-bosqich</p>
              <p className="text-white/80 text-[10px]">1 soatdan keyin</p>
            </div>
            <div className="bg-white/10 p-2.5 rounded-2xl border border-white/10">
              <p className="font-bold text-amber-300">2-bosqich</p>
              <p className="text-white/80 text-[10px]">1 kundan keyin</p>
            </div>
            <div className="bg-white/10 p-2.5 rounded-2xl border border-white/10">
              <p className="font-bold text-amber-300">3-bosqich</p>
              <p className="text-white/80 text-[10px]">3 kundan keyin</p>
            </div>
            <div className="bg-white/10 p-2.5 rounded-2xl border border-white/10">
              <p className="font-bold text-amber-300">4-bosqich</p>
              <p className="text-white/80 text-[10px]">7 kundan keyin (1 h)</p>
            </div>
            <div className="bg-white/10 p-2.5 rounded-2xl border border-white/10">
              <p className="font-bold text-amber-300">5-bosqich</p>
              <p className="text-white/80 text-[10px]">14 kundan keyin (2 h)</p>
            </div>
            <div className="bg-white/10 p-2.5 rounded-2xl border border-white/10">
              <p className="font-bold text-emerald-300">6-bosqich 👑</p>
              <p className="text-white/80 text-[10px]">30 kundan keyin (1 oy)</p>
            </div>
          </div>
        </div>
        <i className="fa-solid fa-chart-line absolute right-[-20px] bottom-[-20px] text-[160px] text-white/5 pointer-events-none"></i>
      </div>

      {/* Kunlik Filtrlangan Takrorlash */}
      <div className="bg-white/95 dark:bg-dark-surface rounded-3xl border border-slate-200/80 dark:border-dark-border p-5 sm:p-7 shadow-soft-sm space-y-5">
        {/* Interval Filter Pills */}
        <div className="flex space-x-2 overflow-x-auto pb-2 border-b border-slate-100 dark:border-dark-border no-scrollbar">
          <button
            onClick={() => setReviewDayFilter('all')}
            className={`px-4 py-2 rounded-2xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer active:scale-95 flex-shrink-0 ${
              reviewDayFilter === 'all'
                ? 'bg-gradient-to-r from-brand-600 to-violet-600 text-white shadow-soft-md'
                : 'bg-slate-100 dark:bg-dark-secondary border border-slate-200/80 dark:border-dark-border text-slate-700 dark:text-dark-text hover:bg-slate-200/70'
            }`}
          >
            <span>🔥 Bugun</span>
            <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-white/20 font-black">
              {countDueAll}
            </span>
          </button>

          {[
            { id: 1, label: '1-Bosqich (1 soat)', count: countStage1 },
            { id: 2, label: '2-Bosqich (1 kun)', count: countStage2 },
            { id: 3, label: '3-Bosqich (3 kun)', count: countStage3 },
            { id: 4, label: '4-Bosqich (7 kun)', count: countStage4 },
            { id: 5, label: '5-Bosqich (14 kun)', count: countStage5 },
            { id: 6, label: '6-Bosqich (30 kun)', count: countStage6 },
          ].map(day => (
            <button
              key={day.id}
              onClick={() => setReviewDayFilter(day.id)}
              className={`px-4 py-2 rounded-2xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer active:scale-95 flex-shrink-0 ${
                reviewDayFilter === day.id
                  ? 'bg-gradient-to-r from-brand-600 to-violet-600 text-white shadow-soft-md'
                  : 'bg-slate-100 dark:bg-dark-secondary border border-slate-200/80 dark:border-dark-border text-slate-700 dark:text-dark-text hover:bg-slate-200/70'
              }`}
            >
              <span>{day.label}</span>
              <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-slate-200 dark:bg-dark-surface text-slate-700 dark:text-dark-muted font-bold">
                {day.count}
              </span>
            </button>
          ))}
        </div>

        {/* Section Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-black font-display text-slate-900 dark:text-white text-base sm:text-lg flex items-center gap-2">
              <span>
                {reviewDayFilter === 'all'
                  ? '🔥 Bugun Takrorlanishi Kerak Bo\'lgan So\'zlar'
                  : `${stageDayMap[reviewDayFilter]} toifasidagi so'zlar`}
              </span>
              <span className="px-2.5 py-0.5 bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 font-extrabold text-xs rounded-full border border-brand-200/70 dark:border-brand-900/60">
                {filteredRepetitionWords.length} ta so'z
              </span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-dark-muted mt-0.5 font-medium">
              Har bir so'z bo'yicha xotirangizni sinab ko'ring va bosqichni oshiring.
            </p>
          </div>

          {filteredRepetitionWords.length > 0 && (
            <button
              onClick={() => setActiveTab('flashcards')}
              className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold rounded-2xl shadow-soft-sm transition flex items-center gap-1.5 cursor-pointer active:scale-95"
            >
              <i className="fa-solid fa-layer-group"></i>
              <span>Flashcard ko'rinishida o'tish</span>
            </button>
          )}
        </div>

        {/* Repetition Word Cards */}
        {filteredRepetitionWords.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <div className="w-14 h-14 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 rounded-3xl flex items-center justify-center mx-auto text-2xl">
              <i className="fa-solid fa-circle-check"></i>
            </div>
            <h4 className="font-bold text-slate-800 dark:text-dark-text text-sm">Ushbu toifada takrorlash uchun so'z yo'q</h4>
            <p className="text-xs text-slate-400 dark:text-dark-muted max-w-sm mx-auto">
              Barcha so'zlaringiz o'z vaqtida takrorlangan. Yangi so'zlar qo'shib lug'atingizni boyitishingiz mumkin.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
            {filteredRepetitionWords.map(w => {
              const isDue = new Date(w.nextReview || w.nextReviewAt) <= new Date();
              return (
                <div
                  key={w.id}
                  className="bg-slate-50/80 dark:bg-dark-secondary/80 p-4 rounded-3xl border border-slate-200/80 dark:border-dark-border shadow-soft-sm flex flex-col justify-between space-y-3 transition-all hover:shadow-soft-md"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <h4 className="text-base font-black font-display text-slate-900 dark:text-white tracking-tight">{w.word}</h4>
                        <button
                          onClick={e => playPronunciation(w.word, e)}
                          title="Talaffuz"
                          className="w-6 h-6 rounded-lg bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 flex items-center justify-center text-xs transition active:scale-95"
                        >
                          <i className="fa-solid fa-volume-high"></i>
                        </button>
                      </div>

                      {/* Interactive Stage Info Button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setStageModalWord(w);
                        }}
                        title="Bosqich ma'lumotlarini ko'rish"
                        className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-white dark:bg-dark-surface text-slate-700 dark:text-dark-muted border border-slate-200 dark:border-dark-border hover:border-brand-400 hover:text-brand-600 transition cursor-pointer flex items-center gap-1"
                      >
                        <i className="fa-solid fa-circle-info text-[9px]"></i>
                        <span>{w.stage}-bosqich</span>
                      </button>
                    </div>

                    <p className="text-xs sm:text-sm font-bold text-brand-700 dark:text-brand-400 mt-1">{w.meaning}</p>
                    {w.example && (
                      <p className="text-xs text-slate-500 dark:text-dark-muted italic mt-2 bg-white/70 dark:bg-dark-surface/70 p-2 rounded-xl border border-slate-100 dark:border-dark-border/40">
                        "{w.example}"
                      </p>
                    )}

                    <div className="mt-3 pt-2 border-t border-slate-200/60 dark:border-dark-border flex items-center justify-between text-[11px]">
                      <span className="text-slate-400 dark:text-dark-muted">Takrorlash:</span>
                      <span className={`font-bold ${isDue ? 'text-amber-600 dark:text-amber-400 animate-pulse' : 'text-slate-600 dark:text-dark-muted'}`}>
                        {formatReviewDate(w.nextReview || w.nextReviewAt)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-slate-200/60 dark:border-dark-border">
                    <button
                      onClick={() => handleReviewWord(w.id, false)}
                      className="flex-1 py-2.5 px-2 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-700 dark:text-rose-300 text-xs font-bold rounded-2xl transition border border-rose-200/70 dark:border-rose-900/60 cursor-pointer active:scale-95 text-center truncate shadow-soft-sm"
                    >
                      <span className="sm:hidden">Unutdim</span>
                      <span className="hidden sm:inline">Unutdim (1-kunga)</span>
                    </button>
                    <button
                      onClick={() => handleReviewWord(w.id, true)}
                      className="flex-1 py-2.5 px-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-2xl transition shadow-soft-sm cursor-pointer active:scale-95 text-center truncate"
                    >
                      <span className="sm:hidden">Esladim</span>
                      <span className="hidden sm:inline">Esladim (+1 Bosqich)</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  // Tab 3: Match Game
  const renderMatchGame = () => {
    const activeWordsList = gameWords.length > 0 ? gameWords : words.slice(0, 4);

    return (
      <div className="bg-white/95 dark:bg-dark-surface rounded-3xl border border-slate-200/80 dark:border-dark-border shadow-soft-sm p-5 sm:p-8 max-w-4xl mx-auto space-y-6 transition-colors">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-dark-border pb-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 rounded-2xl flex items-center justify-center text-2xl shadow-soft-sm">
              <i className="fa-solid fa-puzzle-piece"></i>
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-black font-display text-slate-900 dark:text-white">So'z va Ma'noni Birlashtirish</h2>
              <p className="text-xs text-slate-500 dark:text-dark-muted font-medium">Inglizcha so'zni uning to'g'ri o'zbekcha ma'nosi bilan juftlang</p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-[10px] text-slate-400 dark:text-dark-muted font-black uppercase tracking-wider">Topildi:</p>
            <p className="text-2xl sm:text-3xl font-black font-display text-emerald-600 dark:text-emerald-400">
              {matchedPairs.length} / {activeWordsList.length}
            </p>
          </div>
        </div>

        {activeWordsList.length === 0 ? (
          <div className="text-center py-12 text-slate-400 dark:text-dark-muted space-y-2">
            <i className="fa-solid fa-gamepad text-3xl mb-2 block text-slate-300 dark:text-slate-600"></i>
            <p className="font-bold text-slate-600 dark:text-dark-muted">O'yin uchun lug'atda kamida 1 ta so'z bo'lishi kerak.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 sm:gap-6">
            {/* Left: Words */}
            <div className="space-y-3">
              <h3 className="text-xs font-black text-slate-400 dark:text-dark-muted uppercase tracking-wider mb-2">
                Inglizcha So'zlar
              </h3>
              {activeWordsList.map(w => {
                const isMatched = matchedPairs.includes(w.id);
                const isSelected = selectedWord === w.id;
                const isError = errorPair?.wordId === w.id;
                return (
                  <div
                    key={w.id}
                    onClick={() => !isMatched && !errorPair && handleWordSelect(w.id)}
                    className={`w-full p-4 rounded-2xl font-bold text-sm sm:text-base text-left transition-all flex items-center justify-between border-2 select-none ${
                      isMatched
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-400 dark:border-emerald-700 opacity-75 shadow-soft-sm cursor-not-allowed'
                        : isError
                        ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-500 shadow-soft-md animate-shake cursor-not-allowed'
                        : isSelected
                        ? 'bg-brand-50 dark:bg-brand-950/50 text-brand-700 dark:text-brand-300 border-brand-500 shadow-glow-brand scale-[1.02] cursor-pointer'
                        : 'bg-slate-50 dark:bg-dark-secondary text-slate-800 dark:text-dark-text border-slate-200 dark:border-dark-border hover:border-brand-400 hover:bg-white dark:hover:bg-dark-surface cursor-pointer'
                    }`}
                  >
                    <span className="truncate pr-2 font-display">{w.word}</span>
                    <button
                      type="button"
                      title="Talaffuz"
                      onClick={(e) => {
                        e.stopPropagation();
                        playPronunciation(w.word, e);
                      }}
                      className="w-8 h-8 rounded-xl bg-white dark:bg-dark-surface text-slate-500 hover:text-brand-600 flex items-center justify-center text-xs transition border border-slate-200 dark:border-dark-border"
                    >
                      <i className="fa-solid fa-volume-high"></i>
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Right: Meanings */}
            <div className="space-y-3">
              <h3 className="text-xs font-black text-slate-400 dark:text-dark-muted uppercase tracking-wider mb-2">
                O'zbekcha Ma'nolari
              </h3>
              {shuffledMeanings.map(m => {
                const isMatched = matchedPairs.includes(m.id);
                const isSelected = selectedMeaning === m.id;
                const isError = errorPair?.meaningId === m.id;
                return (
                  <button
                    key={m.id}
                    disabled={isMatched || Boolean(errorPair)}
                    onClick={() => handleMeaningSelect(m.id)}
                    className={`w-full p-4 rounded-2xl font-bold text-xs sm:text-sm text-center transition-all border-2 cursor-pointer ${
                      isMatched
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-400 dark:border-emerald-700 opacity-75 shadow-soft-sm cursor-not-allowed'
                        : isError
                        ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-500 shadow-soft-md animate-shake cursor-not-allowed'
                        : isSelected
                        ? 'bg-brand-50 dark:bg-brand-950/50 text-brand-700 dark:text-brand-300 border-brand-500 shadow-glow-brand scale-[1.02]'
                        : 'bg-slate-50 dark:bg-dark-secondary text-slate-800 dark:text-dark-text border-slate-200 dark:border-dark-border hover:border-brand-400 hover:bg-white dark:hover:bg-dark-surface'
                    }`}
                  >
                    {m.meaning}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="pt-4 border-t border-slate-100 dark:border-dark-border flex justify-center">
          <button
            onClick={() => initMatchGame()}
            className="px-6 py-3 bg-slate-100 dark:bg-dark-secondary hover:bg-slate-200 text-slate-800 dark:text-dark-text font-bold text-xs sm:text-sm rounded-2xl transition flex items-center gap-2 active:scale-95 cursor-pointer shadow-soft-sm"
          >
            <i className="fa-solid fa-shuffle text-brand-600 dark:text-brand-400"></i> Qaytadan Aralashtirish
          </button>
        </div>
      </div>
    );
  };

  // Tab 4: 3D Flashcards
  const renderFlashcards = () => {
    if (words.length === 0) {
      return (
        <div className="bg-white/95 dark:bg-dark-surface rounded-3xl border border-slate-200/80 dark:border-dark-border p-16 text-center max-w-xl mx-auto shadow-soft-sm space-y-3">
          <i className="fa-solid fa-layer-group text-4xl text-slate-300 dark:text-slate-600 mb-2 block"></i>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Kartochkalar uchun so'z yo'q</h3>
          <p className="text-xs text-slate-500 dark:text-dark-muted">Avval lug'atga bir nechta so'z qo'shing.</p>
        </div>
      );
    }

    const currentWord = words[flashcardIndex] || words[0];

    return (
      <div className="max-w-2xl mx-auto space-y-5">
        {/* Contextual Header */}
        <div className="flex items-center justify-between border-b border-slate-200/70 dark:border-dark-border pb-3 px-1">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 rounded-2xl flex items-center justify-center text-lg shadow-soft-sm">
              <i className="fa-solid fa-layer-group"></i>
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black font-display text-slate-900 dark:text-white">
                3D So'z Kartochkalari
              </h2>
              <p className="text-xs text-slate-500 dark:text-dark-muted">
                Kartani aylantiring va o'z xotirangizni sinab ko'ring
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between px-2">
          <span className="text-xs sm:text-sm font-black text-slate-600 dark:text-dark-muted">
            Karta: {flashcardIndex + 1} / {words.length}
          </span>
          <div className="flex gap-2">
            {currentWord.mnemonic && (
              <button
                onClick={() => setShowMnemonic(!showMnemonic)}
                className="px-3.5 py-1.5 bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 text-xs font-bold rounded-2xl border border-purple-200/80 dark:border-purple-800/60 flex items-center gap-1.5 hover:bg-purple-100 transition cursor-pointer"
              >
                <i className="fa-solid fa-lightbulb text-amber-500"></i>
                <span>{showMnemonic ? 'Mnemonikani yashirish' : 'Mnemonika'}</span>
              </button>
            )}
            <button
              onClick={() => {
                setIsFlipped(false);
                setShowMnemonic(false);
                setFlashcardIndex(prev => (prev + 1) % words.length);
              }}
              className="px-3.5 py-1.5 bg-slate-100 dark:bg-dark-secondary hover:bg-slate-200 text-slate-700 dark:text-dark-text text-xs font-bold rounded-2xl transition flex items-center gap-1.5 cursor-pointer border border-slate-200 dark:border-dark-border"
            >
              <i className="fa-solid fa-forward-step"></i>
              <span>Keyingisi</span>
            </button>
          </div>
        </div>

        {/* 3D Flip Card */}
        <div
          className="relative w-full min-h-[260px] sm:min-h-[320px] aspect-[4/3] sm:aspect-[16/10] cursor-pointer card-flip select-none"
          onClick={() => setIsFlipped(!isFlipped)}
        >
          <div className={`absolute inset-0 w-full h-full card-inner shadow-soft-xl rounded-3xl ${isFlipped ? 'flipped' : ''}`}>
            {/* Front Side */}
            <div className="absolute inset-0 w-full h-full card-front bg-white/95 dark:bg-dark-surface rounded-3xl border-2 border-slate-200/90 dark:border-dark-border flex flex-col items-center justify-between p-6 sm:p-9 text-center transition-colors">
              <span className="px-3.5 py-1 bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 font-extrabold text-[11px] sm:text-xs rounded-full border border-brand-200/70 dark:border-brand-900/60">
                {stageDayMap[currentWord.stage] || `${currentWord.stage}-bosqich`}
              </span>

              <div className="w-full space-y-2">
                <h2 className="flashcard-word font-black font-display text-slate-900 dark:text-white tracking-tight">
                  {currentWord.word}
                </h2>
                {currentWord.cefr && (
                  <span className="text-xs font-bold text-slate-400 bg-slate-100 dark:bg-dark-secondary px-2.5 py-0.5 rounded-lg border border-slate-200 dark:border-dark-border">
                    Level: {currentWord.cefr}
                  </span>
                )}
              </div>

              <div className="flex items-center space-x-3">
                <button
                  onClick={e => playPronunciation(currentWord.word, e)}
                  title="Talaffuz"
                  className="w-11 h-11 rounded-2xl bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 hover:scale-110 flex items-center justify-center text-lg transition shadow-soft-sm cursor-pointer"
                >
                  <i className="fa-solid fa-volume-high"></i>
                </button>
                <p className="text-xs text-slate-400 dark:text-dark-muted">
                  Tarjimani ko'rish uchun bosing <i className="fa-solid fa-rotate mr-1"></i>
                </p>
              </div>
            </div>

            {/* Back Side */}
            <div className="absolute inset-0 w-full h-full card-back bg-gradient-to-tr from-[#0F172A] via-[#1E1B4B] to-[#1E293B] text-white rounded-3xl flex flex-col items-center justify-between p-6 sm:p-9 text-center shadow-2xl border-2 border-indigo-950">
              <span className="text-xs font-bold text-amber-300 uppercase tracking-widest bg-white/10 px-3 py-1 rounded-full border border-white/10">
                O'zbekcha Tarjimasi
              </span>

              <div className="space-y-3 max-w-md mx-auto">
                <h2 className="text-2xl sm:text-4xl font-black font-display text-amber-100">{currentWord.meaning}</h2>
                {currentWord.example && (
                  <p className="text-xs sm:text-sm text-slate-200 italic bg-white/10 p-3.5 rounded-2xl backdrop-blur-md border border-white/10">
                    "{currentWord.example}"
                  </p>
                )}
              </div>

              <p className="text-xs text-white/50">Bilasizmi yoki unutdingizmi?</p>
            </div>
          </div>
        </div>

        {/* Mnemonic Expand */}
        {showMnemonic && currentWord.mnemonic && (
          <div className="p-4 bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 text-purple-900 dark:text-purple-200 rounded-2xl text-xs sm:text-sm font-medium animate-in fade-in slide-in-from-top-2">
            <span className="font-bold flex items-center gap-1 mb-1">
              <i className="fa-solid fa-wand-magic-sparkles text-purple-600 dark:text-purple-400"></i> AI Mnemonik maslahat:
            </span>
            {currentWord.mnemonic}
          </div>
        )}

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <button
            onClick={() => handleReviewWord(currentWord.id, false)}
            className="w-full py-3.5 px-3 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-700 dark:text-rose-300 font-bold rounded-2xl border border-rose-200/80 dark:border-rose-900/60 transition flex items-center justify-center gap-2 active:scale-95 cursor-pointer text-xs sm:text-sm shadow-soft-sm"
          >
            <i className="fa-solid fa-xmark text-base"></i>
            <span>Eslay olmadim</span>
          </button>
          <button
            onClick={() => handleReviewWord(currentWord.id, true)}
            className="w-full py-3.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl shadow-soft-md transition flex items-center justify-center gap-2 active:scale-95 cursor-pointer text-xs sm:text-sm"
          >
            <i className="fa-solid fa-check text-base"></i>
            <span>Bilaman (+1)</span>
          </button>
        </div>
      </div>
    );
  };

  // Tab 5: AI Quiz
  const renderQuiz = () => (
    <div className="max-w-3xl mx-auto bg-white/95 dark:bg-dark-surface rounded-3xl border border-slate-200/80 dark:border-dark-border shadow-soft-sm p-6 sm:p-8 space-y-6 transition-colors">
      <div className="flex items-center justify-between border-b border-slate-100 dark:border-dark-border pb-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400 rounded-2xl flex items-center justify-center text-2xl shadow-soft-sm">
            <i className="fa-solid fa-wand-magic-sparkles"></i>
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-black font-display text-slate-900 dark:text-white">AI Intelligent Quiz</h2>
            <p className="text-xs text-slate-500 dark:text-dark-muted font-medium">AI orqali shaxsiy lug'atingiz asosida savollar</p>
          </div>
        </div>
        <button
          onClick={loadNewQuiz}
          disabled={loadingQuiz}
          className="px-4 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white font-bold text-xs sm:text-sm rounded-2xl shadow-soft-sm transition flex items-center gap-2 disabled:opacity-50 cursor-pointer"
        >
          <i className={`fa-solid ${loadingQuiz ? 'fa-spinner fa-spin' : 'fa-arrows-rotate'}`}></i>
          <span>{loadingQuiz ? 'Tuzilmoqda...' : 'Yangi AI Test'}</span>
        </button>
      </div>

      {!quizData && !loadingQuiz && (
        <div className="text-center py-12 space-y-3">
          <i className="fa-solid fa-brain text-4xl text-purple-300 dark:text-purple-800 block"></i>
          <h3 className="font-bold text-slate-800 dark:text-dark-text text-sm">AI sizning lug'atingizdan savol tayyorlab beradi</h3>
          <button
            onClick={loadNewQuiz}
            className="px-6 py-3 bg-purple-600 text-white font-bold text-xs sm:text-sm rounded-2xl shadow-soft-md hover:bg-purple-700 cursor-pointer"
          >
            Testni Boshlash
          </button>
        </div>
      )}

      {loadingQuiz && (
        <div className="py-16 text-center text-purple-600 dark:text-purple-400 space-y-3">
          <i className="fa-solid fa-circle-notch fa-spin text-4xl"></i>
          <p className="text-sm font-bold text-slate-800 dark:text-dark-text">AI savol tuzmoqda...</p>
        </div>
      )}

      {quizData && !loadingQuiz && (
        <div className="space-y-6 animate-in fade-in duration-300">
          <div className="p-5 bg-purple-50/70 dark:bg-purple-950/30 border border-purple-100 dark:border-purple-900/40 rounded-3xl">
            <span className="text-[10px] font-black uppercase tracking-wider text-purple-700 dark:text-purple-300 bg-purple-100 dark:bg-purple-950/70 px-3 py-1 rounded-full inline-block mb-3 border border-purple-200 dark:border-purple-800">
              Savol
            </span>
            <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-relaxed">
              {quizData.questionText || quizData.quiz}
            </h3>
          </div>

          {quizData.options && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {quizData.options.map((opt: string, idx: number) => {
                const isSelected = selectedOption === opt;
                const isCorrect = opt === quizData.correctAnswer;
                let btnStyle = 'bg-slate-50 dark:bg-dark-secondary border-slate-200 dark:border-dark-border text-slate-800 dark:text-dark-text hover:border-purple-400 hover:bg-purple-50/40';

                if (quizSubmitted) {
                  if (isCorrect) btnStyle = 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-800 dark:text-emerald-300 font-bold';
                  else if (isSelected && !isCorrect) btnStyle = 'bg-rose-50 dark:bg-rose-950/50 border-rose-400 text-rose-700 dark:text-rose-300';
                } else if (isSelected) {
                  btnStyle = 'bg-purple-50 dark:bg-purple-950/50 border-purple-500 text-purple-800 dark:text-purple-200 font-bold shadow-soft-sm';
                }

                return (
                  <button
                    key={idx}
                    disabled={quizSubmitted}
                    onClick={() => setSelectedOption(opt)}
                    className={`p-4 rounded-2xl border-2 text-left text-xs sm:text-sm font-semibold transition cursor-pointer ${btnStyle}`}
                  >
                    <span className="font-bold text-slate-400 dark:text-dark-muted mr-2">{String.fromCharCode(65 + idx)})</span>
                    {opt}
                  </button>
                );
              })}
            </div>
          )}

          {!quizSubmitted && quizData.options ? (
            <button
              disabled={!selectedOption}
              onClick={() => setQuizSubmitted(true)}
              className="w-full py-3.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white font-bold rounded-2xl text-xs sm:text-sm shadow-soft-md transition disabled:opacity-50 cursor-pointer"
            >
              Javobni Tekshirish
            </button>
          ) : quizData.options ? (
            <div className="p-5 bg-slate-50 dark:bg-dark-secondary border border-slate-200 dark:border-dark-border rounded-3xl space-y-3 animate-in fade-in">
              <div className="flex items-center gap-2">
                <i
                  className={`fa-solid ${
                    selectedOption === quizData.correctAnswer ? 'fa-circle-check text-emerald-600 text-xl' : 'fa-circle-xmark text-rose-500 text-xl'
                  }`}
                ></i>
                <span className="font-bold text-sm text-slate-900 dark:text-white">
                  {selectedOption === quizData.correctAnswer ? "To'g'ri javob! Barakalla! 🎉" : "Noto'g'ri javob"}
                </span>
              </div>
              {quizData.explanation && <p className="text-xs sm:text-sm text-slate-600 dark:text-dark-muted">{quizData.explanation}</p>}
              <button
                onClick={loadNewQuiz}
                className="mt-2 px-5 py-2.5 bg-purple-600 text-white rounded-2xl text-xs font-bold hover:bg-purple-700 cursor-pointer shadow-soft-sm"
              >
                Keyingi Savol
              </button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );

  // Tab 6: AI Story
  const renderStory = () => (
    <div className="max-w-3xl mx-auto bg-white/95 dark:bg-dark-surface rounded-3xl border border-slate-200/80 dark:border-dark-border shadow-soft-sm p-6 sm:p-8 space-y-6 transition-colors">
      <div className="flex items-center justify-between border-b border-slate-100 dark:border-dark-border pb-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 rounded-2xl flex items-center justify-center text-2xl shadow-soft-sm">
            <i className="fa-solid fa-book-open-reader"></i>
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-black font-display text-slate-900 dark:text-white">AI Lug'at Hikoyasi</h2>
            <p className="text-xs text-slate-500 dark:text-dark-muted font-medium">So'zlaringizni eslab qolish uchun maxsus to'qilgan hikoya</p>
          </div>
        </div>
        <button
          onClick={loadNewStory}
          disabled={loadingStory}
          className="px-4 py-2.5 bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-700 hover:to-indigo-700 text-white font-bold text-xs sm:text-sm rounded-2xl shadow-soft-sm transition flex items-center gap-2 disabled:opacity-50 cursor-pointer"
        >
          <i className={`fa-solid ${loadingStory ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`}></i>
          <span>{loadingStory ? 'Yozilmoqda...' : 'Yangi Hikoya'}</span>
        </button>
      </div>

      {!storyData && !loadingStory && (
        <div className="text-center py-12 space-y-3">
          <i className="fa-solid fa-feather text-4xl text-sky-300 dark:text-sky-800 block"></i>
          <h3 className="font-bold text-slate-800 dark:text-dark-text text-sm">So'zlaringiz asosida qiziqarli hikoya o'qing</h3>
          <p className="text-xs text-slate-400 dark:text-dark-muted max-w-sm mx-auto">
            AI lug'atingizdagi so'zlarni bitta badiiy kontekstda birlashtirib beradi.
          </p>
          <button
            onClick={loadNewStory}
            className="px-6 py-3 bg-brand-600 text-white font-bold text-xs sm:text-sm rounded-2xl shadow-soft-md hover:bg-brand-700 cursor-pointer"
          >
            Hikoyani Boshlash
          </button>
        </div>
      )}

      {loadingStory && (
        <div className="py-16 text-center text-brand-600 dark:text-brand-400 space-y-3">
          <i className="fa-solid fa-circle-notch fa-spin text-4xl"></i>
          <p className="text-sm font-bold text-slate-800 dark:text-dark-text">AI so'zlaringizdan hikoya yozmoqda...</p>
        </div>
      )}

      {storyData && !loadingStory && (
        <div className="space-y-4 animate-in fade-in duration-300">
          <h3 className="text-xl font-black font-display text-slate-900 dark:text-white">{storyData.title || "AI Hikoyasi"}</h3>
          <div className="p-6 bg-slate-50 dark:bg-dark-secondary border border-slate-200 dark:border-dark-border rounded-3xl text-slate-800 dark:text-slate-200 text-sm sm:text-base leading-relaxed whitespace-pre-line font-serif">
            {storyData.story}
          </div>
          {storyData.usedWords && (
            <div className="text-xs text-slate-500 dark:text-dark-muted flex flex-wrap gap-2 items-center">
              <span className="font-bold text-slate-800 dark:text-dark-text">Foydalanilgan so'zlar:</span>
              {storyData.usedWords.map((uw: string, i: number) => (
                <span key={i} className="bg-brand-50 dark:bg-brand-950/50 text-brand-700 dark:text-brand-300 px-2.5 py-0.5 rounded-full font-bold border border-brand-100 dark:border-brand-900/60">
                  {uw}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );

  // --- 1. LANDING PAGE (AGAR TIZIMGA KIRILMAGAN BO'LSA) ---
  if (!isLoggedIn) {
    if (loading) {
      return (
        <div className="min-h-screen bg-[#F3F5F9] dark:bg-dark-bg flex items-center justify-center text-slate-800 dark:text-white">
          <div className="text-center space-y-3">
            <i className="fa-solid fa-circle-notch fa-spin text-4xl text-brand-600 dark:text-brand-400"></i>
            <p className="text-sm font-semibold text-slate-500 dark:text-dark-muted">Yuklanmoqda...</p>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-gradient-to-b from-[#F3F5F9] via-[#EBF0F7] to-[#E8EDF5] dark:from-[#0A0E17] dark:via-[#0F1626] dark:to-[#141828] text-slate-900 dark:text-white font-sans flex flex-col justify-between selection:bg-brand-500/20 selection:text-brand-700 dark:selection:bg-brand-500/30 dark:selection:text-brand-300 guest-container">
        <div>
          {/* Landing Navbar */}
          <header className="max-w-7xl mx-auto px-3 sm:px-6 h-16 sm:h-20 flex items-center justify-between border-b border-slate-200/80 dark:border-white/10">
            <div className="flex items-center space-x-2 sm:space-x-3 flex-shrink-0 min-w-0">
              <div className="bg-gradient-to-tr from-brand-600 to-violet-600 text-white w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl flex items-center justify-center shadow-glow-brand flex-shrink-0">
                <i className="fa-solid fa-brain text-sm sm:text-xl"></i>
              </div>
              <span className="text-sm sm:text-xl font-black font-display tracking-tight text-slate-900 dark:text-white truncate">
                Brainsta <span className="text-brand-600 dark:text-brand-400">AI</span>
              </span>
            </div>
            <div className="flex items-center space-x-1.5 sm:space-x-3 flex-shrink-0">
              <ThemeToggle />
              <Link href="/login" className="px-2.5 sm:px-5 py-1.5 sm:py-2 text-[11px] sm:text-sm font-bold text-slate-700 dark:text-white hover:text-brand-600 dark:hover:text-brand-400 transition whitespace-nowrap">
                Kirish
              </Link>
              <Link
                href="/signup"
                className="px-3 sm:px-6 py-1.5 sm:py-2.5 bg-gradient-to-r from-brand-600 via-indigo-600 to-violet-600 hover:from-brand-500 hover:to-violet-500 text-white text-[11px] sm:text-sm font-bold rounded-xl sm:rounded-2xl shadow-glow-brand transition whitespace-nowrap"
              >
                Ro&apos;yxatdan o&apos;tish
              </Link>
            </div>
          </header>

          {/* Hero Section */}
          <section className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-12 sm:py-20 text-center space-y-6 sm:space-y-8">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 sm:px-4 sm:py-2 rounded-full bg-brand-50 dark:bg-brand-500/10 border border-brand-200/70 dark:border-brand-500/20 text-brand-700 dark:text-brand-300 text-[10px] sm:text-xs font-bold uppercase tracking-widest backdrop-blur-sm">
              <i className="fa-solid fa-wand-magic-sparkles text-amber-400"></i>
              <span>Sun&apos;iy Intellekt va Ebbinghaus Oraliqli Takrorlash</span>
            </div>

            <h1 className="!text-3xl sm:!text-4xl md:!text-5xl lg:!text-6xl font-extrabold font-display tracking-tight max-w-4xl mx-auto leading-tight text-center text-slate-900 dark:text-white">
              Ingliz tili so&apos;zlarini{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-brand-600 via-indigo-500 to-violet-600 dark:from-brand-400 dark:via-indigo-300 dark:to-violet-400">
                AI va Ilmiy Xotira
              </span>{' '}
              bilan abadiy eslab qoling
            </h1>

            <p className="text-slate-500 dark:text-slate-300 text-sm sm:text-lg max-w-2xl mx-auto leading-relaxed font-normal">
              1, 2, 3, 7, 14 va 30 kunlik ilmiy oraliqli takrorlash (Spaced Repetition), AI interaktiv testlari, 3D kartochkalar va birlashtirish o&apos;yinlari yordamida til o&apos;rganish zavqini his eting.
            </p>

            <div className="flex justify-center gap-3 sm:gap-4 pt-2 sm:pt-4">
              <button
                onClick={handleStartFree}
                className="px-7 py-3.5 sm:px-9 sm:py-4 bg-gradient-to-r from-brand-600 via-indigo-600 to-violet-600 hover:from-brand-500 hover:to-violet-500 text-white font-black rounded-2xl shadow-glow-brand transition flex items-center gap-2 text-sm sm:text-base cursor-pointer active:scale-95"
              >
                Bepul boshlash <i className="fa-solid fa-arrow-right text-xs"></i>
              </button>
            </div>

            {/* Features Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 sm:gap-6 pt-10 sm:pt-16 text-left">
              <div className="p-6 sm:p-8 bg-white/80 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800/80 shadow-soft-sm rounded-3xl backdrop-blur-md space-y-3 hover:border-brand-500/50 transition">
                <div className="w-12 h-12 bg-brand-500/20 text-brand-400 rounded-2xl flex items-center justify-center text-xl shadow-soft-sm">
                  <i className="fa-solid fa-arrows-rotate"></i>
                </div>
                <h3 className="text-lg sm:text-xl font-bold font-display text-slate-900 dark:text-white">Oraliqli Takrorlash</h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-300 leading-relaxed font-normal">
                  1, 2, 3, 7, 14 va 30 kunlik ilmiy Ebbinghaus oraliqlari orqali so'zlarni 95% eslab qolish kafolati.
                </p>
              </div>

              <div className="p-6 sm:p-8 bg-white/80 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800/80 shadow-soft-sm rounded-3xl backdrop-blur-md space-y-3 hover:border-purple-500/50 transition">
                <div className="w-12 h-12 bg-purple-500/20 text-purple-400 rounded-2xl flex items-center justify-center text-xl shadow-soft-sm">
                  <i className="fa-solid fa-wand-magic-sparkles"></i>
                </div>
                <h3 className="text-lg sm:text-xl font-bold font-display text-slate-900 dark:text-white">AI Test & Hikoya</h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-300 leading-relaxed font-normal">
                  Siz qo'shgan so'zlar asosida sun'iy intellekt avtomatik quizlar va qiziqarli hikoyalar yaratadi.
                </p>
              </div>

              <div className="p-6 sm:p-8 bg-white/80 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800/80 shadow-soft-sm rounded-3xl backdrop-blur-md space-y-3 sm:col-span-2 md:col-span-1 hover:border-emerald-500/50 transition">
                <div className="w-12 h-12 bg-emerald-500/20 text-emerald-400 rounded-2xl flex items-center justify-center text-xl shadow-soft-sm">
                  <i className="fa-solid fa-puzzle-piece"></i>
                </div>
                <h3 className="text-lg sm:text-xl font-bold font-display text-slate-900 dark:text-white">O&apos;yinlar & 3D Karta</h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-300 leading-relaxed font-normal">
                  Birlashtirish o'yini, talaffuz audiosi va 3D kartochkalar orqali zerikarli yodlashdan qutuling.
                </p>
              </div>
            </div>
          </section>
        </div>

        {/* Footer */}
        <footer className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 border-t border-slate-200/80 dark:border-slate-800/80 text-center text-xs text-slate-400 dark:text-slate-400">
          <p>&copy; {new Date().getFullYear()} Brainsta AI. Barcha huquqlar himoyalangan.</p>
        </footer>
      </div>
    );
  }

  // --- 2. TIZIMGA KIRGANLAR UCHUN ASOSIY DASHBOARD ---
  return (
    <div className="min-h-screen bg-[#F3F5F9] dark:bg-dark-bg text-slate-900 dark:text-dark-text flex flex-col font-sans transition-colors">
      {/* Toast Alert */}
      {toast && (
        <div
          className={`fixed bottom-6 right-6 z-50 px-5 py-3.5 rounded-2xl shadow-soft-xl text-xs sm:text-sm font-bold flex items-center space-x-2.5 text-white transition-all transform animate-in slide-in-from-bottom-5 ${
            toast.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'
          }`}
        >
          <i className={`fa-solid ${toast.type === 'error' ? 'fa-circle-xmark' : 'fa-circle-check'} text-base`}></i>
          <span>{toast.message}</span>
        </div>
      )}

      {renderHeader()}

      <main className="flex-1 max-w-[1400px] w-full mx-auto px-3 sm:px-5 py-4 sm:py-6 md:py-8 pb-32 sm:pb-36 md:pb-8">
        {/* Render Welcome Banner & Global Stats ONLY on the main 'dictionary' tab */}
        {activeTab === 'dictionary' && renderStatsBar()}

        <div className="mt-2">
          {activeTab === 'dictionary' && renderDictionary()}
          {activeTab === 'repetition' && renderRepetition()}
          {activeTab === 'match' && renderMatchGame()}
          {activeTab === 'flashcards' && renderFlashcards()}
          {activeTab === 'quiz' && renderQuiz()}
          {activeTab === 'story' && renderStory()}
        </div>
      </main>

      {/* Mobil Pastki Navigatsiya */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 w-full bg-white/95 dark:bg-dark-surface/95 backdrop-blur-md border-t border-slate-200/80 dark:border-dark-border z-40 flex items-center justify-around px-2 pt-1 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] shadow-soft-xl transition-colors">
        <button
          onClick={() => setActiveTab('dictionary')}
          className={`flex flex-col items-center justify-center min-w-[54px] py-1 transition-colors cursor-pointer active:scale-95 ${
            activeTab === 'dictionary' ? 'text-brand-600 dark:text-brand-400 font-bold' : 'text-slate-400 dark:text-dark-muted'
          }`}
        >
          <i className="fa-solid fa-house text-lg mb-0.5"></i>
          <span className="text-[10px] tracking-tight">Asosiy</span>
        </button>

        <button
          onClick={() => setActiveTab('repetition')}
          className={`flex flex-col items-center justify-center min-w-[54px] py-1 transition-colors cursor-pointer active:scale-95 ${
            activeTab === 'repetition' ? 'text-brand-600 dark:text-brand-400 font-bold' : 'text-slate-400 dark:text-dark-muted'
          }`}
        >
          <div className="relative mb-0.5">
            <i className="fa-solid fa-arrows-rotate text-lg"></i>
            {dueWords.length > 0 && (
              <span className="absolute -top-1 -right-2.5 bg-amber-500 text-white text-[8px] font-black px-1 rounded-full leading-tight animate-pulse">
                {dueWords.length > 99 ? '99+' : dueWords.length}
              </span>
            )}
          </div>
          <span className="text-[10px] tracking-tight">Jadval</span>
        </button>
        
        {/* Centered Add Word Plus Button with Clean 4px-6px Gap from Border Line */}
        <div className="relative bottom-2 translate-y-1 flex-shrink-0 flex items-center justify-center">
          <button 
            onClick={() => setIsModalOpen(true)} 
            className="w-12 h-12 bg-gradient-to-tr from-brand-600 via-indigo-600 to-violet-600 text-white rounded-full flex items-center justify-center shadow-soft-lg hover:shadow-glow-brand border-[3px] border-white dark:border-dark-surface active:scale-90 hover:scale-105 transition-all cursor-pointer"
            title="Yangi so'z qo'shish"
            aria-label="Yangi so'z qo'shish"
          >
            <i className="fa-solid fa-plus text-lg"></i>
          </button>
        </div>

        {/* AI Tools Sheet Trigger */}
        <button
          onClick={() => setIsAiMenuOpen(true)}
          className={`flex flex-col items-center justify-center min-w-[54px] py-1 transition-colors cursor-pointer active:scale-95 ${
            ['match', 'flashcards', 'quiz', 'story'].includes(activeTab)
              ? 'text-purple-600 dark:text-purple-400 font-bold'
              : 'text-slate-400 dark:text-dark-muted'
          }`}
        >
          <i className="fa-solid fa-wand-magic-sparkles text-lg mb-0.5"></i>
          <span className="text-[10px] tracking-tight">AI Tools</span>
        </button>

        {/* Profile */}
        <Link
          href="/profile"
          className="flex flex-col items-center justify-center min-w-[54px] py-1 transition-colors cursor-pointer active:scale-95 text-slate-400 dark:text-dark-muted hover:text-brand-600 dark:hover:text-brand-400"
        >
          <div className="w-5 h-5 rounded-full bg-gradient-to-tr from-brand-600 to-violet-600 text-white flex items-center justify-center text-[10px] font-bold mb-0.5">
            {userInfo?.name ? userInfo.name.charAt(0).toUpperCase() : (userInfo?.email ? userInfo.email.charAt(0).toUpperCase() : 'U')}
          </div>
          <span className="text-[10px] tracking-tight">Profil</span>
        </Link>
      </nav>

      {/* Mobil AI Menyu Sheet */}
      {isAiMenuOpen && (
        <div 
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex flex-col justify-end md:hidden animate-in fade-in duration-200"
          onClick={() => setIsAiMenuOpen(false)}
        >
          <div 
            className="bg-white dark:bg-dark-surface w-full rounded-t-[32px] p-5 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] shadow-2xl border-t border-slate-100 dark:border-dark-border animate-in slide-in-from-bottom-full duration-300 max-h-[85vh] overflow-y-auto" 
            onClick={e => e.stopPropagation()}
          >
            <div className="w-12 h-1.5 bg-slate-200 dark:bg-dark-border rounded-full mx-auto mb-4"></div>
            <h3 className="font-black font-display text-lg text-slate-900 dark:text-white mb-4 text-center">
              <i className="fa-solid fa-wand-magic-sparkles text-purple-500 mr-2"></i>AI Mashqlar va O'yinlar
            </h3>
            
            <div className="grid grid-cols-2 gap-3">
              {[
                { id: 'match', label: "Birlashtirish", desc: "So'z va ma'nolar", icon: 'fa-puzzle-piece', color: 'text-emerald-500', bg: 'bg-emerald-50 dark:bg-emerald-950/40' },
                { id: 'flashcards', label: 'Kartochkalar', desc: '3D takrorlash', icon: 'fa-layer-group', color: 'text-sky-500', bg: 'bg-sky-50 dark:bg-sky-950/40' },
                { id: 'quiz', label: 'AI Viktorina', desc: 'AI testlar', icon: 'fa-wand-magic-sparkles', color: 'text-purple-500', bg: 'bg-purple-50 dark:bg-purple-950/40' },
                { id: 'story', label: 'AI Hikoya', desc: 'Badiiy hikoyalar', icon: 'fa-book-open', color: 'text-amber-500', bg: 'bg-amber-50 dark:bg-amber-950/40' },
              ].map(tool => (
                <button 
                  key={tool.id}
                  onClick={() => { setActiveTab(tool.id); setIsAiMenuOpen(false); }}
                  className={`p-4 rounded-3xl border border-slate-200/80 dark:border-dark-border flex flex-col items-center text-center gap-2 active:scale-95 transition-all cursor-pointer ${
                    activeTab === tool.id ? 'ring-2 ring-brand-500 bg-brand-50/50 dark:bg-brand-950/40' : 'bg-slate-50 dark:bg-dark-secondary'
                  }`}
                >
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center text-xl shadow-soft-sm ${tool.bg} ${tool.color}`}>
                    <i className={`fa-solid ${tool.icon}`}></i>
                  </div>
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm block">{tool.label}</span>
                    <span className="text-[10px] text-slate-400 dark:text-dark-muted block">{tool.desc}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* STREAK & RETENTION INFO MODAL */}
      {isStreakModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-dark-surface max-w-md w-full rounded-3xl p-6 sm:p-8 shadow-2xl relative border border-slate-200/80 dark:border-dark-border animate-in fade-in zoom-in-95 duration-200 my-auto">
            <button
              onClick={() => setIsStreakModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-rose-500 w-8 h-8 rounded-full hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center justify-center transition cursor-pointer"
            >
              <i className="fa-solid fa-xmark"></i>
            </button>

            <div className="text-center space-y-4">
              <div className="w-16 h-16 bg-gradient-to-tr from-amber-500 to-orange-500 text-white rounded-3xl flex items-center justify-center mx-auto text-3xl shadow-glow-amber">
                <i className="fa-solid fa-fire animate-bounce-subtle"></i>
              </div>

              <div>
                <h3 className="text-xl font-black font-display text-slate-900 dark:text-white">Kunlik Xotira Seriyasi (Streak)</h3>
                <p className="text-xs text-slate-500 dark:text-dark-muted mt-1 font-medium">
                  Har kuni muntazam so'z takrorlash xotirada 95% saqlanishga olib keladi.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1 text-left">
                <div className="bg-amber-50 dark:bg-amber-950/40 p-3.5 rounded-2xl border border-amber-200/70 dark:border-amber-900/50">
                  <p className="text-[10px] uppercase font-bold text-amber-700 dark:text-amber-300">Joriy Seriya</p>
                  <p className="text-xl font-black text-amber-600 dark:text-amber-400 mt-0.5">{words.length > 0 ? '1 kun' : '0 kun'}</p>
                </div>
                <div className="bg-emerald-50 dark:bg-emerald-950/40 p-3.5 rounded-2xl border border-emerald-200/70 dark:border-emerald-900/50">
                  <p className="text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-300">Xotira Ko'rsatkichi</p>
                  <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5">{retentionScore}%</p>
                </div>
              </div>

              <div className="p-4 bg-slate-50 dark:bg-dark-secondary rounded-2xl border border-slate-200/70 dark:border-dark-border text-left space-y-2 text-xs">
                <p className="font-bold text-slate-800 dark:text-dark-text flex items-center gap-1.5">
                  <i className="fa-solid fa-circle-check text-emerald-500"></i> Kunlik 5 daqiqa tavsiyasi:
                </p>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  Har kuni ertalab yoki kechqurun 5-10 ta so'zni "Takrorlash" bo'limida ko'rib chiqsangiz, bir oyda 150-300 ta faol so'z boyligiga ega bo'lasiz!
                </p>
              </div>

              <button
                onClick={() => {
                  setIsStreakModalOpen(false);
                  setActiveTab('repetition');
                }}
                className="w-full py-3.5 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-bold rounded-2xl shadow-soft-md transition cursor-pointer text-xs sm:text-sm"
              >
                Hozir Takrorlashni Boshlash 🔥
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VOCABULARY STAGE / INTERVAL INFO MODAL */}
      {stageModalWord && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-dark-surface max-w-lg w-full rounded-3xl shadow-2xl border border-slate-200/80 dark:border-dark-border p-6 sm:p-8 relative animate-in fade-in zoom-in-95 duration-200 my-auto max-h-[92vh] overflow-y-auto">
            <button
              onClick={() => setStageModalWord(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-rose-500 w-8 h-8 rounded-full hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center justify-center transition cursor-pointer"
            >
              <i className="fa-solid fa-xmark"></i>
            </button>

            {/* Header info */}
            <div className="space-y-3 pb-4 border-b border-slate-100 dark:border-dark-border">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-brand-50 dark:bg-brand-950/70 text-brand-700 dark:text-brand-300 border border-brand-200/70 dark:border-brand-900/60">
                  {stageModalWord.stage >= 6 ? '🏆 O\'zlashtirilgan' : `${stageModalWord.stage}-Bosqich / 6`}
                </span>
                {stageModalWord.cefr && (
                  <span className="px-2.5 py-0.5 rounded-lg text-xs font-bold bg-slate-100 dark:bg-dark-secondary text-slate-600 dark:text-dark-muted border border-slate-200 dark:border-dark-border">
                    Level: {stageModalWord.cefr}
                  </span>
                )}
              </div>

              <div>
                <div className="flex items-center gap-3">
                  <h3 className="text-2xl sm:text-3xl font-black font-display text-slate-900 dark:text-white tracking-tight">
                    {stageModalWord.word}
                  </h3>
                  <button
                    onClick={() => playPronunciation(stageModalWord.word)}
                    title="Talaffuzni tinglash"
                    className="w-8 h-8 rounded-xl bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 hover:scale-110 flex items-center justify-center text-xs transition"
                  >
                    <i className="fa-solid fa-volume-high"></i>
                  </button>
                </div>
                <p className="text-base font-bold text-brand-600 dark:text-brand-400 mt-0.5">
                  {stageModalWord.meaning}
                </p>
                {stageModalWord.example && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 italic bg-slate-50 dark:bg-dark-secondary/60 p-2.5 rounded-xl mt-2 border border-slate-100 dark:border-dark-border/40">
                    "{stageModalWord.example}"
                  </p>
                )}
              </div>
            </div>

            {/* 6-Stage Ebbinghaus Visual Stepper */}
            <div className="py-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-black uppercase text-slate-500 dark:text-dark-muted tracking-wider">
                  Ebbinghaus Oraliqli Xotira Bosqichlari:
                </p>
                <span className="text-xs font-extrabold text-brand-600 dark:text-brand-400">
                  {stageModalWord.stage} / 6
                </span>
              </div>

              {/* Visual 6-steps */}
              <div className="grid grid-cols-6 gap-1.5 pt-1">
                {[
                  { s: 1, label: '1 soat', desc: '1-soat' },
                  { s: 2, label: '1 kun', desc: '1-kun' },
                  { s: 3, label: '3 kun', desc: '3-kun' },
                  { s: 4, label: '7 kun', desc: '1 hafta' },
                  { s: 5, label: '14 kun', desc: '2 hafta' },
                  { s: 6, label: '30 kun', desc: 'Master' },
                ].map(step => {
                  const isDone = stageModalWord.stage >= step.s;
                  const isCurrent = stageModalWord.stage === step.s;
                  return (
                    <div
                      key={step.s}
                      className={`p-2 rounded-2xl text-center border transition-all ${
                        isCurrent
                          ? 'bg-brand-600 text-white border-brand-600 shadow-glow-brand ring-2 ring-brand-300 dark:ring-brand-900 scale-105'
                          : isDone
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800'
                          : 'bg-slate-50 dark:bg-dark-secondary text-slate-400 dark:text-dark-muted border-slate-200 dark:border-dark-border'
                      }`}
                    >
                      <p className="text-[10px] font-black">{step.s}-b</p>
                      <p className="text-[9px] font-medium leading-tight truncate">{step.label}</p>
                    </div>
                  );
                })}
              </div>

              {/* Stage Specific Explanation Card */}
              <div className="p-4 bg-slate-50 dark:bg-dark-secondary rounded-2xl border border-slate-200/80 dark:border-dark-border space-y-2 text-xs">
                {stageModalWord.createdAt && (
                  <div className="flex items-center justify-between font-bold text-slate-700 dark:text-dark-muted">
                    <span className="flex items-center gap-1.5">
                      <i className="fa-solid fa-calendar-plus text-indigo-500"></i> Qo'shilgan vaqti:
                    </span>
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {formatWordDate(stageModalWord.createdAt)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between font-bold text-slate-800 dark:text-dark-text">
                  <span className="flex items-center gap-1.5">
                    <i className="fa-solid fa-clock text-amber-500"></i> Navbatdagi takrorlash:
                  </span>
                  <span className="text-brand-600 dark:text-brand-400 font-extrabold">
                    {formatReviewDate(stageModalWord.nextReview || stageModalWord.nextReviewAt)}
                  </span>
                </div>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed pt-1">
                  {stageModalWord.stage === 1 && "1-bosqich: Yangi qo'shilgan so'z. Qo'shilgandan 1 soat o'tgach birinchi takrorlash so'zni boshlang'ich xotirada mustahkamlaydi."}
                  {stageModalWord.stage === 2 && "2-bosqich: 1 kundan keyin qayta takrorlash xotiradagi tez unutish xavfini keskin pasaytiradi."}
                  {stageModalWord.stage === 3 && "3-bosqich: 3 kundan keyingi takrorlash so'zni oraliq xotirada mustahkamlaydi."}
                  {stageModalWord.stage === 4 && "4-bosqich: 7 kundan (1 hafta) keyin qayta ko'rish so'zning faol lug'atga aylanishini ta'minlaydi."}
                  {stageModalWord.stage === 5 && "5-bosqich: 14 kun (2 hafta) o'tgach takrorlash uzoq muddatli xotira sinapslarini shakllantiradi."}
                  {stageModalWord.stage >= 6 && "6-bosqich (Mastered 🏆): 30 kundan so'ng so'z to'liq o'zlashtirildi deb hisoblanadi va doimiy xotirada qoladi!"}
                </p>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStageModalWord(null)}
                className="flex-1 py-3 border border-slate-200 dark:border-dark-border text-slate-700 dark:text-dark-muted rounded-2xl text-xs font-bold hover:bg-slate-50 dark:hover:bg-dark-secondary transition cursor-pointer"
              >
                Yopish
              </button>
              <button
                type="button"
                onClick={() => {
                  setStageModalWord(null);
                  setActiveTab('repetition');
                }}
                className="flex-1 py-3 bg-gradient-to-r from-brand-600 to-violet-600 hover:from-brand-700 hover:to-violet-700 text-white rounded-2xl text-xs font-bold shadow-soft-md transition cursor-pointer flex items-center justify-center gap-1.5"
              >
                <i className="fa-solid fa-arrows-rotate"></i>
                <span>Takrorlash bo'limi</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Yangi so'z qo'shish Modali */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-dark-surface max-w-md w-full rounded-3xl p-6 sm:p-8 shadow-2xl relative border border-slate-200/80 dark:border-dark-border animate-in fade-in zoom-in-95 duration-200 transition-colors my-auto max-h-[90vh] overflow-y-auto">
            <button
              onClick={() => setIsModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-rose-500 w-8 h-8 rounded-full hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center justify-center transition cursor-pointer"
            >
              <i className="fa-solid fa-xmark"></i>
            </button>
            <div className="flex items-center justify-between mb-4 pr-6">
              <h3 className="font-black font-display text-lg text-slate-900 dark:text-white">Yangi so'z qo'shish</h3>
              <button
                type="button"
                onClick={handleAutofill}
                disabled={isAutofilling || !word.trim()}
                className="text-[11px] font-bold text-brand-700 dark:text-brand-300 bg-brand-50 dark:bg-brand-950/60 hover:bg-brand-100 px-3 py-1 rounded-xl border border-brand-200/70 dark:border-brand-900/60 transition inline-flex items-center space-x-1.5 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <i className={`fa-solid ${isAutofilling ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-amber-500`}></i>
                <span>{isAutofilling ? 'Qidirilmoqda...' : "AI To'ldirish"}</span>
              </button>
            </div>
            
            <form onSubmit={handleAddWord} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-dark-text mb-1">So'z (Inglizcha)</label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={word}
                  onChange={(e) => setWord(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-50 dark:bg-dark-secondary border border-slate-200 dark:border-dark-border text-slate-900 dark:text-dark-text rounded-2xl outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 font-bold text-xs sm:text-sm transition-all"
                  placeholder="Masalan: Resilient"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-dark-text mb-1">Ma'nosi (O'zbekcha)</label>
                <input
                  type="text"
                  required
                  value={meaning}
                  onChange={(e) => setMeaning(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-50 dark:bg-dark-secondary border border-slate-200 dark:border-dark-border text-slate-900 dark:text-dark-text rounded-2xl outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs sm:text-sm transition-all"
                  placeholder="Masalan: Qiyinchilikka chidamli"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-dark-text mb-1">Misol gap (Ixtiyoriy)</label>
                <textarea
                  value={example}
                  onChange={(e) => setExample(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-50 dark:bg-dark-secondary border border-slate-200 dark:border-dark-border text-slate-900 dark:text-dark-text rounded-2xl outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs sm:text-sm transition-all"
                  rows={2}
                  placeholder="He is resilient under pressure..."
                />
              </div>
              <button
                type="submit"
                disabled={submitting || isAutofilling}
                className="w-full py-3.5 bg-gradient-to-r from-brand-600 to-violet-600 hover:from-brand-700 hover:to-violet-700 text-white font-bold rounded-2xl mt-4 transition shadow-soft-md active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer text-xs sm:text-sm"
              >
                {submitting && <i className="fa-solid fa-circle-notch fa-spin"></i>}
                <span>{submitting ? 'Saqlanmoqda...' : 'Lug\'atga Saqlash'}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* EDIT WORD MODAL */}
      {isEditModalOpen && editingWord && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-dark-surface max-w-md w-full rounded-3xl shadow-2xl border border-slate-200/80 dark:border-dark-border overflow-hidden transform transition-all animate-in fade-in zoom-in-95 duration-200 my-auto max-h-[90vh] overflow-y-auto">
            <div className="bg-slate-900 dark:bg-dark-secondary px-6 py-4 text-white flex items-center justify-between">
              <h3 className="font-black font-display text-sm sm:text-base text-white truncate pr-2">
                Tahrirlash: {editingWord.word}
              </h3>
              <button
                onClick={() => setIsEditModalOpen(false)}
                className="text-white/80 hover:text-white text-lg cursor-pointer"
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            <form onSubmit={handleUpdateWord} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-dark-text mb-1">Ma'nosi:</label>
                <input
                  type="text"
                  required
                  value={editMeaning}
                  onChange={e => setEditMeaning(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-50 dark:bg-dark-secondary border border-slate-200 dark:border-dark-border text-slate-900 dark:text-dark-text rounded-2xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition-colors"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-dark-text mb-1">Misol gap:</label>
                <textarea
                  rows={3}
                  value={editExample}
                  onChange={e => setEditExample(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-50 dark:bg-dark-secondary border border-slate-200 dark:border-dark-border text-slate-900 dark:text-dark-text rounded-2xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition-colors"
                ></textarea>
              </div>

              <div className="flex items-center justify-end space-x-3 pt-3 border-t border-slate-100 dark:border-dark-border">
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="px-4 py-2.5 border border-slate-200 dark:border-dark-border text-slate-600 dark:text-dark-muted rounded-2xl text-xs font-semibold hover:bg-slate-50 dark:hover:bg-dark-secondary cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={isUpdating}
                  className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-2xl text-xs font-bold shadow-soft-sm transition cursor-pointer"
                >
                  {isUpdating ? 'Yangilanmoqda...' : 'Saqlash'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Support Chat Modal */}
      <SupportChatModal
        isOpen={isSupportChatOpen}
        ticketId={supportChatTicketId}
        onClose={() => {
          setIsSupportChatOpen(false);
          setSupportChatTicketId(null);
        }}
        onTicketStatusChange={fetchNotifications}
      />
    </div>
  );
}
