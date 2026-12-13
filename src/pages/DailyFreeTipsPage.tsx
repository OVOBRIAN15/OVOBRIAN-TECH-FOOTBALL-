import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckSquare,
  Clock,
  Flag,
  Flame,
  Pin,
  Plus,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { GlobalAnnouncementsBanner } from '../components/GlobalAnnouncementsBanner';
import { SUPPORTED_LEAGUES } from '../config/appConfig';
import { useBetSlip } from '../context/BetSlipContext';
import { fetchFixtures } from '../services/footballApi';
import type { FootballMatch, TipCategory } from '../types/football';

interface DailyFreeTipsPageProps {
  refreshToken: number;
  onInspectMatch: (match: FootballMatch) => void;
  category?: TipCategory;
  tagLabel?: string;
  rightLabel?: string;
}

function CountryFlag({ code }: { code: FootballMatch['countryCode'] }) {
  switch (code) {
    case 'GB':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="16" fill="#012169" />
          <path d="M0 0L24 16M24 0L0 16" stroke="#FFFFFF" strokeWidth="2.8" />
          <path d="M0 0L24 16M24 0L0 16" stroke="#C8102E" strokeWidth="1.4" />
          <path d="M12 0V16M0 8H24" stroke="#FFFFFF" strokeWidth="4.4" />
          <path d="M12 0V16M0 8H24" stroke="#C8102E" strokeWidth="2.4" />
        </svg>
      );
    case 'ES':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="16" fill="#C60B1E" />
          <rect y="4" width="24" height="8" fill="#FFC400" />
        </svg>
      );
    case 'IT':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="8" height="16" fill="#009246" />
          <rect x="8" width="8" height="16" fill="#FFFFFF" />
          <rect x="16" width="8" height="16" fill="#CE2B37" />
        </svg>
      );
    case 'DE':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="5.33" fill="#000000" />
          <rect y="5.33" width="24" height="5.34" fill="#DD0000" />
          <rect y="10.67" width="24" height="5.33" fill="#FFCE00" />
        </svg>
      );
    case 'FR':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="8" height="16" fill="#0055A4" />
          <rect x="8" width="8" height="16" fill="#FFFFFF" />
          <rect x="16" width="8" height="16" fill="#EF4135" />
        </svg>
      );
    case 'SA':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="16" fill="#006C35" />
          <path d="M5 10H19" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M7 6.5H17" stroke="#FFFFFF" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );
    case 'NL':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="5.33" fill="#AE1C28" />
          <rect y="5.33" width="24" height="5.34" fill="#FFFFFF" />
          <rect y="10.67" width="24" height="5.33" fill="#21468B" />
        </svg>
      );
    case 'PT':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="9.5" height="16" fill="#006600" />
          <rect x="9.5" width="14.5" height="16" fill="#FF0000" />
          <circle cx="9.5" cy="8" r="2.8" fill="#FFCC00" />
        </svg>
      );
    case 'US':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="16" fill="#B22234" />
          <rect y="2.5" width="24" height="2" fill="#FFFFFF" />
          <rect y="6.5" width="24" height="2" fill="#FFFFFF" />
          <rect y="10.5" width="24" height="2" fill="#FFFFFF" />
          <rect width="11" height="9" fill="#3C3B6E" />
        </svg>
      );
    case 'EU':
    default:
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="16" fill="#003399" />
          <circle cx="12" cy="8" r="4.2" fill="none" stroke="#FFCC00" strokeWidth="1.4" strokeDasharray="1.5 2" />
        </svg>
      );
  }
}

