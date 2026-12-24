import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, Calculator, Calendar, Check, Copy, Download, Flame, Share2, TrendingUp, Trophy, X } from 'lucide-react';
import { CollapsibleSection } from '../components/CollapsibleSection';
import { LeagueSelector } from '../components/LeagueSelector';
import { SectionHeading } from '../components/SectionHeading';
import { EmptyState, ErrorState, LoadingState } from '../components/StateFeedback';
import { StatusShareCardModal } from '../components/StatusShareCardModal';
import { TeamLogo } from '../components/TeamLogo';
import { fetchFixtures } from '../services/footballApi';
import {
  downloadTierWinningPosterPng,
  downloadWinningPickCardPng,
  formatTierWinningSummaryText,
  formatWinningPickWhatsAppText,
} from '../utils/slipCardExport';
import {
  generateRecapWinStatusCard,
  generateSingleWinStatusCard,
  type StatusCardBundle,
} from '../utils/statusShareCards';
import type { FootballMatch } from '../types/football';

interface WinningHistoryPageProps {
  refreshToken: number;
  onOpenStats: (match: FootballMatch) => void;
}

const HISTORY_TIERS: Array<{ id: string; shortLabel: string; label: string }> = [
  { id: 'daily-free-tips', shortLabel: 'Daily Free', label: 'Daily Free Tips' },
  { id: 'sure-odds-vip', shortLabel: '10+ Sure Odds', label: '10+ Sure Odds VIP' },
  { id: 'highstakers-vip', shortLabel: 'Highstakers', label: 'Highstakers VIP' },
  { id: 'fixed-draws-vip', shortLabel: 'Fixed Draws', label: 'Fixed Draws VIP' },
  { id: 'fixed-cs-vip', shortLabel: 'Fixed CS', label: 'Fixed CS VIP' },
  { id: 'fixed-ht-ft-vip', shortLabel: 'Fixed Ht/Ft', label: 'Fixed Ht/Ft VIP' },
  { id: 'tycoons-vip', shortLabel: "Tycoon's VIP", label: "Tycoon's VIP" },
];

const CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  HISTORY_TIERS.map((tier) => [tier.id, tier.label]),
);

function normalizeHistoryCategory(category: string | undefined): string {
  if (category && CATEGORY_LABELS[category]) return category;
  return 'daily-free-tips';
}

