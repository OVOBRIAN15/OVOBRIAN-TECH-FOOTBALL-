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

export function clearAllGuestLocalData(): void {
  try {
    window.localStorage.removeItem(KEYS.preferences);
    window.localStorage.removeItem(KEYS.conversations);
    window.localStorage.removeItem(KEYS.feedback);
  } catch {
    // Ignore
  }
}
