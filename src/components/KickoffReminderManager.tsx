import { useEffect, useRef, useState } from 'react';
import { BellRing, Radio, X } from 'lucide-react';
import { useAppAuth } from '../context/AppAuthContext';
import { fetchFixtures } from '../services/footballApi';
import type { FootballMatch } from '../types/football';
import {
  REMINDERS_CHANGED_EVENT,
  loadKickoffRemindersState,
  markReminderFired,
  reminderKeyOf,
  type KickoffReminderItem,
} from '../utils/kickoffReminders';

interface ActiveAlert extends KickoffReminderItem {
  minutesLeft: number;
  reason: 'reminder' | 'favorite';
}

const FIFTEEN_MIN_MS = 15 * 60 * 1000;

export function KickoffReminderManager({
  onOpenMatchCenter,
}: {
  onOpenMatchCenter: (target: { leagueCode: string; eventId: string }) => void;
}) {
  const { preferences } = useAppAuth();
  const [alert, setAlert] = useState<ActiveAlert | null>(null);
  const favFixturesRef = useRef<FootballMatch[]>([]);
  const lastFavFetchRef = useRef<number>(0);

  const favoriteTeamsLower = Array.isArray(preferences.favoriteTeams)
    ? preferences.favoriteTeams.map((t) => t.trim().toLowerCase()).filter(Boolean)
    : [];
  const favSig = favoriteTeamsLower.join('|');

  useEffect(() => {
    const checkReminders = async () => {
      const now = Date.now();
      const state = loadKickoffRemindersState();
      const firedSet = new Set(state.firedKeys);

      // Refresh favorite teams' upcoming fixtures at most every 5 minutes.
      if (
        state.favAlertsEnabled &&
        favSig &&
        now - lastFavFetchRef.current > 5 * 60 * 1000
      ) {
        lastFavFetchRef.current = now;
        try {
          const res = await fetchFixtures('all', 'tips', undefined, 'daily-free-tips');
          favFixturesRef.current = Array.isArray(res?.matches) ? res.matches : [];
        } catch {
          // Keep previous cache on transient network errors.
        }
      }

      const candidates: Array<ActiveAlert> = [];

      for (const item of state.items) {
        const ts = Date.parse(item.date);
        const diff = ts - now;
        if (diff > 0 && diff <= FIFTEEN_MIN_MS) {
          const key = reminderKeyOf(item.leagueCode, item.matchId);
          if (!firedSet.has(key)) {
            candidates.push({
              ...item,
              minutesLeft: Math.max(1, Math.ceil(diff / 60000)),
              reason: 'reminder',
            });
          }
        }
      }

      if (state.favAlertsEnabled && favSig) {
        const favList = favSig.split('|').filter(Boolean);
        for (const m of favFixturesRef.current) {
          if (m.status?.state === 'post' || m.status?.state === 'in') continue;
          const names = [
            m.home.team.name,
            m.home.team.shortName,
            m.away.team.name,
            m.away.team.shortName,
          ]
            .filter(Boolean)
            .map((n) => n.toLowerCase());
          const isFav = names.some((n) => favList.some((f) => n.includes(f)));
          if (!isFav) continue;
          const diff = Date.parse(m.date) - now;
          if (diff > 0 && diff <= FIFTEEN_MIN_MS) {
            const key = reminderKeyOf(m.leagueCode, m.id);
            if (!firedSet.has(key)) {
              candidates.push({
                matchId: m.id,
                leagueCode: m.leagueCode,
                leagueName: m.leagueName,
                homeName: m.home.team.shortName,
                awayName: m.away.team.shortName,
                date: m.date,
                tip: m.prediction?.tip,
                minutesLeft: Math.max(1, Math.ceil(diff / 60000)),
                reason: 'favorite',
              });
            }
          }
        }
      }

      if (candidates.length === 0) return;

      const next = candidates[0];
      markReminderFired(next.leagueCode, next.matchId);
      setAlert(next);

      if (
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification(
            `${next.reason === 'favorite' ? 'Favorite Team' : 'Kickoff'} in ${next.minutesLeft} min`,
            {
              body: `${next.homeName} vs ${next.awayName} (${next.leagueName})${next.tip ? ` · ${next.tip.replace('TIP: ', '')}` : ''}`,
              icon: '/pwa-192x192.png',
              tag: `kickoff-${next.leagueCode}-${next.matchId}`,
            },
          );
        } catch {
          // Notification constructor may be unavailable in some WebViews.
        }
      }
    };

    void checkReminders();
    const interval = window.setInterval(() => void checkReminders(), 60_000);
    const onChange = () => void checkReminders();
    window.addEventListener(REMINDERS_CHANGED_EVENT, onChange);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener(REMINDERS_CHANGED_EVENT, onChange);
    };
  }, [favSig]);

  if (!alert) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-16 sm:top-20 left-1/2 -translate-x-1/2 z-[62] w-[calc(100%-1.5rem)] max-w-md bg-[#141414] border-2 border-[#42B874] rounded-2xl p-3.5 shadow-2xl flex items-start gap-3"
    >
      <div className="w-9 h-9 rounded-xl bg-[#42B874] flex items-center justify-center shrink-0">
        <BellRing className="w-5 h-5 text-[#080808]" />
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#42B874]">
          {alert.reason === 'favorite' ? '★ Favorite Team · ' : ''}
          Kickoff in {alert.minutesLeft} min
        </p>
        <p className="text-xs font-extrabold text-white truncate">
          {alert.homeName} vs {alert.awayName}
        </p>
        <p className="text-[11px] text-white/70 truncate">
          {alert.leagueName}
          {alert.tip ? ` · ${alert.tip.replace('TIP: ', '')}` : ''}
        </p>
        <button
          type="button"
          onClick={() => {
            const target = {
              leagueCode: alert.leagueCode,
              eventId: alert.matchId,
            };
            setAlert(null);
            onOpenMatchCenter(target);
          }}
          className="text-[11px] font-extrabold text-[#DDAA18] uppercase inline-flex items-center gap-1 hover:underline cursor-pointer pt-0.5"
        >
          <Radio className="w-3.5 h-3.5" />
          <span>Open Live Match Center</span>
        </button>
      </div>
      <button
        type="button"
        onClick={() => setAlert(null)}
        aria-label="Dismiss kickoff reminder"
        className="min-w-[30px] min-h-[30px] rounded-lg flex items-center justify-center text-white/60 hover:text-white cursor-pointer shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
