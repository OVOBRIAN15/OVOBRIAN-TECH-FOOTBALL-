import type { ProviderConfigurationStatus } from './types.ts';

interface CacheEntry<T> {
  expiresAt: number;
  data: T;
}

const providerCache = new Map<string, CacheEntry<unknown>>();
const PROVIDER_CACHE_TTL_MS = 15 * 60_000;

export interface EmpiricalTeamBoxscoreStats {
  matchesSampled: number;
  shotsPerGame: number | null;
  shotsOnTargetPerGame: number | null;
  shotsConcededPerGame: number | null;
  sotConcededPerGame: number | null;
  possessionAvg: number | null;
  cornersForPerGame: number | null;
  cornersAgainstPerGame: number | null;
  cardsPerGame: number | null;
  foulsPerGame: number | null;
  shotQualityXgFor: number | null;
  shotQualityXgAgainst: number | null;
  firstHalfGoalSharePct: number | null;
  savesPerGame: number | null;
  latestFormation: string | null;
}

export interface ExternalFixtureInsights {
  providersUsed: string[];
  injuriesAvailable: boolean;
  homeInjuries: Array<{ name: string; reason: string; status: 'confirmed' | 'probable' }>;
  awayInjuries: Array<{ name: string; reason: string; status: 'confirmed' | 'probable' }>;
  providerXgAvailable: boolean;
  providerXgHome: number | null;
  providerXgAway: number | null;
  xgSourceNote?: string;
  cornersAvailable: boolean;
  expectedCornersTotal: number | null;
  cardsAvailable: boolean;
  expectedCardsTotal: number | null;
  refereeName?: string | null;
  homeBoxscoreStats?: EmpiricalTeamBoxscoreStats;
  awayBoxscoreStats?: EmpiricalTeamBoxscoreStats;
  marketOdds: {
    available: boolean;
    provider: string | null;
    homeImpliedPct: number | null;
    drawImpliedPct: number | null;
    awayImpliedPct: number | null;
  };
  h2hMeetings: Array<{
    date: string;
    homeName: string;
    awayName: string;
    homeScore: number;
    awayScore: number;
    competition: string;
  }>;
}

export function getProviderStatuses(): ProviderConfigurationStatus[] {
  return [
    {
      id: 'espn-live',
      name: 'ESPN Multi-Feed Telemetry',
      envVar: 'Token-Free · Built-In',
      configured: true,
      capabilities: [
        'Fixtures & live scores across 12 leagues',
        'Multi-group standings tables & PPG',
        '15+ match club schedules & H2H season series',
        'Rosters, formations & match officials',
      ],
      statusNote: 'Active automatically — no API keys or external tokens required.',
    },
    {
      id: 'espn-boxscore-xg',
      name: 'Historical Boxscore & Shot-Quality xG Engine',
      envVar: 'Token-Free · Built-In',
      configured: true,
      capabilities: [
        'Last 5 boxscore shots & shots on target',
        'Empirical Shot-Quality xG estimation',
        'Corner kicks won/conceded & card averages',
        'Possession %, fouls & 1H/2H scoring splits',
      ],
      statusNote:
        'Computes empirical xG, corners, cards, and tactical possession automatically from verified match boxscores.',
    },
    {
      id: 'espn-odds-consensus',
      name: 'Pre-Match Market Odds Consensus Parser',
      envVar: 'Token-Free · Built-In',
      configured: true,
      capabilities: [
        'De-vigged 1X2 implied probabilities',
        'Over/Under & spread market benchmarks',
      ],
      statusNote:
        'Extracts live pre-match bookmaker odds directly from public match telemetry whenever listed.',
    },
    {
      id: 'walk-forward-ml',
      name: 'Walk-Forward Backtest & Chronological ML',
      envVar: 'Token-Free · Built-In',
      configured: true,
      capabilities: [
        'Dixon-Coles Poisson + Chronological Elo',
        '70/30 Chronological Multinomial Logistic Regression',
        'Brier Score, Log Loss & calibration curve',
      ],
      statusNote:
        'Trains and evaluates strictly chronologically across real completed league fixtures with zero data leakage.',
    },
  ];
}

async function fetchJsonCachedSafe<T>(cacheKey: string, url: string): Promise<T | null> {
  const now = Date.now();
  const cached = providerCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.data as T;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6_500);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as T;
    providerCache.set(cacheKey, { expiresAt: now + PROVIDER_CACHE_TTL_MS, data: json });
    return json;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function americanOddsToProb(moneyLine: number): number | null {
  if (!Number.isFinite(moneyLine) || moneyLine === 0) return null;
  if (moneyLine > 0) return 100 / (moneyLine + 100);
  const abs = Math.abs(moneyLine);
  return abs / (abs + 100);
}

