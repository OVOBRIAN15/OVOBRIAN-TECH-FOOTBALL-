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
  DEFAULT_MOMO_CONFIG,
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
import {
  fetchDailyPerformanceNotifications,
  fetchVapidPublicKey,
  generateDailyPerformanceNotificationNow,
  registerPushSubscription,
  triggerDailyPushBroadcast,
  unregisterPushSubscription,
} from '../services/footballApi';
import type { DailyPerformanceReport } from '../types/football';

export interface PublicAppSettings {
  telegramUrl: string;
  telegramHandle: string;
  contactEmail: string;
  contactHours: string;
  officeLocation: string;
  mtnMomoNumber: string;
  airtelMoneyNumber: string;
  mtnAccountName: string;
  airtelAccountName: string;
  momoAccountName: string;
  vipDailyUgx: number;
  vipWeeklyUgx: number;
  vipMonthlyUgx: number;
  vipLifetimeUgx: number;
  memberEmailReceiptsEnabled: boolean;
  referralBonusDays: number;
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
  dailyPerfReports: DailyPerformanceReport[];
  latestDailyReport: DailyPerformanceReport | null;
  generatingDailyReport: boolean;
  generateDailyDigestNow: () => Promise<DailyPerformanceReport | null>;
  sendBrowserAlertForReport: (
    report?: DailyPerformanceReport | null,
  ) => Promise<'sent' | 'permission_denied' | 'unsupported'>;
  pushSupported: boolean;
  pushSubscribed: boolean;
  pushSubscriberCount: number;
  pushBusy: boolean;
  enableAutomaticPushPopups: () => Promise<'subscribed' | 'permission_denied' | 'unsupported'>;
  disableAutomaticPushPopups: () => Promise<void>;
  sendTestPushPopup: () => Promise<{ sentCount: number; totalSubscribers: number }>;
  popupToast: {
    id: string;
    title: string;
    message: string;
    actionRoute?: string;
  } | null;
  dismissPopupToast: () => void;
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
const PUSHED_BROWSER_NOTIFS_KEY = 'ovobrian_browser_pushed_notifs_v1';
const DAILY_PERF_CACHE_KEY = 'ovobrian_daily_perf_cache_v1';
const PUBLIC_CACHE_KEY = 'ovobrian_public_config_cache_v1';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

const DEFAULT_SETTINGS: PublicAppSettings = {
  telegramUrl: APP_CONFIG.telegramUrl,
  telegramHandle: APP_CONFIG.telegramHandle,
  contactEmail: APP_CONFIG.contactEmail,
  contactHours: APP_CONFIG.contactHours,
  officeLocation: APP_CONFIG.officeLocation,
  mtnMomoNumber: DEFAULT_MOMO_CONFIG.mtnMomoNumber,
  airtelMoneyNumber: DEFAULT_MOMO_CONFIG.airtelMoneyNumber,
  mtnAccountName: DEFAULT_MOMO_CONFIG.mtnAccountName,
  airtelAccountName: DEFAULT_MOMO_CONFIG.airtelAccountName,
  momoAccountName: DEFAULT_MOMO_CONFIG.momoAccountName,
  vipDailyUgx: DEFAULT_MOMO_CONFIG.vipDailyUgx,
  vipWeeklyUgx: DEFAULT_MOMO_CONFIG.vipWeeklyUgx,
  vipMonthlyUgx: DEFAULT_MOMO_CONFIG.vipMonthlyUgx,
  vipLifetimeUgx: DEFAULT_MOMO_CONFIG.vipLifetimeUgx,
  memberEmailReceiptsEnabled: DEFAULT_MOMO_CONFIG.memberEmailReceiptsEnabled,
  referralBonusDays: DEFAULT_MOMO_CONFIG.referralBonusDays,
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

function loadSavedSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key);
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

function getKampalaSevenDayCutoffKey(): string {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Kampala',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const parts = fmt.formatToParts(new Date());
    const y = Number(parts.find((p) => p.type === 'year')?.value) || new Date().getUTCFullYear();
    const m = Number(parts.find((p) => p.type === 'month')?.value) || new Date().getUTCMonth() + 1;
    const d = Number(parts.find((p) => p.type === 'day')?.value) || new Date().getUTCDate();
    const cutoffDt = new Date(Date.UTC(y, m - 1, d - 6));
    const pad2 = (n: number) => String(n).padStart(2, '0');
    return `${cutoffDt.getUTCFullYear()}-${pad2(cutoffDt.getUTCMonth() + 1)}-${pad2(cutoffDt.getUTCDate())}`;
  } catch {
    return new Date(Date.now() - 6 * 86_400_000).toISOString().slice(0, 10);
  }
}

