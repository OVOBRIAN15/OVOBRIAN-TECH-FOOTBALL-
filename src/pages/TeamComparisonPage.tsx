import { useCallback, useEffect, useState } from 'react';
import { GitCompareArrows } from 'lucide-react';
import { LeagueSelector } from '../components/LeagueSelector';
import { SectionHeading } from '../components/SectionHeading';
import { EmptyState, ErrorState, LoadingState } from '../components/StateFeedback';
import { TeamLogo } from '../components/TeamLogo';
import { fetchStandings } from '../services/footballApi';
import type { StandingEntry } from '../types/football';

interface TeamComparisonPageProps {
  refreshToken: number;
}

export function TeamComparisonPage({ refreshToken }: TeamComparisonPageProps) {
  const [league, setLeague] = useState('eng.1');
  const [standings, setStandings] = useState<StandingEntry[]>([]);
  const [teamAId, setTeamAId] = useState('');
  const [teamBId, setTeamBId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTeams = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      fetchStandings(league, signal)
        .then((res) => {
          setStandings(res.standings);
          if (res.standings.length >= 2) {
            setTeamAId((prev) =>
              res.standings.some((s) => s.team.id === prev) ? prev : res.standings[0].team.id,
            );
            setTeamBId((prev) =>
              res.standings.some((s) => s.team.id === prev) ? prev : res.standings[1].team.id,
            );
          }
        })
        .catch((err: any) => {
          if (err?.name === 'AbortError') return;
          setError(err?.message || 'Unable to load teams for comparison.');
        })
        .finally(() => setLoading(false));
    },
    [league],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadTeams(controller.signal);
    return () => controller.abort();
  }, [loadTeams, refreshToken]);

  const clubA = standings.find((s) => s.team.id === teamAId) ?? standings[0];
  const clubB = standings.find((s) => s.team.id === teamBId) ?? standings[1];

  const metrics =
    clubA && clubB
      ? [
          { label: 'League Rank', a: clubA.rank, b: clubB.rank, lowerBetter: true },
          { label: 'Total Points', a: clubA.points, b: clubB.points },
          { label: 'Matches Played', a: clubA.gamesPlayed, b: clubB.gamesPlayed },
          { label: 'Wins', a: clubA.wins, b: clubB.wins },
          { label: 'Draws', a: clubA.draws, b: clubB.draws },
          { label: 'Losses', a: clubA.losses, b: clubB.losses, lowerBetter: true },
          { label: 'Goals Scored', a: clubA.goalsFor, b: clubB.goalsFor },
          { label: 'Goals Conceded', a: clubA.goalsAgainst, b: clubB.goalsAgainst, lowerBetter: true },
          { label: 'Goal Difference', a: clubA.goalDifference, b: clubB.goalDifference },
        ]
      : [];

  return (
    <div className="space-y-5">
      <SectionHeading title="HEAD-TO-HEAD TEAM COMPARISON" />

      <LeagueSelector value={league} onChange={setLeague} />

      {loading ? (
        <LoadingState label="Loading league clubs for comparison..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadTeams()} />
      ) : !clubA || !clubB ? (
        <EmptyState
          title="Comparison Unavailable"
          message="At least two clubs are required in the competition standings to compare."
        />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-3.5">
              <label
                htmlFor="cmp-team-a"
                className="block text-[11px] font-extrabold text-[#DDAA18] uppercase tracking-wider mb-1.5"
              >
                Club A
              </label>
              <select
                id="cmp-team-a"
                value={clubA.team.id}
                onChange={(e) => setTeamAId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/60 text-white font-bold text-sm focus:outline-none focus:border-[#DDAA18]"
              >
                {standings.map((entry) => (
                  <option key={entry.team.id} value={entry.team.id}>
                    #{entry.rank} · {entry.team.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-3.5">
              <label
                htmlFor="cmp-team-b"
                className="block text-[11px] font-extrabold text-[#DDAA18] uppercase tracking-wider mb-1.5"
              >
                Club B
              </label>
              <select
                id="cmp-team-b"
                value={clubB.team.id}
                onChange={(e) => setTeamBId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/60 text-white font-bold text-sm focus:outline-none focus:border-[#DDAA18]"
              >
                {standings.map((entry) => (
                  <option key={entry.team.id} value={entry.team.id}>
                    #{entry.rank} · {entry.team.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 pb-3 border-b border-white/10">
              <div className="flex flex-col items-center text-center gap-1.5">
                <TeamLogo
                  src={clubA.team.logo}
                  alt={clubA.team.name}
                  sizeClass="w-11 h-11"
                />
                <span className="text-white font-extrabold text-xs sm:text-sm">
                  {clubA.team.shortName}
                </span>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#DDAA18] flex items-center justify-center">
                <GitCompareArrows className="w-5 h-5 text-[#080808]" />
              </div>
              <div className="flex flex-col items-center text-center gap-1.5">
                <TeamLogo
                  src={clubB.team.logo}
                  alt={clubB.team.name}
                  sizeClass="w-11 h-11"
                />
                <span className="text-white font-extrabold text-xs sm:text-sm">
                  {clubB.team.shortName}
                </span>
              </div>
            </div>

            <div className="space-y-3">
              {metrics.map((m) => {
                const aBetter = m.lowerBetter ? m.a < m.b : m.a > m.b;
                const bBetter = m.lowerBetter ? m.b < m.a : m.b > m.a;
                return (
                  <div
                    key={m.label}
                    className="grid grid-cols-[56px_1fr_56px] items-center py-1.5 border-b border-white/10 last:border-b-0 text-xs sm:text-sm"
                  >
                    <span
                      className={`font-mono font-extrabold tabular-nums ${
                        aBetter ? 'text-[#DDAA18]' : 'text-white'
                      }`}
                    >
                      {m.a}
                    </span>
                    <span className="text-center text-white/80 font-semibold">
                      {m.label}
                    </span>
                    <span
                      className={`font-mono font-extrabold text-right tabular-nums ${
                        bBetter ? 'text-[#DDAA18]' : 'text-white'
                      }`}
                    >
                      {m.b}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
