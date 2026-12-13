import { useCallback, useEffect, useState } from 'react';
import { Activity, BarChart3 } from 'lucide-react';
import { LeagueSelector } from '../components/LeagueSelector';
import { SectionHeading } from '../components/SectionHeading';
import { EmptyState, ErrorState, LoadingState } from '../components/StateFeedback';
import { TeamLogo } from '../components/TeamLogo';
import { fetchFixtures, fetchMatchSummary } from '../services/footballApi';
import type { FootballMatch, MatchSummaryDetail } from '../types/football';

interface MatchStatisticsPageProps {
  refreshToken: number;
  initialMatch: FootballMatch | null;
}

export function MatchStatisticsPage({
  refreshToken,
  initialMatch,
}: MatchStatisticsPageProps) {
  const [league, setLeague] = useState(initialMatch?.leagueCode || 'eng.1');
  const [matches, setMatches] = useState<FootballMatch[]>([]);
  const [selectedId, setSelectedId] = useState(initialMatch?.id || '');
  const [summary, setSummary] = useState<MatchSummaryDetail | null>(null);
  const [loadingMatches, setLoadingMatches] = useState(true);
  const [loadingStats, setLoadingStats] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [statsRetryToken, setStatsRetryToken] = useState(0);

  const loadMatches = useCallback(
    (signal?: AbortSignal) => {
      setLoadingMatches(true);
      setError(null);
      fetchFixtures(league, 'boxscores', signal)
        .then((res) => {
          const list = Array.isArray(res?.matches) ? [...res.matches] : [];
          if (
            initialMatch &&
            initialMatch.leagueCode === league &&
            !list.some((m) => m.id === initialMatch.id)
          ) {
            list.unshift(initialMatch);
          }
          setMatches(list);
          if (list.length > 0) {
            setSelectedId((prev) =>
              prev && list.some((m) => m.id === prev) ? prev : list[0].id,
            );
          } else {
            setSelectedId('');
            setSummary(null);
          }
        })
        .catch((err: any) => {
          if (err?.name === 'AbortError') return;
          setError(err?.message || 'Unable to load recent matches.');
        })
        .finally(() => {
          if (!signal?.aborted) setLoadingMatches(false);
        });
    },
    [league, initialMatch],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadMatches(controller.signal);
    return () => controller.abort();
  }, [loadMatches, refreshToken]);

  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    setLoadingStats(true);
    setStatsError(null);
    fetchMatchSummary(league, selectedId, controller.signal)
      .then((res) => setSummary(res))
      .catch((err: any) => {
        if (err?.name === 'AbortError') return;
        setStatsError(err?.message || 'Unable to load detailed match statistics.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingStats(false);
      });
    return () => controller.abort();
  }, [league, selectedId, refreshToken, statsRetryToken]);

  return (
    <div className="space-y-5">
      <SectionHeading title="DETAILED MATCH STATISTICS" />

      <LeagueSelector value={league} onChange={setLeague} />

      {loadingMatches ? (
        <LoadingState label="Loading recent matches for statistics..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadMatches()} />
      ) : matches.length === 0 ? (
        <EmptyState
          title="No Completed Matches Found"
          message="No completed matches with statistical boxscores were found in the last 7 days for this competition."
        />
      ) : (
        <div className="space-y-4">
          <div className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-3.5">
            <label
              htmlFor="stats-match-select"
              className="block text-[11px] font-extrabold text-[#DDAA18] uppercase tracking-wider mb-1.5"
            >
              Select Match
            </label>
            <select
              id="stats-match-select"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/60 text-white font-bold text-sm focus:outline-none focus:border-[#DDAA18]"
            >
              {matches.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.home.team.shortName} {m.home.score} - {m.away.score}{' '}
                  {m.away.team.shortName} ({new Date(m.date).toLocaleDateString()})
                </option>
              ))}
            </select>
          </div>

          {statsError ? (
            <ErrorState
              message={statsError}
              onRetry={() => setStatsRetryToken((n) => n + 1)}
            />
          ) : loadingStats || !summary ? (
            <LoadingState label="Loading goals, possession, shots & boxscore..." />
          ) : (
            <>
              <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 sm:p-5">
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                  <div className="flex flex-col items-center text-center gap-2">
                    <TeamLogo
                      src={summary.match.home.team.logo}
                      alt={summary.match.home.team.name}
                      sizeClass="w-11 h-11"
                    />
                    <span className="text-white font-bold text-xs sm:text-sm">
                      {summary.match.home.team.shortName}
                    </span>
                  </div>

                  <div className="px-4 py-2 rounded-xl bg-[#080808] border border-[#DDAA18] text-center">
                    <p className="font-mono font-extrabold text-xl sm:text-2xl text-[#DDAA18] tabular-nums">
                      {summary.match.home.score} - {summary.match.away.score}
                    </p>
                    <p className="text-[10px] font-bold text-white/70 uppercase tracking-wider mt-0.5">
                      {summary.match.status.shortDetail || 'FT'}
                    </p>
                  </div>

                  <div className="flex flex-col items-center text-center gap-2">
                    <TeamLogo
                      src={summary.match.away.team.logo}
                      alt={summary.match.away.team.name}
                      sizeClass="w-11 h-11"
                    />
                    <span className="text-white font-bold text-xs sm:text-sm">
                      {summary.match.away.team.shortName}
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-4 space-y-3.5">
                <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
                  <BarChart3 className="w-4 h-4" />
                  <span>Match Boxscore Metrics</span>
                </div>

                {summary.stats.length === 0 ? (
                  <p className="text-white/70 text-sm">
                    Detailed statistical breakdown is unavailable for this match.
                  </p>
                ) : (
                  summary.stats.map((row) => {
                    const hNum = parseFloat(row.homeValue) || 0;
                    const aNum = parseFloat(row.awayValue) || 0;
                    const total = hNum + aNum;
                    const homePct = total > 0 ? Math.round((hNum / total) * 100) : 50;

                    return (
                      <div key={row.name} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs sm:text-sm">
                          <span className="font-mono font-bold text-white tabular-nums">
                            {row.homeValue}
                          </span>
                          <span className="text-[#DDAA18] font-bold text-xs">
                            {row.label}
                          </span>
                          <span className="font-mono font-bold text-white tabular-nums">
                            {row.awayValue}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-[#080808] overflow-hidden flex">
                          <div
                            className="h-full bg-[#DDAA18]"
                            style={{ width: `${homePct}%` }}
                          />
                          <div
                            className="h-full bg-white/30"
                            style={{ width: `${100 - homePct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {summary.keyEvents.length > 0 ? (
                <div className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
                    <Activity className="w-4 h-4" />
                    <span>Key Match Events</span>
                  </div>
                  <div className="divide-y divide-white/10">
                    {summary.keyEvents.map((ev) => (
                      <div
                        key={ev.id}
                        className="py-2.5 flex items-start gap-3 text-xs sm:text-sm"
                      >
                        <span className="px-2 py-0.5 rounded-md bg-[#DDAA18] text-[#080808] font-mono font-extrabold text-[11px] shrink-0 tabular-nums">
                          {ev.clock || '—'}
                        </span>
                        <div className="min-w-0">
                          <p className="text-white font-semibold">{ev.shortText || ev.type}</p>
                          {ev.teamName ? (
                            <p className="text-[#DDAA18] text-[11px] font-bold">
                              {ev.teamName}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      )}
    </div>
  );
}
