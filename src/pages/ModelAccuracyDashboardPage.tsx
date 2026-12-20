import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Database,
  History,
  RefreshCw,
  ShieldAlert,
  Trophy,
} from 'lucide-react';
import { LeagueSelector } from '../components/LeagueSelector';
import { SectionHeading } from '../components/SectionHeading';
import { EmptyState, ErrorState, LoadingState } from '../components/StateFeedback';
import { TeamLogo } from '../components/TeamLogo';
import { fetchModelPerformance, fetchStandings } from '../services/footballApi';
import type {
  BacktestPerformanceSummary,
  PageRoute,
  ProviderConfigurationStatus,
  StandingEntry,
} from '../types/football';

interface ModelAccuracyDashboardPageProps {
  refreshToken: number;
  onNavigate: (route: PageRoute) => void;
}

type DashboardTab = 'accuracy' | 'standings' | 'providers';

export function ModelAccuracyDashboardPage({
  refreshToken,
  onNavigate,
}: ModelAccuracyDashboardPageProps) {
  const [activeTab, setActiveTab] = useState<DashboardTab>('accuracy');
  const [performance, setPerformance] = useState<BacktestPerformanceSummary | null>(null);
  const [providers, setProviders] = useState<ProviderConfigurationStatus[]>([]);
  const [loadingPerf, setLoadingPerf] = useState(true);
  const [perfError, setPerfError] = useState<string | null>(null);

  const [standingsLeague, setStandingsLeague] = useState<string>('eng.1');
  const [standings, setStandings] = useState<StandingEntry[]>([]);
  const [loadingStandings, setLoadingStandings] = useState(false);
  const [standingsError, setStandingsError] = useState<string | null>(null);

  const loadPerformance = useCallback((signal?: AbortSignal) => {
    setLoadingPerf(true);
    setPerfError(null);
    fetchModelPerformance(signal)
      .then((res) => {
        setPerformance(res.performance);
        setProviders(res.providers);
      })
      .catch((err: any) => {
        if (err?.name === 'AbortError') return;
        setPerfError(err?.message || 'Unable to load model backtesting metrics.');
      })
      .finally(() => {
        if (!signal?.aborted) setLoadingPerf(false);
      });
  }, []);

  const loadStandings = useCallback(
    (signal?: AbortSignal) => {
      setLoadingStandings(true);
      setStandingsError(null);
      fetchStandings(standingsLeague, signal)
        .then((res) => setStandings(res.standings))
        .catch((err: any) => {
          if (err?.name === 'AbortError') return;
          setStandingsError(err?.message || 'Unable to load league standings.');
        })
        .finally(() => {
          if (!signal?.aborted) setLoadingStandings(false);
        });
    },
    [standingsLeague],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadPerformance(controller.signal);
    return () => controller.abort();
  }, [loadPerformance, refreshToken]);

  useEffect(() => {
    if (activeTab !== 'standings') return;
    const controller = new AbortController();
    loadStandings(controller.signal);
    return () => controller.abort();
  }, [activeTab, loadStandings, refreshToken]);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <SectionHeading title="MODEL ACCURACY & LEAGUE STATS" />
        <button
          type="button"
          onClick={() => {
            loadPerformance();
            if (activeTab === 'standings') loadStandings();
          }}
          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#292929] border border-[#DDAA18]/60 text-[#DDAA18] font-bold text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer hover:bg-[#343434]"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${loadingPerf || loadingStandings ? 'animate-spin' : ''}`}
          />
          <span>Refresh</span>
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2 bg-[#181818] p-1.5 rounded-2xl border border-[#DDAA18]/40">
        {(
          [
            { id: 'accuracy', label: 'Backtest & Accuracy', icon: Activity },
            { id: 'standings', label: 'League Stats', icon: Trophy },
            { id: 'providers', label: 'Data Sources', icon: Database },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[40px] px-2.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
                active
                  ? 'bg-[#DDAA18] text-[#080808]'
                  : 'text-white/80 hover:bg-[#292929] hover:text-[#DDAA18]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'accuracy' ? (
        loadingPerf ? (
          <LoadingState label="Computing Brier score, Log Loss & calibration bins..." />
        ) : perfError || !performance ? (
          <ErrorState
            message={perfError || 'Model performance metrics are unavailable.'}
            onRetry={() => loadPerformance()}
          />
        ) : (
          <div className="space-y-4">
            <section className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div className="bg-[#292929] border border-[#DDAA18]/45 rounded-xl p-3">
                <p className="text-[10px] font-bold uppercase text-white/60">Tracked</p>
                <p className="text-lg font-extrabold text-white tabular-nums mt-0.5">
                  {performance.totalTracked}
                </p>
                <p className="text-[10px] text-white/55 tabular-nums">
                  {performance.pendingPredictions} pending
                </p>
              </div>
              <div className="bg-[#292929] border border-[#DDAA18]/45 rounded-xl p-3">
                <p className="text-[10px] font-bold uppercase text-white/60">Settled</p>
                <p className="text-lg font-extrabold text-white tabular-nums mt-0.5">
                  {performance.settledPredictions}
                </p>
                <p className="text-[10px] text-white/55 tabular-nums">
                  {performance.correctPredictions}W / {performance.incorrectPredictions}L
                </p>
              </div>
              <div className="bg-[#292929] border border-[#DDAA18]/45 rounded-xl p-3">
                <p className="text-[10px] font-bold uppercase text-white/60">Accuracy</p>
                <p className="text-lg font-extrabold text-[#43A842] tabular-nums mt-0.5">
                  {performance.accuracyPct}%
                </p>
                <p className="text-[10px] text-white/55">Settled pre-match picks</p>
              </div>
              <div className="bg-[#292929] border border-[#DDAA18]/45 rounded-xl p-3">
                <p className="text-[10px] font-bold uppercase text-white/60">Brier Score</p>
                <p className="text-lg font-extrabold text-[#DDAA18] tabular-nums mt-0.5">
                  {performance.brierScore !== null ? performance.brierScore.toFixed(4) : '—'}
                </p>
                <p className="text-[10px] text-white/55">Lower is better (0–1)</p>
              </div>
              <div className="bg-[#292929] border border-[#DDAA18]/45 rounded-xl p-3 col-span-2 sm:col-span-1">
                <p className="text-[10px] font-bold uppercase text-white/60">Log Loss</p>
                <p className="text-lg font-extrabold text-[#DDAA18] tabular-nums mt-0.5">
                  {performance.logLoss !== null ? performance.logLoss.toFixed(4) : '—'}
                </p>
                <p className="text-[10px] text-white/55">Calibration penalty</p>
              </div>
            </section>

            <section className="bg-[#292929] border-[1.5px] border-[#DDAA18]/65 rounded-2xl p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#DDAA18]">
                  <BarChart3 className="w-4 h-4" />
                  <span>Machine Learning Calibration Status (70/30 Chronological Split)</span>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold uppercase ${
                    performance.mlStatus.trained
                      ? 'bg-[#43A842]/20 text-[#6EE76D] border border-[#43A842]/60'
                      : 'bg-amber-500/15 text-amber-300 border border-amber-400/50'
                  }`}
                >
                  {performance.mlStatus.trained ? 'ML Model Active' : 'Untrained (< 30 Settled)'}
                </span>
              </div>
              <p className="text-xs text-white/85 leading-relaxed">{performance.mlStatus.reason}</p>
              {performance.mlStatus.trained ? (
                <p className="text-xs text-[#DDAA18] font-bold tabular-nums">
                  Validation Accuracy: {performance.mlStatus.validationAccuracyPct ?? '—'}% ·
                  Validation Log Loss: {performance.mlStatus.validationLogLoss ?? '—'}
                </p>
              ) : null}
              <p className="text-[11px] text-white/60 leading-relaxed border-t border-white/10 pt-2">
                {performance.leakagePreventionNote}
              </p>
            </section>

            {performance.byModel.length > 0 ? (
              <section className="bg-[#292929] border-[1.5px] border-[#DDAA18]/65 rounded-2xl p-4 space-y-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#DDAA18]">
                  Model Performance Comparison
                </h3>
                <div className="space-y-2">
                  {performance.byModel.map((row) => (
                    <div
                      key={row.model}
                      className="bg-[#181818] border border-white/10 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-white font-extrabold">{row.model}</p>
                        <p className="text-white/60 text-[11px] mt-0.5">{row.note}</p>
                      </div>
                      <div className="flex items-center gap-3 tabular-nums shrink-0">
                        <span className="text-white/75">{row.evaluatedCount} matches</span>
                        <span className="font-extrabold text-[#43A842]">{row.accuracyPct}%</span>
                        {row.brierScore !== null ? (
                          <span className="text-[#DDAA18] font-bold">
                            Brier {row.brierScore.toFixed(3)}
                          </span>
                        ) : null}
                        {row.logLoss !== null ? (
                          <span className="text-white/75 font-semibold">
                            LL {row.logLoss.toFixed(3)}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            <section className="bg-[#292929] border-[1.5px] border-[#DDAA18]/65 rounded-2xl p-4 space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#DDAA18]">
                Probability Calibration Curve Bins
              </h3>
              <div className="space-y-2.5">
                {performance.calibrationBins.map((bin) => (
                  <div key={bin.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="text-white font-bold">{bin.label}</span>
                      <span className="text-white/75">
                        {bin.count === 0
                          ? 'No settled samples'
                          : `${bin.count} matches · Avg Pred ${bin.avgPredictedPct}% vs Actual ${bin.actualWinRatePct}%`}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#080808] overflow-hidden flex">
                      <div
                        className="h-full bg-[#DDAA18]"
                        style={{ width: `${bin.count > 0 ? bin.actualWinRatePct : 0}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <section className="bg-[#292929] border border-[#DDAA18]/50 rounded-2xl p-4 space-y-2.5">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#DDAA18]">
                  Accuracy by Market
                </h3>
                {performance.byMarket.length === 0 ? (
                  <p className="text-xs text-white/60">No settled predictions recorded yet.</p>
                ) : (
                  <div className="divide-y divide-white/10">
                    {performance.byMarket.map((item) => (
                      <div
                        key={item.key}
                        className="py-2 flex items-center justify-between gap-2 text-xs tabular-nums"
                      >
                        <span className="text-white font-semibold truncate">{item.label}</span>
                        <span className="shrink-0 font-bold text-white/85">
                          {item.correct}/{item.total}{' '}
                          <span className="text-[#43A842]">({item.accuracyPct}%)</span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="bg-[#292929] border border-[#DDAA18]/50 rounded-2xl p-4 space-y-2.5">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#DDAA18]">
                  Accuracy by Competition
                </h3>
                {performance.byCompetition.length === 0 ? (
                  <p className="text-xs text-white/60">No settled predictions recorded yet.</p>
                ) : (
                  <div className="divide-y divide-white/10">
                    {performance.byCompetition.map((item) => (
                      <div
                        key={item.key}
                        className="py-2 flex items-center justify-between gap-2 text-xs tabular-nums"
                      >
                        <span className="text-white font-semibold truncate">{item.label}</span>
                        <span className="shrink-0 font-bold text-white/85">
                          {item.correct}/{item.total}{' '}
                          <span className="text-[#DDAA18]">({item.accuracyPct}%)</span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {performance.byConfidence.length > 0 ? (
              <section className="bg-[#292929] border border-[#DDAA18]/50 rounded-2xl p-4 space-y-2.5">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#DDAA18]">
                  Accuracy by Confidence Tier
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {performance.byConfidence.map((tier) => (
                    <div
                      key={tier.key}
                      className="bg-[#181818] border border-white/10 rounded-xl p-3 text-xs tabular-nums"
                    >
                      <p className="text-white/75 font-bold">{tier.label}</p>
                      <p className="text-base font-extrabold text-[#DDAA18] mt-0.5">
                        {tier.accuracyPct}%
                      </p>
                      <p className="text-[11px] text-white/55">
                        {tier.correct}/{tier.total} settled
                        {tier.brierScore !== null ? ` · Brier ${tier.brierScore.toFixed(3)}` : ''}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => onNavigate('winning-history')}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs inline-flex items-center gap-2 whitespace-nowrap cursor-pointer hover:brightness-105"
              >
                <History className="w-4 h-4" />
                <span>Inspect Settled History Logs</span>
              </button>
            </div>
          </div>
        )
      ) : activeTab === 'standings' ? (
        <div className="space-y-4">
          <LeagueSelector value={standingsLeague} onChange={setStandingsLeague} />

          {loadingStandings ? (
            <LoadingState label="Loading live league table & points per game..." />
          ) : standingsError ? (
            <ErrorState message={standingsError} onRetry={() => loadStandings()} />
          ) : standings.length === 0 ? (
            <EmptyState
              title="No Standings Available"
              message="Competition standings could not be loaded for this tournament stage."
            />
          ) : (
            <div className="bg-[#292929] border-[1.5px] border-[#DDAA18]/70 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#181818] text-[#DDAA18] uppercase text-[10px] font-extrabold tracking-wider border-b border-white/10">
                      <th className="py-2.5 px-3">#</th>
                      <th className="py-2.5 px-2">Club</th>
                      <th className="py-2.5 px-2 text-right">MP</th>
                      <th className="py-2.5 px-2 text-right">W</th>
                      <th className="py-2.5 px-2 text-right">D</th>
                      <th className="py-2.5 px-2 text-right">L</th>
                      <th className="py-2.5 px-2 text-right">GF:GA</th>
                      <th className="py-2.5 px-2 text-right">GD</th>
                      <th className="py-2.5 px-2 text-right">PPG</th>
                      <th className="py-2.5 px-3 text-right">PTS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10 tabular-nums">
                    {standings.map((row) => {
                      const ppg =
                        typeof row.ppg === 'number'
                          ? row.ppg
                          : row.gamesPlayed > 0
                            ? row.points / row.gamesPlayed
                            : 0;
                      return (
                        <tr
                          key={`${row.rank}-${row.team.id || row.team.name}`}
                          className="hover:bg-white/5"
                        >
                          <td className="py-2.5 px-3 font-bold text-[#DDAA18]">{row.rank}</td>
                          <td className="py-2.5 px-2">
                            <div className="flex items-center gap-2 min-w-[140px]">
                              <TeamLogo
                                src={row.team.logo}
                                alt={row.team.name}
                                sizeClass="w-5 h-5"
                              />
                              <span className="font-bold text-white truncate max-w-[160px]">
                                {row.team.shortName || row.team.name}
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 px-2 text-right text-white/80">
                            {row.gamesPlayed}
                          </td>
                          <td className="py-2.5 px-2 text-right text-white/80">{row.wins}</td>
                          <td className="py-2.5 px-2 text-right text-white/80">{row.draws}</td>
                          <td className="py-2.5 px-2 text-right text-white/80">{row.losses}</td>
                          <td className="py-2.5 px-2 text-right text-white/80">
                            {row.goalsFor}:{row.goalsAgainst}
                          </td>
                          <td
                            className={`py-2.5 px-2 text-right font-bold ${
                              row.goalDifference > 0
                                ? 'text-[#43A842]'
                                : row.goalDifference < 0
                                  ? 'text-red-400'
                                  : 'text-white/70'
                            }`}
                          >
                            {row.goalDifference > 0
                              ? `+${row.goalDifference}`
                              : row.goalDifference}
                          </td>
                          <td className="py-2.5 px-2 text-right text-white/85">
                            {ppg.toFixed(2)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-extrabold text-[#DDAA18]">
                            {row.points}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="bg-[#181818] border border-[#DDAA18]/40 rounded-2xl p-3.5 text-xs text-white/80 leading-relaxed">
            All analytical telemetry engines below run automatically without external paid API tokens, combining multi-league fixture feeds, empirical L5 boxscore parsing, pre-match market consensus odds, and chronological walk-forward backtesting.
          </div>
          {providers.map((p) => (
            <div
              key={p.id}
              className="bg-[#292929] border-[1.5px] border-[#DDAA18]/55 rounded-2xl p-4 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-white">{p.name}</h3>
                  <p className="text-[11px] text-[#DDAA18]/85 font-semibold">{p.envVar}</p>
                </div>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold uppercase ${
                    p.configured
                      ? 'bg-[#43A842]/20 text-[#6EE76D] border border-[#43A842]/60'
                      : 'bg-white/10 text-white/70 border border-white/20'
                  }`}
                >
                  {p.configured ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <ShieldAlert className="w-3.5 h-3.5" />
                  )}
                  <span>{p.configured ? 'Active' : 'Standby'}</span>
                </span>
              </div>

              <p className="text-xs text-white/80 leading-relaxed">{p.statusNote}</p>

              <div className="flex flex-wrap gap-1.5 pt-1">
                {p.capabilities.map((cap) => (
                  <span
                    key={cap}
                    className="px-2 py-0.5 rounded-md bg-[#181818] border border-white/10 text-[11px] text-[#DDAA18] font-semibold"
                  >
                    {cap}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
