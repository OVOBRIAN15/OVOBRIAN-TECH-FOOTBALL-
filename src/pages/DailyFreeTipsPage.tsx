import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Bell,
  BellRing,
  Check,
  CheckSquare,
  Clock,
  Flag,
  Flame,
  Layers,
  Lock,
  Pin,
  Plus,
  Radio,
  RefreshCw,
  Share2,
  ShieldCheck,
  Star,
  TrendingUp,
  Trophy,
  X,
} from 'lucide-react';
import { CollapsibleSection } from '../components/CollapsibleSection';
import { CountryFlag } from '../components/CountryFlag';
import { GlobalAnnouncementsBanner } from '../components/GlobalAnnouncementsBanner';
import { StatusShareCardModal } from '../components/StatusShareCardModal';
import { TeamLogo } from '../components/TeamLogo';
import { VipRecapTeaserCard } from '../components/VipRecapTeaserCard';
import { VipWhatsAppCard } from '../components/VipWhatsAppCard';
import { WhatsAppBroadcastBar } from '../components/WhatsAppBroadcastBar';
import { APP_CONFIG, SUPPORTED_LEAGUES } from '../config/appConfig';
import { useAppAuth } from '../context/AppAuthContext';
import { useAppPublicConfig } from '../context/AppPublicConfigContext';
import { useBetSlip } from '../context/BetSlipContext';
import { useLanguage } from '../context/LanguageContext';
import { fetchFixtures } from '../services/footballApi';
import {
  REMINDERS_CHANGED_EVENT,
  loadKickoffRemindersState,
  reminderKeyOf,
  toggleKickoffReminder,
} from '../utils/kickoffReminders';
import {
  generateDailyBestPicksStatusCard,
  type StatusCardBundle,
} from '../utils/statusShareCards';
import type { FootballMatch, TipCategory } from '../types/football';

interface DailyFreeTipsPageProps {
  refreshToken: number;
  onInspectMatch: (match: FootballMatch) => void;
  onOpenLiveTracker?: () => void;
  onOpenTipsters?: () => void;
  onOpenTicketBuilder?: () => void;
  onOpenCheckout?: () => void;
  category?: TipCategory;
  tagLabel?: string;
  rightLabel?: string;
}

type MarketFilter = 'all' | '1x2' | 'draws' | 'goals' | 'value-drops' | 'my-teams';

function matchesFavoriteClub(
  match: FootballMatch,
  favoritesLower: string[],
): boolean {
  if (favoritesLower.length === 0) return false;
  const candidates = [
    match.home.team.name,
    match.home.team.shortName,
    match.away.team.name,
    match.away.team.shortName,
  ]
    .map((s) => String(s || '').trim().toLowerCase())
    .filter(Boolean);
  return candidates.some((c) => favoritesLower.includes(c));
}

function isTeamFollowed(
  name: string,
  shortName: string,
  favoritesLower: string[],
): boolean {
  const n = String(name || '').trim().toLowerCase();
  const s = String(shortName || '').trim().toLowerCase();
  return (Boolean(n) && favoritesLower.includes(n)) || (Boolean(s) && favoritesLower.includes(s));
}

function formatDayKey(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Upcoming';
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const yyyy = dt.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function formatTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '--:--';
  return dt.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
}

function isOneXTwoTip(tip?: string): boolean {
  const clean = String(tip || '').trim();
  return clean === 'TIP: Home Win' || clean === 'TIP: Away Win' || clean === 'TIP: Draw';
}

function FormStrip({ form, align = 'left' }: { form?: string; align?: 'left' | 'right' }) {
  const letters = String(form || '')
    .toUpperCase()
    .replace(/[^WDL]/g, '')
    .slice(-5)
    .split('');
  if (letters.length === 0) return null;
  return (
    <div
      className={`inline-flex items-center gap-0.5 ${align === 'right' ? 'justify-end' : 'justify-start'}`}
      aria-label={`Last ${letters.length} form: ${letters.join(' ')}`}
      title={`Recent form: ${letters.join('-')}`}
    >
      {letters.map((ch, idx) => (
        <span
          key={`${ch}-${idx}`}
          className={`w-[15px] h-[15px] rounded text-[9px] font-extrabold inline-flex items-center justify-center leading-none ${
            ch === 'W'
              ? 'bg-[#43A842] text-white'
              : ch === 'D'
                ? 'bg-[#DDAA18] text-[#080808]'
                : 'bg-[#DC2626] text-white'
          }`}
        >
          {ch}
        </span>
      ))}
    </div>
  );
}

function resolveDisplayPick(
  item: FootballMatch,
  riskMode: 'safe' | 'value',
): { tip: string; odd: string; confidence: number; isValueAlt: boolean } {
  const baseTip = item.prediction?.tip || 'TIP: Home Win';
  const baseOdd = item.prediction?.odd || '1.40';
  const baseConf =
    typeof item.prediction?.confidence === 'number' ? item.prediction.confidence : 75;
  const baseOddNum = parseFloat(baseOdd) || 1.4;

  if (riskMode === 'safe' || item.status.state === 'post' || baseOddNum >= 2.35) {
    return { tip: baseTip, odd: baseOdd, confidence: baseConf, isValueAlt: false };
  }

  const probs = item.prediction?.probabilities;
  const sec = item.prediction?.secondaryMarkets;
  const proj = item.prediction?.projectedScore;

  if (probs) {
    if (probs.home >= 47 && (probs.over25 >= 48 || probs.btts >= 48)) {
      const p = Math.min(0.62, Math.max(0.32, (probs.home / 100) * 0.78));
      return {
        tip: 'TIP: Home & Over 1.5',
        odd: Math.max(1.85, Math.min(2.85, (1 / p) * 0.92)).toFixed(2),
        confidence: Math.round(Math.max(48, Math.min(72, p * 120))),
        isValueAlt: true,
      };
    }
    if (probs.away >= 45 && (probs.over25 >= 48 || probs.btts >= 48)) {
      const p = Math.min(0.6, Math.max(0.3, (probs.away / 100) * 0.78));
      return {
        tip: 'TIP: Away & Over 1.5',
        odd: Math.max(1.95, Math.min(3.1, (1 / p) * 0.92)).toFixed(2),
        confidence: Math.round(Math.max(46, Math.min(70, p * 120))),
        isValueAlt: true,
      };
    }
    if (sec?.btts && probs.btts >= 52 && sec.btts.label.includes('Yes')) {
      return {
        tip: sec.btts.label,
        odd: sec.btts.odd,
        confidence: Math.min(70, sec.btts.prob),
        isValueAlt: true,
      };
    }
    if (sec?.overUnder25 && parseFloat(sec.overUnder25.odd) >= 1.72) {
      return {
        tip: sec.overUnder25.label,
        odd: sec.overUnder25.odd,
        confidence: Math.min(70, sec.overUnder25.prob),
        isValueAlt: true,
      };
    }
  }

  if (proj && !['0-0', '1-1', '2-2'].includes(proj)) {
    return {
      tip: `TIP: Score ${proj}`,
      odd: proj === '1-0' || proj === '0-1' ? '6.40' : '7.40',
      confidence: 42,
      isValueAlt: true,
    };
  }

  return { tip: baseTip, odd: baseOdd, confidence: baseConf, isValueAlt: false };
}

