import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Check,
  CheckSquare,
  Clock,
  Flag,
  Flame,
  Lock,
  Pin,
  Plus,
  RefreshCw,
  ShieldCheck,
  Target,
  TrendingUp,
  X,
} from 'lucide-react';
import { CollapsibleSection } from '../components/CollapsibleSection';
import { CountryFlag } from '../components/CountryFlag';
import { GlobalAnnouncementsBanner } from '../components/GlobalAnnouncementsBanner';
import { TeamLogo } from '../components/TeamLogo';
import { VipRecapTeaserCard } from '../components/VipRecapTeaserCard';
import { VipWhatsAppCard } from '../components/VipWhatsAppCard';
import { WhatsAppBroadcastBar } from '../components/WhatsAppBroadcastBar';
import { APP_CONFIG, SUPPORTED_LEAGUES } from '../config/appConfig';
import { useAppAuth } from '../context/AppAuthContext';
import { useAppPublicConfig } from '../context/AppPublicConfigContext';
import { useBetSlip } from '../context/BetSlipContext';
import { fetchCsResults, fetchFixtures } from '../services/footballApi';
import type { CsResultsPayload, FootballMatch } from '../types/football';

interface FixedCsVipPageProps {
  refreshToken: number;
  onInspectMatch: (match: FootballMatch) => void;
  onOpenCheckout?: () => void;
}

type CsResultBucket = 'all' | 'hits' | 'outcome' | 'draws' | 'high-scoring';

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

function extractPredictedScore(tip: string | undefined): string {
  const match = /Score\s*(\d+\s*-\s*\d+)/i.exec(String(tip || ''));
  return match ? match[1].replace(/\s+/g, '') : '—';
}

