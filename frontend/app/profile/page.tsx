'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../context/AuthProvider';
import { authClient, authFetch, getApiUrl } from '../../lib/apiClient';
import { ThemeToggle } from '../../components/ThemeToggle';
import PhoneInput from '../../components/PhoneInput';
import PhoneVerificationModal from '../../components/PhoneVerificationModal';
import SupportChatModal from '../../components/SupportChatModal';
import packageInfo from '../../package.json';

type FontSize = 'small' | 'medium' | 'large';
type AppFont = 'jakarta' | 'outfit' | 'inter';
type ActiveView = 'menu' | 'profile' | 'system' | 'contact' | 'about';

const FONT_OPTIONS: { id: AppFont; name: string; fontClass: string }[] = [
  { id: 'jakarta', name: 'Plus Jakarta Sans', fontClass: 'font-jakarta' },
  { id: 'outfit', name: 'Outfit', fontClass: 'font-outfit' },
  { id: 'inter', name: 'Inter', fontClass: 'font-inter' },
];

const FONT_SIZES: FontSize[] = ['small', 'medium', 'large'];

export default function ProfilePage() {
  const router = useRouter();
  const { user, logout: authLogout, updateUser } = useAuth();

  // Navigation state: 'menu' (main settings list) or dedicated section views ('profile', 'system', 'contact', 'about')
  const [currentView, setCurrentView] = useState<ActiveView>('menu');

  // Profile data
  const [profileName, setProfileName] = useState('');
  const [profileEmail, setProfileEmail] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [avatarImage, setAvatarImage] = useState<string | null>(null);
  const [isFetchingProfile, setIsFetchingProfile] = useState(true);

  // Edit fields (inside Profile dedicated view and avatar pencil action)
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhoneDigits, setEditPhoneDigits] = useState('');
  const [customAvatarUrl, setCustomAvatarUrl] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Contact & Support tickets state
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSent, setContactSent] = useState(false);
  const [userTickets, setUserTickets] = useState<any[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [selectedChatTicketId, setSelectedChatTicketId] = useState<string | null>(null);
  const [isChatModalOpen, setIsChatModalOpen] = useState(false);

  // Password setup state for Telegram/Phone accounts without email/password
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Phone verification modal for binding phone number
  const [showPhoneBindingModal, setShowPhoneBindingModal] = useState(false);
  const [phonePrecheckError, setPhonePrecheckError] = useState('');
  const [isCheckingPhone, setIsCheckingPhone] = useState(false);

  // Settings states: Font scale continuous slider (0.4x - 2.0x, step 0.1)
  const [fontScale, setFontScale] = useState<number>(1.0);
  const [appFont, setAppFont] = useState<AppFont>('jakarta');
  const [animationsEnabled, setAnimationsEnabled] = useState(true);

  // Confirmation dialogs
  const [isLogoutDialogOpen, setIsLogoutDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  // Toast feedback
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  // Check auth & load initial profile/settings
  useEffect(() => {
    if (!authClient.isLoggedIn()) {
      router.replace('/login');
      return;
    }

    // Load persisted settings
    try {
      const savedScale = parseFloat(localStorage.getItem('vocabmaster_font_scale') || '1.0');
      const validScale = !isNaN(savedScale) && savedScale >= 0.7 && savedScale <= 1.5 ? Math.round(savedScale * 100) / 100 : 1.0;
      setFontScale(validScale);
      document.documentElement.style.setProperty('--app-font-scale', String(validScale));

      const savedFont = (localStorage.getItem('vocabmaster_font') as AppFont) || 'jakarta';
      const savedAvatar = localStorage.getItem('vocabmaster_avatar_url');
      const savedAnimations = localStorage.getItem('vocabmaster_animations');

      if (['jakarta', 'outfit', 'inter'].includes(savedFont)) {
        setAppFont(savedFont);
      } else {
        setAppFont('jakarta');
      }

      if (savedAvatar) {
        setAvatarImage(savedAvatar);
        setCustomAvatarUrl(savedAvatar);
      }
      if (savedAnimations !== null) {
        setAnimationsEnabled(savedAnimations === 'true');
      }
    } catch (e) {}

    fetchUserProfile();
  }, []);

  const fetchUserProfile = async () => {
    setIsFetchingProfile(true);
    try {
      const res = await authFetch('/api/user/profile');
      if (res.ok) {
        const data = await res.json();
        const cleanEmail = data.email && !data.email.endsWith('@vocabmaster.local') ? data.email : '';
        setProfileName(data.name || '');
        setEditName(data.name || '');
        setProfileEmail(cleanEmail);
        setEditEmail(cleanEmail);
        setProfilePhone(data.phoneNumber || '');
        setEditPhoneDigits((data.phoneNumber || '').replace(/[^0-9]/g, '').slice(-9));
        updateUser({ id: data.id, name: data.name, email: cleanEmail, phoneNumber: data.phoneNumber });
      } else {
        const localUser = authClient.getUser();
        if (localUser) {
          const cleanEmail = localUser.email && !localUser.email.endsWith('@vocabmaster.local') ? localUser.email : '';
          setProfileName(localUser.name || '');
          setEditName(localUser.name || '');
          setProfileEmail(cleanEmail);
          setEditEmail(cleanEmail);
          setProfilePhone(localUser.phoneNumber || '');
          setEditPhoneDigits((localUser.phoneNumber || '').replace(/[^0-9]/g, '').slice(-9));
        }
      }
    } catch (e) {
      const localUser = authClient.getUser();
      if (localUser) {
        const cleanEmail = localUser.email && !localUser.email.endsWith('@vocabmaster.local') ? localUser.email : '';
        setProfileName(localUser.name || '');
        setEditName(localUser.name || '');
        setProfileEmail(cleanEmail);
        setEditEmail(cleanEmail);
        setProfilePhone(localUser.phoneNumber || '');
        setEditPhoneDigits((localUser.phoneNumber || '').replace(/[^0-9]/g, '').slice(-9));
      }
    } finally {
      setIsFetchingProfile(false);
    }
  };

  // Navigation handlers
  const fetchUserTickets = async () => {
    setLoadingTickets(true);
    try {
      const res = await authFetch('/api/support/tickets');
      if (res.ok) {
        const data = await res.json();
        setUserTickets(data.tickets || []);
      }
    } catch (e) {
      console.error('Error fetching tickets:', e);
    } finally {
      setLoadingTickets(false);
    }
  };

  const navigateToSection = (section: ActiveView) => {
    if (section === 'profile') {
      setEditName(profileName || user?.name || '');
      setEditEmail(profileEmail || user?.email || '');
      setEditPhoneDigits((profilePhone || user?.phoneNumber || '').replace(/[^0-9]/g, '').slice(-9));
      setCustomAvatarUrl(avatarImage || '');
      setNewPassword('');
      setConfirmPassword('');
      setShowPassword(false);
      setShowConfirmPassword(false);
    }
    if (section === 'contact') {
      fetchUserTickets();
    }
    setCurrentView(section);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBack = () => {
    if (currentView !== 'menu') {
      setCurrentView('menu');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      router.back();
    }
  };

  // Trigger profile edit when pencil icon on avatar is clicked
  const handlePencilClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigateToSection('profile');
  };

  // Font size continuous slider changer (0.7x to 1.5x, step 0.05)
  const handleContinuousFontScaleChange = (scaleValue: number) => {
    const rounded = Math.round(scaleValue * 100) / 100;
    setFontScale(rounded);
    try {
      localStorage.setItem('vocabmaster_font_scale', String(rounded));
      document.documentElement.style.setProperty('--app-font-scale', String(rounded));
    } catch (e) {}
  };

  // App font changer (only 3 options)
  const handleFontChange = (font: AppFont) => {
    setAppFont(font);
    try {
      localStorage.setItem('vocabmaster_font', font);
      document.documentElement.classList.remove(
        'font-jakarta',
        'font-outfit',
        'font-inter',
        'font-roboto',
        'font-poppins',
        'font-mono'
      );
      document.documentElement.classList.add(`font-${font}`);
    } catch (e) {}
    const fontObj = FONT_OPTIONS.find((f) => f.id === font);
    showToast(`Ilova shrifti o'zgartirildi: ${fontObj?.name || font}`);
  };

  // Animations toggle
  const handleAnimationsToggle = () => {
    const nextVal = !animationsEnabled;
    setAnimationsEnabled(nextVal);
    try {
      localStorage.setItem('vocabmaster_animations', String(nextVal));
    } catch (e) {}
    showToast(`Animatsiyalar: ${nextVal ? 'Yoqildi' : "O'chirildi"}`);
  };

  const handlePrecheckAndVerifyPhone = async () => {
    if (editPhoneDigits.length < 9) {
      setPhonePrecheckError("To'liq 9 ta raqamdan iborat telefon raqamingizni kiriting.");
      return;
    }
    setPhonePrecheckError('');
    setIsCheckingPhone(true);

    try {
      const fullPhone = `+998${editPhoneDigits}`;
      const res = await fetch(getApiUrl('/api/auth/check-phone-exists'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ phoneNumber: fullPhone }),
      });

      const data = await res.json();
      if (!res.ok || data.exists) {
        setPhonePrecheckError(data.error || 'Ushbu telefon raqami allaqachon boshqa hisobga biriktirilgan');
        return;
      }

      setShowPhoneBindingModal(true);
    } catch (err: any) {
      setPhonePrecheckError(err.message || 'Telefon raqamini tekshirishda xatolik yuz berdi');
    } finally {
      setIsCheckingPhone(false);
    }
  };

  // Save profile changes (Name, Email, Password setup, Phone Number, Avatar)
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();

    const currentCleanPhone = profilePhone ? profilePhone.replace(/[^0-9]/g, '').slice(-9) : '';
    const newCleanPhone = editPhoneDigits ? editPhoneDigits.replace(/[^0-9]/g, '').slice(-9) : '';

    // If user is adding or changing their phone number, require full Telegram verification
    if (newCleanPhone && newCleanPhone !== currentCleanPhone) {
      await handlePrecheckAndVerifyPhone();
      return;
    }

    await executeProfileUpdate(profilePhone);
  };

  const executeProfileUpdate = async (verifiedPhoneString?: string, verifiedSessionId?: string) => {
    setIsSavingProfile(true);

    const hasPhoneOnly = !profileEmail;

    if (hasPhoneOnly && editEmail.trim()) {
      if (newPassword && newPassword !== confirmPassword) {
        showToast('Parollar bir-biriga mos kelmadi!', 'error');
        setIsSavingProfile(false);
        return;
      }
      if (newPassword && newPassword.length < 6) {
        showToast("Parol kamida 6 ta belgidan iborat bo'lishi kerak!", 'error');
        setIsSavingProfile(false);
        return;
      }
    }

    try {
      const fullPhone = verifiedPhoneString !== undefined ? verifiedPhoneString : (editPhoneDigits ? `+998${editPhoneDigits}` : null);

      const payload: any = {
        name: editName.trim(),
        phoneNumber: fullPhone,
      };

      if (verifiedSessionId) {
        payload.verifiedSessionId = verifiedSessionId;
      }

      if (hasPhoneOnly && editEmail.trim()) {
        payload.email = editEmail.trim();
        if (newPassword.trim()) {
          payload.password = newPassword.trim();
        }
      }

      const res = await authFetch('/api/user/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errData = await res.json();
        if (res.status === 409 || errData.error?.includes('allaqachon')) {
          throw new Error("Ushbu telefon raqami allaqachon boshqa hisobga biriktirilgan.");
        }
        throw new Error(errData.error || "Profil ma'lumotlarini yangilashda xatolik");
      }

      const updated = await res.json();
      const cleanEmail = updated.email && !updated.email.endsWith('@vocabmaster.local') ? updated.email : '';
      setProfileName(updated.name || editName.trim());
      setProfileEmail(cleanEmail);
      setProfilePhone(updated.phoneNumber || fullPhone || '');
      updateUser({
        name: updated.name || editName.trim(),
        email: cleanEmail,
        phoneNumber: updated.phoneNumber || fullPhone || '',
      });

      // Save avatar preference
      if (customAvatarUrl.trim()) {
        setAvatarImage(customAvatarUrl.trim());
        localStorage.setItem('vocabmaster_avatar_url', customAvatarUrl.trim());
      } else {
        setAvatarImage(null);
        localStorage.removeItem('vocabmaster_avatar_url');
      }

      showToast("Profil ma'lumotlari muvaffaqiyatli saqlandi! ✨");
      setCurrentView('menu');
    } catch (err: any) {
      showToast(err.message || 'Profilni yangilashda xatolik', 'error');
    } finally {
      setIsSavingProfile(false);
    }
  };

  // Send support message
  const handleSendContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactMessage.trim()) return;

    setContactSent(true);

    try {
      const res = await authFetch('/api/support/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: contactSubject.trim() || 'Brainsta AI Support',
          message: contactMessage.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Xabarni yuborishda xatolik yuz berdi');
      }

      setContactSubject('');
      setContactMessage('');
      showToast("Murojaatingiz qabul qilindi! Tez orada ko'rib chiqamiz ✨");
      fetchUserTickets();
      if (data.ticket?.id) {
        setSelectedChatTicketId(data.ticket.id);
        setIsChatModalOpen(true);
      }
    } catch (err: any) {
      showToast(err.message || 'Xabarni yuborishda xatolik yuz berdi', 'error');
    } finally {
      setContactSent(false);
    }
  };

  // Delete account action
  const handleDeleteAccount = async () => {
    if (isDeletingAccount) return;
    setIsDeletingAccount(true);

    try {
      const res = await authFetch('/api/user/account', {
        method: 'DELETE',
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Hisobni o'chirishda xatolik yuz berdi");
      }

      authLogout();
      localStorage.removeItem('vocabmaster_avatar_url');
      setIsDeleteDialogOpen(false);
      router.replace('/login');
    } catch (err: any) {
      showToast(err.message || "Hisobni o'chirishda xatolik yuz berdi. Qayta urinib ko'ring.", 'error');
      setIsDeletingAccount(false);
    }
  };

  // Logout action
  const handleConfirmLogout = () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    setIsLogoutDialogOpen(false);
    authLogout();
    router.replace('/login');
  };

  const displayName = profileName || user?.name || 'Foydalanuvchi';
  const displayEmail = profileEmail || user?.email || '';
  const initialLetter = displayName.charAt(0).toUpperCase() || 'U';
  const appVersion = packageInfo?.version || '2.0.0';

  // Section title for top header
  const getHeaderTitle = () => {
    switch (currentView) {
      case 'profile':
        return "Profil Ma'lumotlari";
      case 'system':
        return 'Tizim Sozlamalari';
      case 'contact':
        return "Bog'lanish / Yordam";
      case 'about':
        return 'Biz Haqimizda';
      default:
        return 'Profil & Sozlamalar';
    }
  };

  const isEmailBindingAllowed = !profileEmail;

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#F3F5F9] via-[#EBF0F7] to-[#F1F5F9] dark:from-[#0A0E17] dark:via-[#101726] dark:to-[#0A0E17] text-slate-900 dark:text-dark-text transition-colors duration-200">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-5 left-1/2 transform -translate-x-1/2 z-[100] animate-in fade-in slide-in-from-top-4 duration-200">
          <div
            className={`px-4 py-3 rounded-2xl shadow-soft-xl text-xs sm:text-sm font-bold flex items-center gap-2 border ${
              toast.type === 'error'
                ? 'bg-rose-50 dark:bg-rose-950/90 text-rose-700 dark:text-rose-200 border-rose-200 dark:border-rose-800'
                : 'bg-emerald-50 dark:bg-emerald-950/90 text-emerald-700 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800'
            }`}
          >
            <i className={`fa-solid ${toast.type === 'error' ? 'fa-circle-exclamation' : 'fa-circle-check'}`}></i>
            <span>{toast.message}</span>
          </div>
        </div>
      )}

      {/* Top Navigation App Bar */}
      <header className="bg-white/80 dark:bg-dark-surface/85 backdrop-blur-md border-b border-slate-200/80 dark:border-dark-border sticky top-0 z-30 shadow-soft-sm transition-colors">
        <div className="max-w-2xl mx-auto px-4 h-16 flex items-center justify-between">
          <button
            onClick={handleBack}
            className="flex items-center gap-2 text-slate-600 dark:text-dark-muted hover:text-slate-900 dark:hover:text-white px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-dark-secondary transition-all cursor-pointer font-bold text-xs sm:text-sm"
          >
            <i className="fa-solid fa-arrow-left text-sm"></i>
            <span>{currentView === 'menu' ? 'Orqaga' : 'Sozlamalar'}</span>
          </button>

          <h1 className="text-base sm:text-lg font-black font-display text-slate-900 dark:text-white tracking-tight">
            {getHeaderTitle()}
          </h1>

          <div className="flex items-center space-x-2">
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="max-w-2xl mx-auto px-4 py-4 sm:py-6 space-y-4 sm:space-y-6 pb-20">
        {/* =========================================================================
            MAIN SETTINGS MENU VIEW
            ========================================================================= */}
        {currentView === 'menu' && (
          <div className="space-y-4 sm:space-y-6 animate-in fade-in duration-150">
            {/*
              TOP SECTION:
              - PHONE: No large card/frame, no border, no container background.
              - TABLET / DESKTOP (sm: and up): Keep existing surrounding profile card/frame.
            */}
            <div className="bg-transparent sm:bg-white/90 dark:sm:bg-dark-surface/90 sm:backdrop-blur-md sm:rounded-3xl p-2 sm:p-7 sm:border sm:border-slate-200/80 dark:sm:border-dark-border sm:shadow-soft-md text-center relative overflow-hidden transition-all">
              {/* Background glow on tablet/desktop */}
              <div className="hidden sm:block absolute -top-16 left-1/2 -translate-x-1/2 w-48 h-48 bg-brand-500/10 dark:bg-brand-500/20 rounded-full blur-3xl pointer-events-none"></div>

              <div className="relative z-10 flex flex-col items-center">
                {/* Telegram-style Circular Avatar with integrated small pencil icon */}
                <div className="relative group cursor-pointer mb-3" onClick={handlePencilClick}>
                  <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-gradient-to-tr from-brand-600 via-indigo-600 to-violet-600 text-white shadow-soft-md flex items-center justify-center font-black text-2xl sm:text-3xl ring-4 ring-white dark:ring-dark-surface overflow-hidden transition-transform duration-200 group-hover:scale-105">
                    {avatarImage ? (
                      <img
                        src={avatarImage}
                        alt={displayName}
                        className="w-full h-full object-cover"
                        onError={() => setAvatarImage(null)}
                      />
                    ) : (
                      <span>{initialLetter}</span>
                    )}
                  </div>

                  {/* Integrated Pencil Edit Icon Button */}
                  <button
                    type="button"
                    onClick={handlePencilClick}
                    title="Profilni tahrirlash"
                    aria-label="Profilni tahrirlash"
                    className="absolute bottom-0 right-0 w-7 h-7 bg-brand-600 hover:bg-brand-700 active:scale-95 text-white rounded-full flex items-center justify-center text-[11px] shadow-soft-md border-2 border-white dark:border-dark-surface transition-all focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-2 dark:focus:ring-offset-dark-surface cursor-pointer"
                  >
                    <i className="fa-solid fa-pen text-[10px]"></i>
                  </button>
                </div>

                {/* Name, Email and Phone */}
                <h2 className="text-lg sm:text-xl font-black font-display text-slate-900 dark:text-white tracking-tight">
                  {isFetchingProfile ? 'Yuklanmoqda...' : displayName}
                </h2>
                {displayEmail && (
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-dark-muted font-medium mt-0.5">
                    {displayEmail}
                  </p>
                )}
                {profilePhone && (
                  <p className="text-xs text-brand-600 dark:text-brand-400 font-medium mt-0.5">
                    {profilePhone}
                  </p>
                )}
              </div>
            </div>

            {/*
              UNIFIED SETTINGS MENU CONTAINER (NAVIGATES TO DEDICATED SECTIONS)
              ┌────────────────────────────────────┐
              │ 👤 Profile Information           › │
              ├────────────────────────────────────┤
              │ ⚙  System Settings               › │
              ├────────────────────────────────────┤
              │ 🎧 Contact / Help                 › │
              ├────────────────────────────────────┤
              │ ℹ  About Us                      › │
              └────────────────────────────────────┘
            */}
            <div className="bg-white dark:bg-dark-surface rounded-3xl border border-slate-200/80 dark:border-dark-border shadow-soft-md overflow-hidden transition-all divide-y divide-slate-100 dark:divide-dark-border">
              {/* Row 1: Profile Information */}
              <button
                type="button"
                onClick={() => navigateToSection('profile')}
                className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-slate-50/80 dark:hover:bg-dark-secondary/60 active:bg-slate-100 dark:active:bg-dark-secondary transition-colors cursor-pointer focus:outline-none focus:bg-slate-50 dark:focus:bg-dark-secondary/60"
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-xl bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 flex items-center justify-center text-xs flex-shrink-0">
                    <i className="fa-solid fa-user"></i>
                  </div>
                  <span className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white">
                    Profil Ma'lumotlari
                  </span>
                </div>
                <i className="fa-solid fa-chevron-right text-xs text-slate-400 dark:text-dark-muted"></i>
              </button>

              {/* Row 2: System Settings */}
              <button
                type="button"
                onClick={() => navigateToSection('system')}
                className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-slate-50/80 dark:hover:bg-dark-secondary/60 active:bg-slate-100 dark:active:bg-dark-secondary transition-colors cursor-pointer focus:outline-none focus:bg-slate-50 dark:focus:bg-dark-secondary/60"
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center text-xs flex-shrink-0">
                    <i className="fa-solid fa-sliders"></i>
                  </div>
                  <span className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white">
                    Tizim Sozlamalari
                  </span>
                </div>
                <i className="fa-solid fa-chevron-right text-xs text-slate-400 dark:text-dark-muted"></i>
              </button>

              {/* Row 3: Contact / Help */}
              <button
                type="button"
                onClick={() => navigateToSection('contact')}
                className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-slate-50/80 dark:hover:bg-dark-secondary/60 active:bg-slate-100 dark:active:bg-dark-secondary transition-colors cursor-pointer focus:outline-none focus:bg-slate-50 dark:focus:bg-dark-secondary/60"
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-xs flex-shrink-0">
                    <i className="fa-solid fa-headset"></i>
                  </div>
                  <span className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white">
                    Bog'lanish / Yordam
                  </span>
                </div>
                <i className="fa-solid fa-chevron-right text-xs text-slate-400 dark:text-dark-muted"></i>
              </button>

              {/* Row 4: About Us */}
              <button
                type="button"
                onClick={() => navigateToSection('about')}
                className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-slate-50/80 dark:hover:bg-dark-secondary/60 active:bg-slate-100 dark:active:bg-dark-secondary transition-colors cursor-pointer focus:outline-none focus:bg-slate-50 dark:focus:bg-dark-secondary/60"
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 flex items-center justify-center text-xs flex-shrink-0">
                    <i className="fa-solid fa-circle-info"></i>
                  </div>
                  <span className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white">
                    Biz Haqimizda
                  </span>
                </div>
                <i className="fa-solid fa-chevron-right text-xs text-slate-400 dark:text-dark-muted"></i>
              </button>
            </div>

            {/* SEPARATE LOG OUT & DELETE ACCOUNT BUTTONS */}
            <div className="space-y-3 pt-2">
              <button
                type="button"
                onClick={() => setIsLogoutDialogOpen(true)}
                className="w-full py-3.5 px-5 bg-white dark:bg-dark-surface hover:bg-slate-50 dark:hover:bg-dark-secondary text-slate-700 dark:text-slate-300 rounded-3xl text-xs sm:text-sm font-bold border border-slate-200/80 dark:border-dark-border shadow-soft-sm transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-98"
              >
                <i className="fa-solid fa-arrow-right-from-bracket text-slate-400"></i>
                <span>Hisobdan Chiqish (Log Out)</span>
              </button>

              <button
                type="button"
                onClick={() => setIsDeleteDialogOpen(true)}
                className="w-full py-3.5 px-5 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/50 text-rose-600 dark:text-rose-300 rounded-3xl text-xs sm:text-sm font-bold border border-rose-200/70 dark:border-rose-900/60 shadow-soft-sm transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-98"
              >
                <i className="fa-solid fa-trash-can text-rose-500"></i>
                <span>Hisobni O'chirish (Delete Account)</span>
              </button>
            </div>

            {/* ACTUAL APP VERSION */}
            <div className="text-center pt-4 pb-2">
              <span className="text-xs font-mono text-slate-400 dark:text-slate-500 select-none">
                v.{appVersion}
              </span>
            </div>
          </div>
        )}

        {/* =========================================================================
            DEDICATED VIEW 1: PROFILE INFORMATION
            ========================================================================= */}
        {currentView === 'profile' && (
          <div className="space-y-4 animate-in fade-in slide-in-from-right-4 duration-200">
            {/* Header / Back Bar within View */}
            <div className="flex items-center justify-between px-1">
              <button
                type="button"
                onClick={handleBack}
                className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-brand-600 dark:text-brand-400 hover:underline cursor-pointer"
              >
                <i className="fa-solid fa-arrow-left text-xs"></i>
                <span>Orqaga (Sozlamalar)</span>
              </button>
              <span className="text-xs text-slate-400 dark:text-dark-muted font-medium">Profil</span>
            </div>

            <div className="bg-white dark:bg-dark-surface rounded-3xl p-5 sm:p-7 border border-slate-200/80 dark:border-dark-border shadow-soft-md space-y-5">
              <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-dark-border">
                <div className="w-10 h-10 rounded-2xl bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 flex items-center justify-center text-base flex-shrink-0">
                  <i className="fa-solid fa-user"></i>
                </div>
                <div>
                  <h2 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white">
                    Profil Ma'lumotlari
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-dark-muted">
                    Ism, email, telefon va profil rasmini sozlang
                  </p>
                </div>
              </div>

              <form onSubmit={handleSaveProfile} className="space-y-4">
                {/* Name Input */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-dark-text">
                    Ismingiz (Name):
                  </label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder="Ismingizni kiriting"
                    className="w-full px-4 py-3 bg-slate-50 dark:bg-dark-secondary border border-slate-200 dark:border-dark-border text-slate-900 dark:text-dark-text rounded-2xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 font-bold transition-all"
                  />
                </div>

                {/* Phone Number Input using styled PhoneInput */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-slate-700 dark:text-dark-text">
                      Telefon raqam (Phone Number):
                    </label>
                    {profilePhone ? (
                      <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                        <i className="fa-solid fa-circle-check text-[10px]"></i> Tasdiqlangan
                      </span>
                    ) : (
                      <span className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                        Telegram orqali tasdiqlanadi
                      </span>
                    )}
                  </div>
                  <PhoneInput
                    value={editPhoneDigits}
                    onChange={(val) => {
                      setEditPhoneDigits(val);
                      setPhonePrecheckError('');
                    }}
                  />
                  {phonePrecheckError && (
                    <p className="text-xs text-rose-600 dark:text-rose-400 font-bold flex items-center gap-1 mt-1 animate-shake">
                      <i className="fa-solid fa-circle-exclamation text-xs"></i>
                      <span>{phonePrecheckError}</span>
                    </p>
                  )}
                  {editPhoneDigits && editPhoneDigits.length === 9 && editPhoneDigits !== (profilePhone ? profilePhone.replace(/[^0-9]/g, '').slice(-9) : '') && (
                    <div className="pt-1.5">
                      <button
                        type="button"
                        onClick={handlePrecheckAndVerifyPhone}
                        disabled={isCheckingPhone}
                        className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl text-xs sm:text-sm shadow-soft-sm hover:shadow-glow-emerald transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                      >
                        {isCheckingPhone ? (
                          <i className="fa-solid fa-circle-notch fa-spin text-xs"></i>
                        ) : (
                          <i className="fa-solid fa-shield-check text-xs"></i>
                        )}
                        <span>{isCheckingPhone ? 'Tekshirilmoqda...' : 'Tasdiqlash'}</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Email Field: Editable if null/empty for phone accounts, disabled if set */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-slate-700 dark:text-dark-text">
                      Email:
                    </label>
                    {!isEmailBindingAllowed && (
                      <span className="text-[10px] text-slate-400 dark:text-dark-muted font-medium">
                        O'zgartirib bo'lmaydi
                      </span>
                    )}
                  </div>
                  <input
                    type="email"
                    disabled={!isEmailBindingAllowed}
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    placeholder="ismingiz@example.com"
                    className={`w-full px-4 py-3 rounded-2xl text-xs sm:text-sm border transition-all ${
                      isEmailBindingAllowed
                        ? 'bg-slate-50 dark:bg-dark-secondary border-slate-200 dark:border-dark-border text-slate-900 dark:text-dark-text focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500'
                        : 'bg-slate-100/80 dark:bg-dark-secondary/50 border-slate-200 dark:border-dark-border text-slate-500 dark:text-dark-muted cursor-not-allowed'
                    }`}
                  />
                </div>

                {/* Parol o'rnatish: Rendered if Telegram/Phone user and email was null/empty */}
                {isEmailBindingAllowed && editEmail.trim() && (
                  <div className="p-4 bg-brand-50/50 dark:bg-brand-950/30 rounded-2xl border border-brand-200/60 dark:border-brand-900/40 space-y-3 animate-in fade-in duration-200">
                    <div className="flex items-center gap-2 text-xs font-bold text-brand-800 dark:text-brand-300">
                      <i className="fa-solid fa-key text-amber-500"></i>
                      <span>Parol o'rnatish (Email orqali kirish uchun)</span>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700 dark:text-dark-text">
                        Yangi parol:
                      </label>
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Kamida 6 ta belgi"
                          className="w-full pl-4 pr-11 py-2.5 bg-white dark:bg-dark-surface border border-slate-200 dark:border-dark-border text-slate-900 dark:text-dark-text rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 font-medium transition-all"
                        />
                        {/* Independent Vertically Centered Eye Icon */}
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs p-1 cursor-pointer flex items-center justify-center"
                        >
                          <i className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700 dark:text-dark-text">
                        Parolni tasdiqlang:
                      </label>
                      <div className="relative">
                        <input
                          type={showConfirmPassword ? 'text' : 'password'}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Parolni qayta kiriting"
                          className="w-full pl-4 pr-11 py-2.5 bg-white dark:bg-dark-surface border border-slate-200 dark:border-dark-border text-slate-900 dark:text-dark-text rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 font-medium transition-all"
                        />
                        {/* Independent Vertically Centered Eye Icon */}
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs p-1 cursor-pointer flex items-center justify-center"
                        >
                          <i className={`fa-solid ${showConfirmPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Profile Picture URL */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-dark-text">
                    Profil Rasmi URL (Ixtiyoriy):
                  </label>
                  <input
                    type="url"
                    value={customAvatarUrl}
                    onChange={(e) => setCustomAvatarUrl(e.target.value)}
                    placeholder="https://example.com/photo.jpg"
                    className="w-full px-4 py-3 bg-slate-50 dark:bg-dark-secondary border border-slate-200 dark:border-dark-border text-slate-900 dark:text-dark-text rounded-2xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition-all placeholder:text-slate-400"
                  />
                  <p className="text-[11px] text-slate-400 dark:text-dark-muted">
                    To'g'ridan-to'g'ri rasm havolasini kiriting yoki bo'sh qoldirib bosh harfli logotipdan foydalaning.
                  </p>
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-dark-border">
                  <button
                    type="button"
                    onClick={handleBack}
                    className="px-5 py-2.5 border border-slate-200 dark:border-dark-border text-slate-600 dark:text-dark-muted rounded-2xl text-xs sm:text-sm font-bold hover:bg-slate-50 dark:hover:bg-dark-secondary transition cursor-pointer"
                  >
                    Bekor qilish
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingProfile}
                    className="px-6 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-2xl text-xs sm:text-sm font-bold shadow-soft-sm transition cursor-pointer flex items-center gap-2 disabled:opacity-50 active:scale-95 font-display"
                  >
                    {isSavingProfile && <i className="fa-solid fa-circle-notch fa-spin text-xs"></i>}
                    <span>{isSavingProfile ? 'Saqlanmoqda...' : 'Saqlash'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* =========================================================================
            DEDICATED VIEW 2: SYSTEM SETTINGS
            ========================================================================= */}
        {currentView === 'system' && (
          <div className="space-y-4 animate-in fade-in slide-in-from-right-4 duration-200">
            {/* Header / Back Bar within View */}
            <div className="flex items-center justify-between px-1">
              <button
                type="button"
                onClick={handleBack}
                className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-brand-600 dark:text-brand-400 hover:underline cursor-pointer"
              >
                <i className="fa-solid fa-arrow-left text-xs"></i>
                <span>Orqaga (Sozlamalar)</span>
              </button>
              <span className="text-xs text-slate-400 dark:text-dark-muted font-medium">Tizim</span>
            </div>

            <div className="bg-white dark:bg-dark-surface rounded-3xl p-5 sm:p-7 border border-slate-200/80 dark:border-dark-border shadow-soft-md space-y-6">
              <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-dark-border">
                <div className="w-10 h-10 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center text-base flex-shrink-0">
                  <i className="fa-solid fa-sliders"></i>
                </div>
                <div>
                  <h2 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white">
                    Tizim Sozlamalari
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-dark-muted">
                    Shrift o'lchami, shrift turi va vizual parametrlarni sozlang
                  </p>
                </div>
              </div>

              {/* Font Size Option with Continuous Smooth Slider */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="fontSizeSlider"
                    className="text-xs sm:text-sm font-bold text-slate-800 dark:text-dark-text flex items-center gap-2"
                  >
                    <i className="fa-solid fa-text-height text-slate-400"></i>
                    <span>Shrift o'lchami: {fontScale.toFixed(2).replace(/\.?0+$/, '')}x</span>
                  </label>
                  <span className="px-2.5 py-0.5 rounded-full bg-brand-50 dark:bg-brand-950/60 border border-brand-200/70 dark:border-brand-800/60 text-brand-700 dark:text-brand-300 text-xs font-black">
                    {fontScale.toFixed(2).replace(/\.?0+$/, '')}x
                  </span>
                </div>

                <div className="px-1 pt-1 pb-1 space-y-2">
                  <input
                    id="fontSizeSlider"
                    type="range"
                    min="0.7"
                    max="1.5"
                    step="0.05"
                    value={fontScale}
                    onChange={(e) => handleContinuousFontScaleChange(parseFloat(e.target.value))}
                    aria-label="Shrift o'lchamini sozlash"
                    aria-valuemin={0.7}
                    aria-valuemax={1.5}
                    aria-valuenow={fontScale}
                    className="w-full h-2.5 bg-slate-200 dark:bg-dark-secondary rounded-lg appearance-none cursor-pointer accent-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
                  />
                  <div className="flex justify-between items-center text-[11px] text-slate-400 dark:text-dark-muted font-bold px-0.5">
                    <span>0.7x (Kichik)</span>
                    <span
                      onClick={() => handleContinuousFontScaleChange(1.0)}
                      className="cursor-pointer hover:text-brand-600 dark:hover:text-brand-400 underline"
                    >
                      1.0x (Standart)
                    </span>
                    <span>1.5x (Katta)</span>
                  </div>
                </div>
              </div>

              {/* App Font Style Option (Vertical Single Column Stacked List) */}
              <div className="space-y-2.5 pt-4 border-t border-slate-100 dark:border-dark-border">
                <label className="text-xs sm:text-sm font-bold text-slate-800 dark:text-dark-text flex items-center gap-2">
                  <i className="fa-solid fa-font text-slate-400"></i>
                  <span>Ilova Shrifti (App Font)</span>
                </label>

                <div className="flex flex-col gap-2">
                  {FONT_OPTIONS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => handleFontChange(f.id)}
                      className={`w-full p-3.5 rounded-2xl text-left border transition-all cursor-pointer flex items-center justify-between ${
                        appFont === f.id
                          ? 'bg-brand-50/90 dark:bg-brand-950/60 border-brand-500 text-brand-900 dark:text-brand-200 ring-1 ring-brand-500 shadow-soft-sm'
                          : 'bg-slate-50/80 dark:bg-dark-secondary/80 border-slate-200 dark:border-dark-border text-slate-700 dark:text-dark-muted hover:bg-slate-100 dark:hover:bg-dark-secondary'
                      }`}
                    >
                      <p className={`text-xs sm:text-sm font-bold text-slate-900 dark:text-white ${f.fontClass}`}>
                        {f.name}
                      </p>
                      {appFont === f.id && (
                        <i className="fa-solid fa-circle-check text-brand-600 dark:text-brand-400 text-base"></i>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* Animations Toggle Switch */}
              <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-dark-border">
                <div>
                  <p className="text-xs sm:text-sm font-bold text-slate-800 dark:text-dark-text">
                    Animatsiyalar (Animations)
                  </p>
                  <p className="text-xs text-slate-500 dark:text-dark-muted">
                    Vizual silliq o'tishlar va animatsiyalar
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAnimationsToggle}
                  className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors cursor-pointer ${
                    animationsEnabled ? 'bg-brand-600' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform shadow-soft-sm ${
                      animationsEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* =========================================================================
            DEDICATED VIEW 3: CONTACT / HELP
            ========================================================================= */}
        {currentView === 'contact' && (
          <div className="space-y-4 animate-in fade-in slide-in-from-right-4 duration-200">
            {/* Header / Back Bar within View */}
            <div className="flex items-center justify-between px-1">
              <button
                type="button"
                onClick={handleBack}
                className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-brand-600 dark:text-brand-400 hover:underline cursor-pointer"
              >
                <i className="fa-solid fa-arrow-left text-xs"></i>
                <span>Orqaga (Sozlamalar)</span>
              </button>
              <span className="text-xs text-slate-400 dark:text-dark-muted font-medium">Yordam</span>
            </div>

            <div className="bg-white dark:bg-dark-surface rounded-3xl p-5 sm:p-7 border border-slate-200/80 dark:border-dark-border shadow-soft-md space-y-5">
              <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-dark-border">
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-base flex-shrink-0">
                  <i className="fa-solid fa-headset"></i>
                </div>
                <div>
                  <h2 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white">
                    Bog'lanish / Yordam
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-dark-muted">
                    Savol yoki takliflaringizni to'g'ridan-to'g'ri yuboring
                  </p>
                </div>
              </div>

              <form onSubmit={handleSendContact} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-dark-text">Mavzu</label>
                  <input
                    type="text"
                    required
                    value={contactSubject}
                    onChange={(e) => setContactSubject(e.target.value)}
                    placeholder="Masalan: Yangi xususiyat taklifi"
                    className="w-full px-4 py-3 bg-slate-50 dark:bg-dark-secondary border border-slate-200 dark:border-dark-border text-slate-900 dark:text-dark-text rounded-2xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition-all"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-dark-text">Xabaringiz</label>
                  <textarea
                    required
                    rows={4}
                    value={contactMessage}
                    onChange={(e) => setContactMessage(e.target.value)}
                    placeholder="Fikr yoki muammoingizni batafsil yozing..."
                    className="w-full px-4 py-3 bg-slate-50 dark:bg-dark-secondary border border-slate-200 dark:border-dark-border text-slate-900 dark:text-dark-text rounded-2xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition-all"
                  ></textarea>
                </div>

                {/* Contact Information (Email) */}
                <div className="p-4 bg-slate-50 dark:bg-dark-secondary rounded-2xl space-y-2 border border-slate-100 dark:border-dark-border">
                  <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                    <i className="fa-solid fa-envelope text-emerald-500 text-sm w-4 text-center"></i>
                    <span className="font-semibold text-slate-500 dark:text-dark-muted">Email:</span>
                    <a
                      href="mailto:unboy7700@gmail.com"
                      className="font-bold text-slate-900 dark:text-white hover:underline"
                    >
                      unboy7700@gmail.com
                    </a>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100 dark:border-dark-border">
                  <button
                    type="button"
                    onClick={handleBack}
                    className="px-5 py-2.5 border border-slate-200 dark:border-dark-border text-slate-600 dark:text-dark-muted rounded-2xl text-xs sm:text-sm font-bold hover:bg-slate-50 dark:hover:bg-dark-secondary transition cursor-pointer"
                  >
                    Bekor qilish
                  </button>
                  <button
                    type="submit"
                    disabled={contactSent}
                    className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs sm:text-sm font-bold shadow-soft-sm transition cursor-pointer flex items-center gap-2 active:scale-95 font-display disabled:opacity-60"
                  >
                    {contactSent ? (
                      <i className="fa-solid fa-circle-notch fa-spin text-xs"></i>
                    ) : (
                      <i className="fa-solid fa-paper-plane text-xs"></i>
                    )}
                    <span>{contactSent ? 'Yuborilmoqda...' : 'Xabarni Yuborish'}</span>
                  </button>
                </div>
              </form>
            </div>

            {/* Past Support Tickets Section */}
            {userTickets.length > 0 && (
              <div className="bg-white dark:bg-dark-surface rounded-3xl p-5 sm:p-7 border border-slate-200/80 dark:border-dark-border shadow-soft-md space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-dark-border">
                  <h3 className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white flex items-center gap-2">
                    <i className="fa-solid fa-clock-rotate-left text-brand-600 dark:text-brand-400"></i>
                    <span>Mening Murojaatlarim ({userTickets.length})</span>
                  </h3>
                  <button
                    onClick={fetchUserTickets}
                    disabled={loadingTickets}
                    className="text-[11px] font-bold text-brand-600 dark:text-brand-400 hover:underline inline-flex items-center gap-1"
                  >
                    <i className={`fa-solid fa-rotate-right text-[10px] ${loadingTickets ? 'fa-spin' : ''}`}></i>
                    <span>Yangilash</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {userTickets.map((t) => (
                    <div
                      key={t.id}
                      onClick={() => {
                        setSelectedChatTicketId(t.id);
                        setIsChatModalOpen(true);
                      }}
                      className="p-3.5 rounded-2xl border border-slate-100 dark:border-dark-border bg-slate-50/60 dark:bg-dark-secondary/50 hover:border-brand-300 dark:hover:border-brand-700/60 hover:bg-white dark:hover:bg-dark-secondary transition-all cursor-pointer shadow-soft-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-xs text-slate-900 dark:text-dark-text truncate">
                              {t.subject}
                            </span>
                            <span
                              className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full border ${
                                t.status === 'RESOLVED'
                                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800'
                                  : 'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800'
                              }`}
                            >
                              {t.status === 'RESOLVED' ? 'Hal qilindi' : 'Ochiq'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-dark-muted mt-1 line-clamp-1">
                            {t.lastMessage?.content || t.message || 'Xabar yo\'q'}
                          </p>
                        </div>
                        <span className="text-[10px] font-bold text-brand-600 dark:text-brand-400 flex items-center gap-1 flex-shrink-0 mt-0.5">
                          <span>Chat</span>
                          <i className="fa-solid fa-chevron-right text-[9px]"></i>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* =========================================================================
            DEDICATED VIEW 4: ABOUT US
            ========================================================================= */}
        {currentView === 'about' && (
          <div className="space-y-4 animate-in fade-in slide-in-from-right-4 duration-200">
            {/* Header / Back Bar within View */}
            <div className="flex items-center justify-between px-1">
              <button
                type="button"
                onClick={handleBack}
                className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-brand-600 dark:text-brand-400 hover:underline cursor-pointer"
              >
                <i className="fa-solid fa-arrow-left text-xs"></i>
                <span>Orqaga (Sozlamalar)</span>
              </button>
              <span className="text-xs text-slate-400 dark:text-dark-muted font-medium">Haqida</span>
            </div>

            <div className="bg-white dark:bg-dark-surface rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-dark-border shadow-soft-md space-y-4">
              <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-dark-border">
                <div className="w-10 h-10 rounded-2xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 flex items-center justify-center text-base flex-shrink-0">
                  <i className="fa-solid fa-circle-info"></i>
                </div>
                <div>
                  <h2 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white">
                    Biz Haqimizda
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-dark-muted">
                    Brainsta AI ilovasi haqida ma'lumot
                  </p>
                </div>
              </div>

              {/* Simple, readable paragraphs without excessive decoration */}
              <div className="space-y-3 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                <p>
                  Brainsta AI is an intelligent vocabulary learning platform designed to help users learn, review, and improve their vocabulary.
                </p>
                <p>
                  The application uses spaced repetition to help users review words at the right time and improve long-term retention.
                </p>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Phone OTP Verification Modal for Binding in Profile */}
      <PhoneVerificationModal
        isOpen={showPhoneBindingModal}
        onClose={() => setShowPhoneBindingModal(false)}
        initialPhone={editPhoneDigits}
        onSuccess={(verifiedPhone, verifiedSessionId) => {
          setProfilePhone(verifiedPhone);
          executeProfileUpdate(verifiedPhone, verifiedSessionId);
        }}
      />

      {/* DELETE ACCOUNT CONFIRMATION MODAL */}
      {isDeleteDialogOpen && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-dark-surface max-w-md w-full rounded-3xl p-6 sm:p-7 shadow-2xl border border-rose-200 dark:border-rose-950/80 animate-in zoom-in-95 duration-200 space-y-5 my-auto">
            <div className="w-14 h-14 rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center text-2xl mx-auto shadow-soft-sm">
              <i className="fa-solid fa-triangle-exclamation"></i>
            </div>

            <div className="text-center space-y-2">
              <h3 className="text-lg sm:text-xl font-black font-display text-slate-900 dark:text-white">
                Are you sure you want to delete your account?
              </h3>
              <p className="text-xs sm:text-sm text-rose-600 dark:text-rose-400 font-bold">
                This action cannot be undone.
              </p>
              <p className="text-xs text-slate-500 dark:text-dark-muted pt-1">
                Barcha so'zlaringiz, takrorlash statistikangiz va ma'lumotlaringiz butunlay o'chiriladi.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                disabled={isDeletingAccount}
                onClick={() => setIsDeleteDialogOpen(false)}
                className="py-3 px-4 rounded-2xl border border-slate-200 dark:border-dark-border text-slate-700 dark:text-dark-muted font-bold text-xs sm:text-sm hover:bg-slate-100 dark:hover:bg-dark-secondary transition-all cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingAccount}
                onClick={handleDeleteAccount}
                className="py-3 px-4 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs sm:text-sm shadow-soft-sm hover:shadow-glow-rose transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 active:scale-95"
              >
                {isDeletingAccount && <i className="fa-solid fa-circle-notch fa-spin text-xs"></i>}
                <span>{isDeletingAccount ? "O'chirilmoqda..." : 'Delete Account'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* LOG OUT CONFIRMATION MODAL */}
      {isLogoutDialogOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-dark-surface max-w-md w-full rounded-3xl p-6 sm:p-7 shadow-2xl border border-slate-200/80 dark:border-dark-border animate-in zoom-in-95 duration-200 space-y-5 my-auto">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-dark-secondary text-slate-700 dark:text-slate-200 flex items-center justify-center text-2xl mx-auto shadow-soft-sm">
              <i className="fa-solid fa-arrow-right-from-bracket"></i>
            </div>

            <div className="text-center space-y-1.5">
              <h3 className="text-lg sm:text-xl font-black font-display text-slate-900 dark:text-white">
                Are you sure you want to log out?
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-dark-muted">
                Tizimdan chiqmoqchimisiz?
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                disabled={isLoggingOut}
                onClick={() => setIsLogoutDialogOpen(false)}
                className="py-3 px-4 rounded-2xl border border-slate-200 dark:border-dark-border text-slate-700 dark:text-dark-muted font-bold text-xs sm:text-sm hover:bg-slate-100 dark:hover:bg-dark-secondary transition-all cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isLoggingOut}
                onClick={handleConfirmLogout}
                className="py-3 px-4 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100 font-bold text-xs sm:text-sm shadow-soft-sm transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 active:scale-95"
              >
                {isLoggingOut && <i className="fa-solid fa-circle-notch fa-spin text-xs"></i>}
                <span>{isLoggingOut ? 'Chiqilmoqda...' : 'Log Out'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Support Chat Modal */}
      <SupportChatModal
        isOpen={isChatModalOpen}
        ticketId={selectedChatTicketId}
        onClose={() => {
          setIsChatModalOpen(false);
          setSelectedChatTicketId(null);
        }}
        onTicketStatusChange={fetchUserTickets}
      />
    </div>
  );
}
