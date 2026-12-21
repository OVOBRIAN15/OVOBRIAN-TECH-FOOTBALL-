import { computeChronologicalElo, eloToThreeWayProbabilities } from './eloEngine.ts';
import type { MlTrainingSample } from './mlCalibration.ts';

export interface HistoricalWalkForwardResult {
  trackedMatches: any[];
  mlSamples: MlTrainingSample[];
  generatedAt: string;
}

interface CacheSlot {
  expiresAt: number;
  data: HistoricalWalkForwardResult;
}

let walkForwardCache: CacheSlot | null = null;
const WALK_FORWARD_TTL_MS = 30 * 60_000;

const BACKTEST_LEAGUES: Array<{ code: string; name: string }> = [
  { code: 'eng.1', name: 'Premier League' },
  { code: 'esp.1', name: 'La Liga' },
  { code: 'ita.1', name: 'Serie A' },
  { code: 'ger.1', name: 'Bundesliga' },
  { code: 'fra.1', name: 'Ligue 1' },
];

async function fetchJsonSafe(url: string): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7_000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function poissonPmf(lambda: number, k: number): number {
  let f = 1;
  for (let i = 2; i <= k; i += 1) f *= i;
  return (Math.exp(-lambda) * Math.pow(lambda, k)) / f;
}

function quickPoisson1X2(lambdaH: number, lambdaA: number): { pH: number; pD: number; pA: number; pO25: number; pBtts: number } {
  let pH = 0;
  let pD = 0;
  let pA = 0;
  let pO25 = 0;
  let pBtts = 0;
  const maxG = 6;
  for (let i = 0; i <= maxG; i += 1) {
    const pi = poissonPmf(lambdaH, i);
    for (let j = 0; j <= maxG; j += 1) {
      let p = pi * poissonPmf(lambdaA, j);
      if (i === 0 && j === 0) p *= 1.07;
      else if (i === 1 && j === 0) p *= 0.94;
      else if (i === 0 && j === 1) p *= 0.94;
      else if (i === 1 && j === 1) p *= 1.04;
      if (i > j) pH += p;
      else if (i < j) pA += p;
      else pD += p;
      if (i + j >= 3) pO25 += p;
      if (i >= 1 && j >= 1) pBtts += p;
    }
  }
  const s = pH + pD + pA || 1;
  return { pH: pH / s, pD: pD / s, pA: pA / s, pO25: pO25 / s, pBtts: pBtts / s };
}

/**
 * Builds a genuine zero-leakage chronological walk-forward backtest using real completed
 * ESPN league fixtures across top European competitions.
 * Every match prediction uses ONLY completed games prior to that fixture's kickoff date.
 */
