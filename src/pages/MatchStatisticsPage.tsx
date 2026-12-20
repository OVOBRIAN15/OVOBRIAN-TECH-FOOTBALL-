import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Cpu,
  History,
  Layers,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Table2,
  TrendingUp,
  Users,
} from 'lucide-react';
import { AttackDefenseRadarChart } from '../components/AttackDefenseRadarChart';
import { LeagueSelector } from '../components/LeagueSelector';
import { SectionHeading } from '../components/SectionHeading';
import { EmptyState, ErrorState, LoadingState } from '../components/StateFeedback';
import { TeamLogo } from '../components/TeamLogo';
import { useBetSlip } from '../context/BetSlipContext';
import {
  fetchFixtures,
  fetchMatchAnalysis,
  fetchMatchSummary,
} from '../services/footballApi';
import type {
  ConfidenceClassification,
  DeepMatchAnalysisPayload,
  FootballMatch,
  MatchSummaryDetail,
  TeamFormWindow,
} from '../types/football';

interface MatchStatisticsPageProps {
  refreshToken: number;
  initialMatch: FootballMatch | null;
}

type AnalysisTab = 'report' | 'comparison' | 'models' | 'form';
type FormHorizon = 'last5' | 'last10' | 'last15';

function getConfidenceStyle(classification?: ConfidenceClassification): string {
  switch (classification) {
    case 'High confidence':
      return 'bg-[#43A842]/20 text-[#6EE76D] border-[#43A842]/60';
    case 'Moderate confidence':
      return 'bg-[#DDAA18]/20 text-[#DDAA18] border-[#DDAA18]/60';
    case 'Low confidence':
      return 'bg-amber-500/15 text-amber-300 border-amber-400/50';
    case 'Insufficient evidence':
    default:
      return 'bg-red-500/15 text-red-300 border-red-400/50';
  }
}

function formatPct(val: number | null | undefined, suffix = '%'): string {
  return typeof val === 'number' && Number.isFinite(val) ? `${val}${suffix}` : 'Unavailable';
}

function formatNum(val: number | null | undefined, digits = 2): string {
  return typeof val === 'number' && Number.isFinite(val) ? val.toFixed(digits) : 'Unavailable';
}