export function DailyFreeTipsPage({
  refreshToken,
  onInspectMatch,
  onOpenLiveTracker,
  onOpenTipsters,
  onOpenTicketBuilder,
  onOpenCheckout,
  category = 'daily-free-tips',
  tagLabel = 'Free Tip',
  rightLabel = 'FREE TIPS',
}: DailyFreeTipsPageProps) {
  const { isAdmin, vipStatus, preferences, updatePreferences } = useAppAuth();
  const { siteContent, runtimeConfig } = useAppPublicConfig();
  const { t } = useLanguage();
  const isVipRoom = category !== 'daily-free-tips';
  const isVipLocked = !APP_CONFIG.freeAccessMode && isVipRoom && !isAdmin && !vipStatus?.vipGranted;
  const {
    items: slipItems,
    hasSelection,
    toggleSelection,
    openSlip,
    registerMatchPool,
  } = useBetSlip();
  const [matches, setMatches] = useState<FootballMatch[]>([]);
  const [filter, setFilter] = useState<'all' | 'upcoming' | 'ended'>('all');
  const [marketFilter, setMarketFilter] = useState<MarketFilter>('all');
  const [riskMode, setRiskMode] = useState<'safe' | 'value'>('safe');
  const [leagueFilter, setLeagueFilter] = useState<string>('all');
  const [loading, setLoading] = useState(!isVipLocked);
  const [error, setError] = useState<string | null>(null);
  const [shareCardBundle, setShareCardBundle] = useState<StatusCardBundle | null>(null);

  const loadTips = useCallback(
    (signal?: AbortSignal) => {
      if (isVipLocked) {
        setMatches([]);
        setLoading(false);
        setError(null);
        return;
      }
      setLoading(true);
      setError(null);
      fetchFixtures('all', 'tips', signal, category)
        .then((res) => {
          const list = Array.isArray(res?.matches) ? res.matches : [];
          setMatches(list);
          if (list.length > 0) registerMatchPool(list);
        })
        .catch((err: any) => {
          if (err?.name === 'AbortError') return;
          setMatches([]);
          setError(err?.message || 'Unable to load daily football tips.');
        })
        .finally(() => {
          if (!signal?.aborted) setLoading(false);
        });
    },
    [category, isVipLocked, registerMatchPool],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadTips(controller.signal);
    return () => controller.abort();
  }, [loadTips, refreshToken]);

  const availableLeagueOptions = useMemo(() => {
    const disabled = new Set(runtimeConfig.disabledLeagues);
    const present = new Set(matches.map((m) => m.leagueCode));
    return SUPPORTED_LEAGUES.filter((l) => present.has(l.code) && !disabled.has(l.code));
  }, [matches, runtimeConfig.disabledLeagues]);

  const favoriteTeams = useMemo(
    () => (Array.isArray(preferences.favoriteTeams) ? preferences.favoriteTeams : []),
    [preferences.favoriteTeams],
  );

  const favoritesLower = useMemo(
    () => favoriteTeams.map((team) => team.trim().toLowerCase()).filter(Boolean),
    [favoriteTeams],
  );

  const [remindedKeys, setRemindedKeys] = useState<Set<string>>(() => {
    const state = loadKickoffRemindersState();
    return new Set(state.items.map((it) => reminderKeyOf(it.leagueCode, it.matchId)));
  });

  useEffect(() => {
    const sync = () => {
      const state = loadKickoffRemindersState();
      setRemindedKeys(new Set(state.items.map((it) => reminderKeyOf(it.leagueCode, it.matchId))));
    };
    window.addEventListener(REMINDERS_CHANGED_EVENT, sync);
    return () => window.removeEventListener(REMINDERS_CHANGED_EVENT, sync);
  }, []);

  const toggleFavoriteTeam = useCallback(
    (teamLabel: string, altLabel?: string) => {
      const clean = String(teamLabel || altLabel || '').trim().slice(0, 60);
      if (!clean) return;
      const targets = new Set(
        [clean, altLabel]
          .map((s) => String(s || '').trim().toLowerCase())
          .filter(Boolean),
      );
      const exists = favoriteTeams.some((item) => targets.has(item.trim().toLowerCase()));
      if (exists) {
        void updatePreferences({
          favoriteTeams: favoriteTeams.filter((item) => !targets.has(item.trim().toLowerCase())),
        });
        return;
      }
      if (favoriteTeams.length >= 10) return;
      void updatePreferences({ favoriteTeams: [...favoriteTeams, clean] });
    },
    [favoriteTeams, updatePreferences],
  );

  const myTeamsCount = useMemo(
    () => matches.filter((m) => matchesFavoriteClub(m, favoritesLower)).length,
    [matches, favoritesLower],
  );

  const filteredMatches = useMemo(() => {
    return matches.filter((m) => {
      if (filter === 'upcoming' && m.status.state === 'post') return false;
      if (filter === 'ended' && m.status.state !== 'post') return false;
      if (leagueFilter !== 'all' && m.leagueCode !== leagueFilter) return false;

      if (marketFilter === '1x2') {
        if (!isOneXTwoTip(m.prediction?.tip)) return false;
      } else if (marketFilter === 'draws') {
        const isDrawTip = String(m.prediction?.tip || '').includes('Draw');
        const hasAlert = Boolean(m.prediction?.drawAlert?.active);
        if (!isDrawTip && !hasAlert) return false;
      } else if (marketFilter === 'goals') {
        const sec = m.prediction?.secondaryMarkets;
        const bttsStrong = (sec?.btts?.prob ?? 0) >= 54;
        const ouStrong = (sec?.overUnder25?.prob ?? 0) >= 54;
        const tipGoals = /Over|Under|Score/i.test(String(m.prediction?.tip || ''));
        if (!bttsStrong && !ouStrong && !tipGoals) return false;
      } else if (marketFilter === 'value-drops') {
        const mv = m.prediction?.oddsMovement;
        if (!mv || (!mv.isValueDrop && mv.direction !== 'dropping')) return false;
      } else if (marketFilter === 'my-teams') {
        if (!matchesFavoriteClub(m, favoritesLower)) return false;
      }

      return true;
    });
  }, [matches, filter, leagueFilter, marketFilter, favoritesLower]);

  const categoryMetrics = useMemo(() => {
    const scope =
      leagueFilter === 'all'
        ? matches
        : matches.filter((m) => m.leagueCode === leagueFilter);
    const activeCount = scope.filter((m) => m.status.state !== 'post').length;
    const ended = scope.filter((m) => m.status.state === 'post');
    const wonCount = ended.filter((m) => m.prediction?.outcome === 'won').length;
    const winRate = ended.length > 0 ? Math.round((wonCount / ended.length) * 100) : 0;
    const oneXTwoCount = scope.filter((m) => isOneXTwoTip(m.prediction?.tip)).length;
    const drawAlertCount = scope.filter((m) => m.prediction?.drawAlert?.active).length;

    let confSum = 0;
    let confCount = 0;
    for (const m of scope) {
      if (typeof m.prediction?.confidence === 'number') {
        confSum += m.prediction.confidence;
        confCount += 1;
      }
    }

    return {
      total: scope.length,
      activeCount,
      endedCount: ended.length,
      wonCount,
      winRate,
      oneXTwoCount,
      drawAlertCount,
      avgConfidence: confCount > 0 ? Math.round(confSum / confCount) : 0,
    };
  }, [matches, leagueFilter]);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, FootballMatch[]>();
    for (const m of filteredMatches) {
      const key = formatDayKey(m.date);
      const list = map.get(key) ?? [];
      list.push(m);
      map.set(key, list);
    }
    return Array.from(map.entries()).map(([date, list]) => {
      const sortedList = [...list].sort((a, b) => {
        const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
        if (pinDiff !== 0) return pinDiff;
        const confDiff = (b.prediction?.confidence ?? 0) - (a.prediction?.confidence ?? 0);
        if (confDiff !== 0) return confDiff;
        return Date.parse(a.date) - Date.parse(b.date);
      });
      const totalValue = sortedList
        .slice(0, 3)
        .reduce((acc, item) => acc * (parseFloat(item.prediction?.odd || '1.40') || 1.4), 1);
      return {
        date,
        totalOdds: totalValue.toFixed(2),
        tips: sortedList,
      };
    });
  }, [filteredMatches]);

  return (
    <div
      className={`min-h-[calc(100vh-3.5rem)] sm:min-h-[calc(100vh-4rem)] w-full max-w-full overflow-x-clip bg-[#3FA33E] px-3 sm:px-6 pt-3 ${
        siteContent.betSlipEnabled && slipItems.length > 0 ? 'pb-28 md:pb-24' : 'pb-24 md:pb-12'
      }`}
    >
      <div className="max-w-5xl w-full min-w-0 mx-auto space-y-3.5">
        <GlobalAnnouncementsBanner compact />

        <div className="bg-[#268427] p-2 sm:p-2.5 rounded-2xl space-y-2 w-full min-w-0 overflow-hidden">
          <div className="flex items-center gap-1.5 w-full min-w-0">
            <div className="flex items-center gap-1 flex-1 min-w-0 bg-black/15 p-1 rounded-xl">
              {(
                [
                  { id: 'all', label: t('allMatches') },
                  { id: 'upcoming', label: t('coming') },
                  { id: 'ended', label: t('ended') },
                ] as const
              ).map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`flex-1 min-w-0 min-h-[36px] px-1.5 sm:px-3 py-1 rounded-lg text-[11px] sm:text-xs font-extrabold whitespace-nowrap truncate transition cursor-pointer ${
                      active
                        ? 'bg-white text-[#268427] shadow-xs'
                        : 'text-white/90 hover:bg-white/10'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => loadTips()}
              aria-label="Refresh tips"
              className="min-w-[40px] min-h-[40px] shrink-0 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {(onOpenTicketBuilder || onOpenTipsters || onOpenLiveTracker || siteContent.betSlipEnabled) ? (
            <div className="grid grid-cols-4 sm:flex sm:flex-wrap items-center gap-1.5 w-full min-w-0">
              {onOpenTicketBuilder ? (
                <button
                  type="button"
                  onClick={onOpenTicketBuilder}
                  className="min-w-0 min-h-[38px] px-1.5 sm:px-3 py-1.5 rounded-xl bg-[#080808] border border-[#DDAA18]/70 text-[#DDAA18] font-extrabold text-[10.5px] sm:text-xs inline-flex items-center justify-center gap-1 whitespace-nowrap truncate cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5 shrink-0 hidden sm:inline" />
                  <span className="truncate">{t('tickets')}</span>
                </button>
              ) : null}

              {onOpenTipsters ? (
                <button
                  type="button"
                  onClick={onOpenTipsters}
                  className="min-w-0 min-h-[38px] px-1.5 sm:px-3 py-1.5 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-[10.5px] sm:text-xs inline-flex items-center justify-center gap-1 whitespace-nowrap truncate cursor-pointer"
                >
                  <Trophy className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{t('tipsters')}</span>
                </button>
              ) : null}

              {onOpenLiveTracker ? (
                <button
                  type="button"
                  onClick={onOpenLiveTracker}
                  className="min-w-0 min-h-[38px] px-1.5 sm:px-3 py-1.5 rounded-xl bg-red-600/90 hover:bg-red-600 text-white font-extrabold text-[10.5px] sm:text-xs inline-flex items-center justify-center gap-1 whitespace-nowrap truncate cursor-pointer"
                >
                  <Radio className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{t('live')}</span>
                </button>
              ) : null}

              {siteContent.betSlipEnabled ? (
                <button
                  type="button"
                  onClick={openSlip}
                  className="min-w-0 min-h-[38px] px-1.5 sm:px-3.5 py-1.5 rounded-xl bg-[#080808] border border-[#DDAA18]/75 text-[#DDAA18] font-extrabold text-[10.5px] sm:text-xs inline-flex items-center justify-center gap-1 whitespace-nowrap truncate cursor-pointer hover:brightness-110"
                >
                  <Layers className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    Slip{slipItems.length > 0 ? ` (${slipItems.length})` : ''}
                  </span>
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="flex items-center gap-1.5 w-full min-w-0 overflow-x-auto no-scrollbar pb-0.5">
            {(
              [
                { id: 'all', label: 'All Picks' },
                { id: 'my-teams', label: `${t('myTeams')} (${myTeamsCount})`, star: true },
                { id: 'value-drops', label: 'Value & Drops' },
                { id: '1x2', label: '1X2' },
                { id: 'draws', label: 'Draw Alerts' },
                { id: 'goals', label: 'BTTS & O/U 2.5' },
              ] as const
            ).map((mTab) => {
              const active = marketFilter === mTab.id;
              return (
                <button
                  key={mTab.id}
                  type="button"
                  onClick={() => setMarketFilter(mTab.id)}
                  className={`min-h-[34px] px-2.5 sm:px-3 py-1 rounded-xl text-[11px] font-extrabold whitespace-nowrap shrink-0 inline-flex items-center gap-1 transition cursor-pointer ${
                    active
                      ? 'bg-[#DDAA18] text-[#080808]'
                      : 'bg-black/20 text-white/90 hover:bg-black/30'
                  }`}
                >
                  {'star' in mTab && mTab.star ? (
                    <Star
                      className={`w-3 h-3 shrink-0 ${
                        active ? 'fill-[#080808] text-[#080808]' : 'fill-[#DDAA18] text-[#DDAA18]'
                      }`}
                    />
                  ) : null}
                  <span>{mTab.label}</span>
                </button>
              );
            })}
          </div>

          {(!isVipRoom || availableLeagueOptions.length > 1) ? (
            <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-1.5 w-full min-w-0">
              {availableLeagueOptions.length > 1 ? (
                <div className="flex items-center gap-1.5 flex-1 min-w-0 overflow-x-auto no-scrollbar pb-0.5">
                  <button
                    type="button"
                    onClick={() => setLeagueFilter('all')}
                    className={`min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-extrabold whitespace-nowrap shrink-0 transition cursor-pointer ${
                      leagueFilter === 'all'
                        ? 'bg-[#FFA81D] text-white'
                        : 'bg-white/15 text-white/90 hover:bg-white/25'
                    }`}
                  >
                    All Leagues
                  </button>
                  {availableLeagueOptions.map((lg) => {
                    const active = leagueFilter === lg.code;
                    return (
                      <button
                        key={lg.code}
                        type="button"
                        onClick={() => setLeagueFilter(lg.code)}
                        className={`min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-extrabold whitespace-nowrap shrink-0 transition cursor-pointer ${
                          active
                            ? 'bg-[#FFA81D] text-white'
                            : 'bg-white/15 text-white/90 hover:bg-white/25'
                        }`}
                      >
                        {lg.shortName}
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {!isVipRoom ? (
                <div className="flex items-center gap-0.5 bg-black/30 p-0.5 rounded-xl shrink-0 border border-white/15">
                  <button
                    type="button"
                    onClick={() => setRiskMode('safe')}
                    className={`min-h-[28px] px-2.5 rounded-lg text-[10px] font-extrabold uppercase whitespace-nowrap cursor-pointer transition ${
                      riskMode === 'safe'
                        ? 'bg-[#43A842] text-white'
                        : 'text-white/80 hover:text-white'
                    }`}
                  >
                    Safe Pick
                  </button>
                  <button
                    type="button"
                    onClick={() => setRiskMode('value')}
                    className={`min-h-[28px] px-2.5 rounded-lg text-[10px] font-extrabold uppercase whitespace-nowrap cursor-pointer transition ${
                      riskMode === 'value'
                        ? 'bg-[#FFA81D] text-[#080808]'
                        : 'text-white/80 hover:text-white'
                    }`}
                  >
                    Higher Odd
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {isVipLocked ? (
          <section className="space-y-4">
            <div className="bg-[#080808] border-2 border-[#DDAA18] rounded-2xl p-5 text-center space-y-3 shadow-md">
              <div className="w-12 h-12 rounded-2xl bg-[#DDAA18] text-[#080808] flex items-center justify-center mx-auto">
                <Lock className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
                  {vipStatus?.isExpired ? 'Your VIP Pass Expired' : 'All-Access VIP Room Locked'}
                </p>
                <h2 className="text-white font-extrabold text-lg">
                  {tagLabel} Picks Are Reserved for Active VIP Members
                </h2>
                <p className="text-white/75 text-xs sm:text-sm max-w-md mx-auto leading-relaxed">
                  {vipStatus?.isExpired
                    ? 'Your countdown timer reached zero and access has stopped. Renew below with MTN MoMo or Airtel Money to immediately reopen all 6 VIP rooms.'
                    : 'One All-Access VIP pass unlocks all 6 VIP rooms with a live remaining-time countdown timer (or Lifetime access that never expires).'}
                </p>
              </div>
              {onOpenCheckout ? (
                <button
                  type="button"
                  onClick={onOpenCheckout}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs sm:text-sm uppercase tracking-wider hover:brightness-110 transition cursor-pointer inline-flex items-center justify-center gap-2"
                >
                  <span>Open Full Checkout Page →</span>
                </button>
              ) : null}
            </div>
            <VipRecapTeaserCard compact onUpgradeClick={onOpenCheckout} />
            <VipWhatsAppCard defaultTier={tagLabel} />
          </section>
        ) : (
          <>
            {!APP_CONFIG.freeAccessMode && isVipRoom ? <VipWhatsAppCard defaultTier={tagLabel} compact /> : null}

            {!loading && !error && filteredMatches.length > 0 ? (
              <div className="space-y-2">
                <WhatsAppBroadcastBar
                  title={tagLabel}
                  matches={filteredMatches}
                  isVipRoom={isVipRoom}
                />
                <div className="flex items-center justify-between gap-2 bg-[#141414] border border-[#DDAA18]/45 rounded-2xl px-3.5 py-2.5">
                  <div className="min-w-0">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#DDAA18]">
                      Daily Best Picks Card
                    </p>
                    <p className="text-[11px] text-white/70 truncate">
                      Post top {Math.min(6, filteredMatches.length)} picks to WhatsApp Status or Telegram
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setShareCardBundle(
                        generateDailyBestPicksStatusCard({
                          title: tagLabel,
                          matches: filteredMatches,
                        }),
                      )
                    }
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#25D366] text-[#080808] font-extrabold text-[11px] uppercase inline-flex items-center gap-1.5 cursor-pointer hover:brightness-110 shrink-0 whitespace-nowrap"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Share Card</span>
                  </button>
                </div>
              </div>
            ) : null}

        {!loading && !error && categoryMetrics.total > 0 ? (
          <CollapsibleSection
            title="Quick Stats"
            icon={<BarChart3 className="w-4 h-4 text-[#DDAA18]" />}
            badge={`${categoryMetrics.activeCount} Active`}
            tone="dark"
          >
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="bg-[#181818] border border-white/10 rounded-xl px-3 py-2">
                <p className="text-[10px] font-bold uppercase text-white/60">Upcoming & Live</p>
                <p className="text-sm sm:text-base font-extrabold text-[#DDAA18] tabular-nums">
                  {categoryMetrics.activeCount} Matches
                </p>
              </div>
              <div className="bg-[#181818] border border-white/10 rounded-xl px-3 py-2">
                <p className="text-[10px] font-bold uppercase text-white/60">Direct 1X2 Calls</p>
                <p className="text-sm sm:text-base font-extrabold text-[#43A842] tabular-nums">
                  {categoryMetrics.oneXTwoCount} Picks · {categoryMetrics.drawAlertCount} Draw Alerts
                </p>
              </div>
              <div className="bg-[#181818] border border-white/10 rounded-xl px-3 py-2">
                <p className="text-[10px] font-bold uppercase text-white/60">Settled Win Rate</p>
                <p className="text-sm sm:text-base font-extrabold text-[#43A842] tabular-nums">
                  {categoryMetrics.endedCount > 0
                    ? `${categoryMetrics.winRate}% (${categoryMetrics.wonCount}/${categoryMetrics.endedCount})`
                    : 'Tracking Live'}
                </p>
              </div>
              <div className="bg-[#181818] border border-white/10 rounded-xl px-3 py-2">
                <p className="text-[10px] font-bold uppercase text-white/60">Avg Confidence</p>
                <p className="text-sm sm:text-base font-extrabold text-white tabular-nums">
                  {categoryMetrics.avgConfidence}%
                </p>
              </div>
            </div>
          </CollapsibleSection>
        ) : null}

        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3" role="status">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="bg-white rounded-2xl p-4 animate-pulse space-y-3"
              >
                <div className="h-3 w-40 bg-gray-200 rounded" />
                <div className="h-5 w-full bg-gray-200 rounded" />
                <div className="flex justify-between">
                  <div className="h-7 w-24 bg-gray-200 rounded-full" />
                  <div className="h-7 w-16 bg-gray-200 rounded-full" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="bg-white rounded-2xl p-5 text-center space-y-3">
            <p className="text-[#111827] font-bold text-sm">{error}</p>
            <button
              type="button"
              onClick={() => loadTips()}
              className="min-h-[44px] px-5 py-2 rounded-full bg-[#43A842] text-white font-extrabold text-xs uppercase cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : groupedByDate.length === 0 ? (
          <div className="bg-white rounded-2xl p-6 text-center space-y-2">
            <p className="text-[#111827] font-extrabold text-base">
              {marketFilter === 'my-teams'
                ? 'No Matches For Your Favorite Teams'
                : filter === 'ended'
                  ? 'No Finished Predictions Yet'
                  : 'No Matching Picks In Current Filter'}
            </p>
            <p className="text-gray-600 text-xs leading-relaxed">
              {marketFilter === 'my-teams'
                ? favoriteTeams.length === 0
                  ? t('noFavoritesYet')
                  : 'None of your followed clubs are in the current fixture list. Try switching back to All Picks.'
                : marketFilter !== 'all'
                  ? 'Try switching back to All Picks or All Leagues to view more fixtures.'
                  : filter === 'ended'
                    ? 'Predicted upcoming matches will appear here with their final score and WOON or X outcome as soon as they end.'
                    : 'Switch tabs or tap refresh to check the latest fixtures.'}
            </p>
          </div>
        ) : (
          groupedByDate.map((group) => (
            <section
              key={group.date}
              className="bg-[#268427] rounded-2xl p-3 sm:p-4 space-y-3 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <span className="text-white font-extrabold text-sm sm:text-lg tracking-wide tabular-nums">
                  {group.date}
                </span>
                <span className="text-[#FFE29A] font-extrabold text-xs sm:text-sm tabular-nums whitespace-nowrap">
                  Top 3 Treble: {group.totalOdds}x
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {group.tips.map((item) => {
                  const isEnded = item.status.state === 'post';
                  const isLive = item.status.state === 'in';
                  const isWon = isEnded && item.prediction?.outcome === 'won';
                  const isLost = isEnded && item.prediction?.outcome === 'lost';
                  const displayPick = resolveDisplayPick(
                    item,
                    !isVipRoom ? riskMode : 'safe',
                  );
                  const confidencePct = displayPick.confidence;
                  const primarySlipKey = `${category}-${displayPick.isValueAlt ? 'val-' : ''}${item.leagueCode}-${item.id}`;
                  const inSlipPrimary = hasSelection(primarySlipKey);

                  const sec = item.prediction?.secondaryMarkets;
                  const bttsSlipKey = `${category}-btts-${item.leagueCode}-${item.id}`;
                  const o25SlipKey = `${category}-o25-${item.leagueCode}-${item.id}`;
                  const inSlipBtts = hasSelection(bttsSlipKey);
                  const inSlipO25 = hasSelection(o25SlipKey);

                  const probs = item.prediction?.probabilities;
                  const projectedScore = item.prediction?.projectedScore;
                  const expectedGoals = item.prediction?.expectedGoals;
                  const drawAlert = item.prediction?.drawAlert;
                  const homeFollowed = isTeamFollowed(
                    item.home.team.name,
                    item.home.team.shortName,
                    favoritesLower,
                  );
                  const awayFollowed = isTeamFollowed(
                    item.away.team.name,
                    item.away.team.shortName,
                    favoritesLower,
                  );

                  return (
                    <article
                      key={`${item.leagueCode}-${item.id}`}
                      onClick={() => {
                        if (!item.isCustom) onInspectMatch(item);
                      }}
                      className={`bg-white rounded-2xl px-3.5 py-3.5 sm:px-4 sm:py-4 shadow-sm space-y-3 flex flex-col justify-between ${
                        !item.isCustom
                          ? 'cursor-pointer hover:bg-gray-50 transition-colors'
                          : ''
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] sm:text-xs text-[#6B7280] font-medium">
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <span className="uppercase font-semibold tracking-tight text-[#4B5563] truncate">
                              {item.country}
                            </span>
                            <CountryFlag code={item.countryCode} />
                            <span className="tabular-nums text-[#6B7280] ml-0.5 shrink-0">
                              {formatTime(item.date)}
                            </span>
                            <span className="text-[#9CA3AF]" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-[#4B5563] truncate">{tagLabel}</span>
                            {item.pinned ? (
                              <span className="inline-flex items-center gap-0.5 text-[#D97706] font-extrabold text-[10px] uppercase shrink-0">
                                <Pin className="w-2.5 h-2.5" />
                                <span>Pinned</span>
                              </span>
                            ) : null}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#6B7280] uppercase">
                              <Flag className="w-3.5 h-3.5 text-[#EF4444] fill-[#EF4444]" />
                              <span>{rightLabel}</span>
                            </span>
                            {isWon ? (
                              <span
                                aria-label="Prediction won"
                                className="w-6 h-6 rounded-full bg-[#43A842] flex items-center justify-center shrink-0"
                              >
                                <Check className="w-3.5 h-3.5 text-white stroke-[3]" />
                              </span>
                            ) : isLost ? (
                              <span
                                aria-label="Prediction missed"
                                className="w-6 h-6 rounded-full bg-[#DC2626] flex items-center justify-center shrink-0"
                              >
                                <X className="w-3.5 h-3.5 text-white stroke-[3]" />
                              </span>
                            ) : (
                              <span
                                aria-label="Pending"
                                className="w-6 h-6 rounded-full bg-[#FFA81D] flex items-center justify-center shrink-0"
                              >
                                <Clock className="w-3.5 h-3.5 text-white stroke-[2.5]" />
                              </span>
                            )}
                          </div>
                        </div>

                        {drawAlert?.active ? (
                          <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#B45309] bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#D97706]" />
                            <span className="truncate">
                              Draw Alert · {drawAlert.drawPct}% Balanced Matchup
                            </span>
                          </div>
                        ) : null}

                        {item.prediction?.oddsMovement?.label && !isEnded ? (
                          <div
                            className={`flex items-center gap-1.5 text-[11px] font-bold rounded-lg px-2.5 py-1 border ${
                              item.prediction.oddsMovement.direction === 'dropping'
                                ? 'text-emerald-800 bg-emerald-50 border-emerald-300'
                                : item.prediction.oddsMovement.direction === 'drifting'
                                  ? 'text-slate-700 bg-slate-100 border-slate-200'
                                  : 'text-indigo-800 bg-indigo-50 border-indigo-200'
                            }`}
                          >
                            <TrendingUp
                              className={`w-3.5 h-3.5 shrink-0 ${
                                item.prediction.oddsMovement.direction === 'dropping'
                                  ? 'text-emerald-600'
                                  : item.prediction.oddsMovement.direction === 'drifting'
                                    ? 'text-slate-500 rotate-180'
                                    : 'text-indigo-600'
                              }`}
                            />
                            <span className="truncate tabular-nums">
                              {item.prediction.oddsMovement.label}
                            </span>
                          </div>
                        ) : null}

                        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2 sm:gap-3">
                          <div className="flex flex-col items-start gap-1 min-w-0 pt-0.5">
                            <div className="flex items-center gap-2 min-w-0 w-full">
                              <TeamLogo
                                src={item.home.team.logo}
                                alt={item.home.team.name}
                                sizeClass="w-7 h-7 sm:w-8 sm:h-8"
                              />
                              <p className="text-[#111827] font-extrabold text-[13px] sm:text-[15px] leading-tight truncate">
                                {item.home.team.shortName}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleFavoriteTeam(item.home.team.shortName, item.home.team.name);
                              }}
                              title={
                                !homeFollowed && favoriteTeams.length >= 10
                                  ? 'Maximum 10 favorite clubs reached'
                                  : homeFollowed
                                    ? `Unfollow ${item.home.team.shortName}`
                                    : `Follow ${item.home.team.shortName}`
                              }
                              aria-label={
                                homeFollowed
                                  ? `Unfollow ${item.home.team.shortName}`
                                  : `Follow ${item.home.team.shortName}`
                              }
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold transition cursor-pointer ${
                                homeFollowed
                                  ? 'bg-[#DDAA18]/20 text-[#92400E] border border-[#DDAA18]'
                                  : 'bg-gray-100 text-gray-500 hover:text-[#92400E] border border-transparent'
                              }`}
                            >
                              <Star
                                className={`w-2.5 h-2.5 shrink-0 ${
                                  homeFollowed ? 'fill-[#D97706] text-[#D97706]' : ''
                                }`}
                              />
                              <span>{homeFollowed ? t('following') : t('followClub')}</span>
                            </button>
                            <FormStrip form={item.home.form} align="left" />
                          </div>

                          <div className="flex flex-col items-center gap-1">
                            {isEnded || isLive ? (
                              <span className="font-mono font-extrabold text-xs sm:text-sm text-[#111827] bg-gray-100 px-2.5 py-0.5 rounded-md tabular-nums">
                                {item.home.score} - {item.away.score}{' '}
                                {isLive ? `(${item.status.shortDetail})` : 'FT'}
                              </span>
                            ) : null}

                            {isWon ? (
                              <span className="inline-flex items-center gap-1 bg-[#F1F3F5] text-[#111827] font-extrabold text-[11px] sm:text-xs px-2.5 py-1 rounded-lg whitespace-nowrap">
                                <CheckSquare className="w-3.5 h-3.5 text-[#43A842] shrink-0" />
                                <span>WOON</span>
                                <Flame className="w-3.5 h-3.5 text-[#F97316] fill-[#F97316] shrink-0" />
                                <CheckSquare className="w-3.5 h-3.5 text-[#43A842] shrink-0" />
                              </span>
                            ) : isLost ? (
                              <span className="inline-flex items-center gap-1 bg-[#FEE2E2] text-[#DC2626] font-extrabold text-xs px-3 py-1 rounded-lg whitespace-nowrap">
                                <X className="w-3.5 h-3.5 stroke-[3]" />
                                <span>X</span>
                              </span>
                            ) : (
                              <span className="text-[11px] font-bold text-[#6B7280] tabular-nums">
                                {isLive ? 'LIVE' : projectedScore ? `Proj ${projectedScore}` : 'Pending'}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-col items-end gap-1 min-w-0 pt-0.5">
                            <div className="flex items-center justify-end gap-2 min-w-0 w-full">
                              <p className="text-[#111827] font-extrabold text-[13px] sm:text-[15px] leading-tight text-right truncate">
                                {item.away.team.shortName}
                              </p>
                              <TeamLogo
                                src={item.away.team.logo}
                                alt={item.away.team.name}
                                sizeClass="w-7 h-7 sm:w-8 sm:h-8"
                              />
                            </div>
                            <div className="flex items-center justify-end gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleFavoriteTeam(item.away.team.shortName, item.away.team.name);
                                }}
                                title={
                                  !awayFollowed && favoriteTeams.length >= 10
                                    ? 'Maximum 10 favorite clubs reached'
                                    : awayFollowed
                                      ? `Unfollow ${item.away.team.shortName}`
                                      : `Follow ${item.away.team.shortName}`
                                }
                                aria-label={
                                  awayFollowed
                                    ? `Unfollow ${item.away.team.shortName}`
                                    : `Follow ${item.away.team.shortName}`
                                }
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold transition cursor-pointer ${
                                  awayFollowed
                                    ? 'bg-[#DDAA18]/20 text-[#92400E] border border-[#DDAA18]'
                                    : 'bg-gray-100 text-gray-500 hover:text-[#92400E] border border-transparent'
                                }`}
                              >
                                <Star
                                  className={`w-2.5 h-2.5 shrink-0 ${
                                    awayFollowed ? 'fill-[#D97706] text-[#D97706]' : ''
                                  }`}
                                />
                                <span>{awayFollowed ? t('following') : t('followClub')}</span>
                              </button>
                            </div>
                            <FormStrip form={item.away.form} align="right" />
                            <span className="inline-flex items-center gap-1 font-extrabold text-[11px] text-[#374151] tabular-nums">
                              <ShieldCheck className="w-3 h-3 text-[#268427] shrink-0" />
                              <span>{confidencePct}% Conf</span>
                            </span>
                          </div>
                        </div>

                        {probs || projectedScore || typeof expectedGoals === 'number' ? (
                          <div className="border-t border-gray-100 pt-2 space-y-1.5">
                            {probs ? (
                              <div className="space-y-1">
                                <div className="h-2 rounded-full overflow-hidden flex bg-gray-100">
                                  <div
                                    className="h-full bg-[#43A842]"
                                    style={{ width: `${probs.home}%` }}
                                  />
                                  <div
                                    className="h-full bg-[#FFA81D]"
                                    style={{ width: `${probs.draw}%` }}
                                  />
                                  <div
                                    className="h-full bg-slate-400"
                                    style={{ width: `${probs.away}%` }}
                                  />
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#4B5563] tabular-nums">
                                  <span className="font-semibold">
                                    <span className="text-[#268427] font-extrabold">
                                      H {probs.home}%
                                    </span>{' '}
                                    ·{' '}
                                    <span className="text-[#B45309] font-extrabold">
                                      D {probs.draw}%
                                    </span>{' '}
                                    · <span className="font-bold">A {probs.away}%</span>
                                  </span>
                                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#374151]">
                                    {projectedScore ? (
                                      <span className="inline-flex items-center gap-0.5 font-bold text-[#111827]">
                                        <TrendingUp className="w-3 h-3 text-[#268427]" />
                                        Score {projectedScore}
                                      </span>
                                    ) : null}
                                    {typeof expectedGoals === 'number' ? (
                                      <span>· xG {expectedGoals.toFixed(2)}</span>
                                    ) : null}
                                  </span>
                                </div>
                              </div>
                            ) : null}

                            {!item.isCustom ? (
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="text-[#4B5563] font-semibold truncate">
                                  {item.prediction?.confidenceLabel || ''}
                                  {typeof item.prediction?.modelAgreementPct === 'number'
                                    ? ` · ${item.prediction.modelAgreementPct}% Model Agree`
                                    : ''}
                                </span>
                                <span className="inline-flex items-center gap-1 font-extrabold text-[#268427] shrink-0">
                                  <BarChart3 className="w-3.5 h-3.5" />
                                  <span>{isEnded || isLive ? 'Report' : 'Analysis'}</span>
                                </span>
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                      </div>

                      <div className="space-y-2 pt-0.5">
                        {sec && !isEnded && siteContent.betSlipEnabled ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleSelection({
                                  key: bttsSlipKey,
                                  matchId: item.id,
                                  leagueCode: item.leagueCode,
                                  leagueName: item.leagueName,
                                  category,
                                  categoryLabel: 'BTTS Market',
                                  homeName: item.home.team.shortName,
                                  awayName: item.away.team.shortName,
                                  date: item.date,
                                  tip: sec.btts.label,
                                  odd: sec.btts.odd,
                                  confidence: sec.btts.prob,
                                  marketKind: 'btts',
                                });
                              }}
                              className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-bold tabular-nums inline-flex items-center gap-1 transition cursor-pointer ${
                                inSlipBtts
                                  ? 'bg-[#080808] text-[#DDAA18] border-[#080808]'
                                  : 'bg-gray-50 text-[#1F2937] border-gray-200 hover:bg-gray-100'
                              }`}
                            >
                              <span>{sec.btts.label.replace('TIP: ', '')}</span>
                              <span className="opacity-70">{sec.btts.prob}%</span>
                              <span className="font-extrabold text-[#B45309]">
                                @{sec.btts.odd}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleSelection({
                                  key: o25SlipKey,
                                  matchId: item.id,
                                  leagueCode: item.leagueCode,
                                  leagueName: item.leagueName,
                                  category,
                                  categoryLabel: 'O/U 2.5 Market',
                                  homeName: item.home.team.shortName,
                                  awayName: item.away.team.shortName,
                                  date: item.date,
                                  tip: sec.overUnder25.label,
                                  odd: sec.overUnder25.odd,
                                  confidence: sec.overUnder25.prob,
                                  marketKind: 'over25',
                                });
                              }}
                              className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-bold tabular-nums inline-flex items-center gap-1 transition cursor-pointer ${
                                inSlipO25
                                  ? 'bg-[#080808] text-[#DDAA18] border-[#080808]'
                                  : 'bg-gray-50 text-[#1F2937] border-gray-200 hover:bg-gray-100'
                              }`}
                            >
                              <span>{sec.overUnder25.label.replace('TIP: ', '')}</span>
                              <span className="opacity-70">{sec.overUnder25.prob}%</span>
                              <span className="font-extrabold text-[#B45309]">
                                @{sec.overUnder25.odd}
                              </span>
                            </button>
                          </div>
                        ) : null}

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap max-w-full">
                            <span
                              className={`inline-flex items-center justify-center text-center leading-snug text-white font-bold text-xs sm:text-sm px-3.5 py-2 rounded-full min-w-[100px] max-w-full ${
                                displayPick.isValueAlt ? 'bg-[#B45309]' : 'bg-[#43A842]'
                              }`}
                            >
                              {displayPick.tip}
                            </span>
                            {displayPick.isValueAlt ? (
                              <span className="text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-[#FFA81D]/20 text-[#92400E] border border-[#FFA81D]/60">
                                Higher Odd
                              </span>
                            ) : null}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 ml-auto">
                            {!isEnded && !isLive ? (() => {
                              const remKey = reminderKeyOf(item.leagueCode, item.id);
                              const isReminded = remindedKeys.has(remKey);
                              return (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleKickoffReminder({
                                      matchId: item.id,
                                      leagueCode: item.leagueCode,
                                      leagueName: item.leagueName,
                                      homeName: item.home.team.shortName,
                                      awayName: item.away.team.shortName,
                                      date: item.date,
                                      tip: displayPick.tip,
                                    });
                                  }}
                                  aria-label={isReminded ? 'Remove 15-minute kickoff reminder' : 'Set 15-minute kickoff reminder'}
                                  title={isReminded ? 'Reminder ON (15m before kickoff)' : 'Alert me 15m before kickoff'}
                                  className={`min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-full border transition cursor-pointer ${
                                    isReminded
                                      ? 'bg-[#DDAA18] text-[#080808] border-[#DDAA18]'
                                      : 'bg-gray-100 text-[#374151] border-gray-300 hover:bg-gray-200'
                                  }`}
                                >
                                  {isReminded ? (
                                    <BellRing className="w-3.5 h-3.5" />
                                  ) : (
                                    <Bell className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              );
                            })() : null}
                            {siteContent.betSlipEnabled && !isEnded ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleSelection({
                                    key: primarySlipKey,
                                    matchId: item.id,
                                    leagueCode: item.leagueCode,
                                    leagueName: item.leagueName,
                                    category,
                                    categoryLabel: displayPick.isValueAlt ? 'Higher Odd Pick' : tagLabel,
                                    homeName: item.home.team.shortName,
                                    awayName: item.away.team.shortName,
                                    date: item.date,
                                    tip: displayPick.tip,
                                    odd: displayPick.odd,
                                    confidence: confidencePct,
                                    marketKind: 'primary',
                                  });
                                }}
                                aria-label={inSlipPrimary ? 'Remove from accumulator slip' : 'Add to accumulator slip'}
                                className={`min-h-[38px] inline-flex items-center gap-1 font-extrabold text-[11px] px-3 py-1.5 rounded-full border transition cursor-pointer whitespace-nowrap ${
                                  inSlipPrimary
                                    ? 'bg-[#080808] text-[#DDAA18] border-[#080808]'
                                    : 'bg-gray-100 text-[#111827] border-gray-300 hover:bg-gray-200'
                                }`}
                              >
                                {inSlipPrimary ? (
                                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                                ) : (
                                  <Plus className="w-3.5 h-3.5 stroke-[2.8]" />
                                )}
                                <span>{inSlipPrimary ? 'In Slip' : 'Slip'}</span>
                              </button>
                            ) : null}

                            <span className="inline-flex items-center justify-center bg-[#FFA81D] text-white font-extrabold text-sm px-3.5 py-2 rounded-full min-w-[62px] tabular-nums shrink-0">
                              {displayPick.odd}
                            </span>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))
        )}
          </>
        )}
      </div>
      <StatusShareCardModal
        bundle={shareCardBundle}
        onClose={() => setShareCardBundle(null)}
      />
    </div>
  );
}
