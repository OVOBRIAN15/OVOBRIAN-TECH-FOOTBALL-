import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Shield, TrendingUp } from 'lucide-react';
import { LeagueSelector } from '../components/LeagueSelector';
import { SectionHeading } from '../components/SectionHeading';
import { EmptyState, ErrorState, LoadingState } from '../components/StateFeedback';
import { TeamLogo } from '../components/TeamLogo';
import { fetchFixtures, fetchStandings } from '../services/footballApi';
import type { FootballMatch, StandingEntry } from '../types/football';

interface FeaturedAnalysisPageProps {
  refreshToken: number;
  initialMatch: FootballMatch | null;
}

function renderFormBadges(form: string) {
  if (!form) return null;
  return (
    <div className="flex items-center gap-1">
      {form.split('').map((ch, i) => {
        const bg =
          ch === 'W'
            ? 'bg-[#42B874] text-[#080808]'
            : ch === 'D'
              ? 'bg-[#DDAA18] text-[#080808]'
              : 'bg-[#292929] text-white border border-white/25';
        return (
          <span
            key={`${ch}-${i}`}
            className={`w-5 h-5 rounded-md text-[10px] font-extrabold flex items-center justify-center ${bg}`}
          >
            {ch}
          </span>
        );
      })}
    </div>
  );
}

