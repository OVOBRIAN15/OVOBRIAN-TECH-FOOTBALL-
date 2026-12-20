import type { EloRatingAssessment, TeamStrength } from './types.ts';

export interface HistoricalScheduleGame {
  id: string;
  date: string;
  homeTeamId: string;
  awayTeamId: string;
  homeName: string;
  awayName: string;
  homeScore: number;
  awayScore: number;
  competition: string;
}

const COMPETITION_WEIGHTS: Record<string, number> = {
  'uefa.champions': 1.18,
  'eng.1': 1.12,
  'esp.1': 1.1,
  'ger.1': 1.08,
  'ita.1': 1.08,
  'fra.1': 1.04,
  'uefa.europa': 1.05,
  'uefa.europa.conf': 1.0,
  'eng.fa': 1.02,
  'esp.copa_del_rey': 1.01,
  'ita.coppa_italia': 1.01,
  'ger.dfb_pokal': 1.0,
  'fra.coupe_de_france': 0.99,
  'eng.league_cup': 1.01,
  'conmebol.libertadores': 1.05,
  'conmebol.sudamericana': 0.98,
  'bra.1': 0.99,
  'arg.1': 0.98,
  'mex.1': 0.96,
  'tur.1': 0.96,
  'por.1': 0.96,
  'ned.1': 0.96,
  'bel.1': 0.95,
  'sco.1': 0.93,
  'sui.1': 0.92,
  'aut.1': 0.92,
  'gre.1': 0.93,
  'den.1': 0.92,
  'nor.1': 0.9,
  'swe.1': 0.9,
  'eng.2': 0.94,
  'ger.2': 0.92,
  'esp.2': 0.92,
  'ita.2': 0.91,
  'fra.2': 0.9,
  'ned.2': 0.88,
  'tur.2': 0.87,
  'col.1': 0.91,
  'chi.1': 0.9,
  'jpn.1': 0.92,
  'aus.1': 0.88,
  'rsa.1': 0.89,
  'chn.1': 0.88,
  'ind.1': 0.86,
  'caf.champions': 0.94,
  'caf.confed': 0.91,
  'caf.nations': 1.02,
  'ksa.1': 0.9,
  'usa.1': 0.9,
  'upl.ug': 0.86,
};

const LEAGUE_BASE_ELO: Record<string, number> = {
  'uefa.champions': 1620,
  'eng.1': 1560,
  'esp.1': 1545,
  'ger.1': 1530,
  'ita.1': 1530,
  'fra.1': 1510,
  'uefa.europa': 1515,
  'uefa.europa.conf': 1475,
  'eng.fa': 1495,
  'esp.copa_del_rey': 1490,
  'ita.coppa_italia': 1490,
  'ger.dfb_pokal': 1485,
  'fra.coupe_de_france': 1470,
  'eng.league_cup': 1500,
  'conmebol.libertadores': 1505,
  'conmebol.sudamericana': 1455,
  'bra.1': 1485,
  'arg.1': 1470,
  'mex.1': 1455,
  'por.1': 1465,
  'tur.1': 1460,
  'ned.1': 1460,
  'bel.1': 1450,
  'sco.1': 1410,
  'sui.1': 1425,
  'aut.1': 1425,
  'gre.1': 1415,
  'den.1': 1420,
  'nor.1': 1405,
  'swe.1': 1400,
  'eng.2': 1430,
  'ger.2': 1410,
  'esp.2': 1410,
  'ita.2': 1400,
  'fra.2': 1395,
  'ned.2': 1365,
  'tur.2': 1360,
  'col.1': 1420,
  'chi.1': 1405,
  'jpn.1': 1425,
  'aus.1': 1385,
  'rsa.1': 1395,
  'chn.1': 1385,
  'ind.1': 1355,
  'caf.champions': 1435,
  'caf.confed': 1400,
  'caf.nations': 1475,
  'ksa.1': 1410,
  'usa.1': 1405,
  'upl.ug': 1360,
};

export function getBaselineEloForTeam(
  leagueCode: string,
  strength?: TeamStrength,
): number {
  const base = LEAGUE_BASE_ELO[leagueCode] ?? 1500;
  if (!strength || strength.gamesPlayed < 3) return base;
  // Seed initial prior gently around standings PPG relative to 1.38 neutral average
  const delta = (strength.ppg - 1.38) * 95;
  return Math.round(Math.max(base - 200, Math.min(base + 220, base + delta)));
}