function formatDayKey(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Upcoming';
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const yyyy = dt.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function formatTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '--:--';
  return dt.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function DailyFreeTipsPage({
  refreshToken,
  onInspectMatch,
  category = 'daily-free-tips',
  tagLabel = 'Free Tip',
  rightLabel = 'FREE TIPS',
}: DailyFreeTipsPageProps) {
  const { items: slipItems, hasSelection, toggleSelection } = useBetSlip();
  const [matches, setMatches] = useState<FootballMatch[]>([]);
  const [filter, setFilter] = useState<'all' | 'upcoming' | 'ended'>('all');
  const [leagueFilter, setLeagueFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTips = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      fetchFixtures('all', 'tips', signal, category)
        .then((res) => {
          setMatches(Array.isArray(res?.matches) ? res.matches : []);
        })
        .catch((err: any) => {
          if (err?.name === 'AbortError') return;
          setMatches([]);
          setError(err?.message || 'Unable to load daily football tips.');
        })
        .finally(() => {
          if (!signal?.aborted) setLoading(false);
        });
    },
    [category],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadTips(controller.signal);
    return () => controller.abort();
  }, [loadTips, refreshToken]);

  const availableLeagueOptions = useMemo(() => {
    const present = new Set(matches.map((m) => m.leagueCode));
    return SUPPORTED_LEAGUES.filter((l) => present.has(l.code));
  }, [matches]);

  const filteredMatches = useMemo(() => {
    return matches.filter((m) => {
      if (filter === 'upcoming' && m.status.state === 'post') return false;
      if (filter === 'ended' && m.status.state !== 'post') return false;
      if (leagueFilter !== 'all' && m.leagueCode !== leagueFilter) return false;
      return true;
    });
  }, [matches, filter, leagueFilter]);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, FootballMatch[]>();
    for (const m of filteredMatches) {
      const key = formatDayKey(m.date);
      const list = map.get(key) ?? [];
      list.push(m);
      map.set(key, list);
    }
    return Array.from(map.entries()).map(([date, list]) => {
      const sortedList = [...list].sort((a, b) => {
        const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
        if (pinDiff !== 0) return pinDiff;
        const confDiff = (b.prediction?.confidence ?? 0) - (a.prediction?.confidence ?? 0);
        if (confDiff !== 0) return confDiff;
        return Date.parse(a.date) - Date.parse(b.date);
      });
      const totalValue = sortedList
        .slice(0, 3)
        .reduce((acc, item) => acc * (parseFloat(item.prediction?.odd || '1.40') || 1.4), 1);
      return {
        date,
        totalOdds: totalValue.toFixed(2),
        tips: sortedList,
      };
    });
  }, [filteredMatches]);

  return (
    <div
      className={`min-h-[calc(100vh-3.5rem)] sm:min-h-[calc(100vh-4rem)] bg-[#3FA33E] px-3 sm:px-6 pt-3 ${
        slipItems.length > 0 ? 'pb-24' : 'pb-10'
      }`}
    >
      <div className="max-w-2xl mx-auto space-y-4">
        <GlobalAnnouncementsBanner compact />
        <div className="bg-[#268427] p-1.5 rounded-2xl space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-1">
              {(
                [
                  { id: 'all', label: 'All Matches' },
                  { id: 'upcoming', label: 'Coming' },
                  { id: 'ended', label: 'Ended' },
                ] as const
              ).map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`flex-1 min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                      active
                        ? 'bg-white text-[#268427] shadow-xs'
                        : 'text-white/90 hover:bg-white/10'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => loadTips()}
              aria-label="Refresh tips"
              className="min-w-[38px] min-h-[38px] rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {availableLeagueOptions.length > 1 ? (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 px-0.5">
              <button
                type="button"
                onClick={() => setLeagueFilter('all')}
                className={`px-3 py-1 rounded-full text-[11px] font-extrabold whitespace-nowrap shrink-0 transition cursor-pointer ${
                  leagueFilter === 'all'
                    ? 'bg-[#FFA81D] text-white'
                    : 'bg-white/15 text-white/90 hover:bg-white/25'
                }`}
              >
                All Leagues
              </button>
              {availableLeagueOptions.map((lg) => {
                const active = leagueFilter === lg.code;
                return (
                  <button
                    key={lg.code}
                    type="button"
                    onClick={() => setLeagueFilter(lg.code)}
                    className={`px-3 py-1 rounded-full text-[11px] font-extrabold whitespace-nowrap shrink-0 transition cursor-pointer ${
                      active
                        ? 'bg-[#FFA81D] text-white'
                        : 'bg-white/15 text-white/90 hover:bg-white/25'
                    }`}
                  >
                    {lg.shortName}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>

        {loading ? (
          <div className="space-y-3" role="status">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="bg-white rounded-2xl p-4 animate-pulse space-y-3"
              >
                <div className="h-3 w-40 bg-gray-200 rounded" />
                <div className="h-5 w-full bg-gray-200 rounded" />
                <div className="flex justify-between">
                  <div className="h-7 w-24 bg-gray-200 rounded-full" />
                  <div className="h-7 w-16 bg-gray-200 rounded-full" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="bg-white rounded-2xl p-5 text-center space-y-3">
            <p className="text-[#111827] font-bold text-sm">{error}</p>
            <button
              type="button"
              onClick={() => loadTips()}
              className="px-5 py-2 rounded-full bg-[#43A842] text-white font-extrabold text-xs uppercase cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : groupedByDate.length === 0 ? (
          <div className="bg-white rounded-2xl p-6 text-center space-y-2">
            <p className="text-[#111827] font-extrabold text-base">
              {filter === 'ended' ? 'No Finished Predictions Yet' : 'No Matches Available'}
            </p>
            <p className="text-gray-600 text-xs leading-relaxed">
              {filter === 'ended'
                ? 'Predicted upcoming matches will appear here with their final score and WOON or X outcome as soon as they end.'
                : 'Switch tabs or tap refresh to check the latest fixtures.'}
            </p>
          </div>
        ) : (
          groupedByDate.map((group) => (
            <section
              key={group.date}
              className="bg-[#268427] rounded-2xl p-3 sm:p-4 space-y-3 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-white font-extrabold text-base sm:text-lg tracking-wide tabular-nums">
                  {group.date}
                </span>
                <span className="bg-[#FFA81D] text-white font-extrabold text-xs sm:text-sm px-4 py-1.5 rounded-full shadow-xs tabular-nums">
                  Total: {group.totalOdds}
                </span>
              </div>

              <div className="space-y-3">
                {group.tips.map((item) => {
                  const isEnded = item.status.state === 'post';
                  const isLive = item.status.state === 'in';
                  const isWon = isEnded && item.prediction?.outcome === 'won';
                  const isLost = isEnded && item.prediction?.outcome === 'lost';
                  const confidencePct =
                    typeof item.prediction?.confidence === 'number'
                      ? item.prediction.confidence
                      : 75;
                  const slipKey = `${category}-${item.leagueCode}-${item.id}`;
                  const inSlip = hasSelection(slipKey);

                  return (
                    <article
                      key={`${item.leagueCode}-${item.id}`}
                      onClick={() => {
                        if (isEnded || isLive) onInspectMatch(item);
                      }}
                      className={`bg-white rounded-2xl px-3.5 py-3.5 sm:px-4 sm:py-4 shadow-sm space-y-3.5 ${
                        isEnded || isLive ? 'cursor-pointer hover:bg-gray-50 transition-colors' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-[#6B7280] font-medium">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="uppercase font-semibold tracking-tight text-[#4B5563] truncate">
                            {item.country}
                          </span>
                          <CountryFlag code={item.countryCode} />
                          <span className="tabular-nums text-[#6B7280] ml-0.5 shrink-0">
                            {formatTime(item.date)}
                          </span>
                          <span className="text-[#6B7280] ml-0.5 truncate">{tagLabel}</span>
                          {item.pinned ? (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#FFA81D]/15 text-[#D97706] font-extrabold text-[10px] uppercase shrink-0">
                              <Pin className="w-2.5 h-2.5" />
                              <span>Pinned</span>
                            </span>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#6B7280] uppercase">
                            <Flag className="w-3.5 h-3.5 text-[#EF4444] fill-[#EF4444]" />
                            <span>{rightLabel}</span>
                          </span>
                          {isWon ? (
                            <span
                              aria-label="Prediction won"
                              className="w-6 h-6 rounded-full bg-[#43A842] flex items-center justify-center shrink-0"
                            >
                              <Check className="w-3.5 h-3.5 text-white stroke-[3]" />
                            </span>
                          ) : isLost ? (
                            <span
                              aria-label="Prediction missed"
                              className="w-6 h-6 rounded-full bg-[#DC2626] flex items-center justify-center shrink-0"
                            >
                              <X className="w-3.5 h-3.5 text-white stroke-[3]" />
                            </span>
                          ) : (
                            <span
                              aria-label="Pending"
                              className="w-6 h-6 rounded-full bg-[#FFA81D] flex items-center justify-center shrink-0"
                            >
                              <Clock className="w-3.5 h-3.5 text-white stroke-[2.5]" />
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2">
                        <p className="text-[#111827] font-extrabold text-[14px] sm:text-base leading-tight pt-0.5">
                          {item.home.team.shortName}
                        </p>

                        <div className="flex flex-col items-center gap-1">
                          {isEnded || isLive ? (
                            <span className="font-mono font-extrabold text-xs text-[#111827] bg-gray-100 px-2.5 py-0.5 rounded-md tabular-nums">
                              {item.home.score} - {item.away.score}{' '}
                              {isLive ? `(${item.status.shortDetail})` : 'FT'}
                            </span>
                          ) : null}

                          {isWon ? (
                            <span className="inline-flex items-center gap-1 bg-[#F1F3F5] text-[#111827] font-extrabold text-[11px] sm:text-xs px-2.5 py-1 rounded-lg whitespace-nowrap">
                              <CheckSquare className="w-3.5 h-3.5 text-[#43A842] shrink-0" />
                              <span>WOON</span>
                              <Flame className="w-3.5 h-3.5 text-[#F97316] fill-[#F97316] shrink-0" />
                              <CheckSquare className="w-3.5 h-3.5 text-[#43A842] shrink-0" />
                            </span>
                          ) : isLost ? (
                            <span className="inline-flex items-center gap-1 bg-[#FEE2E2] text-[#DC2626] font-extrabold text-xs px-3 py-1 rounded-lg whitespace-nowrap">
                              <X className="w-3.5 h-3.5 stroke-[3]" />
                              <span>X</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center justify-center bg-[#F1F3F5] text-[#6B7280] font-bold text-xs px-3 py-1 rounded-lg whitespace-nowrap">
                              {isLive ? 'LIVE' : 'Pending'}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-col items-end gap-1 min-w-0 pt-0.5">
                          <p className="text-[#111827] font-extrabold text-[14px] sm:text-base leading-tight text-right">
                            {item.away.team.shortName}
                          </p>
                          <span
                            className={`inline-flex items-center gap-1 font-extrabold text-[10px] sm:text-[11px] px-2 py-0.5 rounded-full tabular-nums ${
                              confidencePct >= 70
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : confidencePct >= 50
                                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                  : 'bg-slate-100 text-slate-700 border border-slate-200'
                            }`}
                          >
                            <ShieldCheck className="w-3 h-3 shrink-0" />
                            <span>{confidencePct}% Conf</span>
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span className="inline-flex items-center justify-center text-center leading-tight bg-[#43A842] text-white font-bold text-xs sm:text-sm px-4 py-1.5 rounded-full min-w-[100px]">
                          {item.prediction?.tip || 'TIP: Home Win'}
                        </span>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {!isEnded ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleSelection({
                                  key: slipKey,
                                  matchId: item.id,
                                  leagueCode: item.leagueCode,
                                  leagueName: item.leagueName,
                                  category,
                                  categoryLabel: tagLabel,
                                  homeName: item.home.team.shortName,
                                  awayName: item.away.team.shortName,
                                  date: item.date,
                                  tip: item.prediction?.tip || 'TIP: Home Win',
                                  odd: item.prediction?.odd || '1.40',
                                  confidence: confidencePct,
                                });
                              }}
                              aria-label={inSlip ? 'Remove from custom slip' : 'Add to custom slip'}
                              className={`inline-flex items-center gap-1 font-extrabold text-[11px] px-2.5 py-1.5 rounded-full border transition cursor-pointer ${
                                inSlip
                                  ? 'bg-[#080808] text-[#DDAA18] border-[#080808]'
                                  : 'bg-gray-100 text-[#111827] border-gray-300 hover:bg-gray-200'
                              }`}
                            >
                              {inSlip ? (
                                <Check className="w-3 h-3 stroke-[3]" />
                              ) : (
                                <Plus className="w-3 h-3 stroke-[2.8]" />
                              )}
                              <span>{inSlip ? 'In Slip' : 'Slip'}</span>
                            </button>
                          ) : null}

                          <span className="inline-flex items-center justify-center bg-[#FFA81D] text-white font-extrabold text-sm px-4 py-1.5 rounded-full min-w-[66px] tabular-nums shrink-0">
                            {item.prediction?.odd || '1.40'}
                          </span>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  );
}
