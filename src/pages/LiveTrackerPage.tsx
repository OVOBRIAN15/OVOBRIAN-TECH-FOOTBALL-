import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Bell,
  BellOff,
  BellRing,
  Check,
  Clock,
  Flame,
  Plus,
  Radio,
  RefreshCw,
  ShieldAlert,
  Star,
  X,
} from 'lucide-react';
import { LeagueSelector } from '../components/LeagueSelector';
import { SectionHeading } from '../components/SectionHeading';
import { EmptyState, ErrorState, LoadingState } from '../components/StateFeedback';
import { TeamLogo } from '../components/TeamLogo';
import { useAppAuth } from '../context/AppAuthContext';
import { useAppPublicConfig } from '../context/AppPublicConfigContext';
import { useBetSlip } from '../context/BetSlipContext';
import { useGoalAlerts } from '../context/GoalAlertContext';
import { fetchLiveTracker } from '../services/footballApi';
import type {
  FootballMatch,
  LiveTrackedMatch,
  LiveTrackerPayload,
} from '../types/football';

interface LiveTrackerPageProps {
  refreshToken: number;
  onInspectMatch: (match: FootballMatch) => void;
  onOpenMatchCenter?: (match?: FootballMatch) => void;
}

type TrackerTab = 'live' | 'upcoming' | 'finished';

interface MomentumAlertItem {
  id: string;
  matchName: string;
  headline: string;
  detail: string;
  kind: 'surge' | 'goal';
  timeLabel: string;
}

const LIVE_ALERTS_KEY = 'ovobrian_live_momentum_alerts_v1';

function formatTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Scheduled';
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function getTipStatusStyle(status: LiveTrackedMatch['tipLiveStatus']): string {
  switch (status) {
    case 'on_track':
    case 'settled_won':
      return 'bg-[#43A842]/20 text-[#6EE76D] border-[#43A842]/60';
    case 'needs_swing':
      return 'bg-amber-500/20 text-amber-300 border-amber-400/50';
    case 'settled_lost':
      return 'bg-red-500/20 text-red-300 border-red-400/50';
    case 'pre_match':
    default:
      return 'bg-white/10 text-white/75 border-white/20';
  }
}

