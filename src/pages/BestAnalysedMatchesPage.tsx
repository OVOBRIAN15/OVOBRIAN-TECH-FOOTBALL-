import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Layers,
  Plus,
  RefreshCw,
  ShieldCheck,
  Target,
} from 'lucide-react';
import { CollapsibleSection } from '../components/CollapsibleSection';
import { LeagueSelector } from '../components/LeagueSelector';
import { SectionHeading } from '../components/SectionHeading';
import { EmptyState, ErrorState, LoadingState } from '../components/StateFeedback';
import { TeamLogo } from '../components/TeamLogo';
import { useAppPublicConfig } from '../context/AppPublicConfigContext';
import { useBetSlip } from '../context/BetSlipContext';
import { fetchBestAnalysedMatches } from '../services/footballApi';
import type {
  BestAnalysedMatchesPayload,
  ConfidenceClassification,
  FootballMatch,
  SmartAnalysedMatch,
} from '../types/football';

interface BestAnalysedMatchesPageProps {
  refreshToken: number;
  onInspectMatch: (match: FootballMatch) => void;
}

type BestMarketFilter = 'all' | '1x2' | 'draws' | 'goals';

function getConfidenceTone(classification?: ConfidenceClassification): string {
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

function formatKickoff(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Scheduled';
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function isOneXTwoTip(tip?: string): boolean {
  const clean = String(tip || '').trim();
  return clean === 'TIP: Home Win' || clean === 'TIP: Away Win' || clean === 'TIP: Draw';
}

export function BestAnalysedMatchesPage({
  refreshToken,
  onInspectMatch,
}: BestAnalysedMatchesPageProps) {
  const { siteContent } = useAppPublicConfig();
  const { items: slipItems, hasSelection, toggleSelection, openSlip, registerMatchPool } =
    useBetSlip();
  const [league, setLeague] = useState<string>('all');
  const [marketFilter, setMarketFilter] = useState<BestMarketFilter>('all');
  const [payload, setPayload] = useState<BestAnalysedMatchesPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadBestMatches = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      fetchBestAnalysedMatches(league, signal)
        .then((res) => {
          setPayload(res);
          if (Array.isArray(res?.bestMatches) && res.bestMatches.length > 0) {
            registerMatchPool(res.bestMatches);
          }
        })
        .catch((err: any) => {
          if (err?.name === 'AbortError') return;
          setError(err?.message || 'Unable to load best analysed matches.');
        })
        .finally(() => {
          if (!signal?.aborted) setLoading(false);
        });
    },
    [league, registerMatchPool],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadBestMatches(controller.signal);
    return () => controller.abort();
  }, [loadBestMatches, refreshToken]);

  const qualified: SmartAnalysedMatch[] = useMemo(() => {
    const base = payload?.bestMatches ?? [];
    return base.filter((m) => {
      if (marketFilter === '1x2') return isOneXTwoTip(m.prediction?.tip);
      if (marketFilter === 'draws') {
        return String(m.prediction?.tip || '').includes('Draw') || Boolean(m.prediction?.drawAlert?.active);
      }
      if (marketFilter === 'goals') {
        const sec = m.prediction?.secondaryMarkets;
        return (sec?.btts?.prob ?? 0) >= 54 || (sec?.overUnder25?.prob ?? 0) >= 54;
      }
      return true;
    });
  }, [payload, marketFilter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <SectionHeading title="BEST MATCHES" />
        <div className="flex flex-wrap items-center gap-2">
          {siteContent.betSlipEnabled ? (
            <button
              type="button"
              onClick={openSlip}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer hover:brightness-105"
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span>Smart Slip{slipItems.length > 0 ? ` (${slipItems.length})` : ''}</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => loadBestMatches()}
            disabled={loading}
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#292929] border border-[#DDAA18]/60 text-[#DDAA18] font-bold text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer hover:bg-[#343434] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <LeagueSelector value={league} onChange={setLeague} includeAll />

      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {(
          [
            { id: 'all', label: 'All Qualified' },
            { id: '1x2', label: '1X2 (Home / Draw / Away)' },
            { id: 'draws', label: 'Draw Alerts (33%+)' },
            { id: 'goals', label: 'BTTS & O/U 2.5' },
          ] as const
        ).map((tab) => {
          const active = marketFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMarketFilter(tab.id)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 transition cursor-pointer ${
                active
                  ? 'bg-[#DDAA18] text-[#080808]'
                  : 'bg-[#292929] text-white/80 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <CollapsibleSection
        title="Match Summary"
        icon={<AlertTriangle className="w-4 h-4 text-[#DDAA18]" />}
        badge={!loading && !error && payload ? `${qualified.length} Picks` : undefined}
        tone="surface"
      >
        {!loading && !error && payload ? (
          <div className="grid grid-cols-3 gap-2.5">
            <div className="bg-[#292929] border border-[#DDAA18]/40 rounded-xl p-3">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-white/60">
                Fixtures Scanned
              </p>
              <p className="text-lg sm:text-xl font-extrabold text-white tabular-nums mt-0.5">
                {payload.totalAnalysed}
              </p>
            </div>
            <div className="bg-[#292929] border border-[#DDAA18]/40 rounded-xl p-3">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-white/60">
                Showing Picks
              </p>
              <p className="text-lg sm:text-xl font-extrabold text-[#43A842] tabular-nums mt-0.5">
                {qualified.length}
              </p>
            </div>
            <div className="bg-[#292929] border border-[#DDAA18]/40 rounded-xl p-3">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-white/60">
                Skipped (Thin Data)
              </p>
              <p className="text-lg sm:text-xl font-extrabold text-[#DDAA18] tabular-nums mt-0.5">
                {payload.insufficientCount}
              </p>
            </div>
          </div>
        ) : null}
        <p className="text-xs text-white/80 leading-relaxed">
          {payload?.disclaimer ||
            'Matches are ranked strictly by verified data completeness, multi-model agreement (Dixon-Coles Poisson, Elo ratings, and statistical form), and sample consistency—never by club reputation or low odds. All figures are probabilistic assessments and never guaranteed.'}
        </p>
      </CollapsibleSection>

      {loading ? (
        <LoadingState label="Running Poisson, Elo & form agreement checks across fixtures..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadBestMatches()} />
      ) : qualified.length === 0 ? (
        <EmptyState
          title="No Matching High-Agreement Fixtures"
          message="No upcoming fixtures matched this filter with minimum data completeness (>= 52%) and model agreement (>= 62%). Try switching to All Qualified or All Leagues."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {qualified.map((item, idx) => {
            const sa = item.smartAnalysis;
            const probs = item.prediction?.probabilities;
            const confLabel = sa?.confidenceLabel || item.prediction?.confidenceLabel;
            const agreement = sa?.modelAgreementPct ?? item.prediction?.modelAgreementPct;
            const completeness = sa?.dataCompletenessPct ?? item.prediction?.dataCompletenessPct;
            const eloDiff = item.prediction?.eloDiff;
            const drawAlert = item.prediction?.drawAlert;
            const sec = item.prediction?.secondaryMarkets;
            const confPct =
              typeof item.prediction?.confidence === 'number' ? item.prediction.confidence : 74;

            const primarySlipKey = `best-${item.leagueCode}-${item.id}`;
            const inSlipPrimary = hasSelection(primarySlipKey);
            const bttsSlipKey = `best-btts-${item.leagueCode}-${item.id}`;
            const o25SlipKey = `best-o25-${item.leagueCode}-${item.id}`;
            const inSlipBtts = hasSelection(bttsSlipKey);
            const inSlipO25 = hasSelection(o25SlipKey);

            return (
              <article
                key={`${item.leagueCode}-${item.id}`}
                onClick={() => onInspectMatch(item)}
                className="bg-[#292929] border-[1.5px] border-[#DDAA18]/65 hover:border-[#DDAA18] rounded-2xl p-4 space-y-3 transition-colors cursor-pointer flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono font-extrabold text-[#DDAA18] text-xs tabular-nums">
                        #{idx + 1}
                      </span>
                      <span className="font-bold text-white truncate">{item.leagueName}</span>
                      <span className="text-white/45">·</span>
                      <span className="text-white/75 tabular-nums whitespace-nowrap">
                        {formatKickoff(item.date)}
                      </span>
                    </div>

                    {confLabel ? (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-extrabold whitespace-nowrap ${getConfidenceTone(confLabel)}`}
                      >
                        <ShieldCheck className="w-3 h-3 shrink-0" />
                        <span>{confLabel}</span>
                      </span>
                    ) : null}
                  </div>

                  {drawAlert?.active ? (
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-200 bg-amber-500/15 border border-amber-400/45 rounded-lg px-2.5 py-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#DDAA18]" />
                      <span className="truncate">
                        Draw Alert · {drawAlert.drawPct}% Balanced Matchup
                      </span>
                    </div>
                  ) : null}

                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <TeamLogo
                        src={item.home.team.logo}
                        alt={item.home.team.name}
                        sizeClass="w-8 h-8 sm:w-9 sm:h-9"
                      />
                      <span className="text-white font-extrabold text-sm truncate">
                        {item.home.team.shortName}
                      </span>
                    </div>

                    <div className="px-3 py-1.5 rounded-xl bg-[#080808] border border-white/10 text-center shrink-0">
                      <p className="text-[10px] font-bold uppercase text-white/55">Projected</p>
                      <p className="font-mono font-extrabold text-sm text-[#DDAA18] tabular-nums">
                        {item.prediction?.projectedScore || 'vs'}
                      </p>
                    </div>

                    <div className="flex items-center justify-end gap-2.5 min-w-0">
                      <span className="text-white font-extrabold text-sm text-right truncate">
                        {item.away.team.shortName}
                      </span>
                      <TeamLogo
                        src={item.away.team.logo}
                        alt={item.away.team.name}
                        sizeClass="w-8 h-8 sm:w-9 sm:h-9"
                      />
                    </div>
                  </div>

                  {probs ? (
                    <div className="space-y-1.5">
                      <div className="h-2 rounded-full overflow-hidden flex bg-[#080808]">
                        <div className="h-full bg-[#43A842]" style={{ width: `${probs.home}%` }} />
                        <div className="h-full bg-[#DDAA18]" style={{ width: `${probs.draw}%` }} />
                        <div className="h-full bg-white/35" style={{ width: `${probs.away}%` }} />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/80 tabular-nums">
                        <span>
                          Home <strong className="text-white">{probs.home}%</strong> · Draw{' '}
                          <strong className="text-[#DDAA18]">{probs.draw}%</strong> · Away{' '}
                          <strong className="text-white">{probs.away}%</strong>
                        </span>
                        <span>
                          {typeof item.prediction?.expectedGoals === 'number'
                            ? `xG ${item.prediction.expectedGoals.toFixed(2)} · `
                            : ''}
                          BTTS {probs.btts}% · O2.5 {probs.over25}%
                        </span>
                      </div>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-white/75 border-t border-white/10 pt-2.5 tabular-nums">
                    {typeof completeness === 'number' ? (
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#43A842]" />
                        Data: <strong className="text-white">{completeness}%</strong>
                      </span>
                    ) : null}
                    {typeof agreement === 'number' ? (
                      <span className="inline-flex items-center gap-1">
                        <Target className="w-3.5 h-3.5 text-[#DDAA18]" />
                        Agreement: <strong className="text-white">{agreement}%</strong>
                      </span>
                    ) : null}
                    {typeof eloDiff === 'number' ? (
                      <span>
                        Elo Diff:{' '}
                        <strong className="text-white">
                          {eloDiff > 0 ? `+${eloDiff}` : eloDiff}
                        </strong>
                      </span>
                    ) : null}
                    {typeof sa?.smartScore === 'number' ? (
                      <span>
                        Score: <strong className="text-[#DDAA18]">{sa.smartScore}</strong>
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="space-y-2 pt-0.5">
                  {sec && siteContent.betSlipEnabled ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSelection({
                            key: bttsSlipKey,
                            matchId: item.id,
                            leagueCode: item.leagueCode,
                            leagueName: item.leagueName,
                            category: 'daily-free-tips',
                            categoryLabel: 'BTTS Market',
                            homeName: item.home.team.shortName,
                            awayName: item.away.team.shortName,
                            date: item.date,
                            tip: sec.btts.label,
                            odd: sec.btts.odd,
                            confidence: sec.btts.prob,
                            marketKind: 'btts',
                          });
                        }}
                        className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-bold tabular-nums inline-flex items-center gap-1 transition cursor-pointer ${
                          inSlipBtts
                            ? 'bg-[#DDAA18] text-[#080808] border-[#DDAA18]'
                            : 'bg-[#181818] text-white/85 border-white/15 hover:border-[#DDAA18]/60'
                        }`}
                      >
                        <span>{sec.btts.label.replace('TIP: ', '')}</span>
                        <span className="opacity-70">{sec.btts.prob}%</span>
                        <span className="font-extrabold">@{sec.btts.odd}</span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSelection({
                            key: o25SlipKey,
                            matchId: item.id,
                            leagueCode: item.leagueCode,
                            leagueName: item.leagueName,
                            category: 'daily-free-tips',
                            categoryLabel: 'O/U 2.5 Market',
                            homeName: item.home.team.shortName,
                            awayName: item.away.team.shortName,
                            date: item.date,
                            tip: sec.overUnder25.label,
                            odd: sec.overUnder25.odd,
                            confidence: sec.overUnder25.prob,
                            marketKind: 'over25',
                          });
                        }}
                        className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-bold tabular-nums inline-flex items-center gap-1 transition cursor-pointer ${
                          inSlipO25
                            ? 'bg-[#DDAA18] text-[#080808] border-[#DDAA18]'
                            : 'bg-[#181818] text-white/85 border-white/15 hover:border-[#DDAA18]/60'
                        }`}
                      >
                        <span>{sec.overUnder25.label.replace('TIP: ', '')}</span>
                        <span className="opacity-70">{sec.overUnder25.prob}%</span>
                        <span className="font-extrabold">@{sec.overUnder25.odd}</span>
                      </button>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="px-3 py-1.5 rounded-full bg-[#43A842] text-white font-extrabold text-xs whitespace-nowrap">
                        {item.prediction?.tip}
                      </span>
                      <span className="px-2.5 py-1.5 rounded-full bg-[#080808] border border-[#DDAA18]/60 text-[#DDAA18] font-extrabold text-xs tabular-nums">
                        {item.prediction?.odd}
                      </span>
                      {siteContent.betSlipEnabled ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSelection({
                              key: primarySlipKey,
                              matchId: item.id,
                              leagueCode: item.leagueCode,
                              leagueName: item.leagueName,
                              category: 'daily-free-tips',
                              categoryLabel: 'Best Match 1X2',
                              homeName: item.home.team.shortName,
                              awayName: item.away.team.shortName,
                              date: item.date,
                              tip: item.prediction?.tip || 'TIP: Home Win',
                              odd: item.prediction?.odd || '1.50',
                              confidence: confPct,
                              marketKind: 'primary',
                            });
                          }}
                          className={`min-h-[34px] px-2.5 py-1 rounded-full border text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition ${
                            inSlipPrimary
                              ? 'bg-[#DDAA18] text-[#080808] border-[#DDAA18]'
                              : 'bg-[#181818] text-white border-white/20 hover:border-[#DDAA18]'
                          }`}
                        >
                          {inSlipPrimary ? (
                            <Check className="w-3 h-3 stroke-[3]" />
                          ) : (
                            <Plus className="w-3 h-3 stroke-[2.8]" />
                          )}
                          <span>{inSlipPrimary ? 'In Slip' : 'Slip'}</span>
                        </button>
                      ) : null}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onInspectMatch(item);
                      }}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer hover:brightness-105"
                    >
                      <span>Analysis</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
