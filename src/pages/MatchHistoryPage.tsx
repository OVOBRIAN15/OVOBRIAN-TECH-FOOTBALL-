import { useCallback, useEffect, useState } from 'react';
import { Calendar, Clock } from 'lucide-react';
import { LeagueSelector } from '../components/LeagueSelector';
import { SectionHeading } from '../components/SectionHeading';
import { EmptyState, ErrorState, LoadingState } from '../components/StateFeedback';
import { TeamLogo } from '../components/TeamLogo';
import { fetchStandings, fetchTeamSchedule } from '../services/footballApi';
import type { StandingEntry, TeamScheduleItem } from '../types/football';

interface MatchHistoryPageProps {
  refreshToken: number;
}

export function MatchHistoryPage({ refreshToken }: MatchHistoryPageProps) {
  const [league, setLeague] = useState('eng.1');
  const [standings, setStandings] = useState<StandingEntry[]>([]);
  const [teamAId, setTeamAId] = useState('');
  const [teamBId, setTeamBId] = useState('');
  const [scheduleA, setScheduleA] = useState<TeamScheduleItem[]>([]);
  const [loadingTeams, setLoadingTeams] = useState(true);
  const [loadingMeetings, setLoadingMeetings] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadTeams = useCallback(
    (signal?: AbortSignal) => {
      setLoadingTeams(true);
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
          setError(err?.message || 'Unable to load league clubs.');
        })
        .finally(() => setLoadingTeams(false));
    },
    [league],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadTeams(controller.signal);
    return () => controller.abort();
  }, [loadTeams, refreshToken]);

  useEffect(() => {
    if (!teamAId) return;
    const controller = new AbortController();
    setLoadingMeetings(true);
    fetchTeamSchedule(league, teamAId, controller.signal)
      .then((res) => setScheduleA(res.schedule))
      .catch((err: any) => {
        if (err?.name === 'AbortError') return;
        setScheduleA([]);
      })
      .finally(() => setLoadingMeetings(false));
    return () => controller.abort();
  }, [league, teamAId, refreshToken]);

  const clubA = standings.find((s) => s.team.id === teamAId) ?? standings[0];
  const clubB = standings.find((s) => s.team.id === teamBId) ?? standings[1];

  const directMeetings = scheduleA.filter(
    (m) =>
      (m.homeTeam.id === teamAId && m.awayTeam.id === teamBId) ||
      (m.homeTeam.id === teamBId && m.awayTeam.id === teamAId),
  );

  const recentClubAResults = scheduleA
    .filter((m) => m.statusState === 'post')
    .slice(-5)
    .reverse();

  return (
    <div className="space-y-5">
      <SectionHeading title="PREVIOUS MEETINGS & MATCH HISTORY" />

      <LeagueSelector value={league} onChange={setLeague} />

      {loadingTeams ? (
        <LoadingState label="Loading club histories..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadTeams()} />
      ) : !clubA || !clubB ? (
        <EmptyState
          title="No Clubs Available"
          message="Could not retrieve club lists for this league."
        />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-3.5">
              <label
                htmlFor="hist-team-a"
                className="block text-[11px] font-extrabold text-[#DDAA18] uppercase tracking-wider mb-1.5"
              >
                Primary Club
              </label>
              <select
                id="hist-team-a"
                value={clubA.team.id}
                onChange={(e) => setTeamAId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/60 text-white font-bold text-sm focus:outline-none focus:border-[#DDAA18]"
              >
                {standings.map((entry) => (
                  <option key={entry.team.id} value={entry.team.id}>
                    {entry.team.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-3.5">
              <label
                htmlFor="hist-team-b"
                className="block text-[11px] font-extrabold text-[#DDAA18] uppercase tracking-wider mb-1.5"
              >
                Opponent Club
              </label>
              <select
                id="hist-team-b"
                value={clubB.team.id}
                onChange={(e) => setTeamBId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/60 text-white font-bold text-sm focus:outline-none focus:border-[#DDAA18]"
              >
                {standings.map((entry) => (
                  <option key={entry.team.id} value={entry.team.id}>
                    {entry.team.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loadingMeetings ? (
            <LoadingState label="Loading previous meetings..." />
          ) : (
            <div className="space-y-4">
              <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 space-y-3">
                <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
                  <Clock className="w-4 h-4" />
                  <span>
                    Direct Season Meetings ({clubA.team.abbreviation} vs{' '}
                    {clubB.team.abbreviation})
                  </span>
                </div>

                {directMeetings.length === 0 ? (
                  <p className="text-white/75 text-sm leading-relaxed">
                    No completed or scheduled direct meeting between {clubA.team.shortName} and{' '}
                    {clubB.team.shortName} was found in the current season schedule window.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {directMeetings.map((m) => (
                      <div
                        key={m.id}
                        className="bg-[#080808] border border-[#DDAA18]/50 rounded-xl p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between text-[11px] text-[#DDAA18] font-bold">
                          <span className="inline-flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5" />
                            {new Date(m.date).toLocaleDateString(undefined, {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })}
                          </span>
                          <span>{m.statusDetail}</span>
                        </div>

                        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <TeamLogo
                              src={m.homeTeam.logo}
                              alt={m.homeTeam.name}
                              sizeClass="w-7 h-7"
                            />
                            <span className="text-white font-bold text-xs sm:text-sm truncate">
                              {m.homeTeam.abbreviation}
                            </span>
                          </div>
                          <span className="font-mono font-extrabold text-base text-[#DDAA18] tabular-nums">
                            {m.statusState === 'post' || m.statusState === 'in'
                              ? `${m.homeTeam.score} - ${m.awayTeam.score}`
                              : 'VS'}
                          </span>
                          <div className="flex items-center justify-end gap-2 min-w-0">
                            <span className="text-white font-bold text-xs sm:text-sm truncate">
                              {m.awayTeam.abbreviation}
                            </span>
                            <TeamLogo
                              src={m.awayTeam.logo}
                              alt={m.awayTeam.name}
                              sizeClass="w-7 h-7"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-4 space-y-3">
                <p className="text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
                  Recent Matches for {clubA.team.shortName}
                </p>
                {recentClubAResults.length === 0 ? (
                  <p className="text-white/70 text-sm">No recent completed fixtures found.</p>
                ) : (
                  <div className="divide-y divide-white/10">
                    {recentClubAResults.map((m) => (
                      <div
                        key={m.id}
                        className="py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm"
                      >
                        <span className="text-white font-semibold truncate">
                          {m.homeTeam.name} vs {m.awayTeam.name}
                        </span>
                        <span className="font-mono font-extrabold text-[#DDAA18] shrink-0 tabular-nums">
                          {m.homeTeam.score} - {m.awayTeam.score}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