function formatCompletedDate(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function WinningHistoryPage({
  refreshToken,
  onOpenStats,
}: WinningHistoryPageProps) {
  const [league, setLeague] = useState('all');
  const [activeCategory, setActiveCategory] = useState<string>('daily-free-tips');
  const [outcomeFilter, setOutcomeFilter] = useState<'all' | 'won' | 'lost'>('all');
  const [simStakeUgx, setSimStakeUgx] = useState<number>(10000);
  const [matches, setMatches] = useState<FootballMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedMatchId, setCopiedMatchId] = useState<string | null>(null);
  const [posterCopied, setPosterCopied] = useState(false);
  const [shareCardBundle, setShareCardBundle] = useState<StatusCardBundle | null>(null);

  const loadResults = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      fetchFixtures(league, 'results', signal, 'all')
        .then((res) => setMatches(Array.isArray(res?.matches) ? res.matches : []))
        .catch((err: any) => {
          if (err?.name === 'AbortError') return;
          setMatches([]);
          setError(err?.message || 'Unable to load historical match results.');
        })
        .finally(() => {
          if (!signal?.aborted) setLoading(false);
        });
    },
    [league],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadResults(controller.signal);
    return () => controller.abort();
  }, [loadResults, refreshToken]);

  const countsByCategory = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const tier of HISTORY_TIERS) {
      counts[tier.id] = 0;
    }
    for (const m of matches) {
      const cat = normalizeHistoryCategory(m.category);
      counts[cat] = (counts[cat] ?? 0) + 1;
    }
    return counts;
  }, [matches]);

  const activeTierMeta = useMemo(
    () =>
      HISTORY_TIERS.find((tier) => tier.id === activeCategory) ?? HISTORY_TIERS[0],
    [activeCategory],
  );

  const tierMatches = useMemo(
    () =>
      matches.filter((m) => normalizeHistoryCategory(m.category) === activeCategory),
    [matches, activeCategory],
  );

  const filteredMatches = useMemo(() => {
    return tierMatches.filter((m) => {
      if (outcomeFilter !== 'all' && m.prediction?.outcome !== outcomeFilter) return false;
      return true;
    });
  }, [tierMatches, outcomeFilter]);

  const historySummary = useMemo(() => {
    const total = tierMatches.length;
    const wins = tierMatches.filter((m) => m.prediction?.outcome === 'won');
    const winRate = total > 0 ? Math.round((wins.length / total) * 100) : 0;
    const avgWinOdd =
      wins.length > 0
        ? (
            wins.reduce((acc, m) => acc + (parseFloat(m.prediction?.odd || '1.50') || 1.5), 0) /
            wins.length
          ).toFixed(2)
        : '—';
    return {
      total,
      wonCount: wins.length,
      lostCount: total - wins.length,
      winRate,
      avgWinOdd,
    };
  }, [tierMatches]);

  const weeklyStreaks = useMemo(() => {
    const scope = tierMatches.filter(
      (m) => m.prediction?.outcome === 'won' || m.prediction?.outcome === 'lost',
    );

    // Chronological longest consecutive WON streak across settled picks
    const chronological = [...scope].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
    let longestStreak = 0;
    let running = 0;
    for (const m of chronological) {
      if (m.prediction?.outcome === 'won') {
        running += 1;
        if (running > longestStreak) longestStreak = running;
      } else {
        running = 0;
      }
    }

    // Current active streak (walking backwards from newest settled match)
    let currentStreak = 0;
    for (let i = chronological.length - 1; i >= 0; i -= 1) {
      if (chronological[i].prediction?.outcome === 'won') currentStreak += 1;
      else break;
    }

    // Build exact last 7 calendar days buckets (local date keys)
    const toLocalKey = (dt: Date) => {
      const y = dt.getFullYear();
      const mo = String(dt.getMonth() + 1).padStart(2, '0');
      const d = String(dt.getDate()).padStart(2, '0');
      return `${y}-${mo}-${d}`;
    };

    const now = new Date();
    const days: Array<{
      key: string;
      shortLabel: string;
      dayNum: string;
      won: number;
      lost: number;
      total: number;
      winRate: number;
    }> = [];
    const dayMap = new Map<string, (typeof days)[number]>();

    for (let offset = 6; offset >= 0; offset -= 1) {
      const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
      const key = toLocalKey(dt);
      const bucket = {
        key,
        shortLabel: dt.toLocaleDateString(undefined, { weekday: 'short' }),
        dayNum: dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        won: 0,
        lost: 0,
        total: 0,
        winRate: 0,
      };
      days.push(bucket);
      dayMap.set(key, bucket);
    }

    const leagueStats = new Map<string, { name: string; won: number; total: number }>();
    for (const m of scope) {
      const dt = new Date(m.date);
      if (Number.isNaN(dt.getTime())) continue;
      const bucket = dayMap.get(toLocalKey(dt));
      if (!bucket) continue;
      const isWon = m.prediction?.outcome === 'won';
      if (isWon) bucket.won += 1;
      else bucket.lost += 1;
      bucket.total += 1;

      const curL = leagueStats.get(m.leagueCode) || {
        name: m.leagueName,
        won: 0,
        total: 0,
      };
      curL.total += 1;
      if (isWon) curL.won += 1;
      leagueStats.set(m.leagueCode, curL);
    }

    let bestDay: (typeof days)[number] | null = null;
    let total7d = 0;
    let won7d = 0;
    for (const b of days) {
      b.winRate = b.total > 0 ? Math.round((b.won / b.total) * 100) : 0;
      total7d += b.total;
      won7d += b.won;
      if (
        b.won > 0 &&
        (!bestDay ||
          b.won > bestDay.won ||
          (b.won === bestDay.won && b.winRate > bestDay.winRate))
      ) {
        bestDay = b;
      }
    }

    let hottestLeague: { name: string; won: number; total: number; winRate: number } | null =
      null;
    for (const entry of leagueStats.values()) {
      if (entry.total < 2) continue;
      const winRate = Math.round((entry.won / entry.total) * 100);
      if (
        !hottestLeague ||
        winRate > hottestLeague.winRate ||
        (winRate === hottestLeague.winRate && entry.won > hottestLeague.won)
      ) {
        hottestLeague = { ...entry, winRate };
      }
    }

    return {
      days,
      total7d,
      won7d,
      lost7d: total7d - won7d,
      winRate7d: total7d > 0 ? Math.round((won7d / total7d) * 100) : 0,
      longestStreak,
      currentStreak,
      bestDay,
      hottestLeague,
    };
  }, [tierMatches]);

  const profitCalc7d = useMemo(() => {
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const recentSettled = tierMatches.filter((m) => {
      const outcome = m.prediction?.outcome;
      if (outcome !== 'won' && outcome !== 'lost') return false;
      const ts = Date.parse(m.date);
      return Number.isFinite(ts) && ts >= cutoff;
    });
    const cleanStake = Math.max(500, simStakeUgx || 10000);
    const totalStaked = recentSettled.length * cleanStake;
    const totalReturned = recentSettled.reduce((sum, m) => {
      if (m.prediction?.outcome !== 'won') return sum;
      const odd = parseFloat(m.prediction?.odd || '1.50') || 1.5;
      return sum + cleanStake * odd;
    }, 0);
    const netProfit = Math.round(totalReturned - totalStaked);
    const roiPct =
      totalStaked > 0 ? Math.round((netProfit / totalStaked) * 100) : 0;
    return {
      count: recentSettled.length,
      totalStaked: Math.round(totalStaked),
      totalReturned: Math.round(totalReturned),
      netProfit,
      roiPct,
    };
  }, [tierMatches, simStakeUgx]);

  return (
    <div className="space-y-4">
      <SectionHeading title="MATCH HISTORY" />

      <nav
        aria-label="History sections"
        className="bg-[#141414] border-[1.5px] border-[#DDAA18]/65 rounded-2xl p-2"
      >
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap">
          {HISTORY_TIERS.map((tier) => {
            const isActive = activeCategory === tier.id;
            const count = countsByCategory[tier.id] ?? 0;
            return (
              <button
                key={tier.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => {
                  setActiveCategory(tier.id);
                  setOutcomeFilter('all');
                }}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-[11px] font-extrabold uppercase tracking-wide whitespace-nowrap inline-flex items-center gap-2 transition cursor-pointer shrink-0 border ${
                  isActive
                    ? 'bg-[#DDAA18] text-[#080808] border-[#DDAA18]'
                    : 'bg-[#292929] text-white/85 border-white/10 hover:border-[#DDAA18]/60 hover:text-[#DDAA18]'
                }`}
              >
                <span>{tier.shortLabel}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold tabular-nums ${
                    isActive
                      ? 'bg-[#080808]/20 text-[#080808]'
                      : 'bg-[#080808] text-[#DDAA18]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#1a1a1a] border border-white/10 rounded-xl px-3.5 py-2.5">
        <div className="min-w-0">
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#DDAA18]">
            Viewing Separate History
          </p>
          <p className="text-sm font-extrabold text-white truncate">
            {activeTierMeta.label}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
          {tierMatches.length > 0 ? (
            <>
              <button
                type="button"
                onClick={() => {
                  const text = formatTierWinningSummaryText({
                    tierLabel: activeTierMeta.label,
                    matches: tierMatches,
                    wonCount: historySummary.wonCount,
                    lostCount: historySummary.lostCount,
                    winRate: historySummary.winRate,
                    avgWinOdd: historySummary.avgWinOdd,
                  });
                  void navigator.clipboard.writeText(text).catch(() => {});
                  setPosterCopied(true);
                  window.setTimeout(() => setPosterCopied(false), 1800);
                }}
                className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#080808] border border-[#42B874]/70 text-[#42B874] font-extrabold text-[10px] uppercase inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                {posterCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Copy Recap</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() =>
                  setShareCardBundle(
                    generateRecapWinStatusCard({
                      tierLabel: activeTierMeta.label,
                      matches: tierMatches,
                      wonCount: historySummary.wonCount,
                      lostCount: historySummary.lostCount,
                      winRate: historySummary.winRate,
                      avgWinOdd: historySummary.avgWinOdd,
                    }),
                  )
                }
                className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#25D366] text-[#080808] font-extrabold text-[10px] uppercase inline-flex items-center gap-1 cursor-pointer whitespace-nowrap hover:brightness-110"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Status Card</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadTierWinningPosterPng({
                    tierLabel: activeTierMeta.label,
                    matches: tierMatches,
                    wonCount: historySummary.wonCount,
                    lostCount: historySummary.lostCount,
                    winRate: historySummary.winRate,
                    avgWinOdd: historySummary.avgWinOdd,
                  })
                }
                className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#DDAA18] text-[#080808] font-extrabold text-[10px] uppercase inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Poster PNG</span>
              </button>
            </>
          ) : null}

          <div className="flex flex-wrap items-center gap-1 bg-[#292929] p-1 rounded-xl">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'won', label: 'WOON' },
              { id: 'lost', label: 'Missed' },
            ] as const
          ).map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => setOutcomeFilter(o.id)}
              className={`min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                outcomeFilter === o.id
                  ? 'bg-[#DDAA18] text-[#080808]'
                  : 'text-white/75 hover:text-white'
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
        </div>
      </div>

      <LeagueSelector value={league} onChange={setLeague} includeAll />

      {!loading && !error && tierMatches.length > 0 ? (
        <div className="space-y-2.5">
          <CollapsibleSection
            title="Summary"
            icon={<BarChart3 className="w-4 h-4 text-[#DDAA18]" />}
            badge={`${historySummary.winRate}% Win`}
            tone="charcoal"
          >
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="bg-[#141414] border border-white/10 rounded-xl p-3">
                <p className="text-[10px] font-bold uppercase text-white/60">Settled Picks</p>
                <p className="text-lg font-extrabold text-white tabular-nums">
                  {historySummary.total}
                </p>
              </div>
              <div className="bg-[#141414] border border-white/10 rounded-xl p-3">
                <p className="text-[10px] font-bold uppercase text-white/60">WOON / Missed</p>
                <p className="text-lg font-extrabold text-[#43A842] tabular-nums">
                  {historySummary.wonCount}{' '}
                  <span className="text-white/50 text-sm">/ {historySummary.lostCount}</span>
                </p>
              </div>
              <div className="bg-[#141414] border border-white/10 rounded-xl p-3">
                <p className="text-[10px] font-bold uppercase text-white/60">Win Rate</p>
                <p className="text-lg font-extrabold text-[#DDAA18] tabular-nums">
                  {historySummary.winRate}%
                </p>
              </div>
              <div className="bg-[#141414] border border-white/10 rounded-xl p-3">
                <p className="text-[10px] font-bold uppercase text-white/60">Avg Winning Odd</p>
                <p className="text-lg font-extrabold text-white tabular-nums">
                  {historySummary.avgWinOdd}
                </p>
              </div>
            </div>
          </CollapsibleSection>

          <CollapsibleSection
            title="7-Day Streaks"
            icon={<Flame className="w-4 h-4 text-[#DDAA18]" />}
            badge={
              weeklyStreaks.total7d > 0
                ? `${weeklyStreaks.won7d}W-${weeklyStreaks.lost7d}L`
                : undefined
            }
            tone="charcoal"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="bg-[#141414] border border-white/10 rounded-xl p-3">
                <p className="text-[10px] font-bold uppercase text-white/55 flex items-center gap-1">
                  <Trophy className="w-3 h-3 text-[#DDAA18]" />
                  Best Winning Day (7d)
                </p>
                <p className="text-sm font-extrabold text-white mt-1">
                  {weeklyStreaks.bestDay
                    ? `${weeklyStreaks.bestDay.dayNum} · ${weeklyStreaks.bestDay.won} Won`
                    : '—'}
                </p>
                {weeklyStreaks.bestDay ? (
                  <p className="text-[10px] font-bold text-[#43A842] mt-0.5 tabular-nums">
                    {weeklyStreaks.bestDay.winRate}% win rate
                  </p>
                ) : null}
              </div>

              <div className="bg-[#141414] border border-white/10 rounded-xl p-3">
                <p className="text-[10px] font-bold uppercase text-white/55 flex items-center gap-1">
                  <Flame className="w-3 h-3 text-[#43A842]" />
                  Top Win Streak
                </p>
                <p className="text-sm font-extrabold text-[#43A842] mt-1 tabular-nums">
                  {weeklyStreaks.longestStreak > 0
                    ? `${weeklyStreaks.longestStreak} in a row`
                    : '—'}
                </p>
                <p className="text-[10px] font-bold text-white/55 mt-0.5 tabular-nums">
                  Current streak: {weeklyStreaks.currentStreak}W
                </p>
              </div>

              <div className="bg-[#141414] border border-white/10 rounded-xl p-3">
                <p className="text-[10px] font-bold uppercase text-white/55">
                  Hottest League (7d)
                </p>
                <p className="text-sm font-extrabold text-[#DDAA18] mt-1 truncate">
                  {weeklyStreaks.hottestLeague ? weeklyStreaks.hottestLeague.name : '—'}
                </p>
                {weeklyStreaks.hottestLeague ? (
                  <p className="text-[10px] font-bold text-white/65 mt-0.5 tabular-nums">
                    {weeklyStreaks.hottestLeague.won}/{weeklyStreaks.hottestLeague.total} won (
                    {weeklyStreaks.hottestLeague.winRate}%)
                  </p>
                ) : (
                  <p className="text-[10px] text-white/45 mt-0.5">Min. 2 settled picks</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5 pt-1">
              {weeklyStreaks.days.map((d) => {
                const isBest = weeklyStreaks.bestDay?.key === d.key;
                const barHeight = d.total > 0 ? Math.max(14, d.winRate) : 8;
                return (
                  <div
                    key={d.key}
                    className={`rounded-xl px-1 py-2 text-center border flex flex-col items-center justify-end gap-1 ${
                      isBest
                        ? 'bg-[#DDAA18]/15 border-[#DDAA18]'
                        : 'bg-[#141414] border-white/10'
                    }`}
                  >
                    <span className="text-[9px] font-extrabold text-white/80 tabular-nums">
                      {d.total > 0 ? `${d.winRate}%` : '—'}
                    </span>
                    <div className="w-full max-w-[20px] h-10 bg-white/10 rounded-md flex items-end overflow-hidden">
                      <div
                        className={`w-full rounded-md transition-all ${
                          d.total === 0
                            ? 'bg-white/15'
                            : d.winRate >= 60
                              ? 'bg-[#43A842]'
                              : d.winRate >= 40
                                ? 'bg-[#DDAA18]'
                                : 'bg-red-500/80'
                        }`}
                        style={{ height: `${barHeight}%` }}
                      />
                    </div>
                    <span className="text-[9px] font-bold text-white/60 uppercase">
                      {d.shortLabel}
                    </span>
                    <span className="text-[9px] text-white/45 tabular-nums">
                      {d.total > 0 ? `${d.won}-${d.lost}` : '0'}
                    </span>
                  </div>
                );
              })}
            </div>
          </CollapsibleSection>

          <CollapsibleSection
            title="Profit Calc"
            icon={<Calculator className="w-4 h-4 text-[#DDAA18]" />}
            badge={
              profitCalc7d.count > 0
                ? `${profitCalc7d.roiPct >= 0 ? '+' : ''}${profitCalc7d.roiPct}% ROI`
                : activeTierMeta.shortLabel
            }
            tone="surface"
          >
            <div className="flex items-center gap-1 flex-wrap">
              {[2000, 5000, 10000, 25000, 50000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setSimStakeUgx(preset)}
                  className={`min-h-[28px] px-2 rounded-lg text-[10px] font-extrabold tabular-nums cursor-pointer transition ${
                    simStakeUgx === preset
                      ? 'bg-[#DDAA18] text-[#080808]'
                      : 'bg-[#292929] text-white/75 hover:text-white'
                  }`}
                >
                  {preset / 1000}K
                </button>
              ))}
              <input
                type="number"
                min={500}
                step={1000}
                value={simStakeUgx || ''}
                onChange={(e) => setSimStakeUgx(parseFloat(e.target.value) || 0)}
                aria-label="Simulated stake per pick in UGX"
                className="w-20 min-h-[28px] px-2 rounded-lg bg-[#080808] border border-[#DDAA18]/45 text-white text-[11px] font-extrabold text-right tabular-nums"
              />
            </div>

            {profitCalc7d.count === 0 ? (
              <p className="text-xs text-white/60">
                Once {activeTierMeta.label} matches settle in the last 7 days, this calculator shows your exact profit/loss at {Math.round(simStakeUgx || 10000).toLocaleString()} UGX per pick.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
                <div className="bg-[#111111] border border-white/10 rounded-xl p-2.5">
                  <p className="text-[10px] font-bold uppercase text-white/55">
                    Staked ({profitCalc7d.count} picks)
                  </p>
                  <p className="text-sm font-extrabold text-white mt-0.5">
                    {profitCalc7d.totalStaked.toLocaleString()} UGX
                  </p>
                </div>
                <div className="bg-[#111111] border border-white/10 rounded-xl p-2.5">
                  <p className="text-[10px] font-bold uppercase text-white/55">Total Return</p>
                  <p className="text-sm font-extrabold text-[#DDAA18] mt-0.5">
                    {profitCalc7d.totalReturned.toLocaleString()} UGX
                  </p>
                </div>
                <div className="bg-[#111111] border border-white/10 rounded-xl p-2.5">
                  <p className="text-[10px] font-bold uppercase text-white/55">Net Profit / Loss</p>
                  <p
                    className={`text-sm font-extrabold mt-0.5 ${
                      profitCalc7d.netProfit >= 0 ? 'text-[#43A842]' : 'text-red-400'
                    }`}
                  >
                    {profitCalc7d.netProfit >= 0 ? '+' : ''}
                    {profitCalc7d.netProfit.toLocaleString()} UGX
                  </p>
                </div>
                <div className="bg-[#111111] border border-white/10 rounded-xl p-2.5">
                  <p className="text-[10px] font-bold uppercase text-white/55">7-Day ROI</p>
                  <p
                    className={`text-sm font-extrabold mt-0.5 ${
                      profitCalc7d.roiPct >= 0 ? 'text-[#43A842]' : 'text-red-400'
                    }`}
                  >
                    {profitCalc7d.roiPct >= 0 ? '+' : ''}
                    {profitCalc7d.roiPct}%
                  </p>
                </div>
              </div>
            )}
          </CollapsibleSection>
        </div>
      ) : null}

      {loading ? (
        <LoadingState label={`Loading ${activeTierMeta.label} history...`} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadResults()} />
      ) : filteredMatches.length === 0 ? (
        <EmptyState
          title={
            tierMatches.length === 0
              ? `No ${activeTierMeta.label} History Yet`
              : `No Matching ${activeTierMeta.label} Results`
          }
          message={
            tierMatches.length === 0
              ? league === 'all'
                ? `Only settled predictions specifically from ${activeTierMeta.label} appear in this tab. Nothing is mixed with other tiers or simulated.`
                : `No settled ${activeTierMeta.label} matches have finished yet for this competition.`
              : `Switch the outcome filter above back to All to see every settled pick in ${activeTierMeta.label}.`
          }
          actionLabel={
            tierMatches.length > 0 && outcomeFilter !== 'all'
              ? 'Show All Outcomes'
              : league !== 'all'
                ? 'Show All Leagues'
                : 'Refresh'
          }
          onAction={() => {
            if (tierMatches.length > 0 && outcomeFilter !== 'all') {
              setOutcomeFilter('all');
            } else if (league !== 'all') {
              setLeague('all');
            } else {
              loadResults();
            }
          }}
        />
      ) : (
        <div className="space-y-3">
          {filteredMatches.map((match) => {
            const hScore = Number(match.home.score);
            const aScore = Number(match.away.score);
            const resultLabel =
              hScore > aScore
                ? `${match.home.team.shortName} Win`
                : aScore > hScore
                  ? `${match.away.team.shortName} Win`
                  : 'Draw';
            const isWon = match.prediction?.outcome === 'won';
            const probs = match.prediction?.probabilities;
            const projectedScore = match.prediction?.projectedScore;
            const expectedGoals = match.prediction?.expectedGoals;

            return (
              <div
                key={`${match.leagueCode}-${match.category ?? 'tip'}-${match.id}`}
                className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[#DDAA18] uppercase tracking-wider truncate">
                      {match.leagueName}
                    </span>
                    {match.category && CATEGORY_LABELS[match.category] ? (
                      <span className="px-2 py-0.5 rounded-full bg-[#080808] text-[#DDAA18] border border-[#DDAA18]/40 text-[10px] shrink-0">
                        {CATEGORY_LABELS[match.category]}
                      </span>
                    ) : null}
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-white/70 shrink-0">
                    <Calendar className="w-3.5 h-3.5 text-[#DDAA18]" />
                    {formatCompletedDate(match.date)}
                  </span>
                </div>

                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <TeamLogo src={match.home.team.logo} alt={match.home.team.name} />
                    <span
                      className={`text-sm font-bold truncate ${
                        hScore > aScore ? 'text-[#DDAA18]' : 'text-white'
                      }`}
                    >
                      {match.home.team.shortName}
                    </span>
                  </div>

                  <div className="px-3.5 py-1.5 rounded-xl bg-[#080808] border border-[#DDAA18] text-center min-w-[68px]">
                    <span className="font-mono font-bold text-base text-[#DDAA18] tabular-nums">
                      {match.home.score} - {match.away.score}
                    </span>
                  </div>

                  <div className="flex items-center justify-end gap-2.5 min-w-0 text-right">
                    <span
                      className={`text-sm font-bold truncate ${
                        aScore > hScore ? 'text-[#DDAA18]' : 'text-white'
                      }`}
                    >
                      {match.away.team.shortName}
                    </span>
                    <TeamLogo src={match.away.team.logo} alt={match.away.team.name} />
                  </div>
                </div>

                {probs || projectedScore || typeof expectedGoals === 'number' ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/70 tabular-nums pt-1 border-t border-white/10">
                    {probs ? (
                      <span>
                        Model 1X2: H {probs.home}% · D {probs.draw}% · A {probs.away}%
                      </span>
                    ) : (
                      <span />
                    )}
                    <span className="inline-flex items-center gap-1.5 text-white/80 font-semibold">
                      {projectedScore ? (
                        <span className="inline-flex items-center gap-1">
                          <TrendingUp className="w-3 h-3 text-[#DDAA18]" />
                          Proj {projectedScore}
                        </span>
                      ) : null}
                      {typeof expectedGoals === 'number' ? (
                        <span>· xG {expectedGoals.toFixed(2)}</span>
                      ) : null}
                    </span>
                  </div>
                ) : null}

                <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-extrabold text-[#DDAA18]">
                      FT · {resultLabel}
                    </span>
                    {match.prediction ? (
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#080808] text-white border border-[#DDAA18]/50">
                        {match.prediction.tip} ({match.prediction.odd})
                      </span>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-2">
                    {isWon ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#43A842] text-white font-extrabold text-[11px] uppercase">
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                        <span>WOON</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#DC2626] text-white font-extrabold text-[11px] uppercase">
                        <X className="w-3.5 h-3.5 stroke-[3]" />
                        <span>X</span>
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        const catLabel =
                          (match.category && CATEGORY_LABELS[match.category]) || 'Match Pick';
                        void navigator.clipboard
                          .writeText(formatWinningPickWhatsAppText(match, catLabel))
                          .catch(() => {});
                        setCopiedMatchId(match.id);
                        window.setTimeout(() => setCopiedMatchId(null), 1800);
                      }}
                      title="Copy WhatsApp result text"
                      className="min-h-[34px] px-2.5 py-1 rounded-xl bg-[#080808] border border-[#42B874]/60 text-[#42B874] font-extrabold text-[11px] uppercase inline-flex items-center gap-1 hover:brightness-110 transition cursor-pointer"
                    >
                      {copiedMatchId === match.id ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Text</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const catLabel =
                          (match.category && CATEGORY_LABELS[match.category]) || 'Match Pick';
                        setShareCardBundle(generateSingleWinStatusCard(match, catLabel));
                      }}
                      title="Share branded WhatsApp Status / Telegram card"
                      className="min-h-[34px] px-2.5 py-1 rounded-xl bg-[#25D366]/15 border border-[#25D366]/65 text-[#25D366] font-extrabold text-[11px] uppercase inline-flex items-center gap-1 hover:bg-[#25D366]/25 transition cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Status</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const catLabel =
                          (match.category && CATEGORY_LABELS[match.category]) || 'Match Pick';
                        downloadWinningPickCardPng(match, catLabel);
                      }}
                      title="Download branded PNG result card"
                      className="min-h-[34px] px-2.5 py-1 rounded-xl bg-[#080808] border border-[#DDAA18]/60 text-[#DDAA18] font-extrabold text-[11px] uppercase inline-flex items-center gap-1 hover:brightness-110 transition cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>PNG</span>
                    </button>

                    {!match.isCustom ? (
                      <button
                        type="button"
                        onClick={() => onOpenStats(match)}
                        className="min-h-[34px] px-3 py-1 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-[11px] uppercase tracking-wider inline-flex items-center gap-1.5 hover:brightness-110 transition cursor-pointer"
                      >
                        <BarChart3 className="w-3.5 h-3.5" />
                        <span>Stats</span>
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <StatusShareCardModal
        bundle={shareCardBundle}
        onClose={() => setShareCardBundle(null)}
      />
    </div>
  );
}

