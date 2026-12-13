import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { APP_CONFIG } from '../config/appConfig';
import { useAppAuth } from './AppAuthContext';
import {
  loadActiveNotificationsForUser,
  loadActivePublicAnnouncements,
  loadPublicAppSettings,
  loadPublicFaqs,
  loadPublicHomeCards,
  loadPublicSiteContent,
  type AppAnnouncementRecord,
  type AppNotificationRecord,
  type FaqItemRecord,
  type HomeCardConfigRecord,
  type PublicSiteContentRecord,
} from '../services/cloudSyncService';

export interface PublicAppSettings {
  telegramUrl: string;
  telegramHandle: string;
  contactEmail: string;
  contactHours: string;
  officeLocation: string;
}

export interface PublicSiteContent {
  brandName: string;
  homeHeaderTitle: string;
  telegramButtonLabel: string;
  showTelegramButton: boolean;
  publicAdminContactEmail: string;
  assistantEnabled: boolean;
  assistantTitle: string;
  assistantSubtitle: string;
  commentsEnabled: boolean;
  notificationsEnabled: boolean;
  announcementBannerEnabled: boolean;
  betSlipEnabled: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
}

export interface PublicRuntimeConfig {
  assistantEnabled: boolean;
  assistantQuickPrompts: string[];
  disabledLeagues: string[];
  welcomeImageEnabled: boolean;
  hasWelcomeImage: boolean;
  welcomeImageVersion: string;
  updatedAt: string;
}

interface AppPublicConfigContextValue {
  settings: PublicAppSettings;
  siteContent: PublicSiteContent;
  announcements: AppAnnouncementRecord[];
  notifications: AppNotificationRecord[];
  unreadNotifCount: number;
  readNotifIds: Set<string>;
  notifDrawerOpen: boolean;
  openNotifDrawer: () => void;
  closeNotifDrawer: () => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  faqs: FaqItemRecord[];
  homeCardConfigs: HomeCardConfigRecord[];
  runtimeConfig: PublicRuntimeConfig;
  dismissedIds: Set<string>;
  dismissAnnouncement: (id: string) => void;
  refreshPublicConfig: () => Promise<void>;
}

const READ_NOTIFS_KEY = 'ovobrian_read_notif_ids_v1';

const DEFAULT_SETTINGS: PublicAppSettings = {
  telegramUrl: APP_CONFIG.telegramUrl,
  telegramHandle: APP_CONFIG.telegramHandle,
  contactEmail: APP_CONFIG.contactEmail,
  contactHours: APP_CONFIG.contactHours,
  officeLocation: APP_CONFIG.officeLocation,
};

export const DEFAULT_SITE_CONTENT: PublicSiteContent = {
  brandName: APP_CONFIG.brandName,
  homeHeaderTitle: APP_CONFIG.homeHeaderTitle,
  telegramButtonLabel: 'JOIN TELEGRAM',
  showTelegramButton: true,
  publicAdminContactEmail: APP_CONFIG.adminEmail,
  assistantEnabled: true,
  assistantTitle: 'Ask Anything About Football or This App',
  assistantSubtitle: 'Optional assistant — works for both guests and signed-in accounts.',
  commentsEnabled: true,
  notificationsEnabled: true,
  announcementBannerEnabled: true,
  betSlipEnabled: true,
  maintenanceMode: false,
  maintenanceMessage:
    'We are performing quick scheduled updates. Please check back in a few minutes.',
};

const DEFAULT_RUNTIME_CONFIG: PublicRuntimeConfig = {
  assistantEnabled: true,
  assistantQuickPrompts: [
    'Explain Over 1.5 and Over 2.5 goals',
    'How do Winning History WOON and X outcomes work?',
    'What do possession % and shots on target show?',
    'How does optional cloud sync work for guests?',
  ],
  disabledLeagues: [],
  welcomeImageEnabled: true,
  hasWelcomeImage: false,
  welcomeImageVersion: '',
  updatedAt: '',
};

function sanitizeHttpUrl(raw: string, fallback: string): string {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Fallback to safe default
  }
  return fallback;
}

function loadSavedReadNotifs(): Set<string> {
  try {
    const raw = localStorage.getItem(READ_NOTIFS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.map((x) => String(x)).slice(0, 200));
    }
  } catch {
    // Ignore storage read failure
  }
  return new Set();
}

const AppPublicConfigContext = createContext<AppPublicConfigContextValue | null>(null);

