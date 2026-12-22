export interface KickoffReminderItem {
  matchId: string;
  leagueCode: string;
  leagueName: string;
  homeName: string;
  awayName: string;
  date: string;
  tip?: string;
}

interface StoredRemindersState {
  items: KickoffReminderItem[];
  firedKeys: string[];
  favAlertsEnabled: boolean;
}

const STORAGE_KEY = 'ovobrian_kickoff_reminders_v1';
export const REMINDERS_CHANGED_EVENT = 'ovobrian-kickoff-reminders-changed';

function getReminderKey(leagueCode: string, matchId: string): string {
  return `${leagueCode}:${matchId}`;
}

export function loadKickoffRemindersState(): StoredRemindersState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { items: [], firedKeys: [], favAlertsEnabled: true };
    const parsed = JSON.parse(raw) as Partial<StoredRemindersState>;
    const cutoff = Date.now() - 6 * 60 * 60 * 1000;
    const items = Array.isArray(parsed.items)
      ? parsed.items.filter((it) => {
          const ts = Date.parse(it?.date || '');
          return Number.isFinite(ts) && ts >= cutoff;
        })
      : [];
    const firedKeys = Array.isArray(parsed.firedKeys)
      ? parsed.firedKeys.slice(-200)
      : [];
    return {
      items,
      firedKeys,
      favAlertsEnabled: parsed.favAlertsEnabled !== false,
    };
  } catch {
    return { items: [], firedKeys: [], favAlertsEnabled: true };
  }
}

function saveKickoffRemindersState(state: StoredRemindersState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors.
  }
  window.dispatchEvent(new CustomEvent(REMINDERS_CHANGED_EVENT));
}

export function isMatchReminded(leagueCode: string, matchId: string): boolean {
  const key = getReminderKey(leagueCode, matchId);
  const state = loadKickoffRemindersState();
  return state.items.some(
    (it) => getReminderKey(it.leagueCode, it.matchId) === key,
  );
}

export function toggleKickoffReminder(item: KickoffReminderItem): boolean {
  const state = loadKickoffRemindersState();
  const key = getReminderKey(item.leagueCode, item.matchId);
  const exists = state.items.some(
    (it) => getReminderKey(it.leagueCode, it.matchId) === key,
  );
  const nextItems = exists
    ? state.items.filter(
        (it) => getReminderKey(it.leagueCode, it.matchId) !== key,
      )
    : [item, ...state.items].slice(0, 40);
  saveKickoffRemindersState({
    ...state,
    items: nextItems,
  });

  // Gently request notification permission only when user turns a reminder ON.
  if (
    !exists &&
    typeof Notification !== 'undefined' &&
    Notification.permission === 'default'
  ) {
    void Notification.requestPermission().catch(() => {});
  }

  return !exists;
}

export function markReminderFired(leagueCode: string, matchId: string): void {
  const state = loadKickoffRemindersState();
  const key = getReminderKey(leagueCode, matchId);
  if (state.firedKeys.includes(key)) return;
  saveKickoffRemindersState({
    ...state,
    firedKeys: [...state.firedKeys, key].slice(-200),
  });
}

export function reminderKeyOf(leagueCode: string, matchId: string): string {
  return getReminderKey(leagueCode, matchId);
}
