export interface TermsSection {
  id: string;
  title: string;
  points: string[];
}

export interface ContactConfig {
  label: string;
  url: string;
  handle: string;
  guidance: {
    title: string;
    intro: string;
    tip: string;
    ctaLabel: string;
  };
}

export interface TermsConfig {
  label: string;
  href: string;
  pageTitle: string;
  pageSubtitle: string;
  billingBadge: string;
  lastUpdated: string;
  sections: TermsSection[];
}

export interface LegalAndContactConfig {
  brandName: string;
  copyrightSuffix: string;
  terms: TermsConfig;
  contact: ContactConfig;
}

/**
 * Centralized, easily editable configuration for Terms & Conditions and Contact links/copy.
 * Edit section titles, bullet points, billing wording, or the Telegram contact URL here,
 * and both the Footer and `/terms` page will update automatically.
 */
export const LEGAL_AND_CONTACT_CONFIG: LegalAndContactConfig = {
  brandName: 'Brainsta AI',
  copyrightSuffix: 'Barcha huquqlar himoyalangan.',
  terms: {
    label: 'Foydalanish shartlari',
    href: '/terms',
    pageTitle: 'Foydalanish shartlari',
    pageSubtitle:
      "Platformadan foydalanish tartibi, akkaunt xavfsizligi, maxfiylik va AI imkoniyatlari haqida asosiy ma'lumotlar.",
    billingBadge: 'Hozircha mutlaqo bepul',
    lastUpdated: '2026',
    sections: [
      {
        id: 'general-and-billing',
        title: "1. Umumiy qoidalar va to'lov",
        points: [
          "Platforma lug'at yuritish, takrorlash va sun'iy intellekt yordamida so'z o'rganish imkonini beradi.",
          "Platformadan foydalanish hozircha mutlaqo bepul — tizimda hozircha hech qanday pulli obuna, to'lov yoki moliyaviy tranzaksiyalar mavjud emas.",
        ],
      },
      {
        id: 'account-and-auth',
        title: '2. Akkaunt va kirish usullari',
        points: [
          'Platformaga Email va parol, Google akkaunti, telefon raqam hamda Telegram tasdiqlash boti orqali yoki Telegram ichidagi ilova orqali kirish mumkin.',
          "Telefon orqali tasdiqlashda foydalanuvchi maxsus havola orqali Telegram botga o'tib, o'z telefon raqamini ulashishi va yuborilgan tasdiqlash kodini kiritishi kifoya.",
          "Akkauntga kirish ma'lumotlari (parol, akkaunt va Telegram seansi) xavfsizligi uchun foydalanuvchi o'zi javobgar hisoblanadi.",
        ],
      },
      {
        id: 'privacy-and-security',
        title: "3. Shaxsiy ma'lumotlar maxfiyligi va xavfsizligi",
        points: [
          "Foydalanuvchilarning shaxsiy ma'lumotlari va kirish ma'lumotlari shifrlangan holda saqlanadi hamda tizim xavfsizligi choralari bilan himoyalanadi.",
          "Foydalanuvchi ma'lumotlari hech kimga berilmaydi, sotilmaydi va uchinchi shaxslarga topshirilmaydi (qonunchilikda talab qilingan holatlar bundan mustasno).",
          "Foydalanuvchi qo'shgan so'zlar, tarjimalar, mashq/test natijalari va murojaatlar faqat platforma ishlashi va foydalanuvchiga qulaylik yaratish uchun ishlatiladi.",
        ],
      },
      {
        id: 'ai-usage',
        title: "4. Sun'iy intellekt (AI) funksiyalaridan foydalanish",
        points: [
          "AI yordamida yaratilgan tarjimalar, misollar, hikoyalar va mashqlar o'quv yordamchisi hisoblanadi; ulardan foydalanishda matn mazmunini tekshirib borish tavsiya etiladi.",
          "Platformadan qonunga xilof maqsadlarda, tizimni ortiqcha yuklash yoki boshqa foydalanuvchilarga noqulaylik/zarar yetkazish uchun foydalanish taqiqlanadi.",
        ],
      },
      {
        id: 'service-and-updates',
        title: "5. Xizmat ko'rsatish va yangilanishlar",
        points: [
          'Texnik ishlar, yangilanishlar yoki vaqtinchalik nosozliklar sababli xizmat vaqtinchalik cheklanishi mumkin.',
          'Ushbu foydalanish shartlari loyiha rivojlanishiga qarab yangilanishi mumkin.',
        ],
      },
    ],
  },
  contact: {
    label: 'Aloqa',
    url: 'https://t.me/hijaziy',
    handle: '@hijaziy',
    guidance: {
      title: "Bog'lanish va murojaatlar",
      intro:
        "Savollar, takliflar, texnik xatoliklar yoki akkaunt bo'yicha murojaatlar uchun to'g'ridan-to'g'ri https://t.me/hijaziy havolasi orqali bog'laning.",
      tip:
        "Murojaat yuborayotganda qaysi bo'lim (Kirish/Akkaunt, Lug'at/AI, Xatolik yoki Taklif) bo'yicha yozayotganingizni va muammoni qisqa, aniq bayon qiling.",
      ctaLabel: 'Telegramda yozish',
    },
  },
};
