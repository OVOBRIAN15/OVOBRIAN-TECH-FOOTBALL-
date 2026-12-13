import { useCallback, useEffect, useState } from 'react';
import { Calendar, ChevronRight, MapPin } from 'lucide-react';
import { LeagueSelector } from '../components/LeagueSelector';
import { SectionHeading } from '../components/SectionHeading';
import { EmptyState, ErrorState, LoadingState } from '../components/StateFeedback';
import { TeamLogo } from '../components/TeamLogo';
import { fetchFixtures } from '../services/footballApi';
import type { FootballMatch } from '../types/football';

interface FixturesPageProps {
  mode: 'upcoming' | 'live';
  refreshToken: number;
  onInspectMatch: (match: FootballMatch) => void;
}

function formatMatchDate(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function FixturesPage({ mode, refreshToken, onInspectMatch }: FixturesPageProps) {
  const [league, setLeague] = useState('all');
  const [matches, setMatches] = useState<FootballMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      fetchFixtures(league, mode, signal)
        .then((res) => {
          setMatches(Array.isArray(res?.matches) ? res.matches : []);
        })
        .catch((err: any) => {
          if (err?.name === 'AbortError') return;
          setMatches([]);
          setError(err?.message || 'Unable to load fixtures right now.');
        })
        .finally(() => {
          setLoading(false);
        });
    },
    [league, mode],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadData(controller.signal);
    return () => controller.abort();
  }, [loadData, refreshToken]);

  return (
    <div className="space-y-5">
      <SectionHeading
        title={mode === 'live' ? 'LIVE & TODAY SCOREBOARD' : 'UPCOMING FIXTURES'}
      />

      <LeagueSelector value={league} onChange={setLeague} includeAll />

      {loading ? (
        <LoadingState
          label={
            mode === 'live'
              ? 'Loading live matchday scoreboard...'
              : 'Loading upcoming football fixtures...'
          }
        />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadData()} />
      ) : matches.length === 0 ? (
        <EmptyState
          title="No Scheduled Fixtures Found"
          message="There are no upcoming or live fixtures in this competition window right now. Try selecting All Leagues or switching competitions."
          actionLabel="View All Leagues"
          onAction={() => setLeague('all')}
        />
      ) : (
        <div className="space-y-3">
          {matches.map((match) => {
            const isLive = match.status.state === 'in';
            const isDone = match.status.state === 'post';

            return (
              <button
                key={`${match.leagueCode}-${match.id}`}
                type="button"
                onClick={() => onInspectMatch(match)}
                className="w-full text-left bg-[#292929] hover:bg-[#323232] border-[1.5px] border-[#DDAA18]/75 hover:border-[#DDAA18] rounded-2xl p-4 transition-colors cursor-pointer space-y-3"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                  <span className="text-[#DDAA18] uppercase tracking-wider truncate">
                    {match.leagueName}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full font-extrabold uppercase tracking-wider shrink-0 ${
                      isLive
                        ? 'bg-[#42B874] text-[#080808]'
                        : isDone
                          ? 'bg-[#DDAA18] text-[#080808]'
                          : 'bg-[#080808] text-[#DDAA18] border border-[#DDAA18]/60'
                    }`}
                  >
                    {isLive
                      ? `LIVE · ${match.status.shortDetail}`
                      : match.status.shortDetail || 'Scheduled'}
                  </span>
                </div>

                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <TeamLogo src={match.home.team.logo} alt={match.home.team.name} />
                    <div className="min-w-0">
                      <p className="text-white font-bold text-sm truncate">
                        {match.home.team.shortName}
                      </p>
                      {match.home.form ? (
                        <p className="text-[11px] font-mono text-[#DDAA18]/85 tracking-wider">
                          {match.home.form}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="px-3 py-1.5 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-center min-w-[64px]">
                    {isLive || isDone ? (
                      <span className="font-mono font-bold text-base sm:text-lg text-[#DDAA18] tabular-nums">
                        {match.home.score} - {match.away.score}
                      </span>
                    ) : (
                      <span className="font-bold text-xs text-[#DDAA18] uppercase tracking-wider">
                        VS
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-2.5 min-w-0 text-right">
                    <div className="min-w-0">
                      <p className="text-white font-bold text-sm truncate">
                        {match.away.team.shortName}
                      </p>
                      {match.away.form ? (
                        <p className="text-[11px] font-mono text-[#DDAA18]/85 tracking-wider">
                          {match.away.form}
                        </p>
                      ) : null}
                    </div>
                    <TeamLogo src={match.away.team.logo} alt={match.away.team.name} />
                  </div>
                </div>

                <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2 text-[11px] text-white/70">
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <Calendar className="w-3.5 h-3.5 text-[#DDAA18] shrink-0" />
                    <span className="truncate">{formatMatchDate(match.date)}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#DDAA18] font-bold shrink-0">
                    {match.venue ? (
                      <span className="hidden sm:inline-flex items-center gap-1 text-white/60 font-medium mr-2">
                        <MapPin className="w-3 h-3 text-[#DDAA18]" />
                        {match.venue}
                      </span>
                    ) : null}
                    <span>{isLive || isDone ? 'Match Stats' : 'Preview'}</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