export function eloToThreeWayProbabilities(
  homeElo: number,
  awayElo: number,
  leagueDrawRate: number = 0.255,
  homeAdvantageElo: number = 55,
): { pHome: number; pDraw: number; pAway: number; effectiveDiff: number } {
  const effectiveDiff = homeElo + homeAdvantageElo - awayElo;
  // Expected score (logistic curve scale 400)
  const expectedHome = 1 / (1 + Math.pow(10, -effectiveDiff / 400));
  const expectedAway = 1 - expectedHome;

  // Draw probability peaks when teams are evenly matched and decays smoothly with Elo gap
  const parityFactor = Math.exp(-Math.pow(effectiveDiff / 270, 2));
  const clampedBaseDraw = Math.max(0.18, Math.min(0.32, leagueDrawRate));
  const pDraw = Math.max(0.09, Math.min(0.35, clampedBaseDraw * (0.52 + 0.62 * parityFactor)));

  const remaining = 1 - pDraw;
  const pHome = Math.max(0.04, remaining * expectedHome);
  const pAway = Math.max(0.04, remaining * expectedAway);
  const sum = pHome + pDraw + pAway;

  return {
    pHome: pHome / sum,
    pDraw: pDraw / sum,
    pAway: pAway / sum,
    effectiveDiff: Math.round(effectiveDiff),
  };
}

/**
 * Chronologically processes verified completed fixtures prior to cutoffIso
 * so no future match information ever leaks into ratings.
 */
export function computeChronologicalElo(params: {
  leagueCode: string;
  homeTeamId: string;
  awayTeamId: string;
  cutoffIso: string;
  games: HistoricalScheduleGame[];
  strengthMap?: Map<string, TeamStrength>;
}): EloRatingAssessment {
  const { leagueCode, homeTeamId, awayTeamId, cutoffIso, games, strengthMap } = params;
  const cutoffMs = Date.parse(cutoffIso) || Date.now();
  const baseElo = LEAGUE_BASE_ELO[leagueCode] ?? 1500;
  const compWeight = COMPETITION_WEIGHTS[leagueCode] ?? 1.0;

  const ratings = new Map<string, number>();
  const getRating = (id: string): number => {
    if (!ratings.has(id)) {
      const str = strengthMap?.get(id);
      // Use neutral base for chronological replay; standings only initialize unplayed clubs
      ratings.set(id, str && games.length < 4 ? getBaselineEloForTeam(leagueCode, str) : baseElo);
    }
    return ratings.get(id)!;
  };

  // Deduplicate and strictly filter to matches completed BEFORE cutoffMs
  const deduped = new Map<string, HistoricalScheduleGame>();
  for (const g of games) {
    const ms = Date.parse(g.date);
    if (Number.isNaN(ms) || ms >= cutoffMs) continue;
    if (!g.id || !g.homeTeamId || !g.awayTeamId) continue;
    deduped.set(g.id, g);
  }

  const chronological = Array.from(deduped.values()).sort(
    (a, b) => Date.parse(a.date) - Date.parse(b.date),
  );

  let processed = 0;
  for (const g of chronological) {
    const rH = getRating(g.homeTeamId);
    const rA = getRating(g.awayTeamId);
    const expectedH = 1 / (1 + Math.pow(10, -(rH + 55 - rA) / 400));
    const actualH = g.homeScore > g.awayScore ? 1 : g.homeScore === g.awayScore ? 0.5 : 0;
    const goalDiff = Math.abs(g.homeScore - g.awayScore);
    const marginMult = goalDiff <= 1 ? 1 : Math.min(1.75, 1 + 0.35 * Math.log(goalDiff + 1));
    const kFactor = 20 * compWeight * marginMult;

    const delta = kFactor * (actualH - expectedH);
    ratings.set(g.homeTeamId, rH + delta);
    ratings.set(g.awayTeamId, rA - delta);
    processed += 1;
  }

  // Blend chronological Elo with standings-derived Elo anchor if schedule depth is shallow (< 8 team games)
  let homeElo = getRating(homeTeamId);
  let awayElo = getRating(awayTeamId);
  const homeStandingsElo = getBaselineEloForTeam(leagueCode, strengthMap?.get(homeTeamId));
  const awayStandingsElo = getBaselineEloForTeam(leagueCode, strengthMap?.get(awayTeamId));

  if (processed < 10) {
    const chronoWeight = Math.min(0.65, processed / 15);
    homeElo = homeElo * chronoWeight + homeStandingsElo * (1 - chronoWeight);
    awayElo = awayElo * chronoWeight + awayStandingsElo * (1 - chronoWeight);
  }

  const leagueDrawRate =
    strengthMap?.get(homeTeamId)?.leagueAvgDrawRate ??
    strengthMap?.get(awayTeamId)?.leagueAvgDrawRate ??
    0.255;

  const probs = eloToThreeWayProbabilities(homeElo, awayElo, leagueDrawRate, 55);

  return {
    homeElo: Math.round(homeElo),
    awayElo: Math.round(awayElo),
    homeAdvantageApplied: 55,
    effectiveDiff: probs.effectiveDiff,
    competitionWeight: compWeight,
    matchesProcessed: processed,
    pHome: probs.pHome,
    pDraw: probs.pDraw,
    pAway: probs.pAway,
  };
}