function filterCleanSevenDayReports(list: DailyPerformanceReport[]): DailyPerformanceReport[] {
  const cutoff = getKampalaSevenDayCutoffKey();
  return list
    .filter(
      (r) =>
        Boolean(r?.sectionKey) &&
        Number(r?.totalSettled || 0) > 0 &&
        String(r?.dateKey || '') >= cutoff,
    )
    .slice(0, 60);
}

function loadCachedDailyReports(): DailyPerformanceReport[] {
  try {
    const raw = localStorage.getItem(DAILY_PERF_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? filterCleanSevenDayReports(parsed) : [];
  } catch {
    return [];
  }
}

function loadCachedPublicSnapshot(): {
  faqs?: FaqItemRecord[];
  notifications?: AppNotificationRecord[];
  announcements?: AppAnnouncementRecord[];
} {
  try {
    const raw = localStorage.getItem(PUBLIC_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function reportToAppNotification(report: DailyPerformanceReport): AppNotificationRecord {
  const isVipSection = Boolean(report.sectionKey && report.sectionKey !== 'daily-free-tips');
  return {
    id: report.id,
    targetType: isVipSection ? 'vip' : 'all',
    targetUid: 'all',
    title: report.title,
    message: report.message,
    level: report.level,
    actionRoute: report.actionRoute,
    active: true,
    senderLabel: report.sectionLabel || 'Daily Recap',
    createdAtIso: report.generatedAtIso,
    updatedAtIso: report.generatedAtIso,
  };
}

const AppPublicConfigContext = createContext<AppPublicConfigContextValue | null>(null);

export function AppPublicConfigProvider({ children }: { children: ReactNode }) {
  const { user, vipStatus } = useAppAuth();
  const initialCache = useMemo(() => loadCachedPublicSnapshot(), []);
  const [settings, setSettings] = useState<PublicAppSettings>(DEFAULT_SETTINGS);
  const [siteContent, setSiteContent] = useState<PublicSiteContent>(DEFAULT_SITE_CONTENT);
  const [announcements, setAnnouncements] = useState<AppAnnouncementRecord[]>(
    () => initialCache.announcements ?? [],
  );
  const [cloudNotifications, setCloudNotifications] = useState<AppNotificationRecord[]>(
    () => initialCache.notifications ?? [],
  );
  const [dailyPerfReports, setDailyPerfReports] = useState<DailyPerformanceReport[]>(
    loadCachedDailyReports,
  );
  const [generatingDailyReport, setGeneratingDailyReport] = useState(false);
  const [faqs, setFaqs] = useState<FaqItemRecord[]>(() => initialCache.faqs ?? []);
  const [homeCardConfigs, setHomeCardConfigs] = useState<HomeCardConfigRecord[]>([]);
  const [runtimeConfig, setRuntimeConfig] = useState<PublicRuntimeConfig>(DEFAULT_RUNTIME_CONFIG);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => new Set());
  const [readNotifIds, setReadNotifIds] = useState<Set<string>>(() => loadSavedSet(READ_NOTIFS_KEY));
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushSubscriberCount, setPushSubscriberCount] = useState(0);
  const [pushBusy, setPushBusy] = useState(false);
  const [popupToast, setPopupToast] = useState<{
    id: string;
    title: string;
    message: string;
    actionRoute?: string;
  } | null>(null);

  const dismissPopupToast = useCallback(() => {
    setPopupToast(null);
  }, []);

  useEffect(() => {
    if (!popupToast) return;
    const id = window.setTimeout(() => setPopupToast(null), 8000);
    return () => window.clearTimeout(id);
  }, [popupToast]);

  const pushSupported =
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;

  const ensureSwPushSubscription = useCallback(
    async (sendWelcome: boolean): Promise<boolean> => {
      if (!pushSupported || window.Notification.permission !== 'granted') {
        return false;
      }
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      const { publicKey, subscriberCount } = await fetchVapidPublicKey();
      setPushSubscriberCount(subscriberCount);
      if (!sub && publicKey) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
      }
      if (!sub) return false;
      const syncRes = await registerPushSubscription(sub.toJSON(), sendWelcome);
      setPushSubscribed(Boolean(syncRes.subscribed));
      setPushSubscriberCount(Number(syncRes.subscriberCount || subscriberCount));
      window.dispatchEvent(new Event('ovobrian-push-changed'));

      // Also attempt optional Periodic Background Sync if browser supports it
      try {
        const regAny = reg as ServiceWorkerRegistration & {
          periodicSync?: { register: (tag: string, opts: { minInterval: number }) => Promise<void> };
        };
        if (regAny.periodicSync) {
          await regAny.periodicSync.register('ovobrian-daily-recap', {
            minInterval: 12 * 60 * 60 * 1000,
          });
        }
      } catch {
        // Periodic sync optional; VAPID push handles background pop-ups universally
      }
      return true;
    },
    [pushSupported],
  );

  useEffect(() => {
    if (!pushSupported) return;
    let cancelled = false;
    (async () => {
      try {
        const reg = await navigator.serviceWorker.ready;
        const existing = await reg.pushManager.getSubscription();
        if (!cancelled) {
          setPushSubscribed(Boolean(existing));
        }
        if (window.Notification.permission === 'granted') {
          await ensureSwPushSubscription(false);
        } else {
          const info = await fetchVapidPublicKey().catch(() => null);
          if (!cancelled && info) {
            setPushSubscriberCount(info.subscriberCount);
          }
        }
      } catch {
        // Ignore offline SW init check
      }
    })();

    const onSwMessage = (event: MessageEvent) => {
      if (event?.data?.type === 'OVOBRIAN_NOTIFICATION_CLICK') {
        setNotifDrawerOpen(true);
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener('message', onSwMessage);
    };
  }, [pushSupported, ensureSwPushSubscription]);

  const enableAutomaticPushPopups = useCallback(async (): Promise<
    'subscribed' | 'permission_denied' | 'unsupported'
  > => {
    if (!pushSupported) return 'unsupported';
    setPushBusy(true);
    try {
      let perm = window.Notification.permission;
      if (perm === 'default') {
        perm = await window.Notification.requestPermission();
      }
      if (perm !== 'granted') {
        return 'permission_denied';
      }
      const ok = await ensureSwPushSubscription(true);
      return ok ? 'subscribed' : 'unsupported';
    } catch {
      return 'unsupported';
    } finally {
      setPushBusy(false);
    }
  }, [pushSupported, ensureSwPushSubscription]);

  const disableAutomaticPushPopups = useCallback(async () => {
    if (!pushSupported) return;
    setPushBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      if (existing) {
        const endpoint = existing.endpoint;
        await existing.unsubscribe();
        const res = await unregisterPushSubscription(endpoint).catch(() => null);
        if (res) setPushSubscriberCount(res.subscriberCount);
      }
      setPushSubscribed(false);
      window.dispatchEvent(new Event('ovobrian-push-changed'));
    } finally {
      setPushBusy(false);
    }
  }, [pushSupported]);

  const sendTestPushPopup = useCallback(async () => {
    setPushBusy(true);
    try {
      if (pushSupported && window.Notification.permission === 'granted' && !pushSubscribed) {
        await ensureSwPushSubscription(false);
      }
      const res = await triggerDailyPushBroadcast();
      setPushSubscriberCount(res.totalSubscribers);
      const primaryReport = res.report ?? res.reports?.[0] ?? null;
      if (primaryReport) {
        setDailyPerfReports((prev) => {
          const rest = prev.filter((r) => r.id !== primaryReport.id);
          return filterCleanSevenDayReports([primaryReport, ...rest]);
        });
        setPopupToast({
          id: `${primaryReport.id}-${Date.now()}`,
          title: primaryReport.title,
          message: primaryReport.message,
          actionRoute: primaryReport.actionRoute,
        });
      }
      return {
        sentCount: res.sentCount,
        totalSubscribers: res.totalSubscribers,
      };
    } finally {
      setPushBusy(false);
    }
  }, [pushSupported, pushSubscribed, ensureSwPushSubscription]);

  const dispatchBrowserNotificationIfAllowed = useCallback((report: DailyPerformanceReport) => {
    if (typeof window === 'undefined' || !('Notification' in window)) return false;
    if (window.Notification.permission !== 'granted') return false;
    try {
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        void navigator.serviceWorker.ready.then((reg) => {
          void reg.showNotification(report.title, {
            body: report.message,
            icon: '/pwa-192x192.png',
            badge: '/pwa-192x192.png',
            tag: report.id,
            data: { url: '/', actionRoute: report.actionRoute },
          });
        });
        return true;
      }
      const notif = new window.Notification(report.title, {
        body: report.message,
        icon: '/pwa-192x192.png',
        tag: report.id,
      });
      notif.onclick = () => {
        window.focus();
        setNotifDrawerOpen(true);
      };
      return true;
    } catch {
      return false;
    }
  }, []);

  const maybeAutoNotifyLatestReport = useCallback(
    (reports: DailyPerformanceReport[]) => {
      const latest = reports[0];
      if (!latest) return;
      if (typeof window === 'undefined' || !('Notification' in window)) return;
      if (window.Notification.permission !== 'granted') return;
      const pushed = loadSavedSet(PUSHED_BROWSER_NOTIFS_KEY);
      if (pushed.has(latest.id) || readNotifIds.has(latest.id)) return;
      if (dispatchBrowserNotificationIfAllowed(latest)) {
        pushed.add(latest.id);
        try {
          localStorage.setItem(
            PUSHED_BROWSER_NOTIFS_KEY,
            JSON.stringify(Array.from(pushed).slice(-60)),
          );
        } catch {
          // Ignore storage errors
        }
      }
    },
    [dispatchBrowserNotificationIfAllowed, readNotifIds],
  );

  const refreshPublicConfig = useCallback(async () => {
    const [
      cloudSettings,
      cloudSite,
      activeAnns,
      activeNotifs,
      publicFaqs,
      publicHomeCards,
      runtimeRes,
      dailyPerfRes,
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
      fetchDailyPerformanceNotifications().catch(() => null),
    ]);

    if (cloudSettings) {
      setSettings({
        telegramUrl: sanitizeHttpUrl(cloudSettings.telegramUrl, DEFAULT_SETTINGS.telegramUrl),
        telegramHandle: cloudSettings.telegramHandle || DEFAULT_SETTINGS.telegramHandle,
        contactEmail: cloudSettings.contactEmail || DEFAULT_SETTINGS.contactEmail,
        contactHours: cloudSettings.contactHours || DEFAULT_SETTINGS.contactHours,
        officeLocation: cloudSettings.officeLocation || DEFAULT_SETTINGS.officeLocation,
        mtnMomoNumber: cloudSettings.mtnMomoNumber || DEFAULT_SETTINGS.mtnMomoNumber,
        airtelMoneyNumber: cloudSettings.airtelMoneyNumber || DEFAULT_SETTINGS.airtelMoneyNumber,
        mtnAccountName: cloudSettings.mtnAccountName || DEFAULT_SETTINGS.mtnAccountName,
        airtelAccountName: cloudSettings.airtelAccountName || DEFAULT_SETTINGS.airtelAccountName,
        momoAccountName: cloudSettings.momoAccountName || DEFAULT_SETTINGS.momoAccountName,
        vipDailyUgx: cloudSettings.vipDailyUgx || DEFAULT_SETTINGS.vipDailyUgx,
        vipWeeklyUgx: cloudSettings.vipWeeklyUgx || DEFAULT_SETTINGS.vipWeeklyUgx,
        vipMonthlyUgx: cloudSettings.vipMonthlyUgx || DEFAULT_SETTINGS.vipMonthlyUgx,
        vipLifetimeUgx: cloudSettings.vipLifetimeUgx || DEFAULT_SETTINGS.vipLifetimeUgx,
        memberEmailReceiptsEnabled: Boolean(cloudSettings.memberEmailReceiptsEnabled),
        referralBonusDays:
          typeof cloudSettings.referralBonusDays === 'number'
            ? cloudSettings.referralBonusDays
            : DEFAULT_SETTINGS.referralBonusDays,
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

    if (dailyPerfRes?.reports) {
      const cleanReports = filterCleanSevenDayReports(dailyPerfRes.reports);
      setDailyPerfReports(cleanReports);
      try {
        localStorage.setItem(DAILY_PERF_CACHE_KEY, JSON.stringify(cleanReports));
      } catch {
        // Ignore storage write error
      }
      maybeAutoNotifyLatestReport(cleanReports);
    }

    if (activeAnns.length > 0 || activeNotifs.length > 0 || publicFaqs.length > 0) {
      try {
        localStorage.setItem(
          PUBLIC_CACHE_KEY,
          JSON.stringify({
            announcements: activeAnns,
            notifications: activeNotifs,
            faqs: publicFaqs,
          }),
        );
      } catch {
        // Ignore storage write error
      }
    }

    if (activeAnns.length > 0 || navigator.onLine) setAnnouncements(activeAnns);
    if (activeNotifs.length > 0 || navigator.onLine) setCloudNotifications(activeNotifs);
    if (publicFaqs.length > 0 || navigator.onLine) setFaqs(publicFaqs);
    setHomeCardConfigs(publicHomeCards);
  }, [user?.uid, vipStatus?.vipGranted, maybeAutoNotifyLatestReport]);

  useEffect(() => {
    void refreshPublicConfig();
  }, [refreshPublicConfig]);

  const generateDailyDigestNow = useCallback(async (): Promise<DailyPerformanceReport | null> => {
    setGeneratingDailyReport(true);
    try {
      const res = await generateDailyPerformanceNotificationNow();
      const cleanReports = filterCleanSevenDayReports(res.reports);
      setDailyPerfReports(cleanReports);
      try {
        localStorage.setItem(DAILY_PERF_CACHE_KEY, JSON.stringify(cleanReports));
      } catch {
        // Ignore storage write error
      }
      const primary = cleanReports[0] ?? res.report;
      if (primary) {
        dispatchBrowserNotificationIfAllowed(primary);
        setPopupToast({
          id: `${primary.id}-${Date.now()}`,
          title: primary.title,
          message: primary.message,
          actionRoute: primary.actionRoute,
        });
      }
      return primary;
    } finally {
      setGeneratingDailyReport(false);
    }
  }, [dispatchBrowserNotificationIfAllowed]);

  const sendBrowserAlertForReport = useCallback(
    async (
      targetReport?: DailyPerformanceReport | null,
    ): Promise<'sent' | 'permission_denied' | 'unsupported'> => {
      const rep = targetReport ?? dailyPerfReports[0];
      if (rep) {
        setPopupToast({
          id: `${rep.id}-${Date.now()}`,
          title: rep.title,
          message: rep.message,
          actionRoute: rep.actionRoute,
        });
      }
      if (typeof window === 'undefined' || !('Notification' in window)) {
        return 'unsupported';
      }
      const subRes = await enableAutomaticPushPopups();
      if (subRes === 'permission_denied') {
        return 'permission_denied';
      }
      if (!rep) return 'unsupported';
      const ok = dispatchBrowserNotificationIfAllowed(rep);
      return ok ? 'sent' : 'unsupported';
    },
    [dailyPerfReports, dispatchBrowserNotificationIfAllowed, enableAutomaticPushPopups],
  );

  const notifications = useMemo(() => {
    const byId = new Map<string, AppNotificationRecord>();
    for (const c of cloudNotifications) {
      byId.set(c.id, c);
    }
    for (const rep of dailyPerfReports) {
      if (!byId.has(rep.id)) {
        byId.set(rep.id, reportToAppNotification(rep));
      }
    }
    return Array.from(byId.values()).sort(
      (a, b) => Date.parse(b.createdAtIso || '') - Date.parse(a.createdAtIso || ''),
    );
  }, [cloudNotifications, dailyPerfReports]);

  const latestDailyReport = useMemo(() => dailyPerfReports[0] ?? null, [dailyPerfReports]);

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
        dailyPerfReports,
        latestDailyReport,
        generatingDailyReport,
        generateDailyDigestNow,
        sendBrowserAlertForReport,
        pushSupported,
        pushSubscribed,
        pushSubscriberCount,
        pushBusy,
        enableAutomaticPushPopups,
        disableAutomaticPushPopups,
        sendTestPushPopup,
        popupToast,
        dismissPopupToast,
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