function extractStatMap(teamBlock: any): Map<string, number> {
  const map = new Map<string, number>();
  const stats = Array.isArray(teamBlock?.statistics) ? teamBlock.statistics : [];
  for (const s of stats) {
    const key = String(s?.name || '');
    const val = parseFloat(String(s?.displayValue ?? s?.value ?? ''));
    if (key && Number.isFinite(val)) {
      map.set(key, val);
    }
  }
  return map;
}

async function aggregateTeamRecentBoxscores(params: {
  leagueCode: string;
  teamId: string;
  recentEventIds: string[];
}): Promise<EmpiricalTeamBoxscoreStats> {
  const empty: EmpiricalTeamBoxscoreStats = {
    matchesSampled: 0,
    shotsPerGame: null,
    shotsOnTargetPerGame: null,
    shotsConcededPerGame: null,
    sotConcededPerGame: null,
    possessionAvg: null,
    cornersForPerGame: null,
    cornersAgainstPerGame: null,
    cardsPerGame: null,
    foulsPerGame: null,
    shotQualityXgFor: null,
    shotQualityXgAgainst: null,
    firstHalfGoalSharePct: null,
    savesPerGame: null,
    latestFormation: null,
  };

  const ids = params.recentEventIds.filter(Boolean).slice(0, 5);
  if (!params.teamId || ids.length === 0) return empty;

  const summaries = await Promise.all(
    ids.map((evId) =>
      fetchJsonCachedSafe<any>(
        `espn-sum:${params.leagueCode}:${evId}`,
        `https://site.api.espn.com/apis/site/v2/sports/soccer/${params.leagueCode}/summary?event=${evId}`,
      ),
    ),
  );

  let sampled = 0;
  let shotsSum = 0;
  let sotSum = 0;
  let shotsAgSum = 0;
  let sotAgSum = 0;
  let possSum = 0;
  let possCnt = 0;
  let cornersForSum = 0;
  let cornersAgSum = 0;
  let cornersCnt = 0;
  let cardsSum = 0;
  let cardsCnt = 0;
  let foulsSum = 0;
  let foulsCnt = 0;
  let xgForSum = 0;
  let xgAgSum = 0;
  let savesSum = 0;
  let savesCnt = 0;
  let firstHalfGoals = 0;
  let totalScoredEvents = 0;
  let latestFormation: string | null = null;

  for (const sum of summaries) {
    if (!sum) continue;
    const boxTeams = Array.isArray(sum?.boxscore?.teams) ? sum.boxscore.teams : [];
    const subBox = boxTeams.find((t: any) => String(t?.team?.id) === params.teamId);
    const oppBox = boxTeams.find((t: any) => String(t?.team?.id) !== params.teamId);
    if (!subBox || !oppBox) continue;

    const subMap = extractStatMap(subBox);
    const oppMap = extractStatMap(oppBox);
    if (subMap.size === 0) continue;

    sampled += 1;

    const shotsFor = subMap.get('totalShots') ?? 0;
    const sotFor = subMap.get('shotsOnTarget') ?? 0;
    const penFor = subMap.get('penaltyKickGoals') ?? 0;
    const shotsAg = oppMap.get('totalShots') ?? 0;
    const sotAg = oppMap.get('shotsOnTarget') ?? 0;
    const penAg = oppMap.get('penaltyKickGoals') ?? 0;

    shotsSum += shotsFor;
    sotSum += sotFor;
    shotsAgSum += shotsAg;
    sotAgSum += sotAg;

    // Empirical Shot-Quality xG formula calibrated to soccer shot conversion rates
    const nonSotFor = Math.max(0, shotsFor - sotFor);
    const nonSotAg = Math.max(0, shotsAg - sotAg);
    const xgF = Math.min(4.8, sotFor * 0.29 + nonSotFor * 0.065 + penFor * 0.48);
    const xgA = Math.min(4.8, sotAg * 0.29 + nonSotAg * 0.065 + penAg * 0.48);
    xgForSum += xgF;
    xgAgSum += xgA;

    const poss = subMap.get('possessionPct');
    if (typeof poss === 'number' && poss > 0) {
      possSum += poss;
      possCnt += 1;
    }

    if (subMap.has('wonCorners') || oppMap.has('wonCorners')) {
      cornersForSum += subMap.get('wonCorners') ?? 0;
      cornersAgSum += oppMap.get('wonCorners') ?? 0;
      cornersCnt += 1;
    }

    if (subMap.has('yellowCards') || oppMap.has('yellowCards')) {
      const subCards = (subMap.get('yellowCards') ?? 0) + (subMap.get('redCards') ?? 0);
      cardsSum += subCards;
      cardsCnt += 1;
    }

    if (subMap.has('foulsCommitted')) {
      foulsSum += subMap.get('foulsCommitted') ?? 0;
      foulsCnt += 1;
    }

    if (subMap.has('saves')) {
      savesSum += subMap.get('saves') ?? 0;
      savesCnt += 1;
    }

    // First-half vs second-half goal distribution from verified scoring events
    const keyEvents = Array.isArray(sum?.keyEvents) ? sum.keyEvents : [];
    for (const ev of keyEvents) {
      if (!ev?.scoringPlay) continue;
      if (String(ev?.team?.id || '') !== params.teamId) continue;
      totalScoredEvents += 1;
      const periodNum = Number(ev?.period?.number ?? 0);
      const minute = parseInt(String(ev?.clock?.displayValue || ''), 10);
      if (periodNum === 1 || (!Number.isNaN(minute) && minute <= 45)) {
        firstHalfGoals += 1;
      }
    }

    if (!latestFormation && Array.isArray(sum?.rosters)) {
      const rBlock = sum.rosters.find((r: any) => String(r?.team?.id) === params.teamId);
      if (typeof rBlock?.formation === 'string' && rBlock.formation.trim()) {
        latestFormation = rBlock.formation.trim();
      }
    }
  }

  if (sampled === 0) return empty;

  return {
    matchesSampled: sampled,
    shotsPerGame: Number((shotsSum / sampled).toFixed(1)),
    shotsOnTargetPerGame: Number((sotSum / sampled).toFixed(1)),
    shotsConcededPerGame: Number((shotsAgSum / sampled).toFixed(1)),
    sotConcededPerGame: Number((sotAgSum / sampled).toFixed(1)),
    possessionAvg: possCnt > 0 ? Math.round(possSum / possCnt) : null,
    cornersForPerGame: cornersCnt > 0 ? Number((cornersForSum / cornersCnt).toFixed(1)) : null,
    cornersAgainstPerGame: cornersCnt > 0 ? Number((cornersAgSum / cornersCnt).toFixed(1)) : null,
    cardsPerGame: cardsCnt > 0 ? Number((cardsSum / cardsCnt).toFixed(2)) : null,
    foulsPerGame: foulsCnt > 0 ? Number((foulsSum / foulsCnt).toFixed(1)) : null,
    shotQualityXgFor: Number((xgForSum / sampled).toFixed(2)),
    shotQualityXgAgainst: Number((xgAgSum / sampled).toFixed(2)),
    firstHalfGoalSharePct:
      totalScoredEvents >= 3 ? Math.round((firstHalfGoals / totalScoredEvents) * 100) : null,
    savesPerGame: savesCnt > 0 ? Number((savesSum / savesCnt).toFixed(1)) : null,
    latestFormation,
  };
}