export function AppPublicConfigProvider({ children }: { children: ReactNode }) {
  const { user, vipStatus } = useAppAuth();
  const [settings, setSettings] = useState<PublicAppSettings>(DEFAULT_SETTINGS);
  const [siteContent, setSiteContent] = useState<PublicSiteContent>(DEFAULT_SITE_CONTENT);
  const [announcements, setAnnouncements] = useState<AppAnnouncementRecord[]>([]);
  const [notifications, setNotifications] = useState<AppNotificationRecord[]>([]);
  const [faqs, setFaqs] = useState<FaqItemRecord[]>([]);
  const [homeCardConfigs, setHomeCardConfigs] = useState<HomeCardConfigRecord[]>([]);
  const [runtimeConfig, setRuntimeConfig] = useState<PublicRuntimeConfig>(DEFAULT_RUNTIME_CONFIG);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => new Set());
  const [readNotifIds, setReadNotifIds] = useState<Set<string>>(loadSavedReadNotifs);
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);

  const refreshPublicConfig = useCallback(async () => {
    const [
      cloudSettings,
      cloudSite,
      activeAnns,
      activeNotifs,
      publicFaqs,
      publicHomeCards,
      runtimeRes,
    ] = await Promise.all([
      loadPublicAppSettings(),
      loadPublicSiteContent(),
      loadActivePublicAnnouncements(),
      loadActiveNotificationsForUser(user?.uid ?? null, Boolean(vipStatus?.vipGranted)),
      loadPublicFaqs(),
      loadPublicHomeCards(),
      fetch('/api/app/runtime-config')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]);

    if (cloudSettings) {
      setSettings({
        telegramUrl: sanitizeHttpUrl(cloudSettings.telegramUrl, DEFAULT_SETTINGS.telegramUrl),
        telegramHandle: cloudSettings.telegramHandle || DEFAULT_SETTINGS.telegramHandle,
        contactEmail: cloudSettings.contactEmail || DEFAULT_SETTINGS.contactEmail,
        contactHours: cloudSettings.contactHours || DEFAULT_SETTINGS.contactHours,
        officeLocation: cloudSettings.officeLocation || DEFAULT_SETTINGS.officeLocation,
      });
    }

    if (cloudSite) {
      const s: PublicSiteContentRecord = cloudSite;
      setSiteContent({
        brandName: s.brandName || DEFAULT_SITE_CONTENT.brandName,
        homeHeaderTitle: s.homeHeaderTitle || DEFAULT_SITE_CONTENT.homeHeaderTitle,
        telegramButtonLabel: s.telegramButtonLabel || DEFAULT_SITE_CONTENT.telegramButtonLabel,
        showTelegramButton: s.showTelegramButton,
        publicAdminContactEmail:
          s.publicAdminContactEmail || DEFAULT_SITE_CONTENT.publicAdminContactEmail,
        assistantEnabled: s.assistantEnabled,
        assistantTitle: s.assistantTitle || DEFAULT_SITE_CONTENT.assistantTitle,
        assistantSubtitle: s.assistantSubtitle || DEFAULT_SITE_CONTENT.assistantSubtitle,
        commentsEnabled: s.commentsEnabled,
        notificationsEnabled: s.notificationsEnabled,
        announcementBannerEnabled: s.announcementBannerEnabled,
        betSlipEnabled: s.betSlipEnabled,
        maintenanceMode: s.maintenanceMode,
        maintenanceMessage: s.maintenanceMessage || DEFAULT_SITE_CONTENT.maintenanceMessage,
      });
    }

    if (runtimeRes && typeof runtimeRes === 'object') {
      setRuntimeConfig({
        assistantEnabled:
          typeof runtimeRes.assistantEnabled === 'boolean'
            ? runtimeRes.assistantEnabled
            : DEFAULT_RUNTIME_CONFIG.assistantEnabled,
        assistantQuickPrompts: Array.isArray(runtimeRes.assistantQuickPrompts)
          ? runtimeRes.assistantQuickPrompts.map((p: unknown) => String(p || '')).filter(Boolean)
          : DEFAULT_RUNTIME_CONFIG.assistantQuickPrompts,
        disabledLeagues: Array.isArray(runtimeRes.disabledLeagues)
          ? runtimeRes.disabledLeagues.map((l: unknown) => String(l || '')).filter(Boolean)
          : [],
        welcomeImageEnabled:
          typeof runtimeRes.welcomeImageEnabled === 'boolean'
            ? runtimeRes.welcomeImageEnabled
            : true,
        hasWelcomeImage: Boolean(runtimeRes.hasWelcomeImage),
        welcomeImageVersion: String(runtimeRes.welcomeImageVersion || ''),
        updatedAt: String(runtimeRes.updatedAt || ''),
      });
    }

    setAnnouncements(activeAnns);
    setNotifications(activeNotifs);
    setFaqs(publicFaqs);
    setHomeCardConfigs(publicHomeCards);
  }, [user?.uid, vipStatus?.vipGranted]);

  useEffect(() => {
    void refreshPublicConfig();
  }, [refreshPublicConfig]);

  const dismissAnnouncement = useCallback((id: string) => {
    setDismissedIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  const persistReadNotifs = (next: Set<string>) => {
    try {
      localStorage.setItem(READ_NOTIFS_KEY, JSON.stringify(Array.from(next).slice(-200)));
    } catch {
      // Ignore storage write errors
    }
  };

  const markNotificationRead = useCallback((id: string) => {
    setReadNotifIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      persistReadNotifs(next);
      return next;
    });
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setReadNotifIds((prev) => {
      const next = new Set(prev);
      for (const n of notifications) next.add(n.id);
      persistReadNotifs(next);
      return next;
    });
  }, [notifications]);

  const unreadNotifCount = useMemo(() => {
    if (!siteContent.notificationsEnabled) return 0;
    return notifications.filter((n) => n.active && !readNotifIds.has(n.id)).length;
  }, [notifications, readNotifIds, siteContent.notificationsEnabled]);

  return (
    <AppPublicConfigContext.Provider
      value={{
        settings,
        siteContent,
        announcements,
        notifications,
        unreadNotifCount,
        readNotifIds,
        notifDrawerOpen,
        openNotifDrawer: () => setNotifDrawerOpen(true),
        closeNotifDrawer: () => setNotifDrawerOpen(false),
        markNotificationRead,
        markAllNotificationsRead,
        faqs,
        homeCardConfigs,
        runtimeConfig,
        dismissedIds,
        dismissAnnouncement,
        refreshPublicConfig,
      }}
    >
      {children}
    </AppPublicConfigContext.Provider>
  );
}

export function useAppPublicConfig() {
  const ctx = useContext(AppPublicConfigContext);
  if (!ctx) {
    throw new Error('useAppPublicConfig must be used inside AppPublicConfigProvider.');
  }
  return ctx;
}
