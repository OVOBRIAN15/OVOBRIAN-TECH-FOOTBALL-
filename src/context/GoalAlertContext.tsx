import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAppAuth } from './AppAuthContext';
import {
  initializeNativeAndroidPush,
  retryNativeAndroidPushRegistration,
  type NativePushStatus,
} from '../services/nativePushService';

export interface GoalAlertItem {
  id: string;
  eventId: string;
  matchKey: string;
  matchId: string;
  leagueCode: string;
  leagueName: string;
  kind: 'goal' | 'own_goal' | 'penalty' | 'var_cancelled';
  title: string;
  body: string;
  homeTeam: string;
  homeShort: string;
  awayTeam: string;
  awayShort: string;
  homeScore: number;
  awayScore: number;
  scoringSide: 'home' | 'away' | 'unknown';
  scoringTeamName: string;
  scorer: string;
  minute: string;
  isOwnGoal: boolean;
  isPenalty: boolean;
  isVarUpdate: boolean;
  wallclockIso: string;
  detectedAtIso: string;
}

export interface GoalEngineStatus {
  channels: {
    inAppSse: boolean;
    webPush: boolean;
    fcmAndroidNative: boolean;
    fcmNote: string;
  };
  connectedSseClients: number;
  totalSubscribers: number;
  activeGoalAlertSubscribers: number;
  registeredFcmTokens: number;
  trackedLiveMatches: number;
  metrics: {
    webPushSent: number;
    webPushFailed: number;
    fcmSent: number;
    fcmFailed: number;
    sseDelivered: number;
    totalGoalsDetected: number;
    totalVarCancelled: number;
    activeLiveMatchCount: number;
    lastPollAtIso: string;
    pollIntervalMs: number;
    lastError: string;
  };
}

interface GoalAlertPrefsState {
  goalAlertsEnabled: boolean;
  onlySelectedMatches: boolean;
  followedMatchKeys: string[];
}

interface GoalAlertContextValue {
  deviceId: string;
  goalAlertsEnabled: boolean;
  onlySelectedMatches: boolean;
  followedMatchKeys: string[];
  followedTeams: string[];
  goalHistory: GoalAlertItem[];
  activeGoalToast: GoalAlertItem | null;
  streamConnected: boolean;
  engineStatus: GoalEngineStatus | null;
  unreadGoalCount: number;
  nativePushStatus: NativePushStatus;
  nativePushDetail: string;
  setGoalAlertsEnabled: (enabled: boolean) => void;
  setOnlySelectedMatches: (onlySelected: boolean) => void;
  toggleFollowMatch: (leagueCode: string, matchId: string) => void;
  isFollowingMatch: (leagueCode: string, matchId: string) => boolean;
  dismissGoalToast: () => void;
  markGoalsRead: () => void;
  refreshGoalHistory: () => Promise<void>;
  refreshEngineStatus: () => Promise<void>;
  registerAndroidFcmToken: (token: string) => Promise<boolean>;
  requestNativeAndroidPush: () => Promise<'granted' | 'denied' | 'web'>;
}

const DEVICE_ID_KEY = 'ovobrian_goal_device_id_v1';
const GOAL_PREFS_KEY = 'ovobrian_goal_alert_prefs_v1';
const SEEN_GOAL_IDS_KEY = 'ovobrian_seen_goal_ids_v1';
const READ_GOAL_IDS_KEY = 'ovobrian_read_goal_ids_v1';

