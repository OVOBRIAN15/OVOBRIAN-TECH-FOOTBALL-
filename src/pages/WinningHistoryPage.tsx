import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Calendar, Check, X } from 'lucide-react';
import { LeagueSelector } from '../components/LeagueSelector';
import { SectionHeading } from '../components/SectionHeading';
import { EmptyState, ErrorState, LoadingState } from '../components/StateFeedback';
import { TeamLogo } from '../components/TeamLogo';
import { fetchFixtures } from '../services/footballApi';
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
  const [matches, setMatches] = useState<FootballMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <div className="space-y-5">
      <SectionHeading title="MATCH HISTORY & OUTCOMES" />

      <LeagueSelector value={league} onChange={setLeague} includeAll />

      {loading ? (
        <LoadingState label="Loading ended matches & prediction outcomes..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadResults()} />
      ) : matches.length === 0 ? (
        <EmptyState
          title="No Match History Yet"
          message={
            league === 'all'
              ? 'History only records real upcoming predictions from Daily Free Tips and VIP tiers once those matches finish. Nothing is backdated or simulated.'
              : 'No predicted matches have finished yet for this competition. History starts recording automatically once active predictions end.'
          }
          actionLabel={league !== 'all' ? 'Show All Leagues' : 'Refresh'}
          onAction={() => (league !== 'all' ? setLeague('all') : loadResults())}
        />
      ) : (
        <div className="space-y-3">
          {matches.map((match) => {
            const hScore = Number(match.home.score);
            const aScore = Number(match.away.score);
            const resultLabel =
              hScore > aScore
                ? `${match.home.team.shortName} Win`
                : aScore > hScore
                  ? `${match.away.team.shortName} Win`
                  : 'Draw';
            const isWon = match.prediction?.outcome === 'won';

            return (
              <div
                key={`${match.leagueCode}-${match.id}`}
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
                      onClick={() => onOpenStats(match)}
                      className="min-h-[34px] px-3 py-1 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-[11px] uppercase tracking-wider inline-flex items-center gap-1.5 hover:brightness-110 transition cursor-pointer"
                    >
                      <BarChart3 className="w-3.5 h-3.5" />
                      <span>Stats</span>
                    </button>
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