export function FixedCsVipPage({
  refreshToken,
  onInspectMatch,
  onOpenCheckout,
}: FixedCsVipPageProps) {
  const { isAdmin, vipStatus } = useAppAuth();
  const { siteContent, runtimeConfig } = useAppPublicConfig();
  const isVipLocked = !APP_CONFIG.freeAccessMode && !isAdmin && !vipStatus?.vipGranted;
  const { items: slipItems, hasSelection, toggleSelection } = useBetSlip();

  const [tab, setTab] = useState<'all' | 'upcoming' | 'results'>('all');
  const [leagueFilter, setLeagueFilter] = useState<string>('all');
  const [resultBucket, setResultBucket] = useState<CsResultBucket>('all');
  const [trackedOnly, setTrackedOnly] = useState<boolean>(false);

  const [tipMatches, setTipMatches] = useState<FootballMatch[]>([]);
  const [csResults, setCsResults] = useState<CsResultsPayload | null>(null);
  const [loading, setLoading] = useState(!isVipLocked);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(
    (signal?: AbortSignal) => {
      if (isVipLocked) {
        setTipMatches([]);
        setCsResults(null);
        setLoading(false);
        setError(null);
        return;
      }
      setLoading(true);
      setError(null);
      Promise.all([
        fetchFixtures('all', 'tips', signal, 'fixed-cs-vip'),
        fetchCsResults('all', signal),
      ])
        .then(([tipsRes, resultsRes]) => {
          setTipMatches(Array.isArray(tipsRes?.matches) ? tipsRes.matches : []);
          setCsResults(resultsRes);
        })
        .catch((err: any) => {
          if (err?.name === 'AbortError') return;
          setTipMatches([]);
          setCsResults(null);
          setError(err?.message || 'Unable to load Fixed CS VIP predictions and results.');
        })
        .finally(() => {
          if (!signal?.aborted) setLoading(false);
        });
    },
    [isVipLocked],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadData(controller.signal);
    return () => controller.abort();
  }, [loadData, refreshToken]);

  const trackedIdSet = useMemo(() => {
    const set = new Set<string>();
    for (const m of csResults?.trackedResults ?? []) {
      set.add(`${m.leagueCode}-${m.id}`);
    }
    return set;
  }, [csResults]);

  const allCombinedResults = useMemo(() => {
    if (!csResults) return [];
    const base = trackedOnly
      ? csResults.trackedResults
      : [...csResults.trackedResults, ...csResults.recentFinalScores];
    return base.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  }, [csResults, trackedOnly]);

  const availableLeagueOptions = useMemo(() => {
    const disabled = new Set(runtimeConfig.disabledLeagues);
    const present = new Set<string>();
    for (const m of tipMatches) present.add(m.leagueCode);
    for (const m of csResults?.trackedResults ?? []) present.add(m.leagueCode);
    for (const m of csResults?.recentFinalScores ?? []) present.add(m.leagueCode);
    return SUPPORTED_LEAGUES.filter((l) => present.has(l.code) && !disabled.has(l.code));
  }, [tipMatches, csResults, runtimeConfig.disabledLeagues]);

  const filteredTipMatches = useMemo(() => {
    return tipMatches.filter((m) => {
      if (tab === 'upcoming' && m.status.state === 'post') return false;
      if (leagueFilter !== 'all' && m.leagueCode !== leagueFilter) return false;
      return true;
    });
  }, [tipMatches, tab, leagueFilter]);

  const filteredResults = useMemo(() => {
    return allCombinedResults.filter((m) => {
      if (leagueFilter !== 'all' && m.leagueCode !== leagueFilter) return false;
      const h = Number(m.home.score);
      const a = Number(m.away.score);
      const verdict = m.prediction?.csInsight?.verdict;
      switch (resultBucket) {
        case 'hits':
          return verdict === 'exact_hit' || verdict === 'alt_hit';
        case 'outcome':
          return Boolean(m.prediction?.csInsight?.outcomeMatched);
        case 'draws':
          return !Number.isNaN(h) && !Number.isNaN(a) && h === a;
        case 'high-scoring':
          return !Number.isNaN(h) && !Number.isNaN(a) && h + a >= 3;
        case 'all':
        default:
          return true;
      }
    });
  }, [allCombinedResults, leagueFilter, resultBucket]);

  const activeSummary = useMemo(() => {
    if (leagueFilter === 'all' && !trackedOnly && csResults?.summary) {
      return csResults.summary;
    }
    const scope = allCombinedResults.filter(
      (m) => leagueFilter === 'all' || m.leagueCode === leagueFilter,
    );
    let exactHits = 0;
    let backupHits = 0;
    let outcomeHits = 0;
    let closeCalls = 0;
    let sumXg = 0;
    let xgCount = 0;
    let sumActual = 0;
    const scoreCounts = new Map<string, number>();

    for (const item of scope) {
      const verdict = item.prediction?.csInsight?.verdict;
      if (verdict === 'exact_hit') exactHits += 1;
      else if (verdict === 'alt_hit') backupHits += 1;
      else if (verdict === 'goal_close') closeCalls += 1;
      if (item.prediction?.csInsight?.outcomeMatched) outcomeHits += 1;

      if (typeof item.prediction?.expectedGoals === 'number') {
        sumXg += item.prediction.expectedGoals;
        xgCount += 1;
      }
      const h = Number(item.home.score);
      const a = Number(item.away.score);
      if (!Number.isNaN(h) && !Number.isNaN(a)) {
        sumActual += h + a;
        const sc = `${h}-${a}`;
        scoreCounts.set(sc, (scoreCounts.get(sc) || 0) + 1);
      }
    }

    const total = scope.length;
    return {
      totalSettled: total,
      trackedCount: scope.filter((m) => trackedIdSet.has(`${m.leagueCode}-${m.id}`)).length,
      exactHits,
      backupHits,
      outcomeHits,
      closeCalls,
      hitRatePct: total > 0 ? Math.round(((exactHits + backupHits) / total) * 100) : 0,
      outcomeRatePct: total > 0 ? Math.round((outcomeHits / total) * 100) : 0,
      avgExpectedGoals: xgCount > 0 ? Number((sumXg / xgCount).toFixed(2)) : 0,
      avgActualGoals: total > 0 ? Number((sumActual / total).toFixed(2)) : 0,
      topScorelines: Array.from(scoreCounts.entries())
        .map(([score, count]) => ({ score, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 4),
    };
  }, [leagueFilter, trackedOnly, csResults, allCombinedResults, trackedIdSet]);

  const groupedByDate = useMemo(() => {
    const sourceList =
      tab === 'results'
        ? filteredResults
        : tab === 'all'
          ? (() => {
              const seen = new Set(
                filteredTipMatches.map((m) => `${m.leagueCode}-${m.id}`),
              );
              const extras = filteredResults.filter(
                (m) => !seen.has(`${m.leagueCode}-${m.id}`),
              );
              return [...filteredTipMatches, ...extras];
            })()
          : filteredTipMatches;

    const map = new Map<string, FootballMatch[]>();
    for (const m of sourceList) {
      const key = formatDayKey(m.date);
      const list = map.get(key) ?? [];
      list.push(m);
      map.set(key, list);
    }

    return Array.from(map.entries()).map(([date, list]) => {
      const sortedList = [...list].sort((a, b) => {
        const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
        if (pinDiff !== 0) return pinDiff;
        const aEnded = a.status.state === 'post' ? 1 : 0;
        const bEnded = b.status.state === 'post' ? 1 : 0;
        if (tab === 'all' && aEnded !== bEnded) return aEnded - bEnded;
        return tab === 'results'
          ? Date.parse(b.date) - Date.parse(a.date)
          : Date.parse(a.date) - Date.parse(b.date);
      });

      const totalValue = sortedList
        .slice(0, 3)
        .reduce((acc, item) => acc * (parseFloat(item.prediction?.odd || '6.50') || 6.5), 1);

      return {
        date,
        totalOdds: totalValue.toFixed(2),
        tips: sortedList,
      };
    });
  }, [tab, filteredResults, filteredTipMatches]);

  const totalResultsCount = csResults
    ? csResults.trackedResults.length + csResults.recentFinalScores.length
    : 0;

  return (
    <div
      className={`min-h-[calc(100vh-3.5rem)] sm:min-h-[calc(100vh-4rem)] w-full max-w-full overflow-x-clip bg-[#3FA33E] px-3 sm:px-6 pt-3 ${
        siteContent.betSlipEnabled && slipItems.length > 0 ? 'pb-24' : 'pb-10'
      }`}
    >
      <div className="max-w-3xl w-full min-w-0 mx-auto space-y-4">
        <GlobalAnnouncementsBanner compact />

        <div className="bg-[#268427] p-2 rounded-2xl space-y-2.5 shadow-sm w-full min-w-0 overflow-hidden">
          <div className="flex items-center justify-between gap-1.5 w-full min-w-0">
            <div className="flex items-center gap-1 flex-1 min-w-0 bg-black/15 p-1 rounded-xl">
              {(
                [
                  { id: 'all', label: 'All Tips' },
                  { id: 'upcoming', label: 'Coming' },
                  {
                    id: 'results',
                    label: totalResultsCount > 0 ? `Results (${totalResultsCount})` : 'Results',
                  },
                ] as const
              ).map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`flex-1 min-w-0 min-h-[36px] px-1.5 sm:px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-extrabold whitespace-nowrap truncate transition cursor-pointer ${
                      active
                        ? 'bg-white text-[#268427] shadow-xs'
                        : 'text-white/90 hover:bg-white/10'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => loadData()}
              aria-label="Refresh exact score tips and results"
              className="min-w-[40px] min-h-[40px] shrink-0 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {availableLeagueOptions.length > 1 ? (
            <div className="flex items-center gap-1.5 w-full min-w-0 overflow-x-auto no-scrollbar pb-0.5 px-0.5">
              <button
                type="button"
                onClick={() => setLeagueFilter('all')}
                className={`min-h-[32px] px-3 py-1 rounded-full text-[11px] font-extrabold whitespace-nowrap shrink-0 transition cursor-pointer ${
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
                    className={`min-h-[32px] px-3 py-1 rounded-full text-[11px] font-extrabold whitespace-nowrap shrink-0 transition cursor-pointer ${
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
                  Fixed Correct Score VIP Picks Are Locked
                </h2>
                <p className="text-white/75 text-xs sm:text-sm max-w-md mx-auto leading-relaxed">
                  {vipStatus?.isExpired
                    ? 'Your countdown timer reached zero and access has stopped. Renew below with MTN MoMo or Airtel Money to immediately reopen all 6 VIP rooms.'
                    : 'One All-Access VIP pass unlocks Fixed Correct Score predictions, exact-score analytics, and all 5 other VIP rooms with a live countdown timer.'}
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
            <VipWhatsAppCard defaultTier="Fixed CS VIP" />
          </section>
        ) : (
          <>
            {!APP_CONFIG.freeAccessMode ? <VipWhatsAppCard defaultTier="Fixed CS VIP" compact /> : null}

            {!loading && !error && tipMatches.length > 0 ? (
              <WhatsAppBroadcastBar
                title="Fixed CS VIP"
                matches={tipMatches}
                isVipRoom
              />
            ) : null}

        {!loading && !error && activeSummary.totalSettled > 0 ? (
          <div className="space-y-2.5">
            <CollapsibleSection
              title="CS Analytics"
              icon={<Target className="w-4 h-4 text-[#DDAA18]" />}
              badge={`${activeSummary.hitRatePct}% Hit`}
              tone="dark"
            >
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="bg-[#181818] border border-white/10 rounded-xl p-2.5">
                  <p className="text-[10px] font-bold uppercase text-white/60">Exact & Alt Hits</p>
                  <p className="text-base sm:text-lg font-extrabold text-[#43A842] tabular-nums mt-0.5">
                    {activeSummary.exactHits + activeSummary.backupHits}{' '}
                    <span className="text-xs text-white/70">({activeSummary.hitRatePct}%)</span>
                  </p>
                  <p className="text-[10px] text-white/55 tabular-nums">
                    {activeSummary.exactHits} Exact · {activeSummary.backupHits} Backup
                  </p>
                </div>

                <div className="bg-[#181818] border border-white/10 rounded-xl p-2.5">
                  <p className="text-[10px] font-bold uppercase text-white/60">1X2 Accuracy</p>
                  <p className="text-base sm:text-lg font-extrabold text-[#DDAA18] tabular-nums mt-0.5">
                    {activeSummary.outcomeRatePct}%
                  </p>
                  <p className="text-[10px] text-white/55 tabular-nums">
                    {activeSummary.outcomeHits}/{activeSummary.totalSettled} Winners/Draws
                  </p>
                </div>

                <div className="bg-[#181818] border border-white/10 rounded-xl p-2.5">
                  <p className="text-[10px] font-bold uppercase text-white/60">xG vs Actual</p>
                  <p className="text-base sm:text-lg font-extrabold text-white tabular-nums mt-0.5">
                    {activeSummary.avgExpectedGoals} / {activeSummary.avgActualGoals}
                  </p>
                  <p className="text-[10px] text-white/55 tabular-nums">
                    {activeSummary.closeCalls} 1-Goal Near Misses
                  </p>
                </div>

                <div className="bg-[#181818] border border-white/10 rounded-xl p-2.5">
                  <p className="text-[10px] font-bold uppercase text-white/60">Top FT Scorelines</p>
                  {activeSummary.topScorelines.length > 0 ? (
                    <p className="text-xs sm:text-sm font-extrabold text-white tabular-nums mt-1 leading-snug">
                      {activeSummary.topScorelines
                        .slice(0, 3)
                        .map((s) => `${s.score} (${s.count}x)`)
                        .join(' · ')}
                    </p>
                  ) : (
                    <p className="text-xs text-white/55 mt-1">—</p>
                  )}
                </div>
              </div>

              {tab !== 'results' ? (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setTab('results')}
                    className="min-h-[34px] px-3.5 py-1 rounded-lg bg-[#DDAA18] text-[#080808] font-extrabold text-[11px] uppercase tracking-wide hover:brightness-110 transition cursor-pointer whitespace-nowrap"
                  >
                    Open CS Results
                  </button>
                </div>
              ) : (
                <p className="text-[11px] text-white/65 font-semibold tabular-nums text-right">
                  {activeSummary.totalSettled} Settled Matches
                </p>
              )}
            </CollapsibleSection>

            {tab === 'results' ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                  {(
                    [
                      { id: 'all', label: 'All Results' },
                      { id: 'hits', label: 'Exact & Backup Hits' },
                      { id: 'outcome', label: '1X2 Right' },
                      { id: 'draws', label: 'Draws' },
                      { id: 'high-scoring', label: '3+ Goals' },
                    ] as const
                  ).map((bucket) => (
                    <button
                      key={bucket.id}
                      type="button"
                      onClick={() => setResultBucket(bucket.id)}
                      className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
                        resultBucket === bucket.id
                          ? 'bg-[#DDAA18] text-[#080808]'
                          : 'bg-[#181818] text-white/80 hover:bg-white/10'
                      }`}
                    >
                      {bucket.label}
                    </button>
                  ))}
                </div>

                {(csResults?.trackedResults.length ?? 0) > 0 ? (
                  <button
                    type="button"
                    onClick={() => setTrackedOnly((prev) => !prev)}
                    className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
                      trackedOnly
                        ? 'bg-[#43A842] text-white'
                        : 'bg-[#181818] text-white/75 hover:bg-white/10'
                    }`}
                  >
                    {trackedOnly
                      ? `Tracked Picks (${csResults?.trackedResults.length ?? 0})`
                      : 'All Settled Scores'}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        {loading ? (
          <div className="space-y-3" role="status">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="bg-white rounded-2xl p-4 animate-pulse space-y-3">
                <div className="h-3 w-44 bg-gray-200 rounded" />
                <div className="h-6 w-full bg-gray-200 rounded" />
                <div className="flex justify-between">
                  <div className="h-7 w-28 bg-gray-200 rounded-full" />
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
              onClick={() => loadData()}
              className="min-h-[40px] px-5 py-2 rounded-full bg-[#43A842] text-white font-extrabold text-xs uppercase cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : groupedByDate.length === 0 ? (
          <div className="bg-white rounded-2xl p-6 text-center space-y-2">
            <p className="text-[#111827] font-extrabold text-base">
              {tab === 'results' ? 'No Matching CS Results Found' : 'No Exact Score Matches Available'}
            </p>
            <p className="text-gray-600 text-xs leading-relaxed">
              {tab === 'results'
                ? 'Try clearing your league or outcome filter to view all recent full-time exact scores.'
                : 'Switch tabs or tap refresh to check the latest fixtures.'}
            </p>
          </div>
        ) : (
          groupedByDate.map((group) => (
            <section
              key={group.date}
              className="bg-[#268427] rounded-2xl p-3 sm:p-4 space-y-3 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-white font-extrabold text-base sm:text-lg tracking-wide tabular-nums">
                  {group.date}
                </span>
                <span className="bg-[#FFA81D] text-white font-extrabold text-xs sm:text-sm px-4 py-1.5 rounded-full shadow-xs tabular-nums">
                  Total: {group.totalOdds}
                </span>
              </div>

              <div className="space-y-3">
                {group.tips.map((item) => {
                  const isEnded = item.status.state === 'post';
                  const isLive = item.status.state === 'in';
                  const insight = item.prediction?.csInsight;
                  const isWon = isEnded && item.prediction?.outcome === 'won';
                  const isAltHit = isEnded && insight?.verdict === 'alt_hit';
                  const isOutcomeRight = isEnded && insight?.verdict === 'outcome_hit';
                  const isNearMiss = isEnded && insight?.verdict === 'goal_close';
                  const isLost = isEnded && item.prediction?.outcome === 'lost';
                  const isTrackedOfficial = trackedIdSet.has(`${item.leagueCode}-${item.id}`);

                  const confidencePct =
                    typeof item.prediction?.confidence === 'number'
                      ? item.prediction.confidence
                      : 44;
                  const slipKey = `fixed-cs-vip-${item.leagueCode}-${item.id}`;
                  const inSlip = hasSelection(slipKey);
                  const predictedScore = extractPredictedScore(item.prediction?.tip);
                  const altScores = item.prediction?.altScores ?? [];

                  return (
                    <article
                      key={`${item.leagueCode}-${item.id}`}
                      onClick={() => {
                        if (!item.isCustom) onInspectMatch(item);
                      }}
                      className={`bg-white rounded-2xl px-3.5 py-3.5 sm:px-4 sm:py-4 shadow-sm space-y-3 ${
                        !item.isCustom
                          ? 'cursor-pointer hover:bg-gray-50 transition-colors'
                          : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-[#6B7280] font-medium">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="uppercase font-semibold tracking-tight text-[#4B5563] truncate">
                            {item.country}
                          </span>
                          <CountryFlag code={item.countryCode} />
                          <span className="tabular-nums text-[#6B7280] shrink-0">
                            {formatTime(item.date)}
                          </span>
                          <span className="text-[#9CA3AF]" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-[#4B5563] truncate">
                            {item.isCustom
                              ? 'Admin Pick'
                              : isEnded
                                ? isTrackedOfficial
                                  ? 'Tracked CS'
                                  : 'Recent FT'
                                : 'Exact Score'}
                          </span>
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
                            <span>VIP TIPS</span>
                          </span>
                          {isWon || isAltHit ? (
                            <span
                              aria-label={isWon ? 'Exact score won' : 'Backup score hit'}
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

                      <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2">
                        <div className="flex items-center gap-2 min-w-0 pt-0.5">
                          <TeamLogo
                            src={item.home.team.logo}
                            alt={item.home.team.name}
                            sizeClass="w-7 h-7 sm:w-8 sm:h-8"
                          />
                          <p className="text-[#111827] font-extrabold text-[13px] sm:text-[15px] leading-tight truncate">
                            {item.home.team.shortName}
                          </p>
                        </div>

                        <div className="flex flex-col items-center gap-1">
                          {isEnded || isLive ? (
                            <>
                              <span className="font-mono font-extrabold text-xs sm:text-sm text-[#111827] bg-gray-100 px-2.5 py-0.5 rounded-md tabular-nums">
                                {item.home.score} - {item.away.score}{' '}
                                {isLive ? `(${item.status.shortDetail})` : 'FT'}
                              </span>
                              <span className="text-[10px] font-bold text-[#6B7280] tabular-nums">
                                Pred {predictedScore}
                                {typeof insight?.goalDelta === 'number' && insight.goalDelta > 0
                                  ? ` · Δ${insight.goalDelta}g`
                                  : ''}
                              </span>
                            </>
                          ) : null}

                          {isWon ? (
                            <span className="inline-flex items-center gap-1 bg-[#F1F3F5] text-[#111827] font-extrabold text-[11px] px-2.5 py-1 rounded-lg whitespace-nowrap">
                              <CheckSquare className="w-3.5 h-3.5 text-[#43A842] shrink-0" />
                              <span>WOON</span>
                              <Flame className="w-3.5 h-3.5 text-[#F97316] fill-[#F97316] shrink-0" />
                              <CheckSquare className="w-3.5 h-3.5 text-[#43A842] shrink-0" />
                            </span>
                          ) : isAltHit ? (
                            <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 border border-emerald-200 font-extrabold text-[10px] px-2.5 py-1 rounded-lg whitespace-nowrap">
                              <Check className="w-3 h-3 stroke-[3]" />
                              <span>BACKUP {insight?.backupMatched} HIT</span>
                            </span>
                          ) : isOutcomeRight ? (
                            <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-700 border border-amber-200 font-extrabold text-[10px] px-2.5 py-1 rounded-lg whitespace-nowrap">
                              <TrendingUp className="w-3 h-3" />
                              <span>1X2 RIGHT</span>
                            </span>
                          ) : isNearMiss ? (
                            <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-700 border border-slate-200 font-extrabold text-[10px] px-2.5 py-1 rounded-lg whitespace-nowrap">
                              <span>1-GOAL CLOSE</span>
                            </span>
                          ) : isLost ? (
                            <span className="inline-flex items-center gap-1 bg-[#FEE2E2] text-[#DC2626] font-extrabold text-xs px-3 py-1 rounded-lg whitespace-nowrap">
                              <X className="w-3.5 h-3.5 stroke-[3]" />
                              <span>X</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center justify-center bg-[#F1F3F5] text-[#6B7280] font-bold text-xs px-3 py-1 rounded-lg whitespace-nowrap">
                              {isLive ? 'LIVE' : 'Pending'}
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
                          <span
                            className={`inline-flex items-center gap-1 font-extrabold text-[10px] sm:text-[11px] px-2 py-0.5 rounded-full tabular-nums ${
                              confidencePct >= 70
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : confidencePct >= 50
                                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                  : 'bg-slate-100 text-slate-700 border border-slate-200'
                            }`}
                          >
                            <ShieldCheck className="w-3 h-3 shrink-0" />
                            <span>{confidencePct}% Conf</span>
                          </span>
                        </div>
                      </div>

                      {(typeof item.prediction?.expectedGoals === 'number' || altScores.length > 0) ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#4B5563] border-t border-gray-100 pt-2">
                          <div className="flex items-center gap-2 flex-wrap tabular-nums">
                            {typeof item.prediction?.expectedGoals === 'number' ? (
                              <span className="font-bold text-[#111827]">
                                xG {item.prediction.expectedGoals.toFixed(2)}
                              </span>
                            ) : null}
                            {altScores.length > 0 ? (
                              <span>
                                Backup:{' '}
                                {altScores.map((alt, i) => {
                                  const matched =
                                    isEnded &&
                                    `${item.home.score}-${item.away.score}` === alt.score;
                                  return (
                                    <span key={alt.score}>
                                      {i > 0 ? ' · ' : ''}
                                      <span
                                        className={
                                          matched
                                            ? 'font-extrabold text-[#43A842]'
                                            : 'font-semibold text-[#111827]'
                                        }
                                      >
                                        {alt.score} ({alt.odd})
                                      </span>
                                    </span>
                                  );
                                })}
                              </span>
                            ) : null}
                          </div>

                          {!item.isCustom ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#268427]">
                              <BarChart3 className="w-3.5 h-3.5" />
                              <span>{isEnded || isLive ? 'Stats & Report' : 'Full Analysis'}</span>
                            </span>
                          ) : null}
                        </div>
                      ) : null}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <span className="inline-flex items-center justify-center text-center leading-tight bg-[#43A842] text-white font-bold text-xs sm:text-sm px-3.5 py-1.5 rounded-full min-w-[96px] max-w-full">
                          {item.prediction?.tip || 'TIP: Score 2-1'}
                        </span>

                        <div className="flex flex-wrap items-center gap-1.5 ml-auto">
                          {siteContent.betSlipEnabled && !isEnded ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleSelection({
                                  key: slipKey,
                                  matchId: item.id,
                                  leagueCode: item.leagueCode,
                                  leagueName: item.leagueName,
                                  category: 'fixed-cs-vip',
                                  categoryLabel: 'Exact Score',
                                  homeName: item.home.team.shortName,
                                  awayName: item.away.team.shortName,
                                  date: item.date,
                                  tip: item.prediction?.tip || 'TIP: Score 2-1',
                                  odd: item.prediction?.odd || '6.50',
                                  confidence: confidencePct,
                                });
                              }}
                              aria-label={inSlip ? 'Remove from custom slip' : 'Add to custom slip'}
                              className={`inline-flex items-center gap-1 font-extrabold text-[11px] px-2.5 py-1.5 rounded-full border transition cursor-pointer ${
                                inSlip
                                  ? 'bg-[#080808] text-[#DDAA18] border-[#080808]'
                                  : 'bg-gray-100 text-[#111827] border-gray-300 hover:bg-gray-200'
                              }`}
                            >
                              {inSlip ? (
                                <Check className="w-3 h-3 stroke-[3]" />
                              ) : (
                                <Plus className="w-3 h-3 stroke-[2.8]" />
                              )}
                              <span>{inSlip ? 'In Slip' : 'Slip'}</span>
                            </button>
                          ) : null}

                          <span className="inline-flex items-center justify-center bg-[#FFA81D] text-white font-extrabold text-sm px-4 py-1.5 rounded-full min-w-[66px] tabular-nums shrink-0">
                            {item.prediction?.odd || '6.50'}
                          </span>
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
    </div>
  );
}
