import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Layers,
  RefreshCw,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import { CollapsibleSection } from '../components/CollapsibleSection';
import { SectionHeading } from '../components/SectionHeading';
import { EmptyState, ErrorState, LoadingState } from '../components/StateFeedback';
import { TeamLogo } from '../components/TeamLogo';
import { useBetSlip } from '../context/BetSlipContext';
import { fetchFixtures } from '../services/footballApi';
import type { FootballMatch, PageRoute, SlipSelection } from '../types/football';

interface TicketBuilderPageProps {
  refreshToken: number;
  onOpenStats: (match: FootballMatch) => void;
  onNavigate: (route: PageRoute) => void;
}

type TicketPresetId = 'safe-treble' | 'smart-5fold' | 'goals-combo' | 'value-treble';

interface BuiltTicketLeg {
  match: FootballMatch;
  selection: SlipSelection;
  marketLabel: string;
}

interface BuiltTicket {
  id: TicketPresetId;
  title: string;
  subtitle: string;
  tag: string;
  icon: typeof ShieldCheck;
  legs: BuiltTicketLeg[];
  combinedOdds: number;
  avgConfidence: number;
}

const STAKE_PRESETS = [5000, 10000, 20000, 50000];

function parseOdd(raw?: string): number {
  const num = parseFloat(String(raw ?? ''));
  return Number.isFinite(num) && num > 1 ? num : 1.5;
}

function getConf(match: FootballMatch): number {
  const c = Number(match.prediction?.confidence ?? 0);
  if (Number.isFinite(c) && c > 0) return c;
  return 58;
}