export function MatchStatisticsPage({
  refreshToken,
  initialMatch,
}: MatchStatisticsPageProps) {
  const { hasSelection, toggleSelection } = useBetSlip();
  const [league, setLeague] = useState(initialMatch?.leagueCode || 'eng.1');
  const [matches, setMatches] = useState<FootballMatch[]>([]);
  const [selectedId, setSelectedId] = useState(initialMatch?.id || '');
  const [summary, setSummary] = useState<MatchSummaryDetail | null>(null);
  const [analysis, setAnalysis] = useState<DeepMatchAnalysisPayload | null>(null);
  const [loadingMatches, setLoadingMatches] = useState(true);
  const [loadingStats, setLoadingStats] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [statsRetryToken, setStatsRetryToken] = useState(0);
  const [activeTab, setActiveTab] = useState<AnalysisTab>('report');
  const [formHorizon, setFormHorizon] = useState<FormHorizon>('last5');

  const loadMatches = useCallback(
    (signal?: AbortSignal) => {
      setLoadingMatches(true);
      setError(null);
      Promise.allSettled([
        fetchFixtures(league, 'upcoming', signal),
        fetchFixtures(league, 'boxscores', signal),
      ])
        .then(([upcomingRes, boxRes]) => {
          if (signal?.aborted) return;
          const upList =
            upcomingRes.status === 'fulfilled' && Array.isArray(upcomingRes.value?.matches)
              ? upcomingRes.value.matches
              : [];
          const boxList =
            boxRes.status === 'fulfilled' && Array.isArray(boxRes.value?.matches)
              ? boxRes.value.matches
              : [];

          if (upcomingRes.status === 'rejected' && boxRes.status === 'rejected') {
            setError('Unable to load matches for this competition.');
            return;
          }

          const deduped = new Map<string, FootballMatch>();
          for (const m of [...upList, ...boxList]) {
            if (m?.id && !deduped.has(m.id)) {
              deduped.set(m.id, m);
            }
          }
          if (
            initialMatch &&
            initialMatch.leagueCode === league &&
            !deduped.has(initialMatch.id)
          ) {
            deduped.set(initialMatch.id, initialMatch);
          }

          const list = Array.from(deduped.values());
          setMatches(list);
          if (list.length > 0) {
            setSelectedId((prev) =>
              prev && list.some((m) => m.id === prev) ? prev : list[0].id,
            );
          } else {
            setSelectedId('');
            setSummary(null);
            setAnalysis(null);
          }
        })
        .catch((err: any) => {
          if (err?.name === 'AbortError') return;
          setError(err?.message || 'Unable to load competition fixtures.');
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

    Promise.allSettled([
      fetchMatchSummary(league, selectedId, controller.signal),
      fetchMatchAnalysis(league, selectedId, controller.signal),
    ])
      .then(([sumRes, anaRes]) => {
        if (controller.signal.aborted) return;
        const resolvedSummary = sumRes.status === 'fulfilled' ? sumRes.value : null;
        const resolvedAnalysis = anaRes.status === 'fulfilled' ? anaRes.value.analysis : null;
        if (!resolvedSummary && !resolvedAnalysis) {
          const msg =
            anaRes.status === 'rejected'
              ? anaRes.reason?.message
              : sumRes.status === 'rejected'
                ? sumRes.reason?.message
                : 'Unable to load detailed match analysis.';
          setStatsError(msg || 'Unable to load detailed match analysis.');
          return;
        }
        if (resolvedSummary) {
          setSummary(resolvedSummary);
        } else if (anaRes.status === 'fulfilled' && anaRes.value.match) {
          setSummary({
            match: anaRes.value.match,
            stats: [],
            keyEvents: [],
            homeLastFive: [],
            awayLastFive: [],
          });
        }
        setAnalysis(resolvedAnalysis);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingStats(false);
      });

    return () => controller.abort();
  }, [league, selectedId, refreshToken, statsRetryToken]);

  const activeMatch = summary?.match;
  const report = analysis?.report;

  return (
    <div className="space-y-5">
      <SectionHeading title="DEEP MATCH ANALYSIS & STATS" />

      <LeagueSelector value={league} onChange={setLeague} />

      {loadingMatches ? (
        <LoadingState label="Loading upcoming & recent matches..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadMatches()} />
      ) : matches.length === 0 ? (
        <EmptyState
          title={
            league === 'upl.ug'
              ? 'Uganda Premier League Live Feed Pending'
              : 'No Matches Available'
          }
          message={
            league === 'upl.ug'
              ? 'Uganda Premier League fixtures are published via Admin Custom Tips & Admin Booking Codes when live external coverage is inactive.'
              : 'No upcoming or recent matches were found for this competition window.'
          }
        />
      ) : (
        <div className="space-y-4">
          <div className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-3.5">
            <label
              htmlFor="stats-match-select"
              className="block text-[11px] font-extrabold text-[#DDAA18] uppercase tracking-wider mb-1.5"
            >
              Select Match for Deep Multi-Model Analysis
            </label>
            <select
              id="stats-match-select"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/60 text-white font-bold text-sm focus:outline-none focus:border-[#DDAA18]"
            >
              {matches.map((m) => {
                const isPre = m.status.state === 'pre';
                const tag = isPre
                  ? new Date(m.date).toLocaleString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: false,
                    })
                  : `${m.home.score}-${m.away.score} (${m.status.shortDetail || 'FT'})`;
                return (
                  <option key={m.id} value={m.id}>
                    {m.home.team.shortName} vs {m.away.team.shortName} · {tag}
                  </option>
                );
              })}
            </select>
          </div>

          {statsError ? (
            <ErrorState
              message={statsError}
              onRetry={() => setStatsRetryToken((n) => n + 1)}
            />
          ) : loadingStats || !activeMatch ? (
            <LoadingState label="Running L15 form, Home/Away splits, Elo, Poisson & H2H analysis..." />
          ) : (
            <>
              <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/75">
                  <span className="font-bold text-[#DDAA18] uppercase tracking-wider">
                    {activeMatch.leagueName}
                  </span>
                  {analysis ? (
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-extrabold ${getConfidenceStyle(
                        analysis.confidence.classification,
                      )}`}
                    >
                      <ShieldCheck className="w-3 h-3 shrink-0" />
                      <span>{analysis.confidence.classification}</span>
                    </span>
                  ) : null}
                </div>

                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                  <div className="flex flex-col items-center text-center gap-2">
                    <TeamLogo
                      src={activeMatch.home.team.logo}
                      alt={activeMatch.home.team.name}
                      sizeClass="w-11 h-11 sm:w-12 sm:h-12"
                    />
                    <span className="text-white font-bold text-xs sm:text-sm">
                      {activeMatch.home.team.shortName}
                    </span>
                    {analysis ? (
                      <span className="text-[11px] text-white/65 tabular-nums">
                        Elo {Math.round(analysis.elo.homeElo)}
                        {analysis.context.homeRank ? ` · #${analysis.context.homeRank}` : ''}
                      </span>
                    ) : null}
                  </div>

                  <div className="px-4 py-2 rounded-xl bg-[#080808] border border-[#DDAA18] text-center">
                    {activeMatch.status.state === 'pre' ? (
                      <>
                        <p className="font-mono font-extrabold text-lg sm:text-xl text-[#DDAA18] tabular-nums">
                          {analysis
                            ? `${analysis.expectedGoals.modelLambdaHome.toFixed(1)} : ${analysis.expectedGoals.modelLambdaAway.toFixed(1)}`
                            : 'VS'}
                        </p>
                        <p className="text-[10px] font-bold text-white/70 uppercase tracking-wider mt-0.5">
                          {analysis ? 'Projected xG' : 'Upcoming'}
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="font-mono font-extrabold text-xl sm:text-2xl text-[#DDAA18] tabular-nums">
                          {activeMatch.home.score} - {activeMatch.away.score}
                        </p>
                        <p className="text-[10px] font-bold text-white/70 uppercase tracking-wider mt-0.5">
                          {activeMatch.status.shortDetail || 'FT'}
                        </p>
                      </>
                    )}
                  </div>

                  <div className="flex flex-col items-center text-center gap-2">
                    <TeamLogo
                      src={activeMatch.away.team.logo}
                      alt={activeMatch.away.team.name}
                      sizeClass="w-11 h-11 sm:w-12 sm:h-12"
                    />
                    <span className="text-white font-bold text-xs sm:text-sm">
                      {activeMatch.away.team.shortName}
                    </span>
                    {analysis ? (
                      <span className="text-[11px] text-white/65 tabular-nums">
                        Elo {Math.round(analysis.elo.awayElo)}
                        {analysis.context.awayRank ? ` · #${analysis.context.awayRank}` : ''}
                      </span>
                    ) : null}
                  </div>
                </div>

                {analysis ? (
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/10 text-center tabular-nums">
                    <div>
                      <p className="text-[10px] font-bold uppercase text-white/55">
                        Model Prob
                      </p>
                      <p className="text-xs sm:text-sm font-extrabold text-white">
                        {analysis.confidence.modelProbabilityPct}%
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase text-white/55">
                        Agreement
                      </p>
                      <p className="text-xs sm:text-sm font-extrabold text-[#43A842]">
                        {analysis.confidence.modelAgreementPct}%
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase text-white/55">
                        Data Completeness
                      </p>
                      <p className="text-xs sm:text-sm font-extrabold text-[#DDAA18]">
                        {analysis.confidence.dataCompletenessPct}%
                      </p>
                    </div>
                  </div>
                ) : null}
              </div>

              {analysis ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-[#181818] p-1.5 rounded-2xl border border-[#DDAA18]/40">
                  {(
                    [
                      { id: 'report', label: 'Prediction Report', icon: CheckCircle2 },
                      { id: 'comparison', label: 'Team Comparison', icon: Table2 },
                      { id: 'models', label: 'Models & Markets', icon: Cpu },
                      { id: 'form', label: 'Form, H2H & Box', icon: History },
                    ] as const
                  ).map((t) => {
                    const Icon = t.icon;
                    const active = activeTab === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setActiveTab(t.id)}
                        className={`min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
                          active
                            ? 'bg-[#DDAA18] text-[#080808]'
                            : 'text-white/80 hover:bg-[#292929] hover:text-[#DDAA18]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {analysis && report && activeTab === 'report' ? (
                <div className="space-y-4">
                  <section className="bg-[#292929] border-[1.5px] border-[#DDAA18]/80 rounded-2xl p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                      <div>
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#DDAA18]">
                          Structured Prediction Report
                        </p>
                        <h3 className="text-base font-extrabold text-white mt-0.5">
                          {report.match}
                        </h3>
                        <p className="text-xs text-white/70">
                          {report.competition} ·{' '}
                          {new Date(report.matchDate).toLocaleString(undefined, {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </p>
                      </div>
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-extrabold ${
                          report.noPredictionRecommended
                            ? 'bg-red-500/20 text-red-300 border border-red-400/60'
                            : 'bg-[#43A842] text-white'
                        }`}
                      >
                        {report.predictedOutcome}
                      </span>
                    </div>

                    {report.noPredictionRecommended ? (
                      <div className="bg-red-500/10 border border-red-400/50 rounded-xl p-3 flex items-start gap-2.5 text-xs text-red-200">
                        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                        <p>
                          Available verified sample data is insufficient for a reliable edge. Per
                          analytical discipline, withholding an automated pick is recommended until
                          stronger evidence is available.
                        </p>
                      </div>
                    ) : null}

                    <div className="space-y-1.5">
                      <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#DDAA18]">
                        Win Probabilities (Calibrated Ensemble)
                      </p>
                      <div className="h-2.5 rounded-full overflow-hidden flex bg-[#080808]">
                        <div
                          className="h-full bg-[#43A842]"
                          style={{ width: `${report.winProbabilities.homePct}%` }}
                        />
                        <div
                          className="h-full bg-[#DDAA18]"
                          style={{ width: `${report.winProbabilities.drawPct}%` }}
                        />
                        <div
                          className="h-full bg-white/35"
                          style={{ width: `${report.winProbabilities.awayPct}%` }}
                        />
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-xs tabular-nums pt-1">
                        <div className="bg-[#181818] rounded-xl p-2 text-center">
                          <p className="text-white/60 text-[10px] uppercase font-bold">
                            Home Win
                          </p>
                          <p className="text-sm font-extrabold text-[#43A842]">
                            {report.winProbabilities.homePct}%
                          </p>
                        </div>
                        <div className="bg-[#181818] rounded-xl p-2 text-center">
                          <p className="text-white/60 text-[10px] uppercase font-bold">Draw</p>
                          <p className="text-sm font-extrabold text-[#DDAA18]">
                            {report.winProbabilities.drawPct}%
                          </p>
                        </div>
                        <div className="bg-[#181818] rounded-xl p-2 text-center">
                          <p className="text-white/60 text-[10px] uppercase font-bold">
                            Away Win
                          </p>
                          <p className="text-sm font-extrabold text-white">
                            {report.winProbabilities.awayPct}%
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="bg-[#181818] border border-white/10 rounded-xl p-3 space-y-1.5">
                        <p className="text-[11px] font-extrabold uppercase text-[#DDAA18]">
                          Expected Goals (Model λ{analysis.expectedGoals.providerXgAvailable ? ' & Shot-Quality xG' : ''})
                        </p>
                        <p className="text-sm font-extrabold text-white tabular-nums">
                          {activeMatch.home.team.shortName} {report.expectedGoals.home.toFixed(2)} —{' '}
                          {report.expectedGoals.away.toFixed(2)} {activeMatch.away.team.shortName}
                        </p>
                        {analysis.expectedGoals.providerXgAvailable &&
                        analysis.expectedGoals.providerXgHome !== null &&
                        analysis.expectedGoals.providerXgAway !== null ? (
                          <p className="text-xs font-bold text-[#6EE76D] tabular-nums">
                            L5 Shot-Quality xG: {analysis.expectedGoals.providerXgHome.toFixed(2)} vs{' '}
                            {analysis.expectedGoals.providerXgAway.toFixed(2)}
                          </p>
                        ) : null}
                        <p className="text-[11px] text-white/65">
                          {analysis.expectedGoals.note}
                        </p>
                      </div>

                      <div className="bg-[#181818] border border-white/10 rounded-xl p-3 space-y-1.5">
                        <p className="text-[11px] font-extrabold uppercase text-[#DDAA18]">
                          Top Possible Scorelines
                        </p>
                        <div className="space-y-1 text-xs tabular-nums">
                          {report.possibleScorelines.map((s) => (
                            <div key={s.score} className="flex items-center justify-between gap-2">
                              <span className="font-mono font-extrabold text-white">{s.score}</span>
                              <span className="text-white/65">{s.label}</span>
                              <span className="font-bold text-[#DDAA18]">{s.probabilityPct}%</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {analysis.valueEdge ? (
                      <div className="bg-[#181818] border border-[#DDAA18]/45 rounded-xl p-3 text-xs space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[11px] font-extrabold uppercase text-[#DDAA18] flex items-center gap-1.5">
                            <TrendingUp className="w-3.5 h-3.5" />
                            <span>Fair Odds & Market Value Edge</span>
                          </p>
                          {analysis.valueEdge.bestOutcome && analysis.valueEdge.edgePct !== null ? (
                            <span className="px-2 py-0.5 rounded bg-[#43A842]/20 text-[#6EE76D] font-extrabold text-[10px] uppercase tabular-nums">
                              +{analysis.valueEdge.edgePct}% Edge · {analysis.valueEdge.bestOutcome}
                            </span>
                          ) : null}
                        </div>
                        <p className="text-white/90 tabular-nums font-bold">
                          Model Fair Decimal Odds: Home {analysis.valueEdge.fairHomeOdd} · Draw{' '}
                          {analysis.valueEdge.fairDrawOdd} · Away {analysis.valueEdge.fairAwayOdd}
                        </p>
                        {analysis.externalMarketOdds.available ? (
                          <p className="text-white/75 tabular-nums">
                            {analysis.externalMarketOdds.provider}: Home{' '}
                            {analysis.externalMarketOdds.homeImpliedPct}% · Draw{' '}
                            {analysis.externalMarketOdds.drawImpliedPct}% · Away{' '}
                            {analysis.externalMarketOdds.awayImpliedPct}%
                          </p>
                        ) : null}
                        <p className="text-[11px] text-white/65">{analysis.valueEdge.summary}</p>
                      </div>
                    ) : null}

                    {analysis.goalkeeperRating || analysis.absenceImpact ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs tabular-nums">
                        {analysis.goalkeeperRating ? (
                          <div className="bg-[#181818] border border-white/10 rounded-xl p-3 space-y-1.5">
                            <p className="text-[11px] font-extrabold uppercase text-[#DDAA18]">
                              Goalkeeper Save & Clean-Sheet Rating
                            </p>
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <p className="font-bold text-white">{activeMatch.home.team.shortName}</p>
                                <p className="text-[11px] text-white/70">
                                  CS {analysis.goalkeeperRating.homeCleanSheetPct}% · GA{' '}
                                  {analysis.goalkeeperRating.homeAvgConceded}/g
                                  {analysis.goalkeeperRating.homeSavesPerGame !== null
                                    ? ` · Saves ${analysis.goalkeeperRating.homeSavesPerGame}/g`
                                    : ''}
                                </p>
                              </div>
                              <span className="px-2 py-1 rounded-lg bg-[#43A842]/20 text-[#6EE76D] font-extrabold">
                                {analysis.goalkeeperRating.homeRating}/100
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/5">
                              <div>
                                <p className="font-bold text-white">{activeMatch.away.team.shortName}</p>
                                <p className="text-[11px] text-white/70">
                                  CS {analysis.goalkeeperRating.awayCleanSheetPct}% · GA{' '}
                                  {analysis.goalkeeperRating.awayAvgConceded}/g
                                  {analysis.goalkeeperRating.awaySavesPerGame !== null
                                    ? ` · Saves ${analysis.goalkeeperRating.awaySavesPerGame}/g`
                                    : ''}
                                </p>
                              </div>
                              <span className="px-2 py-1 rounded-lg bg-[#DDAA18]/20 text-[#DDAA18] font-extrabold">
                                {analysis.goalkeeperRating.awayRating}/100
                              </span>
                            </div>
                          </div>
                        ) : null}

                        {analysis.absenceImpact ? (
                          <div className="bg-[#181818] border border-white/10 rounded-xl p-3 space-y-1.5">
                            <p className="text-[11px] font-extrabold uppercase text-[#DDAA18]">
                              Injury & Suspension Impact
                            </p>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-white font-bold">{activeMatch.home.team.shortName}</span>
                              <span className="px-2 py-0.5 rounded bg-white/10 text-white/85 uppercase text-[10px] font-extrabold">
                                {analysis.absenceImpact.homeSeverity} ({analysis.absenceImpact.homeCount})
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-white font-bold">{activeMatch.away.team.shortName}</span>
                              <span className="px-2 py-0.5 rounded bg-white/10 text-white/85 uppercase text-[10px] font-extrabold">
                                {analysis.absenceImpact.awaySeverity} ({analysis.absenceImpact.awayCount})
                              </span>
                            </div>
                            <p className="text-[11px] text-white/65">{analysis.absenceImpact.summary}</p>
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    <div className="space-y-2">
                      <p className="text-[11px] font-extrabold uppercase text-[#DDAA18]">
                        Key Additional Markets
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {report.additionalMarkets.map((m) => (
                          <div
                            key={`${m.market}-${m.selection}`}
                            className="bg-[#181818] border border-white/10 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs tabular-nums"
                          >
                            <div className="min-w-0">
                              <p className="text-white/60 text-[10px] font-bold uppercase">
                                {m.market}
                              </p>
                              <p className="text-white font-bold truncate">{m.selection}</p>
                            </div>
                            <span className="font-extrabold text-[#DDAA18] shrink-0">
                              {m.probabilityPct}%
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="bg-[#181818] border border-white/10 rounded-xl p-3 space-y-1.5">
                        <p className="text-[11px] font-extrabold uppercase text-[#43A842]">
                          Why This Prediction
                        </p>
                        <ul className="space-y-1 text-xs text-white/85 list-disc pl-4">
                          {report.whyThisPrediction.map((reason, idx) => (
                            <li key={idx}>{reason}</li>
                          ))}
                        </ul>
                      </div>

                      <div className="bg-[#181818] border border-white/10 rounded-xl p-3 space-y-1.5">
                        <p className="text-[11px] font-extrabold uppercase text-amber-300">
                          Key Risks & Uncertainties
                        </p>
                        <ul className="space-y-1 text-xs text-white/85 list-disc pl-4">
                          {report.risks.map((risk, idx) => (
                            <li key={idx}>{risk}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div className="bg-[#181818] border border-white/10 rounded-xl p-3 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[11px] font-extrabold uppercase text-[#DDAA18]">
                          Data Quality & Verification Log
                        </p>
                        <span className="text-white/75 font-bold tabular-nums">
                          {report.dataQuality.completenessPct}% Complete
                        </span>
                      </div>
                      <p className="text-white/80">
                        <strong className="text-white">Verified:</strong>{' '}
                        {report.dataQuality.verifiedData.join(' · ') || 'Match metadata'}
                      </p>
                      {report.dataQuality.unavailableData.length > 0 ? (
                        <p className="text-amber-200/85">
                          <strong className="text-amber-300">Unavailable (Not Fabricated):</strong>{' '}
                          {report.dataQuality.unavailableData.join(' · ')}
                        </p>
                      ) : null}
                      <p className="text-white/85 border-t border-white/10 pt-2 leading-relaxed">
                        <strong className="text-[#DDAA18]">Final Assessment:</strong>{' '}
                        {report.finalAssessment}
                      </p>
                      <p className="text-[11px] text-white/55">
                        {analysis.confidence.cautionNote}
                      </p>
                    </div>
                  </section>
                </div>
              ) : null}

              {analysis && activeTab === 'comparison' ? (
                <div className="space-y-4">
                  <AttackDefenseRadarChart
                    homeName={activeMatch.home.team.shortName}
                    awayName={activeMatch.away.team.shortName}
                    metrics={[
                      {
                        label: 'Attack',
                        homeScore: analysis.attackDefense.home.attackEfficiencyScore,
                        awayScore: analysis.attackDefense.away.attackEfficiencyScore,
                      },
                      {
                        label: 'Defense',
                        homeScore: analysis.attackDefense.home.defensiveStructureScore,
                        awayScore: analysis.attackDefense.away.defensiveStructureScore,
                      },
                      {
                        label: 'Clean Sheet',
                        homeScore: analysis.goalkeeperRating?.homeCleanSheetPct ?? analysis.markets.cleanSheet.home,
                        awayScore: analysis.goalkeeperRating?.awayCleanSheetPct ?? analysis.markets.cleanSheet.away,
                      },
                      {
                        label: 'GK Rating',
                        homeScore: analysis.goalkeeperRating?.homeRating ?? 65,
                        awayScore: analysis.goalkeeperRating?.awayRating ?? 65,
                      },
                      {
                        label: 'Form PPG',
                        homeScore: Math.min(98, Math.round((analysis.recentForm.home.last5.ppg / 3) * 100)),
                        awayScore: Math.min(98, Math.round((analysis.recentForm.away.last5.ppg / 3) * 100)),
                      },
                      {
                        label: 'Consistency',
                        homeScore: analysis.recentForm.home.last10.consistencyScore || 55,
                        awayScore: analysis.recentForm.away.last10.consistencyScore || 55,
                      },
                    ]}
                  />

                  <section className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl overflow-hidden">
                    <div className="px-4 py-3 border-b border-white/10 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#DDAA18]">
                      <Table2 className="w-4 h-4" />
                      <span>Automatic 8-Factor Team Comparison</span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-[#181818] text-[10px] font-extrabold uppercase tracking-wider text-[#DDAA18] border-b border-white/10">
                            <th className="py-2.5 px-3">Category</th>
                            <th className="py-2.5 px-3">{activeMatch.home.team.shortName}</th>
                            <th className="py-2.5 px-3">{activeMatch.away.team.shortName}</th>
                            <th className="py-2.5 px-3 text-right">Advantage</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/10 tabular-nums">
                          {analysis.comparisonTable.map((row) => (
                            <tr key={row.category} className="hover:bg-white/5">
                              <td className="py-2.5 px-3 font-bold text-white/90">
                                {row.category}
                              </td>
                              <td className="py-2.5 px-3 text-white/80">{row.homeValue}</td>
                              <td className="py-2.5 px-3 text-white/80">{row.awayValue}</td>
                              <td className="py-2.5 px-3 text-right font-extrabold">
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] uppercase ${
                                    row.advantage === 'home'
                                      ? 'bg-[#43A842]/20 text-[#6EE76D]'
                                      : row.advantage === 'away'
                                        ? 'bg-[#DDAA18]/20 text-[#DDAA18]'
                                        : row.advantage === 'even'
                                          ? 'bg-white/10 text-white/80'
                                          : 'bg-red-500/15 text-red-300'
                                  }`}
                                >
                                  {row.advantage === 'home'
                                    ? activeMatch.home.team.abbreviation || 'Home'
                                    : row.advantage === 'away'
                                      ? activeMatch.away.team.abbreviation || 'Away'
                                      : row.advantage === 'even'
                                        ? 'Even'
                                        : 'N/A'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <section className="bg-[#292929] border border-[#DDAA18]/55 rounded-2xl p-4 space-y-2.5">
                      <div className="flex items-center gap-2 text-xs font-extrabold uppercase text-[#DDAA18]">
                        <Users className="w-4 h-4" />
                        <span>Squad & Absences</span>
                      </div>
                      <p className="text-xs text-white/80">{analysis.squad.impactSummary}</p>
                      <div className="space-y-2 text-xs">
                        <div>
                          <p className="text-[11px] font-bold text-white">
                            {activeMatch.home.team.shortName} (Starters:{' '}
                            {analysis.squad.confirmedLineupsAvailable
                              ? analysis.squad.homeStarterCount
                              : 'Pending'}
                            )
                          </p>
                          {analysis.squad.homeAbsences.length === 0 ? (
                            <p className="text-white/60 text-[11px]">
                              {analysis.squad.injuriesDataAvailable
                                ? 'No reported absences.'
                                : 'Injury feed unavailable from provider.'}
                            </p>
                          ) : (
                            <ul className="text-[11px] text-amber-200 list-disc pl-4 mt-1">
                              {analysis.squad.homeAbsences.map((p, idx) => (
                                <li key={idx}>
                                  {p.name} ({p.status}) — {p.reason}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                        <div>
                          <p className="text-[11px] font-bold text-white">
                            {activeMatch.away.team.shortName} (Starters:{' '}
                            {analysis.squad.confirmedLineupsAvailable
                              ? analysis.squad.awayStarterCount
                              : 'Pending'}
                            )
                          </p>
                          {analysis.squad.awayAbsences.length === 0 ? (
                            <p className="text-white/60 text-[11px]">
                              {analysis.squad.injuriesDataAvailable
                                ? 'No reported absences.'
                                : 'Injury feed unavailable from provider.'}
                            </p>
                          ) : (
                            <ul className="text-[11px] text-amber-200 list-disc pl-4 mt-1">
                              {analysis.squad.awayAbsences.map((p, idx) => (
                                <li key={idx}>
                                  {p.name} ({p.status}) — {p.reason}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    </section>

                    <section className="bg-[#292929] border border-[#DDAA18]/55 rounded-2xl p-4 space-y-2.5">
                      <div className="flex items-center gap-2 text-xs font-extrabold uppercase text-[#DDAA18]">
                        <Layers className="w-4 h-4" />
                        <span>Tactical & Match Context</span>
                      </div>
                      <div className="space-y-1.5 text-xs text-white/85 tabular-nums">
                        <p>
                          Formations:{' '}
                          <strong className="text-white">
                            {analysis.tactical.homeFormation || 'Undisclosed'} vs{' '}
                            {analysis.tactical.awayFormation || 'Undisclosed'}
                          </strong>
                        </p>
                        {analysis.tactical.homePossessionAvg !== null &&
                        analysis.tactical.awayPossessionAvg !== null ? (
                          <p>
                            Possession Avg:{' '}
                            <strong className="text-white">
                              {analysis.tactical.homePossessionAvg}% vs{' '}
                              {analysis.tactical.awayPossessionAvg}%
                            </strong>
                          </p>
                        ) : null}
                        <p>
                          Rest Days:{' '}
                          <strong className="text-white">
                            {analysis.context.homeRestDays ?? '—'}d vs{' '}
                            {analysis.context.awayRestDays ?? '—'}d
                          </strong>{' '}
                          (14d fixtures: {analysis.context.homeMatchesLast14d ?? '—'} vs{' '}
                          {analysis.context.awayMatchesLast14d ?? '—'})
                        </p>
                        <p>
                          Venue:{' '}
                          <strong className="text-white">
                            {analysis.context.venue || 'Confirmed Match Venue'}
                          </strong>
                        </p>
                      </div>
                      {analysis.tactical.tacticalNotes.length > 0 ? (
                        <ul className="space-y-1 text-[11px] text-white/80 list-disc pl-4 border-t border-white/10 pt-2">
                          {analysis.tactical.tacticalNotes.map((note, idx) => (
                            <li key={`tac-${idx}`}>{note}</li>
                          ))}
                        </ul>
                      ) : null}
                      {analysis.context.motivationNotes.length > 0 ? (
                        <ul className="space-y-1 text-[11px] text-white/75 list-disc pl-4 border-t border-white/10 pt-2">
                          {analysis.context.motivationNotes.map((note, idx) => (
                            <li key={idx}>{note}</li>
                          ))}
                        </ul>
                      ) : null}
                    </section>
                  </div>

                  <section className="bg-[#292929] border border-[#DDAA18]/55 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-[#DDAA18]">
                        Shot-Quality, Efficiency & Half Splits (L5 Boxscores)
                      </span>
                      <span className="text-[11px] text-white/65">
                        {analysis.expectedGoals.shotQualityAvailable
                          ? 'Empirical telemetry verified'
                          : 'Pending boxscore feed'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs tabular-nums">
                      {[
                        {
                          label: activeMatch.home.team.shortName,
                          xgFor: analysis.expectedGoals.providerXgHome,
                          xgAg: analysis.expectedGoals.providerXgAgainstHome,
                          shots: analysis.expectedGoals.homeShotsPerGame,
                          sot: analysis.expectedGoals.homeShotsOnTargetPerGame,
                          conv: analysis.expectedGoals.homeShotConversionPct,
                          atk: analysis.attackDefense.home,
                        },
                        {
                          label: activeMatch.away.team.shortName,
                          xgFor: analysis.expectedGoals.providerXgAway,
                          xgAg: analysis.expectedGoals.providerXgAgainstAway,
                          shots: analysis.expectedGoals.awayShotsPerGame,
                          sot: analysis.expectedGoals.awayShotsOnTargetPerGame,
                          conv: analysis.expectedGoals.awayShotConversionPct,
                          atk: analysis.attackDefense.away,
                        },
                      ].map((team) => (
                        <div
                          key={team.label}
                          className="bg-[#181818] border border-white/10 rounded-xl p-3 space-y-1.5"
                        >
                          <p className="font-extrabold text-[#DDAA18]">{team.label}</p>
                          <p className="text-white/85">
                            Shots / SOT per game:{' '}
                            <strong className="text-white">
                              {formatNum(team.shots, 1)} / {formatNum(team.sot, 1)}
                            </strong>{' '}
                            · Conversion:{' '}
                            <strong className="text-[#6EE76D]">
                              {formatPct(team.conv)}
                            </strong>
                          </p>
                          <p className="text-white/75">
                            Shot-Quality xG / xGA:{' '}
                            <strong className="text-white">
                              {formatNum(team.xgFor)} / {formatNum(team.xgAg)}
                            </strong>
                          </p>
                          <p className="text-white/70">
                            Scoring Timing (1H / 2H):{' '}
                            <strong className="text-white">
                              {formatPct(team.atk.firstHalfGoalSharePct)} /{' '}
                              {formatPct(team.atk.secondHalfGoalSharePct)}
                            </strong>{' '}
                            · Attack Index {team.atk.attackEfficiencyScore}/100
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              ) : null}

              {analysis && activeTab === 'models' ? (
                <div className="space-y-4">
                  <section className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#DDAA18]">
                        <Cpu className="w-4 h-4" />
                        <span>Multi-Model Ensemble Breakdown</span>
                      </div>
                      <span className="text-xs font-bold text-white/75 tabular-nums">
                        Agreement {analysis.ensemble.modelAgreementPct}% · Uncertainty{' '}
                        {analysis.ensemble.uncertaintyPct}%
                      </span>
                    </div>

                    <div className="space-y-2 text-xs tabular-nums">
                      {[
                        {
                          name: 'Model 1: Dixon-Coles Poisson Matrix',
                          weight: analysis.ensemble.poisson.weight,
                          h: Math.round(analysis.ensemble.poisson.pHome * 100),
                          d: Math.round(analysis.ensemble.poisson.pDraw * 100),
                          a: Math.round(analysis.ensemble.poisson.pAway * 100),
                          detail: `λ ${analysis.ensemble.poisson.lambdaHome.toFixed(2)} vs ${analysis.ensemble.poisson.lambdaAway.toFixed(2)}`,
                        },
                        {
                          name: 'Model 2: Chronological Elo Rating System',
                          weight: analysis.ensemble.elo.weight,
                          h: Math.round(analysis.ensemble.elo.pHome * 100),
                          d: Math.round(analysis.ensemble.elo.pDraw * 100),
                          a: Math.round(analysis.ensemble.elo.pAway * 100),
                          detail: `${Math.round(analysis.ensemble.elo.homeElo)} vs ${Math.round(analysis.ensemble.elo.awayElo)} (+${analysis.elo.homeAdvantageApplied} HFA)`,
                        },
                        {
                          name: 'Model 3: Expected Goals (xG) Model',
                          weight: analysis.ensemble.expectedGoalsModel.weight,
                          h:
                            analysis.ensemble.expectedGoalsModel.pHome !== null
                              ? Math.round(analysis.ensemble.expectedGoalsModel.pHome * 100)
                              : null,
                          d:
                            analysis.ensemble.expectedGoalsModel.pDraw !== null
                              ? Math.round(analysis.ensemble.expectedGoalsModel.pDraw * 100)
                              : null,
                          a:
                            analysis.ensemble.expectedGoalsModel.pAway !== null
                              ? Math.round(analysis.ensemble.expectedGoalsModel.pAway * 100)
                              : null,
                          detail: analysis.ensemble.expectedGoalsModel.reason,
                        },
                        {
                          name: 'Model 4: Statistical Form Model',
                          weight: analysis.ensemble.statisticalForm.weight,
                          h: Math.round(analysis.ensemble.statisticalForm.pHome * 100),
                          d: Math.round(analysis.ensemble.statisticalForm.pDraw * 100),
                          a: Math.round(analysis.ensemble.statisticalForm.pAway * 100),
                          detail: `Form Index ${analysis.statisticalForm.homeScore} vs ${analysis.statisticalForm.awayScore}`,
                        },
                        {
                          name: 'Model 5: Chronological ML Logistic Regression',
                          weight: analysis.ensemble.machineLearning.weight,
                          h:
                            analysis.ensemble.machineLearning.pHome !== null
                              ? Math.round(analysis.ensemble.machineLearning.pHome * 100)
                              : null,
                          d:
                            analysis.ensemble.machineLearning.pDraw !== null
                              ? Math.round(analysis.ensemble.machineLearning.pDraw * 100)
                              : null,
                          a:
                            analysis.ensemble.machineLearning.pAway !== null
                              ? Math.round(analysis.ensemble.machineLearning.pAway * 100)
                              : null,
                          detail: analysis.ensemble.machineLearning.reason,
                        },
                      ].map((m) => (
                        <div
                          key={m.name}
                          className="bg-[#181818] border border-white/10 rounded-xl p-3 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-extrabold text-white">{m.name}</span>
                            <span className="px-2 py-0.5 rounded bg-[#DDAA18]/15 text-[#DDAA18] font-bold text-[11px]">
                              Weight {Math.round(m.weight * 100)}%
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/75">
                            <span>{m.detail}</span>
                            {m.h !== null ? (
                              <span className="font-bold text-white">
                                {m.h}% / {m.d}% / {m.a}%
                              </span>
                            ) : (
                              <span className="text-amber-300 font-semibold">Inactive</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-4 space-y-3">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#DDAA18]">
                      17 Independent Market Probabilities
                    </h3>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs tabular-nums">
                      <div className="bg-[#181818] border border-white/10 rounded-xl p-3 space-y-1">
                        <p className="text-[#DDAA18] font-bold uppercase text-[10px]">
                          Full-Time 1X2 & Double Chance
                        </p>
                        <p className="text-white">
                          1X2: {analysis.markets.oneXTwo.home}% / {analysis.markets.oneXTwo.draw}% /{' '}
                          {analysis.markets.oneXTwo.away}%
                        </p>
                        <p className="text-white/75">
                          1X: {analysis.markets.doubleChance.oneX}% · X2:{' '}
                          {analysis.markets.doubleChance.xTwo}% · 12:{' '}
                          {analysis.markets.doubleChance.oneTwo}%
                        </p>
                      </div>

                      <div className="bg-[#181818] border border-white/10 rounded-xl p-3 space-y-1">
                        <p className="text-[#DDAA18] font-bold uppercase text-[10px]">
                          Over / Under & BTTS
                        </p>
                        <p className="text-white">
                          O1.5 {analysis.markets.overUnder.over15}% · O2.5{' '}
                          {analysis.markets.overUnder.over25}% · U2.5{' '}
                          {analysis.markets.overUnder.under25}% · O3.5{' '}
                          {analysis.markets.overUnder.over35}%
                        </p>
                        <p className="text-white/75">
                          BTTS Yes: {analysis.markets.btts.yes}% · No: {analysis.markets.btts.no}%
                        </p>
                      </div>

                      <div className="bg-[#181818] border border-white/10 rounded-xl p-3 space-y-1">
                        <p className="text-[#DDAA18] font-bold uppercase text-[10px]">
                          Team Totals & To Score
                        </p>
                        <p className="text-white">
                          Home To Score: {analysis.markets.teamToScore.homeYes}% · O1.5:{' '}
                          {analysis.markets.teamTotals.homeOver15}%
                        </p>
                        <p className="text-white/75">
                          Away To Score: {analysis.markets.teamToScore.awayYes}% · O1.5:{' '}
                          {analysis.markets.teamTotals.awayOver15}%
                        </p>
                      </div>

                      <div className="bg-[#181818] border border-white/10 rounded-xl p-3 space-y-1">
                        <p className="text-[#DDAA18] font-bold uppercase text-[10px]">
                          First & Second Half Markets
                        </p>
                        <p className="text-white">
                          1H Result: H {analysis.markets.firstHalfResult.home}% · D{' '}
                          {analysis.markets.firstHalfResult.draw}% · A{' '}
                          {analysis.markets.firstHalfResult.away}%
                        </p>
                        <p className="text-white/75">
                          1H O0.5: {analysis.markets.firstHalfGoals.over05}% · 2H O0.5:{' '}
                          {analysis.markets.secondHalfGoals.over05}%
                        </p>
                      </div>

                      <div className="bg-[#181818] border border-white/10 rounded-xl p-3 space-y-1">
                        <p className="text-[#DDAA18] font-bold uppercase text-[10px]">
                          Draw No Bet & Asian Handicap
                        </p>
                        <p className="text-white">
                          DNB Home: {analysis.markets.drawNoBet.home}% · Away:{' '}
                          {analysis.markets.drawNoBet.away}%
                        </p>
                        <p className="text-white/75">
                          AH {analysis.markets.asianHandicap.line}: Home{' '}
                          {analysis.markets.asianHandicap.homeCoverProb}% · Away{' '}
                          {analysis.markets.asianHandicap.awayCoverProb}%
                        </p>
                      </div>

                      <div className="bg-[#181818] border border-white/10 rounded-xl p-3 space-y-1">
                        <p className="text-[#DDAA18] font-bold uppercase text-[10px]">
                          Corners & Cards Markets
                        </p>
                        <p
                          className={
                            analysis.markets.corners.available
                              ? 'text-white'
                              : 'text-amber-200/90 text-[11px]'
                          }
                        >
                          Corners:{' '}
                          {analysis.markets.corners.available
                            ? `Exp ${analysis.markets.corners.expectedTotal} · Over 8.5: ${analysis.markets.corners.over85Prob ?? '—'}%`
                            : analysis.markets.corners.reason}
                        </p>
                        <p
                          className={
                            analysis.markets.cards.available
                              ? 'text-white/75'
                              : 'text-amber-200/90 text-[11px]'
                          }
                        >
                          Cards:{' '}
                          {analysis.markets.cards.available
                            ? `Exp ${analysis.markets.cards.expectedTotal} · Over 3.5: ${analysis.markets.cards.over35Prob ?? '—'}%`
                            : analysis.markets.cards.reason}
                        </p>
                      </div>
                      <div className="bg-[#181818] border border-white/10 rounded-xl p-3 space-y-1">
                        <p className="text-[#DDAA18] font-bold uppercase text-[10px]">
                          1X2 & Over/Under 2.5 Combos
                        </p>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {[
                            { tip: 'TIP: Home & Over 2.5', label: '1 & O2.5', prob: analysis.markets.combo1x2Ou25?.homeOver25 ?? 22 },
                            { tip: 'TIP: Home & Under 2.5', label: '1 & U2.5', prob: analysis.markets.combo1x2Ou25?.homeUnder25 ?? 18 },
                            { tip: 'TIP: Draw & Under 2.5', label: 'X & U2.5', prob: analysis.markets.combo1x2Ou25?.drawUnder25 ?? 16 },
                            { tip: 'TIP: Away & Over 2.5', label: '2 & O2.5', prob: analysis.markets.combo1x2Ou25?.awayOver25 ?? 18 },
                            { tip: 'TIP: Away & Under 2.5', label: '2 & U2.5', prob: analysis.markets.combo1x2Ou25?.awayUnder25 ?? 14 },
                          ].map((opt) => {
                            const odd = Math.max(1.4, Math.min(8.5, 93 / Math.max(12, opt.prob))).toFixed(2);
                            const selKey = `${activeMatch.leagueCode}-${activeMatch.id}-${opt.tip}`;
                            const added = hasSelection(selKey);
                            return (
                              <button
                                key={opt.tip}
                                type="button"
                                onClick={() =>
                                  toggleSelection({
                                    key: selKey,
                                    matchId: activeMatch.id,
                                    leagueCode: activeMatch.leagueCode,
                                    leagueName: activeMatch.leagueName,
                                    category: 'daily-free-tips',
                                    categoryLabel: 'Match Analysis',
                                    homeName: activeMatch.home.team.shortName,
                                    awayName: activeMatch.away.team.shortName,
                                    date: activeMatch.date,
                                    tip: opt.tip,
                                    odd,
                                    confidence: opt.prob,
                                    marketKind: 'combo',
                                  })
                                }
                                className={`px-2 py-1 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 cursor-pointer ${
                                  added
                                    ? 'bg-[#43A842] border-[#43A842] text-white'
                                    : 'bg-[#080808] border-[#DDAA18]/40 text-white hover:border-[#DDAA18]'
                                }`}
                              >
                                <Plus className="w-3 h-3" />
                                <span>{opt.label} {opt.prob}%</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="bg-[#181818] border border-white/10 rounded-xl p-3 space-y-1">
                        <p className="text-[#DDAA18] font-bold uppercase text-[10px]">
                          Win Either Half & Clean Sheet
                        </p>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {[
                            { tip: 'TIP: Home Win Either Half', label: 'H Win Either Half', prob: analysis.markets.winEitherHalf?.home ?? 55 },
                            { tip: 'TIP: Away Win Either Half', label: 'A Win Either Half', prob: analysis.markets.winEitherHalf?.away ?? 45 },
                            { tip: 'TIP: Home Clean Sheet (Yes)', label: 'H Clean Sheet', prob: analysis.markets.cleanSheet?.home ?? 34 },
                            { tip: 'TIP: Away Clean Sheet (Yes)', label: 'A Clean Sheet', prob: analysis.markets.cleanSheet?.away ?? 26 },
                          ].map((opt) => {
                            const odd = Math.max(1.25, Math.min(6.0, 93 / Math.max(15, opt.prob))).toFixed(2);
                            const selKey = `${activeMatch.leagueCode}-${activeMatch.id}-${opt.tip}`;
                            const added = hasSelection(selKey);
                            return (
                              <button
                                key={opt.tip}
                                type="button"
                                onClick={() =>
                                  toggleSelection({
                                    key: selKey,
                                    matchId: activeMatch.id,
                                    leagueCode: activeMatch.leagueCode,
                                    leagueName: activeMatch.leagueName,
                                    category: 'daily-free-tips',
                                    categoryLabel: 'Match Analysis',
                                    homeName: activeMatch.home.team.shortName,
                                    awayName: activeMatch.away.team.shortName,
                                    date: activeMatch.date,
                                    tip: opt.tip,
                                    odd,
                                    confidence: opt.prob,
                                    marketKind: 'special',
                                  })
                                }
                                className={`px-2 py-1 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 cursor-pointer ${
                                  added
                                    ? 'bg-[#43A842] border-[#43A842] text-white'
                                    : 'bg-[#080808] border-[#DDAA18]/40 text-white hover:border-[#DDAA18]'
                                }`}
                              >
                                <Plus className="w-3 h-3" />
                                <span>{opt.label} {opt.prob}%</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="bg-[#181818] border border-white/10 rounded-xl p-3 space-y-1">
                        <p className="text-[#DDAA18] font-bold uppercase text-[10px]">
                          Multigoals & Score Group Ranges
                        </p>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {[
                            { tip: 'TIP: Multigoals 1-3', label: '1-3 Goals', prob: analysis.markets.multigoals?.range1to3 ?? 70 },
                            { tip: 'TIP: Multigoals 2-4', label: '2-4 Goals', prob: analysis.markets.multigoals?.range2to4 ?? 64 },
                            { tip: 'TIP: Score Group 0-1 Goals', label: '0-1 Goals', prob: analysis.markets.scoreGroups?.low01 ?? 28 },
                            { tip: 'TIP: Score Group 2-3 Goals', label: '2-3 Goals', prob: analysis.markets.scoreGroups?.mid23 ?? 48 },
                            { tip: 'TIP: Score Group 4+ Goals', label: '4+ Goals', prob: analysis.markets.scoreGroups?.high4Plus ?? 24 },
                          ].map((opt) => {
                            const odd = Math.max(1.25, Math.min(5.5, 93 / Math.max(15, opt.prob))).toFixed(2);
                            const selKey = `${activeMatch.leagueCode}-${activeMatch.id}-${opt.tip}`;
                            const added = hasSelection(selKey);
                            return (
                              <button
                                key={opt.tip}
                                type="button"
                                onClick={() =>
                                  toggleSelection({
                                    key: selKey,
                                    matchId: activeMatch.id,
                                    leagueCode: activeMatch.leagueCode,
                                    leagueName: activeMatch.leagueName,
                                    category: 'daily-free-tips',
                                    categoryLabel: 'Match Analysis',
                                    homeName: activeMatch.home.team.shortName,
                                    awayName: activeMatch.away.team.shortName,
                                    date: activeMatch.date,
                                    tip: opt.tip,
                                    odd,
                                    confidence: opt.prob,
                                    marketKind: 'goals',
                                  })
                                }
                                className={`px-2 py-1 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 cursor-pointer ${
                                  added
                                    ? 'bg-[#43A842] border-[#43A842] text-white'
                                    : 'bg-[#080808] border-[#DDAA18]/40 text-white hover:border-[#DDAA18]'
                                }`}
                              >
                                <Plus className="w-3 h-3" />
                                <span>{opt.label} {opt.prob}%</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="bg-[#181818] border border-white/10 rounded-xl p-3 space-y-1">
                        <p className="text-[#DDAA18] font-bold uppercase text-[10px]">
                          First Half 1X2 & First Goal Team
                        </p>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {[
                            { tip: 'TIP: 1st Half Home Win', label: '1H Home', prob: analysis.markets.firstHalfResult.home },
                            { tip: 'TIP: 1st Half Draw', label: '1H Draw', prob: analysis.markets.firstHalfResult.draw },
                            { tip: 'TIP: 1st Half Away Win', label: '1H Away', prob: analysis.markets.firstHalfResult.away },
                            { tip: 'TIP: First Goal: Home', label: '1st Goal H', prob: analysis.markets.firstGoalTeam?.home ?? 48 },
                            { tip: 'TIP: First Goal: Away', label: '1st Goal A', prob: analysis.markets.firstGoalTeam?.away ?? 42 },
                          ].map((opt) => {
                            const odd = Math.max(1.45, Math.min(6.0, 93 / Math.max(15, opt.prob))).toFixed(2);
                            const selKey = `${activeMatch.leagueCode}-${activeMatch.id}-${opt.tip}`;
                            const added = hasSelection(selKey);
                            return (
                              <button
                                key={opt.tip}
                                type="button"
                                onClick={() =>
                                  toggleSelection({
                                    key: selKey,
                                    matchId: activeMatch.id,
                                    leagueCode: activeMatch.leagueCode,
                                    leagueName: activeMatch.leagueName,
                                    category: 'daily-free-tips',
                                    categoryLabel: 'Match Analysis',
                                    homeName: activeMatch.home.team.shortName,
                                    awayName: activeMatch.away.team.shortName,
                                    date: activeMatch.date,
                                    tip: opt.tip,
                                    odd,
                                    confidence: opt.prob,
                                    marketKind: '1h',
                                  })
                                }
                                className={`px-2 py-1 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 cursor-pointer ${
                                  added
                                    ? 'bg-[#43A842] border-[#43A842] text-white'
                                    : 'bg-[#080808] border-[#DDAA18]/40 text-white hover:border-[#DDAA18]'
                                }`}
                              >
                                <Plus className="w-3 h-3" />
                                <span>{opt.label} {opt.prob}%</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="bg-[#181818] border border-white/10 rounded-xl p-3 space-y-2">
                      <p className="text-[#DDAA18] font-bold uppercase text-[10px]">
                        Top Exact Score Matrix Probabilities
                      </p>
                      <div className="flex flex-wrap gap-2 tabular-nums text-xs">
                        {analysis.markets.correctScoreTop.map((cs) => (
                          <span
                            key={cs.score}
                            className="px-2.5 py-1 rounded-lg bg-[#080808] border border-[#DDAA18]/40 text-white font-bold"
                          >
                            {cs.score} · {cs.probabilityPct}% ({cs.fairOdd})
                          </span>
                        ))}
                      </div>
                    </div>
                  </section>
                </div>
              ) : null}

              {(!analysis || activeTab === 'form') ? (
                <div className="space-y-4">
                  {analysis ? (
                    <>
                      <section className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#DDAA18]">
                            <History className="w-4 h-4" />
                            <span>Multi-Window Form (L5 / L10 / L15)</span>
                          </div>
                          <div className="flex items-center gap-1 bg-[#181818] p-1 rounded-xl">
                            {(
                              [
                                { id: 'last5', label: 'L5' },
                                { id: 'last10', label: 'L10' },
                                { id: 'last15', label: 'L15' },
                              ] as const
                            ).map((h) => (
                              <button
                                key={h.id}
                                type="button"
                                onClick={() => setFormHorizon(h.id)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                                  formHorizon === h.id
                                    ? 'bg-[#DDAA18] text-[#080808]'
                                    : 'text-white/75 hover:text-white'
                                }`}
                              >
                                {h.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs tabular-nums">
                          {[
                            {
                              name: activeMatch.home.team.shortName,
                              win: analysis.recentForm.home[formHorizon] as TeamFormWindow,
                              splits: analysis.homeAway.home,
                              modeLabel: 'At Home',
                              modePct: analysis.homeAway.home.homeWinPct,
                              modeGf: analysis.homeAway.home.homeAvgGf,
                              modeGa: analysis.homeAway.home.homeAvgGa,
                            },
                            {
                              name: activeMatch.away.team.shortName,
                              win: analysis.recentForm.away[formHorizon] as TeamFormWindow,
                              splits: analysis.homeAway.away,
                              modeLabel: 'Away',
                              modePct: analysis.homeAway.away.awayWinPct,
                              modeGf: analysis.homeAway.away.awayAvgGf,
                              modeGa: analysis.homeAway.away.awayAvgGa,
                            },
                          ].map((side) => (
                            <div
                              key={side.name}
                              className="bg-[#181818] border border-white/10 rounded-xl p-3 space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-extrabold text-[#DDAA18]">{side.name}</span>
                                <span className="font-mono font-bold text-white">
                                  {side.win.formString || '—'}
                                </span>
                              </div>
                              <p className="text-white/85">
                                {side.win.matches} matches: {side.win.wins}W-{side.win.draws}D-
                                {side.win.losses}L · {side.win.ppg.toFixed(2)} PPG (Weighted{' '}
                                {side.win.weightedPpg.toFixed(2)})
                              </p>
                              <p className="text-white/70">
                                GF/GA: {side.win.avgGf.toFixed(2)} / {side.win.avgGa.toFixed(2)} ·
                                CS {side.win.cleanSheetRate}% · FTS {side.win.failedToScoreRate}%
                              </p>
                              <p className="text-white/70">
                                Consistency {side.win.consistencyScore}% · {side.modeLabel} Win{' '}
                                {formatPct(side.modePct)} ({formatNum(side.modeGf)} GF /{' '}
                                {formatNum(side.modeGa)} GA)
                              </p>
                            </div>
                          ))}
                        </div>
                      </section>

                      <section className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-4 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold uppercase tracking-wider text-[#DDAA18]">
                            Head-to-Head Analysis
                          </span>
                          {analysis.headToHead.available ? (
                            <span className="text-xs font-bold text-white/80 tabular-nums">
                              {analysis.headToHead.totalMeetings} Meetings · Avg Goals{' '}
                              {analysis.headToHead.avgGoals} · BTTS {analysis.headToHead.bttsPct}%
                            </span>
                          ) : null}
                        </div>
                        <p className="text-xs text-white/75">{analysis.headToHead.note}</p>
                        {analysis.headToHead.matches.length > 0 ? (
                          <div className="divide-y divide-white/10 text-xs tabular-nums">
                            {analysis.headToHead.matches.slice(0, 8).map((h2h, idx) => (
                              <div
                                key={`${h2h.date}-${idx}`}
                                className="py-2 flex items-center justify-between gap-2"
                              >
                                <span className="text-white/60 shrink-0">
                                  {new Date(h2h.date).toLocaleDateString()}
                                </span>
                                <span className="text-white font-semibold truncate text-right">
                                  {h2h.homeName} {h2h.homeScore}-{h2h.awayScore} {h2h.awayName}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </section>
                    </>
                  ) : null}

                  {summary && summary.stats.length > 0 ? (
                    <div className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-4 space-y-3.5">
                      <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
                        <BarChart3 className="w-4 h-4" />
                        <span>Match Boxscore Metrics</span>
                      </div>

                      {summary.stats.map((row) => {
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
                              <span className="text-[#DDAA18] font-bold text-xs">{row.label}</span>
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
                      })}
                    </div>
                  ) : (
                    <div className="bg-[#292929] border border-white/10 rounded-2xl p-4 text-xs text-white/70 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-[#DDAA18] shrink-0" />
                      <span>
                        Live boxscore metrics become available once the match kicks off or finishes.
                      </span>
                    </div>
                  )}

                  {summary && summary.keyEvents.length > 0 ? (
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
                </div>
              ) : null}
            </>
          )}
        </div>
      )}
    </div>
  );
}
