import { useCallback, useEffect, useState } from 'react';
import { LeagueSelector } from '../components/LeagueSelector';
import { SectionHeading } from '../components/SectionHeading';
import { EmptyState, ErrorState, LoadingState } from '../components/StateFeedback';
import { TeamLogo } from '../components/TeamLogo';
import { fetchStandings } from '../services/footballApi';
import type { StandingEntry } from '../types/football';

interface StandingsPageProps {
  mode: 'standings' | 'attackers';
  refreshToken: number;
}

export function StandingsPage({ mode, refreshToken }: StandingsPageProps) {
  const [league, setLeague] = useState('eng.1');
  const [entries, setEntries] = useState<StandingEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStandings = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      fetchStandings(league, signal)
        .then((res) => setEntries(res.standings))
        .catch((err: any) => {
          if (err?.name === 'AbortError') return;
          setError(err?.message || 'Unable to load league standings.');
        })
        .finally(() => setLoading(false));
    },
    [league],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadStandings(controller.signal);
    return () => controller.abort();
  }, [loadStandings, refreshToken]);

  const displayedEntries =
    mode === 'attackers'
      ? [...entries].sort((a, b) => b.goalsFor - a.goalsFor || b.goalDifference - a.goalDifference)
      : entries;

  return (
    <div className="space-y-5">
      <SectionHeading
        title={mode === 'attackers' ? 'ATTACKING LEADERS' : 'LEAGUE STANDINGS'}
      />

      <LeagueSelector value={league} onChange={setLeague} />

      {loading ? (
        <LoadingState label="Loading live league table..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadStandings()} />
      ) : displayedEntries.length === 0 ? (
        <EmptyState
          title="Standings Unavailable"
          message="Standings data is currently unavailable for this competition."
        />
      ) : (
        <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#080808] text-[#DDAA18] text-[11px] font-extrabold uppercase tracking-wider border-b border-[#DDAA18]/40">
                  <th className="py-3 px-3 w-10">#</th>
                  <th className="py-3 px-2">Club</th>
                  <th className="py-3 px-2 text-center tabular-nums">P</th>
                  <th className="py-3 px-2 text-center tabular-nums">W</th>
                  <th className="py-3 px-2 text-center tabular-nums">D</th>
                  <th className="py-3 px-2 text-center tabular-nums">L</th>
                  <th className="py-3 px-2 text-center tabular-nums">GF</th>
                  <th className="py-3 px-2 text-center tabular-nums">GD</th>
                  <th className="py-3 px-3 text-right tabular-nums">Pts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 text-xs sm:text-sm">
                {displayedEntries.map((row, idx) => (
                  <tr key={row.team.id || idx} className="hover:bg-white/5 transition-colors">
                    <td className="py-2.5 px-3 font-mono font-bold text-[#DDAA18] tabular-nums">
                      {mode === 'attackers' ? idx + 1 : row.rank}
                    </td>
                    <td className="py-2.5 px-2">
                      <div className="flex items-center gap-2 min-w-[130px]">
                        <TeamLogo
                          src={row.team.logo}
                          alt={row.team.name}
                          sizeClass="w-6 h-6"
                        />
                        <span className="text-white font-semibold truncate">
                          {row.team.shortName}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-white/80 tabular-nums">
                      {row.gamesPlayed}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-white/80 tabular-nums">
                      {row.wins}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-white/80 tabular-nums">
                      {row.draws}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-white/80 tabular-nums">
                      {row.losses}
                    </td>
                    <td
                      className={`py-2.5 px-2 text-center font-mono tabular-nums ${
                        mode === 'attackers' ? 'text-[#DDAA18] font-bold' : 'text-white/80'
                      }`}
                    >
                      {row.goalsFor}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-white/80 tabular-nums">
                      {row.goalDifference > 0 ? `+${row.goalDifference}` : row.goalDifference}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-extrabold text-[#DDAA18] tabular-nums">
                      {row.points}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
