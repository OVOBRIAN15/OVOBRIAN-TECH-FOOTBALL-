import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, Calendar, Check, Copy, Download, Flame, TrendingUp, Trophy, X } from 'lucide-react';
import { LeagueSelector } from '../components/LeagueSelector';
import { SectionHeading } from '../components/SectionHeading';
import { EmptyState, ErrorState, LoadingState } from '../components/StateFeedback';
import { TeamLogo } from '../components/TeamLogo';
import { fetchFixtures } from '../services/footballApi';
import {
  downloadWinningPickCardPng,
  formatWinningPickWhatsAppText,
} from '../utils/slipCardExport';
import type { FootballMatch } from '../types/football';

interface WinningHistoryPageProps {
  refreshToken: number;
  onOpenStats: (match: FootballMatch) => void;
}

const CATEGORY_LABELS: Record<string, string> = {
  'daily-free-tips': 'Daily Free Tips',
  'sure-odds-vip': '10+ Sure Odds VIP',
  'highstakers-vip': 'Highstakers VIP',
  'fixed-draws-vip': 'Fixed Draws VIP',
  'fixed-cs-vip': 'Fixed CS VIP',
  'fixed-ht-ft-vip': 'Fixed Ht/Ft VIP',
  'tycoons-vip': "Tycoon's VIP",
};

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
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [outcomeFilter, setOutcomeFilter] = useState<'all' | 'won' | 'lost'>('all');
  const [matches, setMatches] = useState<FootballMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedMatchId, setCopiedMatchId] = useState<string | null>(null);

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

  const filteredMatches = useMemo(() => {
    return matches.filter((m) => {
      if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
      if (outcomeFilter !== 'all' && m.prediction?.outcome !== outcomeFilter) return false;
      return true;
    });
  }, [matches, categoryFilter, outcomeFilter]);

  const historySummary = useMemo(() => {
    const scope =
      categoryFilter === 'all'
        ? matches
        : matches.filter((m) => m.category === categoryFilter);
    const total = scope.length;
    const wins = scope.filter((m) => m.prediction?.outcome === 'won');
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
  }, [matches, categoryFilter]);

  const weeklyStreaks = useMemo(() => {
    const scope = (
      categoryFilter === 'all'
        ? matches
        : matches.filter((m) => m.category === categoryFilter)
    ).filter((m) => m.prediction?.outcome === 'won' || m.prediction?.outcome === 'lost');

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
  }, [matches, categoryFilter]);

  return (
    <div className="space-y-4">
      <SectionHeading title="MATCH HISTORY & OUTCOMES" />

      <LeagueSelector value={league} onChange={setLeague} includeAll />

      {!loading && !error && matches.length > 0 ? (
        <div className="space-y-3">
          <section className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="bg-[#292929] border border-[#DDAA18]/50 rounded-xl p-3">
              <p className="text-[10px] font-bold uppercase text-white/60">Settled Picks</p>
              <p className="text-lg font-extrabold text-white tabular-nums">
                {historySummary.total}
              </p>
            </div>
            <div className="bg-[#292929] border border-[#DDAA18]/50 rounded-xl p-3">
              <p className="text-[10px] font-bold uppercase text-white/60">WOON / Missed</p>
              <p className="text-lg font-extrabold text-[#43A842] tabular-nums">
                {historySummary.wonCount}{' '}
                <span className="text-white/50 text-sm">/ {historySummary.lostCount}</span>
              </p>
            </div>
            <div className="bg-[#292929] border border-[#DDAA18]/50 rounded-xl p-3">
              <p className="text-[10px] font-bold uppercase text-white/60">Win Rate</p>
              <p className="text-lg font-extrabold text-[#DDAA18] tabular-nums">
                {historySummary.winRate}%
              </p>
            </div>
            <div className="bg-[#292929] border border-[#DDAA18]/50 rounded-xl p-3">
              <p className="text-[10px] font-bold uppercase text-white/60">Avg Winning Odd</p>
              <p className="text-lg font-extrabold text-white tabular-nums">
                {historySummary.avgWinOdd}
              </p>
            </div>
          </section>

          <section className="bg-[#292929] border-[1.5px] border-[#DDAA18]/65 rounded-2xl p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Flame className="w-4 h-4 text-[#DDAA18]" />
                <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-white">
                  7-Day Results &amp; Daily Top Win Streaks
                </h3>
              </div>
              <span className="text-[11px] font-bold text-[#DDAA18] tabular-nums">
                {weeklyStreaks.total7d > 0
                  ? `${weeklyStreaks.won7d}W - ${weeklyStreaks.lost7d}L (${weeklyStreaks.winRate7d}%)`
                  : 'Waiting for settled matches'}
              </span>
            </div>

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
          </section>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
                  categoryFilter === 'all'
                    ? 'bg-[#DDAA18] text-[#080808]'
                    : 'bg-[#292929] text-white/80 hover:bg-[#333333]'
                }`}
              >
                All Tiers
              </button>
              {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCategoryFilter(key)}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
                    categoryFilter === key
                      ? 'bg-[#DDAA18] text-[#080808]'
                      : 'bg-[#292929] text-white/80 hover:bg-[#333333]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 bg-[#292929] p-1 rounded-xl">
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
      ) : null}

      {loading ? (
        <LoadingState label="Loading ended matches & prediction outcomes..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadResults()} />
      ) : filteredMatches.length === 0 ? (
        <EmptyState
          title={matches.length === 0 ? 'No Match History Yet' : 'No Matching History Results'}
          message={
            matches.length === 0
              ? league === 'all'
                ? 'History only records real upcoming predictions from Daily Free Tips and VIP tiers once those matches finish. Nothing is backdated or simulated.'
                : 'No predicted matches have finished yet for this competition. History starts recording automatically once active predictions end.'
              : 'Adjust the tier or outcome filter above to view all settled predictions.'
          }
          actionLabel={
            matches.length > 0
              ? 'Reset Filters'
              : league !== 'all'
                ? 'Show All Leagues'
                : 'Refresh'
          }
          onAction={() => {
            if (matches.length > 0) {
              setCategoryFilter('all');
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
    </div>
  );
}