export function FeaturedAnalysisPage({
  refreshToken,
  initialMatch,
}: FeaturedAnalysisPageProps) {
  const [league, setLeague] = useState(initialMatch?.leagueCode || 'eng.1');
  const [matches, setMatches] = useState<FootballMatch[]>([]);
  const [standingsMap, setStandingsMap] = useState<Map<string, StandingEntry>>(new Map());
  const [selectedMatchId, setSelectedMatchId] = useState<string>(initialMatch?.id || '');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      Promise.all([fetchFixtures(league, 'upcoming', signal), fetchStandings(league, signal)])
        .then(([fixRes, stRes]) => {
          const map = new Map<string, StandingEntry>();
          for (const entry of stRes.standings) {
            map.set(entry.team.id, entry);
          }
          setStandingsMap(map);
          setMatches(fixRes.matches);
          if (fixRes.matches.length > 0) {
            const exists = fixRes.matches.some((m) => m.id === selectedMatchId);
            if (!exists) {
              setSelectedMatchId(fixRes.matches[0].id);
            }
          }
        })
        .catch((err: any) => {
          if (err?.name === 'AbortError') return;
          setError(err?.message || 'Unable to load match analysis data.');
        })
        .finally(() => setLoading(false));
    },
    [league, selectedMatchId],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadData(controller.signal);
    return () => controller.abort();
  }, [loadData, refreshToken]);

  const activeMatch =
    matches.find((m) => m.id === selectedMatchId) ?? matches[0] ?? null;
  const homeStanding = activeMatch ? standingsMap.get(activeMatch.home.team.id) : undefined;
  const awayStanding = activeMatch ? standingsMap.get(activeMatch.away.team.id) : undefined;

  const avgGoals = (entry?: StandingEntry) => {
    if (!entry || entry.gamesPlayed === 0) return '0.00';
    return (entry.goalsFor / entry.gamesPlayed).toFixed(2);
  };

  const avgConceded = (entry?: StandingEntry) => {
    if (!entry || entry.gamesPlayed === 0) return '0.00';
    return (entry.goalsAgainst / entry.gamesPlayed).toFixed(2);
  };

  const ppg = (entry?: StandingEntry) => {
    if (!entry || entry.gamesPlayed === 0) return '0.00';
    return (entry.points / entry.gamesPlayed).toFixed(2);
  };

  return (
    <div className="space-y-5">
      <SectionHeading title="FEATURED MATCH STATISTICAL PREVIEW" />

      <LeagueSelector value={league} onChange={setLeague} />

      {loading ? (
        <LoadingState label="Preparing statistical match previews..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadData()} />
      ) : matches.length === 0 || !activeMatch ? (
        <EmptyState
          title="No Upcoming Fixtures in This League"
          message="There are currently no upcoming fixtures scheduled in this league window to preview. Try selecting another competition above."
        />
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {matches.slice(0, 8).map((m) => {
              const selected = m.id === activeMatch.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedMatchId(m.id)}
                  className={`min-h-[42px] px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                    selected
                      ? 'bg-[#DDAA18] text-[#080808]'
                      : 'bg-[#292929] text-white/85 border border-[#DDAA18]/45 hover:border-[#DDAA18]'
                  }`}
                >
                  {m.home.team.abbreviation} vs {m.away.team.abbreviation}
                </button>
              );
            })}
          </div>

          <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between text-[11px] font-bold text-[#DDAA18] uppercase tracking-wider">
              <span>{activeMatch.leagueName}</span>
              <span>
                {new Date(activeMatch.date).toLocaleString(undefined, {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>

            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
              <div className="flex flex-col items-center text-center gap-2">
                <TeamLogo
                  src={activeMatch.home.team.logo}
                  alt={activeMatch.home.team.name}
                  sizeClass="w-12 h-12"
                />
                <p className="text-white font-bold text-sm leading-tight">
                  {activeMatch.home.team.shortName}
                </p>
                {homeStanding ? (
                  <span className="text-[11px] font-bold text-[#DDAA18]">
                    Rank #{homeStanding.rank} · {homeStanding.points} pts
                  </span>
                ) : null}
                {renderFormBadges(activeMatch.home.form)}
              </div>

              <div className="px-3 py-2 rounded-xl bg-[#080808] border border-[#DDAA18]/60 text-center">
                <span className="text-[#DDAA18] font-extrabold text-xs uppercase tracking-widest">
                  VS
                </span>
              </div>

              <div className="flex flex-col items-center text-center gap-2">
                <TeamLogo
                  src={activeMatch.away.team.logo}
                  alt={activeMatch.away.team.name}
                  sizeClass="w-12 h-12"
                />
                <p className="text-white font-bold text-sm leading-tight">
                  {activeMatch.away.team.shortName}
                </p>
                {awayStanding ? (
                  <span className="text-[11px] font-bold text-[#DDAA18]">
                    Rank #{awayStanding.rank} · {awayStanding.points} pts
                  </span>
                ) : null}
                {renderFormBadges(activeMatch.away.form)}
              </div>
            </div>
          </div>

          <div className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
              <BarChart3 className="w-4 h-4" />
              <span>Season Statistical Breakdown</span>
            </div>

            {[
              {
                label: 'Points Per Game',
                home: ppg(homeStanding),
                away: ppg(awayStanding),
              },
              {
                label: 'Goals Scored / Match',
                home: avgGoals(homeStanding),
                away: avgGoals(awayStanding),
              },
              {
                label: 'Goals Conceded / Match',
                home: avgConceded(homeStanding),
                away: avgConceded(awayStanding),
              },
              {
                label: 'Season Record (W-D-L)',
                home: homeStanding?.overallRecord || '—',
                away: awayStanding?.overallRecord || '—',
              },
              {
                label: 'Goal Difference',
                home:
                  homeStanding !== undefined
                    ? `${homeStanding.goalDifference > 0 ? '+' : ''}${homeStanding.goalDifference}`
                    : '—',
                away:
                  awayStanding !== undefined
                    ? `${awayStanding.goalDifference > 0 ? '+' : ''}${awayStanding.goalDifference}`
                    : '—',
              },
            ].map((row) => (
              <div
                key={row.label}
                className="grid grid-cols-[64px_1fr_64px] sm:grid-cols-[90px_1fr_90px] items-center py-2 border-b border-white/10 last:border-b-0 text-xs sm:text-sm"
              >
                <span className="font-mono font-bold text-white tabular-nums">
                  {row.home}
                </span>
                <span className="text-center text-[#DDAA18] font-semibold">
                  {row.label}
                </span>
                <span className="font-mono font-bold text-white text-right tabular-nums">
                  {row.away}
                </span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="bg-[#292929] border border-[#DDAA18]/50 rounded-2xl p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-[#DDAA18] font-bold text-xs uppercase tracking-wider">
                <TrendingUp className="w-4 h-4" />
                <span>Attacking Tempo</span>
              </div>
              <p className="text-white/85 text-xs leading-relaxed">
                {activeMatch.home.team.shortName} averages {avgGoals(homeStanding)} goals per
                match, while {activeMatch.away.team.shortName} averages {avgGoals(awayStanding)}{' '}
                goals across {awayStanding?.gamesPlayed ?? 0} league fixtures.
              </p>
            </div>

            <div className="bg-[#292929] border border-[#DDAA18]/50 rounded-2xl p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-[#DDAA18] font-bold text-xs uppercase tracking-wider">
                <Shield className="w-4 h-4" />
                <span>Defensive Profile</span>
              </div>
              <p className="text-white/85 text-xs leading-relaxed">
                {activeMatch.home.team.shortName} concedes {avgConceded(homeStanding)} goals
                per match compared to {avgConceded(awayStanding)} for{' '}
                {activeMatch.away.team.shortName}. Statistical preview only — no betting tips.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