export async function getWalkForwardHistoricalBacktest(): Promise<HistoricalWalkForwardResult> {
  const now = Date.now();
  if (walkForwardCache && walkForwardCache.expiresAt > now) {
    return walkForwardCache.data;
  }

  const trackedMatches: any[] = [];
  const mlSamples: MlTrainingSample[] = [];

  await Promise.allSettled(
    BACKTEST_LEAGUES.map(async ({ code, name }) => {
      const standJson = await fetchJsonSafe(
        `https://site.api.espn.com/apis/v2/sports/soccer/${code}/standings`,
      );
      const entries =
        standJson?.children?.[0]?.standings?.entries ??
        standJson?.standings?.entries ??
        [];
      const seedIds: string[] = [];
      // Pick spread of top, mid, and lower-half teams so backtest isn't biased to top clubs
      const indices = [0, 3, 7, 11, 15, 18];
      for (const idx of indices) {
        const id = entries[idx]?.team?.id;
        if (id) seedIds.push(String(id));
      }

      const schedJsons = await Promise.all(
        seedIds.map((id) =>
          fetchJsonSafe(
            `https://site.api.espn.com/apis/site/v2/sports/soccer/${code}/teams/${id}/schedule`,
          ),
        ),
      );

      interface RawGame {
        id: string;
        date: string;
        dateMs: number;
        homeTeamId: string;
        awayTeamId: string;
        homeName: string;
        awayName: string;
        homeScore: number;
        awayScore: number;
      }

      const gameMap = new Map<string, RawGame>();
      for (const sj of schedJsons) {
        const evs = Array.isArray(sj?.events) ? sj.events : [];
        for (const ev of evs) {
          const comp = ev?.competitions?.[0];
          const done = comp?.status?.type?.state === 'post' || comp?.status?.type?.completed;
          if (!done) continue;
          const competitors = Array.isArray(comp?.competitors) ? comp.competitors : [];
          const hc = competitors.find((c: any) => c.homeAway === 'home') ?? competitors[0];
          const ac = competitors.find((c: any) => c.homeAway === 'away') ?? competitors[1];
          const hid = String(hc?.team?.id ?? hc?.id ?? '');
          const aid = String(ac?.team?.id ?? ac?.id ?? '');
          const hs = Number(hc?.score?.displayValue ?? hc?.score?.value ?? hc?.score ?? NaN);
          const as = Number(ac?.score?.displayValue ?? ac?.score?.value ?? ac?.score ?? NaN);
          const dtStr = String(ev?.date || '');
          const dtMs = Date.parse(dtStr);
          if (!ev?.id || !hid || !aid || Number.isNaN(hs) || Number.isNaN(as) || Number.isNaN(dtMs)) {
            continue;
          }
          gameMap.set(String(ev.id), {
            id: String(ev.id),
            date: dtStr,
            dateMs: dtMs,
            homeTeamId: hid,
            awayTeamId: aid,
            homeName: String(hc?.team?.shortDisplayName || hc?.team?.displayName || 'Home'),
            awayName: String(ac?.team?.shortDisplayName || ac?.team?.displayName || 'Away'),
            homeScore: hs,
            awayScore: as,
          });
        }
      }

      const chronological = Array.from(gameMap.values()).sort((a, b) => a.dateMs - b.dateMs);
      const historyGames: Array<{
        id: string;
        date: string;
        homeTeamId: string;
        awayTeamId: string;
        homeName: string;
        awayName: string;
        homeScore: number;
        awayScore: number;
        competition: string;
      }> = [];
      const teamStats = new Map<string, { gp: number; gf: number; ga: number; pts: number }>();

      for (const g of chronological) {
        const hs = teamStats.get(g.homeTeamId) ?? { gp: 0, gf: 0, ga: 0, pts: 0 };
        const as = teamStats.get(g.awayTeamId) ?? { gp: 0, gf: 0, ga: 0, pts: 0 };

        // Evaluate strictly once both clubs have >= 4 prior matches in the rolling window
        if (hs.gp >= 4 && as.gp >= 4) {
          const elo = computeChronologicalElo({
            leagueCode: code,
            homeTeamId: g.homeTeamId,
            awayTeamId: g.awayTeamId,
            cutoffIso: g.date,
            games: historyGames,
          });
          const eloP = eloToThreeWayProbabilities(elo.homeElo, elo.awayElo, 0.255, 55);

          const hAtt = hs.gf / hs.gp / 1.38;
          const hDef = hs.ga / hs.gp / 1.38;
          const aAtt = as.gf / as.gp / 1.38;
          const aDef = as.ga / as.gp / 1.38;

          const lambdaH = Math.max(0.45, Math.min(3.4, 1.48 * Math.pow(hAtt * aDef, 0.52)));
          const lambdaA = Math.max(0.4, Math.min(3.1, 1.24 * Math.pow(aAtt * hDef, 0.52)));
          const pois = quickPoisson1X2(lambdaH, lambdaA);

          const pH = 0.62 * pois.pH + 0.38 * eloP.pHome;
          const pD = 0.62 * pois.pD + 0.38 * eloP.pDraw;
          const pA = 0.62 * pois.pA + 0.38 * eloP.pAway;
          const sum = pH + pD + pA || 1;
          const normH = Math.round((pH / sum) * 100);
          const normD = Math.round((pD / sum) * 100);
          const normA = Math.max(1, 100 - normH - normD);

          const probH = pH / sum;
          const probD = pD / sum;
          const probA = pA / sum;
          const totalXg = lambdaH + lambdaA;
          const pUnder35 =
            Math.exp(-totalXg) *
            (1 + totalXg + Math.pow(totalXg, 2) / 2 + Math.pow(totalXg, 3) / 6);
          let tip = 'TIP: Over 1.5 Goals';
          let marketProb = Math.min(0.88, 1 - poissonPmf(totalXg, 0) - poissonPmf(totalXg, 1));
          let won = g.homeScore + g.awayScore >= 2;

          if (Math.abs(probH - probA) < 0.06 && probD >= 0.345 && totalXg <= 2.35) {
            tip = 'TIP: Draw';
            marketProb = probD;
            won = g.homeScore === g.awayScore;
          } else if (probH >= 0.45 && probH - probA >= 0.09) {
            tip = 'TIP: Home Win';
            marketProb = probH;
            won = g.homeScore > g.awayScore;
          } else if (probA >= 0.43 && probA - probH >= 0.09) {
            tip = 'TIP: Away Win';
            marketProb = probA;
            won = g.awayScore > g.homeScore;
          } else if (probH + probD >= probA + probD && probH + probD >= 0.66) {
            tip = 'TIP: Home or Draw';
            marketProb = probH + probD;
            won = g.homeScore >= g.awayScore;
          } else if (probA + probD >= 0.66) {
            tip = 'TIP: Away or Draw';
            marketProb = probA + probD;
            won = g.awayScore >= g.homeScore;
          } else if (totalXg <= 2.65 && pUnder35 >= 0.68) {
            tip = 'TIP: Under 3.5 Goals';
            marketProb = pUnder35;
            won = g.homeScore + g.awayScore <= 3;
          }

          const confidence = Math.max(50, Math.min(89, Math.round(44 + marketProb * 52)));
          const actualClass: 0 | 1 | 2 =
            g.homeScore > g.awayScore ? 0 : g.homeScore === g.awayScore ? 1 : 2;

          trackedMatches.push({
            id: `wf-${code}-${g.id}`,
            category: 'daily-free-tips',
            leagueCode: code,
            leagueName: name,
            date: g.date,
            status: { state: 'post', completed: true },
            home: {
              id: g.homeTeamId,
              score: String(g.homeScore),
              team: { id: g.homeTeamId, shortName: g.homeName, name: g.homeName },
            },
            away: {
              id: g.awayTeamId,
              score: String(g.awayScore),
              team: { id: g.awayTeamId, shortName: g.awayName, name: g.awayName },
            },
            prediction: {
              tip,
              odd: (1 / Math.max(0.25, marketProb)).toFixed(2),
              confidence,
              outcome: won ? ('won' as const) : ('lost' as const),
              expectedGoals: Number((lambdaH + lambdaA).toFixed(2)),
              probabilities: {
                home: normH,
                draw: normD,
                away: normA,
                over25: Math.round(pois.pO25 * 100),
                btts: Math.round(pois.pBtts * 100),
              },
            },
          });

          mlSamples.push({
            dateMs: g.dateMs,
            features: [
              (pH - pA) * 2.0,
              (pH - 0.33) * 1.5,
              (pA - 0.33) * 1.5,
              (lambdaH + lambdaA - 2.5) * 0.5,
              1.0,
            ],
            outcomeClass: actualClass,
          });
        }

        // Only update rolling history AFTER prediction was evaluated
        historyGames.push({ ...g, competition: name });
        const hPts = g.homeScore > g.awayScore ? 3 : g.homeScore === g.awayScore ? 1 : 0;
        const aPts = g.awayScore > g.homeScore ? 3 : g.homeScore === g.awayScore ? 1 : 0;
        teamStats.set(g.homeTeamId, {
          gp: hs.gp + 1,
          gf: hs.gf + g.homeScore,
          ga: hs.ga + g.awayScore,
          pts: hs.pts + hPts,
        });
        teamStats.set(g.awayTeamId, {
          gp: as.gp + 1,
          gf: as.gf + g.awayScore,
          ga: as.ga + g.homeScore,
          pts: as.pts + aPts,
        });
      }
    }),
  );

  const result: HistoricalWalkForwardResult = {
    trackedMatches,
    mlSamples,
    generatedAt: new Date().toISOString(),
  };

  walkForwardCache = { expiresAt: now + WALK_FORWARD_TTL_MS, data: result };
  return result;
}