function formatKickoff(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Upcoming';
  return dt.toLocaleString(undefined, {
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatUgx(val: number): string {
  return Math.round(val).toLocaleString();
}

function makePrimarySelection(match: FootballMatch): SlipSelection {
  return {
    key: `ticket-${match.leagueCode}-${match.id}-primary`,
    matchId: match.id,
    leagueCode: match.leagueCode,
    leagueName: match.leagueName,
    category: 'daily-free-tips',
    categoryLabel: 'Ticket Builder',
    homeName: match.home.team.shortName || match.home.team.name,
    awayName: match.away.team.shortName || match.away.team.name,
    date: match.date,
    tip: match.prediction?.tip || '1X',
    odd: parseOdd(match.prediction?.odd).toFixed(2),
    confidence: Math.round(getConf(match)),
    marketKind: 'primary',
  };
}

function buildGoalsLeg(match: FootballMatch): BuiltTicketLeg | null {
  const sec = match.prediction?.secondaryMarkets;
  if (!sec) return null;
  const ou = sec.overUnder25;
  const btts = sec.btts;
  const useOu = (ou?.prob ?? 0) >= (btts?.prob ?? 0);
  const pick = useOu ? ou : btts;
  if (!pick || pick.prob < 52) return null;

  const marketKind = useOu ? 'over25' : 'btts';
  return {
    match,
    marketLabel: useOu ? 'Over/Under 2.5' : 'BTTS',
    selection: {
      key: `ticket-${match.leagueCode}-${match.id}-${marketKind}`,
      matchId: match.id,
      leagueCode: match.leagueCode,
      leagueName: match.leagueName,
      category: 'daily-free-tips',
      categoryLabel: 'Goals Combo',
      homeName: match.home.team.shortName || match.home.team.name,
      awayName: match.away.team.shortName || match.away.team.name,
      date: match.date,
      tip: pick.label,
      odd: parseOdd(pick.odd).toFixed(2),
      confidence: Math.round(pick.prob),
      marketKind,
    },
  };
}

function finalizeTicket(
  id: TicketPresetId,
  title: string,
  subtitle: string,
  tag: string,
  icon: typeof ShieldCheck,
  legs: BuiltTicketLeg[],
): BuiltTicket {
  const combinedOdds =
    legs.length > 0 ? legs.reduce((acc, l) => acc * parseOdd(l.selection.odd), 1) : 0;
  const avgConfidence =
    legs.length > 0
      ? Math.round(legs.reduce((sum, l) => sum + l.selection.confidence, 0) / legs.length)
      : 0;
  return { id, title, subtitle, tag, icon, legs, combinedOdds, avgConfidence };
}

function buildShareText(ticket: BuiltTicket, stake: number): string {
  const potential = Math.round(stake * ticket.combinedOdds);
  const divider = '━━━━━━━━━━━━━━━━';
  const bold = (val: string | number) => {
    const clean = String(val).replace(/\*/g, '').trim();
    return clean ? `*${clean}*` : '';
  };
  const legBlocks = ticket.legs.map((l, i) => {
    const fixture = `${l.selection.homeName} vs ${l.selection.awayName}`;
    return [
      bold(`${i + 1}. ${fixture}`),
      l.match.leagueName ? `🏆 ${l.match.leagueName}` : '',
      `🎯 Pick: ${bold(l.selection.tip)}  |  Odd: ${bold(l.selection.odd)}`,
    ]
      .filter(Boolean)
      .join('\n');
  });
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : '';

  return [
    `⚽ ${bold('OVOBRIAN TECH FOOTBALL')}`,
    `🎫 ${bold(ticket.title.toUpperCase())}`,
    divider,
    '',
    legBlocks.join('\n\n'),
    '',
    divider,
    `📊 Total Games: ${bold(ticket.legs.length)}  |  Combined Odds: ${bold(`${ticket.combinedOdds.toFixed(2)}x`)}`,
    `💰 Stake: ${bold(`UGX ${formatUgx(stake)}`)}`,
    `🏆 Est. Return: ${bold(`UGX ${formatUgx(potential)}`)}`,
    origin ? `📲 Open App: ${origin}` : '',
  ]
    .filter((line) => line !== undefined)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function TicketBuilderPage({
  refreshToken,
  onOpenStats,
  onNavigate,
}: TicketBuilderPageProps) {
  const {
    stake,
    setStake,
    replaceSlipWithGenerated,
    openSlip,
    registerMatchPool,
  } = useBetSlip();

  const [matches, setMatches] = useState<FootballMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTicketId, setActiveTicketId] = useState<TicketPresetId>('safe-treble');
  const [copiedId, setCopiedId] = useState<TicketPresetId | null>(null);
  const [loadedId, setLoadedId] = useState<TicketPresetId | null>(null);
  const [shuffleSeed, setShuffleSeed] = useState(0);

  const loadMatches = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      fetchFixtures('all', 'tips', signal, 'daily-free-tips')
        .then((res) => {
          const list = Array.isArray(res?.matches) ? res.matches : [];
          setMatches(list);
          if (list.length > 0) registerMatchPool(list);
        })
        .catch((err: any) => {
          if (err?.name === 'AbortError') return;
          setMatches([]);
          setError(err?.message || 'Unable to load upcoming matches for ticket building.');
        })
        .finally(() => {
          if (!signal?.aborted) setLoading(false);
        });
    },
    [registerMatchPool],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadMatches(controller.signal);
    return () => controller.abort();
  }, [loadMatches, refreshToken]);

  const upcomingMatches = useMemo(() => {
    const now = Date.now() - 10 * 60_000;
    const seen = new Set<string>();
    return matches.filter((m) => {
      if (m.status?.state === 'post' || m.hidden) return false;
      const ms = Date.parse(m.date);
      if (Number.isFinite(ms) && ms < now) return false;
      const key = `${m.leagueCode}-${m.id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [matches]);

  const tickets = useMemo<BuiltTicket[]>(() => {
    if (upcomingMatches.length === 0) return [];

    // Deterministic slight rotation on "Shuffle Next Set" without inventing picks
    const offset = shuffleSeed;

    const byConfidence = [...upcomingMatches].sort((a, b) => getConf(b) - getConf(a));
    const safePool = byConfidence.slice(0, Math.min(12, byConfidence.length));
    const safePicked: FootballMatch[] = [];
    for (let i = 0; i < safePool.length && safePicked.length < 3; i += 1) {
      const idx = (i + offset) % safePool.length;
      const cand = safePool[idx];
      if (!safePicked.some((p) => p.id === cand.id)) safePicked.push(cand);
    }

    // Smart 5-Fold: pick up to 1 per league first for diversification
    const seenLeagues = new Set<string>();
    const accaPool: FootballMatch[] = [];
    const rotatedConf = [
      ...byConfidence.slice(offset % Math.max(1, byConfidence.length)),
      ...byConfidence.slice(0, offset % Math.max(1, byConfidence.length)),
    ];
    for (const m of rotatedConf) {
      if (accaPool.length >= 5) break;
      if (!seenLeagues.has(m.leagueCode)) {
        seenLeagues.add(m.leagueCode);
        accaPool.push(m);
      }
    }
    for (const m of rotatedConf) {
      if (accaPool.length >= 5) break;
      if (!accaPool.some((p) => p.id === m.id)) accaPool.push(m);
    }

    // Goals Combo: top 3 secondary goal markets (Over/Under 2.5 or BTTS)
    const goalsCandidates = upcomingMatches
      .map((m) => buildGoalsLeg(m))
      .filter((x): x is BuiltTicketLeg => Boolean(x))
      .sort((a, b) => b.selection.confidence - a.selection.confidence);
    const goalsLegs: BuiltTicketLeg[] = [];
    if (goalsCandidates.length > 0) {
      const gStart = offset % Math.max(1, Math.min(6, goalsCandidates.length));
      for (let i = 0; i < goalsCandidates.length && goalsLegs.length < 3; i += 1) {
        const leg = goalsCandidates[(i + gStart) % goalsCandidates.length];
        if (!goalsLegs.some((g) => g.match.id === leg.match.id)) goalsLegs.push(leg);
      }
    }

    // Value Edge Treble: best confidence * implied odds score
    const byValue = [...upcomingMatches].sort((a, b) => {
      const scoreA = (getConf(a) / 100) * Math.min(3.5, parseOdd(a.prediction?.odd));
      const scoreB = (getConf(b) / 100) * Math.min(3.5, parseOdd(b.prediction?.odd));
      return scoreB - scoreA;
    });
    const valPool = byValue.slice(0, Math.min(12, byValue.length));
    const valPicked: FootballMatch[] = [];
    for (let i = 0; i < valPool.length && valPicked.length < 3; i += 1) {
      const idx = (i + offset) % valPool.length;
      const cand = valPool[idx];
      if (!valPicked.some((p) => p.id === cand.id)) valPicked.push(cand);
    }

    const built: BuiltTicket[] = [
      finalizeTicket(
        'safe-treble',
        'Safe Treble',
        '3 highest-confidence upcoming picks',
        'LOW RISK',
        ShieldCheck,
        safePicked.map((m) => ({
          match: m,
          marketLabel: 'Primary Pick',
          selection: makePrimarySelection(m),
        })),
      ),
      finalizeTicket(
        'smart-5fold',
        'Smart 5-Fold Acca',
        '5 balanced picks across different leagues',
        'MULTI-LEAGUE',
        Layers,
        accaPool.map((m) => ({
          match: m,
          marketLabel: 'Primary Pick',
          selection: makePrimarySelection(m),
        })),
      ),
      finalizeTicket(
        'goals-combo',
        'Goals Combo Treble',
        'Top 3 Over/Under 2.5 & BTTS signals',
        'GOALS',
        Target,
        goalsLegs,
      ),
      finalizeTicket(
        'value-treble',
        'Value Edge Treble',
        'Best confidence-to-odds ratio across 50 leagues',
        'VALUE',
        TrendingUp,
        valPicked.map((m) => ({
          match: m,
          marketLabel: 'Value Pick',
          selection: makePrimarySelection(m),
        })),
      ),
    ];

    return built.filter((t) => t.legs.length > 0);
  }, [upcomingMatches, shuffleSeed]);

  const activeTicket =
    tickets.find((t) => t.id === activeTicketId) || tickets[0] || null;

  const potentialReturn = activeTicket ? stake * activeTicket.combinedOdds : 0;

  const handleLoadSlip = (ticket: BuiltTicket) => {
    replaceSlipWithGenerated(ticket.legs.map((l) => l.selection));
    setLoadedId(ticket.id);
    window.setTimeout(() => setLoadedId((prev) => (prev === ticket.id ? null : prev)), 2500);
    openSlip();
  };

  const handleCopyTicket = async (ticket: BuiltTicket) => {
    try {
      await navigator.clipboard.writeText(buildShareText(ticket, stake));
      setCopiedId(ticket.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === ticket.id ? null : prev)), 2200);
    } catch {
      // Clipboard blocked on some devices
    }
  };

  const leagueCoverageCount = useMemo(
    () => new Set(upcomingMatches.map((m) => m.leagueCode)).size,
    [upcomingMatches],
  );

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <SectionHeading title="TICKET BUILDER" />
        <button
          type="button"
          onClick={() => setShuffleSeed((s) => s + 1)}
          disabled={loading || upcomingMatches.length < 4}
          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#292929] border border-[#DDAA18]/60 text-[#DDAA18] text-[11px] font-extrabold uppercase inline-flex items-center gap-1.5 hover:bg-[#333333] disabled:opacity-45 cursor-pointer shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Rotate Picks
        </button>
      </div>

      <CollapsibleSection
        title="Overview"
        icon={<Layers className="w-4 h-4 text-[#DDAA18]" />}
        badge={!loading ? `${tickets.length} Ready` : undefined}
        tone="charcoal"
      >
        <div className="grid grid-cols-3 gap-2">
          <div className="bg-[#141414] border border-white/10 rounded-xl p-3">
            <p className="text-[10px] font-bold uppercase text-white/60">Upcoming</p>
            <p className="text-lg font-extrabold text-white tabular-nums">
              {loading ? '—' : upcomingMatches.length}
            </p>
          </div>
          <div className="bg-[#141414] border border-white/10 rounded-xl p-3">
            <p className="text-[10px] font-bold uppercase text-white/60">Active Leagues</p>
            <p className="text-lg font-extrabold text-[#DDAA18] tabular-nums">
              {loading ? '—' : leagueCoverageCount}
            </p>
          </div>
          <div className="bg-[#141414] border border-white/10 rounded-xl p-3">
            <p className="text-[10px] font-bold uppercase text-white/60">Tickets Ready</p>
            <p className="text-lg font-extrabold text-[#43A842] tabular-nums">
              {loading ? '—' : tickets.length}
            </p>
          </div>
        </div>
      </CollapsibleSection>

      {loading ? (
        <LoadingState label="Scanning upcoming fixtures across 50 leagues..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadMatches()} />
      ) : !activeTicket ? (
        <EmptyState
          title="No Upcoming Fixtures Ready"
          message="There are not enough upcoming fixtures to assemble a ticket right now. Check back shortly or refresh."
          actionLabel="Open Daily Tips"
          onAction={() => onNavigate('daily-free-tips')}
        />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {tickets.map((ticket) => {
              const Icon = ticket.icon;
              const selected = ticket.id === activeTicket.id;
              return (
                <button
                  key={ticket.id}
                  type="button"
                  onClick={() => setActiveTicketId(ticket.id)}
                  className={`text-left p-3 rounded-2xl border-[1.5px] transition cursor-pointer ${
                    selected
                      ? 'bg-[#DDAA18] text-[#080808] border-[#DDAA18]'
                      : 'bg-[#292929] text-white border-[#DDAA18]/35 hover:border-[#DDAA18]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 mb-1.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span
                      className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-full uppercase ${
                        selected
                          ? 'bg-[#080808] text-[#DDAA18]'
                          : 'bg-[#080808] text-[#DDAA18]/90'
                      }`}
                    >
                      {ticket.tag}
                    </span>
                  </div>
                  <p className="text-xs font-extrabold leading-tight">{ticket.title}</p>
                  <p
                    className={`text-[11px] font-bold mt-1 tabular-nums ${
                      selected ? 'text-[#080808]/80' : 'text-[#DDAA18]'
                    }`}
                  >
                    {ticket.legs.length} picks · {ticket.combinedOdds.toFixed(2)}x
                  </p>
                </button>
              );
            })}
          </div>

          <section className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#DDAA18]" />
                  {activeTicket.title}
                </h2>
                <p className="text-xs text-white/65 mt-0.5">{activeTicket.subtitle}</p>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-bold uppercase text-white/60">Combined Odds</p>
                <p className="text-2xl font-black text-[#DDAA18] tabular-nums leading-none mt-0.5">
                  {activeTicket.combinedOdds.toFixed(2)}
                </p>
                <p className="text-[10px] font-bold text-[#43A842] mt-1 tabular-nums">
                  Avg confidence {activeTicket.avgConfidence}%
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              {activeTicket.legs.map((leg, idx) => (
                <div
                  key={leg.selection.key}
                  className="bg-[#141414] border border-white/10 rounded-xl p-3 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => onOpenStats(leg.match)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2 text-[10px] font-bold text-[#DDAA18] uppercase mb-1.5">
                      <span className="w-4 h-4 rounded-full bg-[#DDAA18] text-[#080808] inline-flex items-center justify-center font-black shrink-0">
                        {idx + 1}
                      </span>
                      <span className="truncate">{leg.match.leagueName}</span>
                      <span className="text-white/45 shrink-0">
                        · {formatKickoff(leg.match.date)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1.5 text-sm font-bold text-white min-w-0">
                        <TeamLogo
                          src={leg.match.home.team.logo}
                          alt={leg.selection.homeName}
                          sizeClass="w-5 h-5"
                        />
                        <span className="truncate">{leg.selection.homeName}</span>
                      </span>
                      <span className="text-xs font-bold text-white/45">vs</span>
                      <span className="inline-flex items-center gap-1.5 text-sm font-bold text-white min-w-0">
                        <TeamLogo
                          src={leg.match.away.team.logo}
                          alt={leg.selection.awayName}
                          sizeClass="w-5 h-5"
                        />
                        <span className="truncate">{leg.selection.awayName}</span>
                      </span>
                    </div>
                  </button>

                  <div className="text-right shrink-0">
                    <span className="inline-block px-2.5 py-1 rounded-lg bg-[#43A842]/20 border border-[#43A842]/60 text-[#72E171] text-xs font-extrabold">
                      {leg.selection.tip}
                    </span>
                    <div className="flex items-center justify-end gap-2 mt-1 text-[11px] tabular-nums">
                      <span className="text-white/60">{leg.selection.confidence}%</span>
                      <span className="font-extrabold text-[#DDAA18]">
                        @ {leg.selection.odd}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-[#141414] border border-[#DDAA18]/40 rounded-xl p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="ticket-stake-input"
                  className="text-xs font-extrabold uppercase text-white/80"
                >
                  Stake Calculator (UGX)
                </label>
                <div className="flex items-center gap-1.5">
                  {STAKE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setStake(preset)}
                      className={`px-2 py-1 rounded-md text-[10px] font-extrabold tabular-nums cursor-pointer transition ${
                        stake === preset
                          ? 'bg-[#DDAA18] text-[#080808]'
                          : 'bg-[#292929] text-white/75 hover:text-white'
                      }`}
                    >
                      {preset / 1000}k
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <input
                  id="ticket-stake-input"
                  type="number"
                  min={500}
                  step={500}
                  value={stake || ''}
                  onChange={(e) => setStake(Number(e.target.value) || 0)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#292929] border border-white/15 text-white font-extrabold text-sm tabular-nums focus:outline-none focus:border-[#DDAA18]"
                  placeholder="Enter stake in UGX"
                />
                <div className="bg-[#080808] border border-[#43A842]/50 rounded-xl px-3.5 py-2 flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase text-white/60">
                    Potential Return
                  </span>
                  <span className="text-base font-black text-[#43A842] tabular-nums">
                    UGX {formatUgx(potentialReturn)}
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleLoadSlip(activeTicket)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase inline-flex items-center justify-center gap-2 hover:bg-[#eab92e] transition cursor-pointer sm:col-span-1"
              >
                {loadedId === activeTicket.id ? (
                  <>
                    <Check className="w-4 h-4" />
                    Loaded!
                  </>
                ) : (
                  <>
                    <ShoppingBag className="w-4 h-4" />
                    Load to Bet Slip
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleCopyTicket(activeTicket)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#141414] border border-[#DDAA18]/50 text-white font-extrabold text-xs uppercase inline-flex items-center justify-center gap-2 hover:border-[#DDAA18] transition cursor-pointer"
              >
                {copiedId === activeTicket.id ? (
                  <>
                    <Check className="w-4 h-4 text-[#43A842]" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 text-[#DDAA18]" />
                    Copy Ticket
                  </>
                )}
              </button>

              <a
                href={`https://wa.me/?text=${encodeURIComponent(buildShareText(activeTicket, stake))}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1f5c2d] border border-[#43A842]/70 text-white font-extrabold text-xs uppercase inline-flex items-center justify-center gap-2 hover:bg-[#267037] transition"
              >
                <Send className="w-4 h-4" />
                Share WhatsApp
              </a>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
