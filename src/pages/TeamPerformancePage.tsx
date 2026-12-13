import { useCallback, useEffect, useState } from 'react';
import { Calendar, TrendingUp } from 'lucide-react';
import { LeagueSelector } from '../components/LeagueSelector';
import { SectionHeading } from '../components/SectionHeading';
import { EmptyState, ErrorState, LoadingState } from '../components/StateFeedback';
import { TeamLogo } from '../components/TeamLogo';
import { fetchStandings, fetchTeamSchedule } from '../services/footballApi';
import type { StandingEntry, TeamScheduleItem } from '../types/football';

interface TeamPerformancePageProps {
  refreshToken: number;
}

export function TeamPerformancePage({ refreshToken }: TeamPerformancePageProps) {
  const [league, setLeague] = useState('eng.1');
  const [standings, setStandings] = useState<StandingEntry[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [schedule, setSchedule] = useState<TeamScheduleItem[]>([]);
  const [loadingTeams, setLoadingTeams] = useState(true);
  const [loadingSchedule, setLoadingSchedule] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStandings = useCallback(
    (signal?: AbortSignal) => {
      setLoadingTeams(true);
      setError(null);
      fetchStandings(league, signal)
        .then((res) => {
          setStandings(res.standings);
          if (res.standings.length > 0) {
            const exists = res.standings.some((s) => s.team.id === selectedTeamId);
            if (!exists) {
              setSelectedTeamId(res.standings[0].team.id);
            }
          } else {
            setSelectedTeamId('');
          }
        })
        .catch((err: any) => {
          if (err?.name === 'AbortError') return;
          setError(err?.message || 'Unable to load teams for this league.');
        })
        .finally(() => setLoadingTeams(false));
    },
    [league, selectedTeamId],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadStandings(controller.signal);
    return () => controller.abort();
  }, [loadStandings, refreshToken]);

  useEffect(() => {
    if (!selectedTeamId) return;
    const controller = new AbortController();
    setLoadingSchedule(true);
    fetchTeamSchedule(league, selectedTeamId, controller.signal)
      .then((res) => setSchedule(res.schedule))
      .catch((err: any) => {
        if (err?.name === 'AbortError') return;
        setSchedule([]);
      })
      .finally(() => setLoadingSchedule(false));
    return () => controller.abort();
  }, [league, selectedTeamId, refreshToken]);

  const activeTeam = standings.find((s) => s.team.id === selectedTeamId) ?? standings[0];
  const winPct =
    activeTeam && activeTeam.gamesPlayed > 0
      ? Math.round((activeTeam.wins / activeTeam.gamesPlayed) * 100)
      : 0;
  const completedMatches = schedule.filter((m) => m.statusState === 'post').slice(-6).reverse();

  return (
    <div className="space-y-5">
      <SectionHeading title="TEAM PERFORMANCE & FORM" />

      <LeagueSelector value={league} onChange={setLeague} />

      {loadingTeams ? (
        <LoadingState label="Loading club performance metrics..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadStandings()} />
      ) : !activeTeam ? (
        <EmptyState
          title="No Team Data Available"
          message="Team standings and performance records are currently unavailable for this league."
        />
      ) : (
        <div className="space-y-4">
          <div className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-3.5">
            <label
              htmlFor="perf-team-select"
              className="block text-[11px] font-extrabold text-[#DDAA18] uppercase tracking-wider mb-1.5"
            >
              Select Football Club
            </label>
            <select
              id="perf-team-select"
              value={activeTeam.team.id}
              onChange={(e) => setSelectedTeamId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/60 text-white font-bold text-sm focus:outline-none focus:border-[#DDAA18]"
            >
              {standings.map((entry) => (
                <option key={entry.team.id} value={entry.team.id}>
                  #{entry.rank} · {entry.team.name} ({entry.points} pts)
                </option>
              ))}
            </select>
          </div>

          <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 space-y-4">
            <div className="flex items-center gap-3">
              <TeamLogo
                src={activeTeam.team.logo}
                alt={activeTeam.team.name}
                sizeClass="w-12 h-12"
              />
              <div>
                <h3 className="text-white font-extrabold text-base sm:text-lg">
                  {activeTeam.team.name}
                </h3>
                <p className="text-[#DDAA18] text-xs font-bold">
                  League Rank #{activeTeam.rank} · Record {activeTeam.overallRecord}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                { label: 'Win Rate', value: `${winPct}%` },
                { label: 'Points', value: String(activeTeam.points) },
                { label: 'Goals For', value: String(activeTeam.goalsFor) },
                { label: 'Goals Against', value: String(activeTeam.goalsAgainst) },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="bg-[#080808] border border-[#DDAA18]/45 rounded-xl p-3 text-center"
                >
                  <p className="text-[11px] font-bold text-white/70 uppercase tracking-wider">
                    {stat.label}
                  </p>
                  <p className="text-[#DDAA18] font-mono font-extrabold text-xl mt-1 tabular-nums">
                    {stat.value}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
              <TrendingUp className="w-4 h-4" />
              <span>Recent Match Results</span>
            </div>

            {loadingSchedule ? (
              <LoadingState label="Loading club match log..." />
            ) : completedMatches.length === 0 ? (
              <p className="text-white/70 text-sm py-2">
                No completed matches returned for this club yet.
              </p>
            ) : (
              <div className="divide-y divide-white/10">
                {completedMatches.map((item) => {
                  const isHome = item.homeTeam.id === activeTeam.team.id;
                  const ownScore = Number(
                    isHome ? item.homeTeam.score : item.awayTeam.score,
                  );
                  const oppScore = Number(
                    isHome ? item.awayTeam.score : item.homeTeam.score,
                  );
                  const badge = ownScore > oppScore ? 'W' : ownScore < oppScore ? 'L' : 'D';
                  const badgeStyle =
                    badge === 'W'
                      ? 'bg-[#42B874] text-[#080808]'
                      : badge === 'D'
                        ? 'bg-[#DDAA18] text-[#080808]'
                        : 'bg-[#080808] text-white border border-white/30';

                  return (
                    <div
                      key={item.id}
                      className="py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm"
                    >
                      <div className="min-w-0">
                        <p className="text-white font-semibold truncate">
                          {item.homeTeam.abbreviation} {item.homeTeam.score} -{' '}
                          {item.awayTeam.score} {item.awayTeam.abbreviation}
                        </p>
                        <p className="text-white/60 text-[11px] inline-flex items-center gap-1 mt-0.5">
                          <Calendar className="w-3 h-3 text-[#DDAA18]" />
                          {new Date(item.date).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </p>
                      </div>
                      <span
                        className={`w-7 h-7 rounded-lg font-extrabold text-xs flex items-center justify-center shrink-0 ${badgeStyle}`}
                      >
                        {badge}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