export function LiveTrackerPage({
  refreshToken,
  onInspectMatch,
  onOpenMatchCenter,
}: LiveTrackerPageProps) {
  const { preferences } = useAppAuth();
  const { siteContent, openNotifDrawer } = useAppPublicConfig();
  const { hasSelection, toggleSelection } = useBetSlip();
  const {
    goalAlertsEnabled,
    onlySelectedMatches,
    followedMatchKeys,
    followedTeams,
    streamConnected,
    unreadGoalCount,
    setGoalAlertsEnabled,
    setOnlySelectedMatches,
    toggleFollowMatch,
    isFollowingMatch,
  } = useGoalAlerts();

  const favoriteTeamsLower = useMemo(
    () =>
      (Array.isArray(preferences.favoriteTeams) ? preferences.favoriteTeams : [])
        .map((t) => String(t || '').trim().toLowerCase())
        .filter(Boolean),
    [preferences.favoriteTeams],
  );

  const isFavoriteMatch = useCallback(
    (m: LiveTrackedMatch) => {
      if (favoriteTeamsLower.length === 0) return false;
      const names = [
        m.home.team.name,
        m.home.team.shortName,
        m.away.team.name,
        m.away.team.shortName,
      ]
        .map((s) => String(s || '').trim().toLowerCase())
        .filter(Boolean);
      return names.some((n) => favoriteTeamsLower.includes(n));
    },
    [favoriteTeamsLower],
  );

  const [league, setLeague] = useState<string>('all');
  const [tab, setTab] = useState<TrackerTab>('live');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [alertsEnabled, setAlertsEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(LIVE_ALERTS_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [momentumAlerts, setMomentumAlerts] = useState<MomentumAlertItem[]>([]);
  const [payload, setPayload] = useState<LiveTrackerPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const prevLiveSnapRef = useRef<Map<string, { scoreKey: string; alertedSurge: boolean }>>(
    new Map(),
  );

  const toggleAlertsEnabled = async () => {
    const next = !alertsEnabled;
    if (next && typeof window !== 'undefined' && 'Notification' in window && window.Notification.permission === 'default') {
      await window.Notification.requestPermission().catch(() => null);
    }
    setAlertsEnabled(next);
    try {
      localStorage.setItem(LIVE_ALERTS_KEY, next ? '1' : '0');
    } catch {
      // Ignore storage error
    }
  };

  const evaluateLiveAlerts = useCallback(
    (liveList: LiveTrackedMatch[], enabled: boolean) => {
      const nextSnap = new Map<string, { scoreKey: string; alertedSurge: boolean }>();
      const newAlerts: MomentumAlertItem[] = [];
      const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      for (const m of liveList) {
        const key = `${m.leagueCode}-${m.id}`;
        const scoreKey = `${m.home.score || '0'}-${m.away.score || '0'}`;
        const prev = prevLiveSnapRef.current.get(key);
        const matchName = `${m.home.team.shortName} vs ${m.away.team.shortName}`;

        const isFav = isFavoriteMatch(m);

        if (prev && prev.scoreKey !== scoreKey) {
          newAlerts.push({
            id: `${key}-goal-${scoreKey}-${Date.now()}`,
            matchName,
            headline: isFav
              ? `★ FAVORITE GOAL · ${scoreKey}`
              : `LIVE GOAL · ${scoreKey}`,
            detail: `${m.liveClock || 'In Play'} · ${m.tipLiveStatusLabel}`,
            kind: 'goal',
            timeLabel: nowLabel,
          });
        }

        const homeSurge = m.momentum.dataAvailable && m.momentum.homePct >= 68;
        const awaySurge = m.momentum.dataAvailable && m.momentum.awayPct >= 68;
        const hasSurge = homeSurge || awaySurge;
        if (hasSurge && !prev?.alertedSurge) {
          const domSide = homeSurge ? m.home.team.shortName : m.away.team.shortName;
          const domPct = homeSurge ? m.momentum.homePct : m.momentum.awayPct;
          newAlerts.push({
            id: `${key}-surge-${Date.now()}`,
            matchName,
            headline: `${isFav ? '★ ' : ''}Next-Goal Pressure (${domSide} ${domPct}%)`,
            detail: m.momentum.pressureLabel || 'Sustained attacking pressure in final third',
            kind: 'surge',
            timeLabel: nowLabel,
          });
        }

        nextSnap.set(key, {
          scoreKey,
          alertedSurge: Boolean(hasSurge || prev?.alertedSurge),
        });
      }

      prevLiveSnapRef.current = nextSnap;

      const favoriteGoalAlerts = newAlerts.filter(
        (al) => al.kind === 'goal' && al.headline.startsWith('★ FAVORITE GOAL'),
      );
      const visibleAlerts = enabled ? newAlerts : favoriteGoalAlerts;

      if (visibleAlerts.length > 0) {
        setMomentumAlerts((prevList) => [...visibleAlerts, ...prevList].slice(0, 8));
        if (
          enabled &&
          typeof window !== 'undefined' &&
          'Notification' in window &&
          window.Notification.permission === 'granted'
        ) {
          const first = visibleAlerts[0];
          try {
            new window.Notification(`${first.matchName} · ${first.headline}`, {
              body: first.detail,
              icon: '/pwa-192x192.png',
              tag: first.id,
            });
          } catch {
            // Ignore notification errors
          }
        }
      }
    },
    [isFavoriteMatch],
  );

  const loadLive = useCallback(
    (signal?: AbortSignal, silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      fetchLiveTracker(league, signal)
        .then((res) => {
          setPayload(res);
          evaluateLiveAlerts(res.liveMatches || [], alertsEnabled);
        })
        .catch((err: any) => {
          if (err?.name === 'AbortError') return;
          setError(err?.message || 'Unable to load live match data.');
        })
        .finally(() => {
          if (!signal?.aborted) setLoading(false);
        });
    },
    [league, alertsEnabled, evaluateLiveAlerts],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadLive(controller.signal);
    return () => controller.abort();
  }, [loadLive, refreshToken]);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = window.setInterval(() => {
      loadLive(undefined, true);
    }, 30000);
    return () => window.clearInterval(id);
  }, [autoRefresh, loadLive]);

  const activeList: LiveTrackedMatch[] =
    tab === 'live'
      ? payload?.liveMatches ?? []
      : tab === 'upcoming'
        ? payload?.upcomingToday ?? []
        : payload?.recentlyFinished ?? [];

  const liveCount = payload?.liveMatches.length ?? 0;
  const upcomingCount = payload?.upcomingToday.length ?? 0;
  const finishedCount = payload?.recentlyFinished.length ?? 0;

  return (
    <div className="space-y-4">
      <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-[#DDAA18] flex items-center justify-center shrink-0">
              <Radio className="w-4 h-4 text-[#080808]" />
            </span>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-[#DDAA18] tracking-tight">
                Live In-Play Scores & Momentum Tracker
              </h2>
              <p className="text-[11px] text-white/70">
                Real-time ESPN scoreboards, momentum pressure, live boxscores & tip tracking
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {onOpenMatchCenter ? (
              <button
                type="button"
                onClick={() => onOpenMatchCenter()}
                className="min-h-[36px] px-3 py-1 rounded-xl bg-[#DDAA18] text-[#080808] text-[11px] font-extrabold uppercase inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Radio className="w-3.5 h-3.5" />
                <span>Match Center &amp; Chat</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setGoalAlertsEnabled(!goalAlertsEnabled)}
              className={`min-h-[36px] px-2.5 py-1 rounded-xl text-[11px] font-extrabold uppercase inline-flex items-center gap-1 border cursor-pointer transition ${
                goalAlertsEnabled
                  ? 'bg-[#43A842] border-[#43A842] text-white'
                  : 'bg-[#080808] border-white/20 text-white/70'
              }`}
            >
              {goalAlertsEnabled ? (
                <BellRing className="w-3.5 h-3.5" />
              ) : (
                <BellOff className="w-3.5 h-3.5" />
              )}
              <span>Goal Alerts: {goalAlertsEnabled ? 'ON' : 'OFF'}</span>
            </button>

            {goalAlertsEnabled ? (
              <button
                type="button"
                onClick={() => setOnlySelectedMatches(!onlySelectedMatches)}
                title="Only notify for followed matches and favourite teams"
                className={`min-h-[36px] px-2.5 py-1 rounded-xl text-[11px] font-extrabold uppercase inline-flex items-center gap-1 border cursor-pointer transition ${
                  onlySelectedMatches
                    ? 'bg-[#DDAA18] border-[#DDAA18] text-[#080808]'
                    : 'bg-[#080808] border-[#DDAA18]/40 text-[#DDAA18]'
                }`}
              >
                <Star className={`w-3.5 h-3.5 ${onlySelectedMatches ? 'fill-[#080808]' : ''}`} />
                <span>{onlySelectedMatches ? 'Selected Only' : 'All / Favs'}</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => void toggleAlertsEnabled()}
              className={`min-h-[36px] px-2.5 py-1 rounded-xl text-[11px] font-extrabold uppercase inline-flex items-center gap-1 border cursor-pointer transition ${
                alertsEnabled
                  ? 'bg-[#DDAA18] border-[#DDAA18] text-[#080808]'
                  : 'bg-[#080808] border-white/20 text-white/70'
              }`}
            >
              {alertsEnabled ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
              <span>Momentum: {alertsEnabled ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => setAutoRefresh((v) => !v)}
              className={`min-h-[36px] px-3 py-1 rounded-xl text-[11px] font-extrabold uppercase inline-flex items-center gap-1.5 border cursor-pointer transition ${
                autoRefresh
                  ? 'bg-[#43A842]/20 border-[#43A842] text-[#6EE76D]'
                  : 'bg-[#080808] border-white/20 text-white/65'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  autoRefresh ? 'bg-[#6EE76D] animate-pulse' : 'bg-white/40'
                }`}
              />
              <span>Auto 30s: {autoRefresh ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => loadLive()}
              aria-label="Refresh live tracker"
              className="min-w-[36px] min-h-[36px] rounded-xl bg-[#080808] border border-[#DDAA18]/60 text-[#DDAA18] flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <LeagueSelector value={league} onChange={setLeague} includeAll />

        {league === 'upl.ug' ? (
          <p className="text-[11px] text-amber-300 bg-[#181818] border border-amber-400/40 rounded-xl px-3 py-2">
            Uganda Premier League real-time scoreboard coverage depends on external feed availability; fixtures only appear when verified live scores are published.
          </p>
        ) : null}

        <div className="grid grid-cols-3 gap-1.5 bg-[#080808] p-1 rounded-xl border border-white/10">
          {(
            [
              { id: 'live', label: `Live Now (${liveCount})`, dot: liveCount > 0 },
              { id: 'upcoming', label: `Today (${upcomingCount})`, dot: false },
              { id: 'finished', label: `Finished (${finishedCount})`, dot: false },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`min-h-[38px] px-2 py-1.5 rounded-lg text-[11px] font-extrabold uppercase inline-flex items-center justify-center gap-1.5 cursor-pointer transition ${
                  active
                    ? 'bg-[#DDAA18] text-[#080808]'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                {item.dot ? (
                  <span
                    className={`w-2 h-2 rounded-full animate-pulse ${
                      active ? 'bg-[#080808]' : 'bg-red-500'
                    }`}
                  />
                ) : null}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {payload?.updatedAt ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-white/55 px-1">
            <span>
              Last feed sync: {new Date(payload.updatedAt).toLocaleTimeString()}
            </span>
            <button
              type="button"
              onClick={openNotifDrawer}
              className="inline-flex items-center gap-1.5 text-white/75 hover:text-[#DDAA18] cursor-pointer"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  streamConnected ? 'bg-[#6EE76D]' : 'bg-amber-400'
                }`}
              />
              <span>
                {streamConnected ? 'Goal alerts live' : 'Goal stream reconnecting'} ·{' '}
                {followedMatchKeys.length} match{followedMatchKeys.length === 1 ? '' : 'es'},{' '}
                {followedTeams.length} team{followedTeams.length === 1 ? '' : 's'}
                {unreadGoalCount > 0 ? ` · ${unreadGoalCount} new` : ''}
              </span>
            </button>
          </div>
        ) : null}
      </div>

      {momentumAlerts.length > 0 ? (
        <div className="bg-[#181818] border border-[#DDAA18] rounded-2xl p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase text-[#DDAA18] flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-orange-400" />
              <span>Next-Goal & Momentum Surge Alerts ({momentumAlerts.length})</span>
            </span>
            <button
              type="button"
              onClick={() => setMomentumAlerts([])}
              className="text-[10px] font-bold text-white/60 hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3 h-3" />
              <span>Clear</span>
            </button>
          </div>
          <div className="space-y-1.5">
            {momentumAlerts.slice(0, 4).map((al) => (
              <div
                key={al.id}
                className={`rounded-xl px-2.5 py-2 border text-xs flex items-center justify-between gap-2 ${
                  al.kind === 'goal'
                    ? 'bg-[#43A842]/15 border-[#43A842]/60'
                    : 'bg-[#080808] border-[#DDAA18]/40'
                }`}
              >
                <div className="min-w-0">
                  <p className="font-extrabold text-white truncate">
                    {al.matchName} · <span className="text-[#DDAA18]">{al.headline}</span>
                  </p>
                  <p className="text-[10px] text-white/70 truncate">{al.detail}</p>
                </div>
                <span className="text-[10px] text-white/50 font-mono shrink-0">{al.timeLabel}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {loading && !payload ? (
        <LoadingState label="Syncing live scoreboards & momentum feeds..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadLive()} />
      ) : activeList.length === 0 ? (
        <div className="bg-[#292929] border border-[#DDAA18]/40 rounded-2xl p-6 text-center space-y-3">
          <EmptyState
            title={
              tab === 'live'
                ? 'No Live Matches In Play Right Now'
                : tab === 'upcoming'
                  ? 'No Kickoffs Left Today'
                  : 'No Recently Finished Matches'
            }
            message={
              tab === 'live'
                ? 'Check Starting Today for upcoming kickoffs or Finished Today for recent final scorelines.'
                : 'Try switching leagues or refreshing the scoreboard feed.'
            }
          />
          {tab === 'live' && upcomingCount > 0 ? (
            <button
              type="button"
              onClick={() => setTab('upcoming')}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase cursor-pointer"
            >
              View Starting Today ({upcomingCount})
            </button>
          ) : null}
        </div>
      ) : (
        <div className="space-y-3">
          <SectionHeading
            title={
              tab === 'live'
                ? `In-Play Matches (${activeList.length})`
                : tab === 'upcoming'
                  ? `Kickoffs Today (${activeList.length})`
                  : `Finished Matches (${activeList.length})`
            }
          />

          <div className="grid grid-cols-1 gap-3">
            {activeList.map((match) => {
              const slipKey = `live-${match.leagueCode}-${match.id}`;
              const inSlip = hasSelection(slipKey);
              const canAddSlip =
                siteContent.betSlipEnabled &&
                match.status.state !== 'post' &&
                Boolean(match.prediction?.tip);
              const showScore = match.status.state !== 'pre';
              const mom = match.momentum;
              const isFav = isFavoriteMatch(match);

              return (
                <article
                  key={`${match.leagueCode}-${match.id}`}
                  className={`bg-[#292929] border-[1.5px] rounded-2xl p-3.5 sm:p-4 space-y-3 ${
                    isFav ? 'border-[#DDAA18]' : 'border-[#DDAA18]/75'
                  }`}
                >
                  {/* Top Meta Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <span className="px-2 py-0.5 rounded-lg bg-[#080808] border border-white/15 text-[10px] font-extrabold uppercase text-[#DDAA18] truncate max-w-[180px]">
                        {match.leagueName}
                      </span>

                      {isFav ? (
                        <span className="px-2 py-0.5 rounded-full bg-[#DDAA18]/20 border border-[#DDAA18] text-[#DDAA18] text-[10px] font-extrabold uppercase inline-flex items-center gap-1 shrink-0">
                          <Star className="w-3 h-3 fill-[#DDAA18]" />
                          <span>Favorite</span>
                        </span>
                      ) : null}

                      {match.status.state === 'in' ? (
                        <span className="px-2 py-0.5 rounded-full bg-red-600/20 border border-red-500/60 text-red-300 text-[10px] font-extrabold uppercase inline-flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                          <span>LIVE · {match.liveClock}</span>
                        </span>
                      ) : match.status.state === 'post' ? (
                        <span className="px-2 py-0.5 rounded-full bg-white/10 text-white/80 text-[10px] font-extrabold uppercase">
                          {match.liveClock || 'FT'}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-[#080808] text-white/75 text-[10px] font-bold inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-[#DDAA18]" />
                          <span>{formatTime(match.date)}</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                      {match.status.state !== 'post' ? (
                        <button
                          type="button"
                          onClick={() => toggleFollowMatch(match.leagueCode, match.id)}
                          aria-pressed={isFollowingMatch(match.leagueCode, match.id)}
                          title={
                            isFollowingMatch(match.leagueCode, match.id)
                              ? 'Following instant goal alerts for this match'
                              : 'Follow instant goal alerts for this match'
                          }
                          className={`min-h-[26px] px-2 py-0.5 rounded-full border text-[10px] font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer transition ${
                            isFollowingMatch(match.leagueCode, match.id)
                              ? 'bg-[#DDAA18] border-[#DDAA18] text-[#080808]'
                              : 'bg-[#080808] border-[#DDAA18]/50 text-[#DDAA18] hover:border-[#DDAA18]'
                          }`}
                        >
                          {isFollowingMatch(match.leagueCode, match.id) ? (
                            <>
                              <BellRing className="w-3 h-3" />
                              <span>Following</span>
                            </>
                          ) : (
                            <>
                              <Bell className="w-3 h-3" />
                              <span>Follow</span>
                            </>
                          )}
                        </button>
                      ) : null}

                      <span
                        className={`px-2.5 py-0.5 rounded-full border text-[10px] font-extrabold uppercase ${getTipStatusStyle(
                          match.tipLiveStatus,
                        )}`}
                      >
                        {match.tipLiveStatusLabel}
                      </span>
                    </div>
                  </div>

                  {/* Teams & Scoreboard */}
                  <div className="bg-[#080808] border border-white/10 rounded-xl px-3 py-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
                    <div className="flex items-center justify-end gap-2 min-w-0">
                      <span className="text-xs sm:text-sm font-extrabold text-white text-right truncate">
                        {match.home.team.shortName}
                      </span>
                      <TeamLogo
                        src={match.home.team.logo}
                        alt={match.home.team.shortName}
                        sizeClass="w-8 h-8 sm:w-9 sm:h-9"
                      />
                    </div>

                    <div className="px-3 py-1 rounded-xl bg-[#1A1A1A] border border-[#DDAA18]/40 text-center min-w-[72px]">
                      {showScore ? (
                        <span className="text-base sm:text-lg font-black text-[#DDAA18] tabular-nums">
                          {match.home.score || '0'} - {match.away.score || '0'}
                        </span>
                      ) : (
                        <span className="text-xs font-extrabold text-[#DDAA18] uppercase">
                          VS
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 min-w-0">
                      <TeamLogo
                        src={match.away.team.logo}
                        alt={match.away.team.shortName}
                        sizeClass="w-8 h-8 sm:w-9 sm:h-9"
                      />
                      <span className="text-xs sm:text-sm font-extrabold text-white truncate">
                        {match.away.team.shortName}
                      </span>
                    </div>
                  </div>

                  {/* Momentum & Live Boxscore Stats */}
                  {mom.dataAvailable ? (
                    <div className="bg-[#181818] border border-white/10 rounded-xl p-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="inline-flex items-center gap-1 font-extrabold text-[#DDAA18] uppercase">
                          <Flame className="w-3.5 h-3.5" />
                          <span>Live Momentum</span>
                        </span>
                        <span className="text-white/80 font-bold text-[10px] sm:text-[11px]">
                          {mom.pressureLabel}
                        </span>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-extrabold tabular-nums">
                          <span className="text-[#6EE76D]">
                            {match.home.team.abbreviation || match.home.team.shortName} {mom.homePct}%
                          </span>
                          <span className="text-[#DDAA18]">
                            {mom.awayPct}% {match.away.team.abbreviation || match.away.team.shortName}
                          </span>
                        </div>
                        <div className="h-2.5 w-full rounded-full bg-[#080808] overflow-hidden flex border border-white/10">
                          <div
                            className="h-full bg-[#43A842] transition-all duration-300"
                            style={{ width: `${mom.homePct}%` }}
                          />
                          <div
                            className="h-full bg-[#DDAA18] transition-all duration-300"
                            style={{ width: `${mom.awayPct}%` }}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1 text-[10px]">
                        {mom.possession ? (
                          <div className="bg-[#080808] rounded-lg px-2 py-1.5 flex items-center justify-between">
                            <span className="text-white/55 font-bold">Possession</span>
                            <span className="text-white font-extrabold tabular-nums">
                              {mom.possession.home}% - {mom.possession.away}%
                            </span>
                          </div>
                        ) : null}
                        {mom.shots ? (
                          <div className="bg-[#080808] rounded-lg px-2 py-1.5 flex items-center justify-between">
                            <span className="text-white/55 font-bold">Shots (OT)</span>
                            <span className="text-white font-extrabold tabular-nums">
                              {mom.shots.homeTotal}({mom.shots.homeOnTarget}) - {mom.shots.awayTotal}(
                              {mom.shots.awayOnTarget})
                            </span>
                          </div>
                        ) : null}
                        {mom.corners ? (
                          <div className="bg-[#080808] rounded-lg px-2 py-1.5 flex items-center justify-between">
                            <span className="text-white/55 font-bold">Corners</span>
                            <span className="text-white font-extrabold tabular-nums">
                              {mom.corners.home} - {mom.corners.away}
                            </span>
                          </div>
                        ) : null}
                        {mom.yellowCards ? (
                          <div className="bg-[#080808] rounded-lg px-2 py-1.5 flex items-center justify-between">
                            <span className="text-white/55 font-bold">Cards</span>
                            <span className="text-white font-extrabold tabular-nums">
                              {mom.yellowCards.home} - {mom.yellowCards.away}
                            </span>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  ) : match.status.state === 'in' ? (
                    <div className="bg-[#181818] border border-white/10 rounded-xl px-3 py-2 flex items-center gap-2 text-[11px] text-white/70">
                      <ShieldAlert className="w-4 h-4 text-[#DDAA18] shrink-0" />
                      <span>
                        Live Score Active · Live Boxscore Pending from provider for this fixture.
                      </span>
                    </div>
                  ) : null}

                  {/* Recent Match Events */}
                  {match.recentEvents.length > 0 ? (
                    <div className="bg-[#151515] border border-white/10 rounded-xl px-3 py-2 space-y-1">
                      <p className="text-[10px] font-extrabold uppercase text-white/55 flex items-center gap-1">
                        <Activity className="w-3 h-3 text-[#DDAA18]" />
                        <span>Latest Match Events</span>
                      </p>
                      <div className="space-y-1">
                        {match.recentEvents.slice(0, 4).map((ev) => (
                          <div
                            key={ev.id}
                            className="flex items-center gap-2 text-[11px] text-white/85"
                          >
                            <span className="px-1.5 py-0.5 rounded bg-[#080808] text-[#DDAA18] font-mono text-[10px] font-bold shrink-0">
                              {ev.clock || 'Live'}
                            </span>
                            <span
                              className={`truncate ${
                                ev.scoringPlay ? 'font-extrabold text-[#6EE76D]' : 'text-white/80'
                              }`}
                            >
                              {ev.shortText || ev.text}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {/* Prediction + Actions Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="px-2.5 py-1 rounded-lg bg-[#080808] border border-[#DDAA18]/50 text-[#DDAA18] font-extrabold">
                        {match.prediction?.tip || 'Analysis Ready'}
                      </span>
                      <span className="text-white/80 font-extrabold tabular-nums">
                        @ {match.prediction?.odd || '1.60'}
                      </span>
                      {match.prediction?.projectedScore ? (
                        <span className="text-[11px] text-white/60">
                          Proj: <strong className="text-white">{match.prediction.projectedScore}</strong>
                        </span>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {canAddSlip ? (
                        <button
                          type="button"
                          onClick={() =>
                            toggleSelection({
                              key: slipKey,
                              matchId: match.id,
                              leagueCode: match.leagueCode,
                              leagueName: match.leagueName,
                              category: match.category || 'daily-free-tips',
                              categoryLabel: 'Live Tracker',
                              homeName: match.home.team.shortName,
                              awayName: match.away.team.shortName,
                              date: match.date,
                              tip: match.prediction.tip,
                              odd: match.prediction.odd || '1.60',
                              confidence: match.prediction.confidence ?? 72,
                              marketKind: 'primary',
                            })
                          }
                          className={`min-h-[34px] px-2.5 py-1 rounded-xl text-[11px] font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer transition ${
                            inSlip
                              ? 'bg-[#43A842] text-white'
                              : 'bg-[#080808] border border-[#DDAA18]/60 text-[#DDAA18]'
                          }`}
                        >
                          {inSlip ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>In Slip</span>
                            </>
                          ) : (
                            <>
                              <Plus className="w-3.5 h-3.5" />
                              <span>Slip</span>
                            </>
                          )}
                        </button>
                      ) : null}

                      {onOpenMatchCenter ? (
                        <button
                          type="button"
                          onClick={() => onOpenMatchCenter(match)}
                          className="min-h-[34px] px-3 py-1 rounded-xl bg-[#080808] border border-[#DDAA18]/70 text-[#DDAA18] font-extrabold text-[11px] uppercase inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Radio className="w-3.5 h-3.5" />
                          <span>Match Room</span>
                        </button>
                      ) : null}

                      <button
                        type="button"
                        onClick={() => onInspectMatch(match)}
                        className="min-h-[34px] px-3 py-1 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-[11px] uppercase inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>Analysis</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
