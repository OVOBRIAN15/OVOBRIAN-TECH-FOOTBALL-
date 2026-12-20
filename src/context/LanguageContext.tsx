import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type AppLanguage = 'en' | 'lg';

const STORAGE_KEY = 'ovobrian_app_language_v1';

type TranslationKey =
  | 'home'
  | 'notifications'
  | 'displayTheme'
  | 'language'
  | 'english'
  | 'luganda'
  | 'accountSync'
  | 'matchCenterChat'
  | 'ticketBuilder'
  | 'upgradeCheckout'
  | 'referralLeaderboard'
  | 'commentsFeedback'
  | 'privacyData'
  | 'adminDashboard'
  | 'allMatches'
  | 'coming'
  | 'ended'
  | 'myTeams'
  | 'tickets'
  | 'tipsters'
  | 'live'
  | 'refresh'
  | 'copy'
  | 'copied'
  | 'shareWhatsApp'
  | 'save'
  | 'send'
  | 'followClub'
  | 'following'
  | 'recentWinsTitle'
  | 'upgradeToVip'
  | 'downloadCard'
  | 'favoriteTeams'
  | 'addTeamPlaceholder'
  | 'noFavoritesYet';

const TRANSLATIONS: Record<AppLanguage, Record<TranslationKey, string>> = {
  en: {
    home: 'Home Screen',
    notifications: 'Notifications & Alerts',
    displayTheme: 'Display Theme',
    language: 'Language',
    english: 'English',
    luganda: 'Luganda',
    accountSync: 'Account & Cloud Sync',
    matchCenterChat: 'Live Match Center & Chat',
    ticketBuilder: 'Acca & Treble Builder',
    upgradeCheckout: 'Upgrade & Checkout',
    referralLeaderboard: 'Referral Leaderboard',
    commentsFeedback: 'Comments & Feedback',
    privacyData: 'Privacy & Data Control',
    adminDashboard: 'Administrator Dashboard',
    allMatches: 'All Matches',
    coming: 'Coming',
    ended: 'Ended',
    myTeams: 'My Teams',
    tickets: 'Tickets',
    tipsters: 'Tipsters',
    live: 'Live',
    refresh: 'Refresh',
    copy: 'Copy',
    copied: 'Copied!',
    shareWhatsApp: 'Share WhatsApp',
    save: 'Save',
    send: 'Send',
    followClub: 'Follow',
    following: 'Following',
    recentWinsTitle: 'Verified Recent Wins',
    upgradeToVip: 'Upgrade to All-Access VIP',
    downloadCard: 'Download PNG',
    favoriteTeams: 'My Favorite Teams',
    addTeamPlaceholder: 'Add a club (e.g. Arsenal, Barcelona, Vipers)...',
    noFavoritesYet: 'No favorite clubs followed yet. Tap the star icon on any match or add a team below.',
  },
  lg: {
    home: 'Omukutu Omutandikwa',
    notifications: 'Obubaka n’Okutegeezebwa',
    displayTheme: 'Endabika y’Ekifo',
    language: 'Olulimi',
    english: 'Olungereza',
    luganda: 'Oluganda',
    accountSync: 'Akawunti & Okutereka',
    matchCenterChat: 'Empaka mu Buliwo & Emboozi',
    ticketBuilder: 'Akola Tikiti (Acca & Treble)',
    upgradeCheckout: 'Okusasula VIP',
    referralLeaderboard: 'Abaleese Bannabwe',
    commentsFeedback: 'Ebirowoozo n’Okwemulugunya',
    privacyData: 'Ebyama & Data',
    adminDashboard: 'Ekifo ky’Omufuzi (Admin)',
    allMatches: 'Empaka Zonna',
    coming: 'Ezijja',
    ended: 'Eziwedde',
    myTeams: 'Ttiimu Zange',
    tickets: 'Tikiti',
    tipsters: 'Abalaguzi',
    live: 'Kati',
    refresh: 'Ddamu',
    copy: 'Koppa',
    copied: 'Kikoppeddwa!',
    shareWhatsApp: 'Weereza ku WhatsApp',
    save: 'Tereka',
    send: 'Weereza',
    followClub: 'Goberera',
    following: 'Ogoberera',
    recentWinsTitle: 'Obuyitirivu obw’Ekituufu',
    upgradeToVip: 'Yingira mu VIP Enzijuvu',
    downloadCard: 'Wanula PNG',
    favoriteTeams: 'Ttiimu Zange Enzigulwa',
    addTeamPlaceholder: 'Yongerako ttiimu (e.g. Arsenal, Barcelona, Vipers)...',
    noFavoritesYet: 'Tonaba kugoberera ttiimu yonna. Nyiga emmunyeenye ku mupiira oba yongerako wano wansi.',
  },
};

interface LanguageContextValue {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  t: (key: TranslationKey) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

function loadStoredLanguage(): AppLanguage {
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    return val === 'lg' ? 'lg' : 'en';
  } catch {
    return 'en';
  }
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>(() => loadStoredLanguage());

  useEffect(() => {
    try {
      document.documentElement.lang = language === 'lg' ? 'lg' : 'en';
      localStorage.setItem(STORAGE_KEY, language);
    } catch {
      // Ignore storage failures
    }
  }, [language]);

  const setLanguage = useCallback((lang: AppLanguage) => {
    setLanguageState(lang);
  }, []);

  const t = useCallback(
    (key: TranslationKey) => TRANSLATIONS[language][key] ?? TRANSLATIONS.en[key] ?? key,
    [language],
  );

  const value = useMemo(
    () => ({ language, setLanguage, t }),
    [language, setLanguage, t],
  );

  return (
    <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    return {
      language: 'en',
      setLanguage: () => {},
      t: (key: TranslationKey) => TRANSLATIONS.en[key] ?? key,
    };
  }
  return ctx;
}