function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing && existing.length >= 8) return existing;
    const generated = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_ID_KEY, generated);
    return generated;
  } catch {
    return `dev-ephemeral-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function loadLocalPrefs(): GoalAlertPrefsState {
  try {
    const raw = localStorage.getItem(GOAL_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        goalAlertsEnabled:
          typeof parsed?.goalAlertsEnabled === 'boolean' ? parsed.goalAlertsEnabled : true,
        onlySelectedMatches: Boolean(parsed?.onlySelectedMatches),
        followedMatchKeys: Array.isArray(parsed?.followedMatchKeys)
          ? parsed.followedMatchKeys.filter((k: unknown): k is string => typeof k === 'string').slice(0, 40)
          : [],
      };
    }
  } catch {
    // Ignore storage errors
  }
  return {
    goalAlertsEnabled: true,
    onlySelectedMatches: false,
    followedMatchKeys: [],
  };
}

function loadIdSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

function persistIdSet(key: string, set: Set<string>) {
  try {
    localStorage.setItem(key, JSON.stringify(Array.from(set).slice(-200)));
  } catch {
    // Ignore storage errors
  }
}

const GoalAlertContext = createContext<GoalAlertContextValue | null>(null);

export function GoalAlertProvider({ children }: { children: ReactNode }) {
  const { user, preferences } = useAppAuth();
  const [deviceId] = useState<string>(() => getOrCreateDeviceId());
  const [prefs, setPrefs] = useState<GoalAlertPrefsState>(() => loadLocalPrefs());
  const [goalHistory, setGoalHistory] = useState<GoalAlertItem[]>([]);
  const [activeGoalToast, setActiveGoalToast] = useState<GoalAlertItem | null>(null);
  const [streamConnected, setStreamConnected] = useState(false);
  const [engineStatus, setEngineStatus] = useState<GoalEngineStatus | null>(null);
  const [nativePushStatus, setNativePushStatus] = useState<NativePushStatus>('web');
  const [nativePushDetail, setNativePushDetail] = useState<string>('');
  const [readIds, setReadIds] = useState<Set<string>>(() => loadIdSet(READ_GOAL_IDS_KEY));
  const seenIdsRef = useRef<Set<string>>(loadIdSet(SEEN_GOAL_IDS_KEY));
  const toastTimerRef = useRef<number | null>(null);

  const followedTeams = useMemo(
    () =>
      (Array.isArray(preferences.favoriteTeams) ? preferences.favoriteTeams : [])
        .map((t) => String(t || '').trim())
        .filter(Boolean),
    [preferences.favoriteTeams],
  );

  // Persist local prefs
  useEffect(() => {
    try {
      localStorage.setItem(GOAL_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage errors
    }
  }, [prefs]);

  const showGoalAlert = useCallback((alert: GoalAlertItem) => {
    if (seenIdsRef.current.has(alert.id)) return;
    seenIdsRef.current.add(alert.id);
    persistIdSet(SEEN_GOAL_IDS_KEY, seenIdsRef.current);

    setGoalHistory((prev) => {
      if (prev.some((x) => x.id === alert.id)) return prev;
      return [alert, ...prev].slice(0, 60);
    });

    setActiveGoalToast(alert);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setActiveGoalToast((curr) => (curr?.id === alert.id ? null : curr));
    }, 9000);
  }, []);

  // Sync preferences + optional Firebase ID token + active Web Push endpoint to backend
  const syncPrefsToServer = useCallback(async () => {
    try {
      let webPushEndpoint: string | undefined;
      if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration().catch(() => undefined);
        const sub = await reg?.pushManager?.getSubscription().catch(() => null);
        if (sub?.endpoint) webPushEndpoint = sub.endpoint;
      }

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (user) {
        const token = await user.getIdToken().catch(() => '');
        if (token) headers.Authorization = `Bearer ${token}`;
      }

      await fetch('/api/goals/preferences', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          deviceId,
          goalAlertsEnabled: prefs.goalAlertsEnabled,
          onlySelectedMatches: prefs.onlySelectedMatches,
          followedMatchKeys: prefs.followedMatchKeys,
          followedTeams,
          ...(webPushEndpoint ? { webPushEndpoint } : {}),
        }),
      });
    } catch {
      // Silent retry on next change/reconnect
    }
  }, [deviceId, prefs, followedTeams, user]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void syncPrefsToServer();
    }, 300);
    return () => window.clearTimeout(timer);
  }, [syncPrefsToServer]);

  const refreshGoalHistory = useCallback(async () => {
    try {
      const onlyMine = prefs.onlySelectedMatches || followedTeams.length > 0 || prefs.followedMatchKeys.length > 0;
      const res = await fetch(
        `/api/goals/history?deviceId=${encodeURIComponent(deviceId)}&onlyMine=${onlyMine ? '1' : '0'}&limit=40`,
        { cache: 'no-store' },
      );
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data?.alerts)) {
        setGoalHistory(data.alerts);
      }
    } catch {
      // Ignore offline history refresh errors
    }
  }, [deviceId, prefs.onlySelectedMatches, prefs.followedMatchKeys.length, followedTeams.length]);

  const refreshEngineStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/goals/status', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as GoalEngineStatus;
      setEngineStatus(data);
    } catch {
      // Ignore transient status fetch failure
    }
  }, []);

  useEffect(() => {
    void refreshGoalHistory();
    void refreshEngineStatus();
  }, [refreshGoalHistory, refreshEngineStatus]);

  // Real-time SSE stream with automatic reconnect
  useEffect(() => {
    if (typeof window === 'undefined' || !('EventSource' in window)) return;
    let source: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let attempt = 0;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      try {
        source = new EventSource(`/api/goals/stream?deviceId=${encodeURIComponent(deviceId)}`);
        source.addEventListener('connected', () => {
          attempt = 0;
          setStreamConnected(true);
        });
        source.addEventListener('goal', (ev: MessageEvent) => {
          try {
            const parsed = JSON.parse(ev.data) as GoalAlertItem;
            if (parsed?.id && parsed?.title) {
              showGoalAlert(parsed);
            }
          } catch {
            // Ignore malformed SSE payload
          }
        });
        source.onerror = () => {
          setStreamConnected(false);
          source?.close();
          source = null;
          if (disposed) return;
          const delay = Math.min(30_000, 2_000 * Math.pow(2, Math.min(4, attempt)));
          attempt += 1;
          reconnectTimer = window.setTimeout(connect, delay);
        };
      } catch {
        setStreamConnected(false);
      }
    };

    connect();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshGoalHistory();
        void syncPrefsToServer();
      }
    };
    const onPushChanged = () => {
      void syncPrefsToServer();
      void refreshEngineStatus();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('ovobrian-push-changed', onPushChanged);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('ovobrian-push-changed', onPushChanged);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      source?.close();
    };
  }, [deviceId, showGoalAlert, refreshGoalHistory, refreshEngineStatus, syncPrefsToServer]);

  const setGoalAlertsEnabled = useCallback((enabled: boolean) => {
    setPrefs((prev) => ({ ...prev, goalAlertsEnabled: enabled }));
  }, []);

  const setOnlySelectedMatches = useCallback((onlySelected: boolean) => {
    setPrefs((prev) => ({ ...prev, onlySelectedMatches: onlySelected }));
  }, []);

  const toggleFollowMatch = useCallback((leagueCode: string, matchId: string) => {
    const key = `${leagueCode}:${matchId}`;
    setPrefs((prev) => {
      const exists = prev.followedMatchKeys.includes(key);
      const nextKeys = exists
        ? prev.followedMatchKeys.filter((k) => k !== key)
        : [...prev.followedMatchKeys, key].slice(-40);
      return { ...prev, followedMatchKeys: nextKeys };
    });
  }, []);

  const isFollowingMatch = useCallback(
    (leagueCode: string, matchId: string) =>
      prefs.followedMatchKeys.includes(`${leagueCode}:${matchId}`),
    [prefs.followedMatchKeys],
  );

  const dismissGoalToast = useCallback(() => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setActiveGoalToast(null);
  }, []);

  const markGoalsRead = useCallback(() => {
    setReadIds((prev) => {
      const next = new Set(prev);
      for (const g of goalHistory) next.add(g.id);
      persistIdSet(READ_GOAL_IDS_KEY, next);
      return next;
    });
  }, [goalHistory]);

  const registerAndroidFcmToken = useCallback(
    async (token: string): Promise<boolean> => {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (user) {
          const idToken = await user.getIdToken().catch(() => '');
          if (idToken) headers.Authorization = `Bearer ${idToken}`;
        }
        const res = await fetch('/api/goals/fcm-token', {
          method: 'POST',
          headers,
          body: JSON.stringify({ deviceId, token }),
        });
        return res.ok;
      } catch {
        return false;
      }
    },
    [deviceId, user],
  );

  const requestNativeAndroidPush = useCallback(async () => {
    const res = await retryNativeAndroidPushRegistration();
    if (res === 'denied') {
      setNativePushStatus('permission_denied');
      setNativePushDetail('Allow notifications in Android App Settings for instant goal alerts.');
    }
    return res;
  }, []);

  useEffect(() => {
    let cleanup = () => {};
    void initializeNativeAndroidPush({
      onToken: async (token) => {
        const ok = await registerAndroidFcmToken(token);
        if (ok) void refreshEngineStatus();
        return ok;
      },
      onGoalPushReceived: () => {
        void refreshGoalHistory();
      },
      onPushTap: () => {
        window.dispatchEvent(new CustomEvent('ovobrian-navigate', { detail: { route: 'live-tracker' } }));
        void refreshGoalHistory();
      },
      onStatusChange: (status, detail) => {
        setNativePushStatus(status);
        setNativePushDetail(detail || '');
      },
    }).then((fn) => {
      cleanup = fn;
    });
    return () => cleanup();
  }, [registerAndroidFcmToken, refreshGoalHistory, refreshEngineStatus]);

  const unreadGoalCount = useMemo(
    () => goalHistory.filter((g) => !readIds.has(g.id)).length,
    [goalHistory, readIds],
  );

  return (
    <GoalAlertContext.Provider
      value={{
        deviceId,
        goalAlertsEnabled: prefs.goalAlertsEnabled,
        onlySelectedMatches: prefs.onlySelectedMatches,
        followedMatchKeys: prefs.followedMatchKeys,
        followedTeams,
        goalHistory,
        activeGoalToast,
        streamConnected,
        engineStatus,
        unreadGoalCount,
        nativePushStatus,
        nativePushDetail,
        setGoalAlertsEnabled,
        setOnlySelectedMatches,
        toggleFollowMatch,
        isFollowingMatch,
        dismissGoalToast,
        markGoalsRead,
        refreshGoalHistory,
        refreshEngineStatus,
        registerAndroidFcmToken,
        requestNativeAndroidPush,
      }}
    >
      {children}
    </GoalAlertContext.Provider>
  );
}

export function useGoalAlerts(): GoalAlertContextValue {
  const ctx = useContext(GoalAlertContext);
  if (!ctx) {
    throw new Error('useGoalAlerts must be used within GoalAlertProvider');
  }
  return ctx;
}
