export type FeedbackCategory =
  | 'comment'
  | 'suggestion'
  | 'problem'
  | 'question'
  | 'feedback'
  | 'assistant_escalation';

export interface LocalPreferences {
  favoriteLeague: string;
  favoriteTeams: string[];
  dismissedAccountBanner: boolean;
}

export interface LocalAssistantMessage {
  id: string;
  role: 'user' | 'assistant' | 'admin';
  content: string;
  createdAt: string;
}

export interface LocalConversation {
  id: string;
  title: string;
  lastMessagePreview: string;
  escalated: boolean;
  createdAt: string;
  updatedAt: string;
  messages: LocalAssistantMessage[];
}

export interface LocalFeedbackRecord {
  id: string;
  senderName: string;
  voluntaryEmail: string;
  category: FeedbackCategory;
  subject: string;
  message: string;
  conversationExcerpt: string;
  consentGiven: boolean;
  status: 'new' | 'in_review' | 'resolved';
  emailDeliveryStatus: 'pending' | 'sent' | 'failed';
  emailDeliveryError: string;
  adminReply: string;
  createdAt: string;
  updatedAt: string;
}

const KEYS = {
  guestId: 'ovobrian_guest_id',
  preferences: 'ovobrian_guest_preferences',
  conversations: 'ovobrian_guest_conversations',
  feedback: 'ovobrian_guest_feedback',
} as const;

const DEFAULT_PREFS: LocalPreferences = {
  favoriteLeague: 'eng.1',
  favoriteTeams: [],
  dismissedAccountBanner: false,
};

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function generateSafeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9]/g, '').slice(0, 16)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${rand}`;
}

export function getOrCreateGuestId(): string {
  try {
    const existing = window.localStorage.getItem(KEYS.guestId);
    if (existing && /^[a-zA-Z0-9_-]{4,64}$/.test(existing)) {
      return existing;
    }
    const created = generateSafeId('guest');
    window.localStorage.setItem(KEYS.guestId, created);
    return created;
  } catch {
    return 'guest_session';
  }
}

export function getGuestPreferences(): LocalPreferences {
  const data = safeReadJson<Partial<LocalPreferences>>(KEYS.preferences, DEFAULT_PREFS);
  return {
    favoriteLeague:
      typeof data.favoriteLeague === 'string' && data.favoriteLeague.length >= 2
        ? data.favoriteLeague
        : DEFAULT_PREFS.favoriteLeague,
    favoriteTeams: Array.isArray(data.favoriteTeams)
      ? data.favoriteTeams.filter((t): t is string => typeof t === 'string').slice(0, 10)
      : [],
    dismissedAccountBanner: Boolean(data.dismissedAccountBanner),
  };
}

export function saveGuestPreferences(prefs: LocalPreferences): void {
  safeWriteJson(KEYS.preferences, {
    favoriteLeague: prefs.favoriteLeague.slice(0, 32),
    favoriteTeams: prefs.favoriteTeams.slice(0, 10),
    dismissedAccountBanner: Boolean(prefs.dismissedAccountBanner),
  });
}

export function getGuestConversations(): LocalConversation[] {
  const list = safeReadJson<LocalConversation[]>(KEYS.conversations, []);
  return Array.isArray(list) ? list : [];
}

export function saveGuestConversations(conversations: LocalConversation[]): void {
  safeWriteJson(KEYS.conversations, conversations.slice(0, 25));
}

export function getGuestFeedbackHistory(): LocalFeedbackRecord[] {
  const list = safeReadJson<LocalFeedbackRecord[]>(KEYS.feedback, []);
  return Array.isArray(list) ? list : [];
}

export function saveGuestFeedbackHistory(items: LocalFeedbackRecord[]): void {
  safeWriteJson(KEYS.feedback, items.slice(0, 40));
}

export function getGuestMigrationSummary() {
  const prefs = getGuestPreferences();
  const conversations = getGuestConversations();
  const feedback = getGuestFeedbackHistory();
  const hasCustomPrefs =
    prefs.favoriteLeague !== DEFAULT_PREFS.favoriteLeague || prefs.favoriteTeams.length > 0;
  return {
    hasCustomPrefs,
    conversationsCount: conversations.length,
    feedbackCount: feedback.length,
    hasAnyData: hasCustomPrefs || conversations.length > 0 || feedback.length > 0,
  };
}

import type { SavedSlipRecord, TipsterPickRecord } from '../types/football';

const EXTRA_KEYS = {
  savedSlips: 'ovobrian_saved_slips_v1',
  tipsterPicks: 'ovobrian_tipster_picks_v1',
  bankrollUgx: 'ovobrian_bankroll_ugx_v1',
} as const;

export function getLocalSavedSlips(): SavedSlipRecord[] {
  const list = safeReadJson<SavedSlipRecord[]>(EXTRA_KEYS.savedSlips, []);
  return Array.isArray(list) ? list : [];
}

export function saveLocalSavedSlips(slips: SavedSlipRecord[]): void {
  safeWriteJson(EXTRA_KEYS.savedSlips, slips.slice(0, 50));
}

export function getLocalTipsterPicks(): TipsterPickRecord[] {
  const list = safeReadJson<TipsterPickRecord[]>(EXTRA_KEYS.tipsterPicks, []);
  return Array.isArray(list) ? list : [];
}

export function saveLocalTipsterPicks(picks: TipsterPickRecord[]): void {
  safeWriteJson(EXTRA_KEYS.tipsterPicks, picks.slice(0, 60));
}

export function getLocalBankrollUgx(): number {
  try {
    const raw = Number(window.localStorage.getItem(EXTRA_KEYS.bankrollUgx));
    return Number.isFinite(raw) && raw >= 1000 ? raw : 100000;
  } catch {
    return 100000;
  }
}

export function saveLocalBankrollUgx(val: number): void {
  try {
    window.localStorage.setItem(EXTRA_KEYS.bankrollUgx, String(Math.max(1000, Math.round(val))));
  } catch {
    // Ignore storage error
  }
}

export function clearAllGuestLocalData(): void {
  try {
    window.localStorage.removeItem(KEYS.preferences);
    window.localStorage.removeItem(KEYS.conversations);
    window.localStorage.removeItem(KEYS.feedback);
  } catch {
    // Ignore
  }
}