export async function fetchExternalProviderInsights(params: {
  leagueCode: string;
  homeTeamId?: string;
  awayTeamId?: string;
  homeTeamName: string;
  awayTeamName: string;
  matchDateIso: string;
  summaryJson?: any;
  homeRecentEventIds?: string[];
  awayRecentEventIds?: string[];
}): Promise<ExternalFixtureInsights> {
  const result: ExternalFixtureInsights = {
    providersUsed: ['ESPN Multi-Feed Telemetry'],
    injuriesAvailable: false,
    homeInjuries: [],
    awayInjuries: [],
    providerXgAvailable: false,
    providerXgHome: null,
    providerXgAway: null,
    cornersAvailable: false,
    expectedCornersTotal: null,
    cardsAvailable: false,
    expectedCardsTotal: null,
    refereeName: null,
    marketOdds: {
      available: false,
      provider: null,
      homeImpliedPct: null,
      drawImpliedPct: null,
      awayImpliedPct: null,
    },
    h2hMeetings: [],
  };

  const sum = params.summaryJson;
  if (sum) {
    // 1. Extract free ESPN Odds / Pickcenter MoneyLine market consensus
    const oddsEntry =
      (Array.isArray(sum?.odds) && sum.odds[0]) ||
      (Array.isArray(sum?.pickcenter) && sum.pickcenter[0]) ||
      null;
    if (oddsEntry) {
      const hRaw = americanOddsToProb(Number(oddsEntry?.homeTeamOdds?.moneyLine));
      const aRaw = americanOddsToProb(Number(oddsEntry?.awayTeamOdds?.moneyLine));
      const dRaw = americanOddsToProb(Number(oddsEntry?.drawOdds?.moneyLine));
      if (hRaw && aRaw && dRaw) {
        const total = hRaw + dRaw + aRaw;
        const hPct = Math.round((hRaw / total) * 100);
        const dPct = Math.round((dRaw / total) * 100);
        result.marketOdds = {
          available: true,
          provider: String(oddsEntry?.provider?.name || 'Pre-Match Market Consensus'),
          homeImpliedPct: hPct,
          drawImpliedPct: dPct,
          awayImpliedPct: Math.max(1, 100 - hPct - dPct),
        };
        result.providersUsed.push('Pre-Match Market Odds Consensus');
      }
    }

    // 2. Extract Referee if present
    const officials = Array.isArray(sum?.gameInfo?.officials) ? sum.gameInfo.officials : [];
    const ref = officials.find((o: any) =>
      String(o?.position?.displayName || o?.position?.name || '')
        .toLowerCase()
        .includes('referee'),
    ) ?? officials[0];
    if (ref?.fullName || ref?.displayName) {
      result.refereeName = String(ref.fullName || ref.displayName);
    }

    // 3. Extract Head-to-Head from ESPN seasonseries
    const seriesList = Array.isArray(sum?.seasonseries) ? sum.seasonseries : [];
    const h2hEvents: ExternalFixtureInsights['h2hMeetings'] = [];
    for (const ser of seriesList) {
      const events = Array.isArray(ser?.events) ? ser.events : [];
      for (const ev of events) {
        const isDone = ev?.statusType?.completed || ev?.status === 'post';
        if (!isDone) continue;
        const comps = Array.isArray(ev?.competitors) ? ev.competitors : [];
        const hc = comps.find((c: any) => c?.homeAway === 'home') ?? comps[0];
        const ac = comps.find((c: any) => c?.homeAway === 'away') ?? comps[1];
        if (!hc || !ac) continue;
        const hs = Number(hc?.score);
        const as = Number(ac?.score);
        if (Number.isNaN(hs) || Number.isNaN(as)) continue;
        h2hEvents.push({
          date: String(ev?.date || ''),
          homeName: String(hc?.team?.shortDisplayName || hc?.team?.displayName || 'Home'),
          awayName: String(ac?.team?.shortDisplayName || ac?.team?.displayName || 'Away'),
          homeScore: hs,
          awayScore: as,
          competition: String(ser?.title || 'Head-to-Head'),
        });
      }
    }
    if (h2hEvents.length > 0) {
      result.h2hMeetings = h2hEvents.slice(0, 10);
    }
  }

  // 4. Aggregate last 5 completed boxscores per club (100% token-free)
  if (params.homeTeamId && params.awayTeamId) {
    const [homeBox, awayBox] = await Promise.all([
      aggregateTeamRecentBoxscores({
        leagueCode: params.leagueCode,
        teamId: params.homeTeamId,
        recentEventIds: params.homeRecentEventIds ?? [],
      }),
      aggregateTeamRecentBoxscores({
        leagueCode: params.leagueCode,
        teamId: params.awayTeamId,
        recentEventIds: params.awayRecentEventIds ?? [],
      }),
    ]);

    result.homeBoxscoreStats = homeBox;
    result.awayBoxscoreStats = awayBox;

    if (homeBox.matchesSampled >= 2 && awayBox.matchesSampled >= 2) {
      result.providersUsed.push('Historical Boxscore & Shot-Quality xG Engine');

      if (
        homeBox.shotQualityXgFor !== null &&
        homeBox.shotQualityXgAgainst !== null &&
        awayBox.shotQualityXgFor !== null &&
        awayBox.shotQualityXgAgainst !== null
      ) {
        result.providerXgAvailable = true;
        result.providerXgHome = Number(
          (0.55 * homeBox.shotQualityXgFor + 0.45 * awayBox.shotQualityXgAgainst + 0.12).toFixed(2),
        );
        result.providerXgAway = Number(
          (0.55 * awayBox.shotQualityXgFor + 0.45 * homeBox.shotQualityXgAgainst).toFixed(2),
        );
        result.xgSourceNote = `Empirical Shot-Quality xG derived from ${homeBox.matchesSampled} Home & ${awayBox.matchesSampled} Away verified L5 boxscores (shots on target + non-target shot quality).`;
      }

      if (
        homeBox.cornersForPerGame !== null &&
        homeBox.cornersAgainstPerGame !== null &&
        awayBox.cornersForPerGame !== null &&
        awayBox.cornersAgainstPerGame !== null
      ) {
        const expHomeCorners = 0.55 * homeBox.cornersForPerGame + 0.45 * awayBox.cornersAgainstPerGame;
        const expAwayCorners = 0.55 * awayBox.cornersForPerGame + 0.45 * homeBox.cornersAgainstPerGame;
        const totalCorners = Math.max(5.5, Math.min(14.5, expHomeCorners + expAwayCorners));
        result.cornersAvailable = true;
        result.expectedCornersTotal = Number(totalCorners.toFixed(1));
      }

      if (homeBox.cardsPerGame !== null && awayBox.cardsPerGame !== null) {
        const totalCards = Math.max(1.8, Math.min(7.5, homeBox.cardsPerGame + awayBox.cardsPerGame));
        result.cardsAvailable = true;
        result.expectedCardsTotal = Number(totalCards.toFixed(1));
      }
    }
  }

  return result;
}
