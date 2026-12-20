import { computeChronologicalElo, type HistoricalScheduleGame } from './eloEngine.ts';
import type { ExternalFixtureInsights } from './externalProviders.ts';
import { predictWithSoftmaxModel, type TrainedSoftmaxModel } from './mlCalibration.ts';
import type {
  ComparisonTableRow,
  ConfidenceAssessment,
  ConfidenceClassification,
  DataQualityReport,
  DeepMatchAnalysisPayload,
  ExpectedGoalsAnalysis,
  HeadToHeadAnalysis,
  HomeAwaySplitStats,
  IndependentMarketProbabilities,
  MatchContextAnalysis,
  ModelEnsembleBreakdown,
  SquadAvailabilityAnalysis,
  SquadPlayerAbsence,
  StatisticalFormAssessment,
  StructuredPredictionReport,
  TacticalProfile,
  TeamAttackDefenseMetrics,
  TeamFormWindow,
  TeamStrength,
} from './types.ts';

export interface TeamScheduleRecord {
  id: string;
  date: string;
  homeTeamId: string;
  awayTeamId: string;
  homeName: string;
  awayName: string;
  isHomeForSubject: boolean;
  subjectGoals: number;
  opponentGoals: number;
  opponentId: string;
  opponentName: string;
  competition: string;
  completed: boolean;
}

function poissonPmf(lambda: number, k: number): number {
  let fact = 1;
  for (let i = 2; i <= k; i += 1) fact *= i;
  return (Math.exp(-lambda) * Math.pow(lambda, k)) / fact;
}

function clampPct(min: number, max: number, raw: number): number {
  return Math.round(Math.min(max, Math.max(min, raw)));
}

export function extractScheduleRecords(
  scheduleJson: any,
  subjectTeamId: string,
): TeamScheduleRecord[] {
  const events = Array.isArray(scheduleJson?.events) ? scheduleJson.events : [];
  const out: TeamScheduleRecord[] = [];
  for (const ev of events) {
    const comp = ev?.competitions?.[0];
    const statusState = comp?.status?.type?.state;
    const completed = statusState === 'post' || Boolean(comp?.status?.type?.completed);
    if (!completed) continue;

    const competitors = Array.isArray(comp?.competitors) ? comp.competitors : [];
    const home = competitors.find((c: any) => c.homeAway === 'home') ?? competitors[0];
    const away = competitors.find((c: any) => c.homeAway === 'away') ?? competitors[1];
    if (!home || !away) continue;

    const homeId = String(home?.team?.id ?? home?.id ?? '');
    const awayId = String(away?.team?.id ?? away?.id ?? '');
    const homeScore = Number(home?.score?.displayValue ?? home?.score?.value ?? home?.score ?? NaN);
    const awayScore = Number(away?.score?.displayValue ?? away?.score?.value ?? away?.score ?? NaN);
    if (Number.isNaN(homeScore) || Number.isNaN(awayScore)) continue;

    const isHomeForSubject = homeId === subjectTeamId;
    const isAwayForSubject = awayId === subjectTeamId;
    if (!isHomeForSubject && !isAwayForSubject) continue;

    out.push({
      id: String(ev?.id ?? ''),
      date: String(ev?.date ?? ''),
      homeTeamId: homeId,
      awayTeamId: awayId,
      homeName: String(home?.team?.shortDisplayName ?? home?.team?.displayName ?? 'Home'),
      awayName: String(away?.team?.shortDisplayName ?? away?.team?.displayName ?? 'Away'),
      isHomeForSubject,
      subjectGoals: isHomeForSubject ? homeScore : awayScore,
      opponentGoals: isHomeForSubject ? awayScore : homeScore,
      opponentId: isHomeForSubject ? awayId : homeId,
      opponentName: isHomeForSubject
        ? String(away?.team?.shortDisplayName ?? away?.team?.displayName ?? 'Opponent')
        : String(home?.team?.shortDisplayName ?? home?.team?.displayName ?? 'Opponent'),
      competition: String(ev?.season?.displayName ?? comp?.type?.text ?? ''),
      completed: true,
    });
  }
  return out;
}

function computeFormWindow(
  records: TeamScheduleRecord[],
  windowSize: number,
  strengthMap?: Map<string, TeamStrength>,
): TeamFormWindow {
  const slice = records.slice(0, windowSize);
  const count = slice.length;
  if (count === 0) {
    return {
      windowSize,
      matches: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      avgGf: 0,
      avgGa: 0,
      cleanSheets: 0,
      cleanSheetRate: 0,
      failedToScore: 0,
      failedToScoreRate: 0,
      ppg: 0,
      weightedPpg: 0,
      opponentAvgPpg: null,
      consistencyScore: 0,
      formString: '',
    };
  }

  let wins = 0;
  let draws = 0;
  let losses = 0;
  let gf = 0;
  let ga = 0;
  let cleanSheets = 0;
  let failedToScore = 0;
  let weightedPts = 0;
  let weightSum = 0;
  const ptsList: number[] = [];
  const oppPpgs: number[] = [];
  const letters: string[] = [];

  for (let i = 0; i < count; i += 1) {
    const r = slice[i];
    gf += r.subjectGoals;
    ga += r.opponentGoals;
    if (r.opponentGoals === 0) cleanSheets += 1;
    if (r.subjectGoals === 0) failedToScore += 1;

    let pts = 0;
    if (r.subjectGoals > r.opponentGoals) {
      wins += 1;
      pts = 3;
      letters.push('W');
    } else if (r.subjectGoals === r.opponentGoals) {
      draws += 1;
      pts = 1;
      letters.push('D');
    } else {
      losses += 1;
      letters.push('L');
    }
    ptsList.push(pts);

    // Most recent game (index 0) gets higher recency weight
    const recencyWeight = 1.25 - (i / Math.max(1, count)) * 0.5;
    weightedPts += pts * recencyWeight;
    weightSum += recencyWeight;

    const oppStr = strengthMap?.get(r.opponentId);
    if (oppStr) oppPpgs.push(oppStr.ppg);
  }

  const meanPts = ptsList.reduce((a, b) => a + b, 0) / count;
  const variance =
    ptsList.reduce((acc, p) => acc + Math.pow(p - meanPts, 2), 0) / count;
  // Max variance for 0..3 pts is ~2.25; lower variance = higher consistency
  const consistencyScore = Math.round(Math.max(0, Math.min(100, (1 - variance / 2.25) * 100)));

  return {
    windowSize,
    matches: count,
    wins,
    draws,
    losses,
    goalsFor: gf,
    goalsAgainst: ga,
    avgGf: Number((gf / count).toFixed(2)),
    avgGa: Number((ga / count).toFixed(2)),
    cleanSheets,
    cleanSheetRate: Math.round((cleanSheets / count) * 100),
    failedToScore,
    failedToScoreRate: Math.round((failedToScore / count) * 100),
    ppg: Number(meanPts.toFixed(2)),
    weightedPpg: Number((weightedPts / Math.max(0.01, weightSum)).toFixed(2)),
    opponentAvgPpg:
      oppPpgs.length > 0
        ? Number((oppPpgs.reduce((a, b) => a + b, 0) / oppPpgs.length).toFixed(2))
        : null,
    consistencyScore,
    formString: letters.join(''),
  };
}

function computeHomeAwaySplit(
  records: TeamScheduleRecord[],
  subjectRank: number | null,
  strengthMap?: Map<string, TeamStrength>,
): HomeAwaySplitStats {
  const homeGames = records.filter((r) => r.isHomeForSubject);
  const awayGames = records.filter((r) => !r.isHomeForSubject);

  const summarize = (list: TeamScheduleRecord[]) => {
    if (list.length === 0) {
      return { winPct: null, avgGf: null, avgGa: null, csRate: null };
    }
    const wins = list.filter((g) => g.subjectGoals > g.opponentGoals).length;
    const cs = list.filter((g) => g.opponentGoals === 0).length;
    const gf = list.reduce((a, b) => a + b.subjectGoals, 0);
    const ga = list.reduce((a, b) => a + b.opponentGoals, 0);
    return {
      winPct: Math.round((wins / list.length) * 100),
      avgGf: Number((gf / list.length).toFixed(2)),
      avgGa: Number((ga / list.length).toFixed(2)),
      csRate: Math.round((cs / list.length) * 100),
    };
  };

  const hSum = summarize(homeGames);
  const aSum = summarize(awayGames);

  let vsSimilarRankPpg: number | null = null;
  if (subjectRank !== null && strengthMap) {
    const similarGames = records.filter((r) => {
      const oppRank = strengthMap.get(r.opponentId)?.rank;
      return typeof oppRank === 'number' && Math.abs(oppRank - subjectRank) <= 5;
    });
    if (similarGames.length > 0) {
      const pts = similarGames.reduce(
        (acc, g) =>
          acc + (g.subjectGoals > g.opponentGoals ? 3 : g.subjectGoals === g.opponentGoals ? 1 : 0),
        0,
      );
      vsSimilarRankPpg = Number((pts / similarGames.length).toFixed(2));
    }
  }

  return {
    homeMatches: homeGames.length,
    homeWinPct: hSum.winPct,
    homeAvgGf: hSum.avgGf,
    homeAvgGa: hSum.avgGa,
    homeCleanSheetRate: hSum.csRate,
    awayMatches: awayGames.length,
    awayWinPct: aSum.winPct,
    awayAvgGf: aSum.avgGf,
    awayAvgGa: aSum.avgGa,
    awayCleanSheetRate: aSum.csRate,
    vsSimilarRankPpg,
  };
}

function buildHeadToHead(params: {
  homeTeamId: string;
  awayTeamId: string;
  homeTeamName: string;
  awayTeamName: string;
  homeRecords: TeamScheduleRecord[];
  externalH2H: ExternalFixtureInsights['h2hMeetings'];
}): HeadToHeadAnalysis {
  const { homeTeamId, awayTeamId, homeTeamName, awayTeamName, homeRecords, externalH2H } = params;

  const scheduleH2H = homeRecords
    .filter((r) => r.opponentId === awayTeamId)
    .map((r) => ({
      date: r.date,
      homeName: r.isHomeForSubject ? homeTeamName : awayTeamName,
      awayName: r.isHomeForSubject ? awayTeamName : homeTeamName,
      homeScore: r.isHomeForSubject ? r.subjectGoals : r.opponentGoals,
      awayScore: r.isHomeForSubject ? r.opponentGoals : r.subjectGoals,
      competition: r.competition || 'Recent Season',
      subjectWon: r.subjectGoals > r.opponentGoals,
      isDraw: r.subjectGoals === r.opponentGoals,
    }));

  const safeExternalH2H = Array.isArray(externalH2H) ? externalH2H : [];
  if (safeExternalH2H.length > 0) {
    let hw = 0;
    let dr = 0;
    let aw = 0;
    let goals = 0;
    let btts = 0;
    let o25 = 0;
    const lowerHome = homeTeamName.toLowerCase();
    for (const m of safeExternalH2H) {
      const homeIsSubject = m.homeName.toLowerCase().includes(lowerHome.slice(0, 5));
      const subG = homeIsSubject ? m.homeScore : m.awayScore;
      const oppG = homeIsSubject ? m.awayScore : m.homeScore;
      if (subG > oppG) hw += 1;
      else if (subG === oppG) dr += 1;
      else aw += 1;
      const tot = m.homeScore + m.awayScore;
      goals += tot;
      if (m.homeScore > 0 && m.awayScore > 0) btts += 1;
      if (tot >= 3) o25 += 1;
    }
    const n = safeExternalH2H.length;
    return {
      available: true,
      totalMeetings: n,
      recentMeetingsCount: Math.min(5, n),
      homeWins: hw,
      draws: dr,
      awayWins: aw,
      avgGoals: Number((goals / n).toFixed(2)),
      bttsPct: Math.round((btts / n) * 100),
      over25Pct: Math.round((o25 / n) * 100),
      matches: safeExternalH2H.slice(0, 10),
      note: `Verified ${n} head-to-head fixture(s) from historical match series; recency weighted above older seasons.`,
    };
  }

  if (scheduleH2H.length > 0) {
    const n = scheduleH2H.length;
    const hw = scheduleH2H.filter((m) => m.subjectWon).length;
    const dr = scheduleH2H.filter((m) => m.isDraw).length;
    const aw = n - hw - dr;
    const goals = scheduleH2H.reduce((a, b) => a + b.homeScore + b.awayScore, 0);
    const btts = scheduleH2H.filter((m) => m.homeScore > 0 && m.awayScore > 0).length;
    const o25 = scheduleH2H.filter((m) => m.homeScore + m.awayScore >= 3).length;
    return {
      available: true,
      totalMeetings: n,
      recentMeetingsCount: Math.min(5, n),
      homeWins: hw,
      draws: dr,
      awayWins: aw,
      avgGoals: Number((goals / n).toFixed(2)),
      bttsPct: Math.round((btts / n) * 100),
      over25Pct: Math.round((o25 / n) * 100),
      matches: scheduleH2H.map(({ date, homeName, awayName, homeScore, awayScore, competition }) => ({
        date,
        homeName,
        awayName,
        homeScore,
        awayScore,
        competition,
      })),
      note:
        n < 3
          ? `Only ${n} recent meeting(s) found in current season schedules (${homeTeamId} vs ${awayTeamId}). Long-term H2H depth requires API-Football or football-data.org.`
          : `Based on ${n} recent schedule meetings; older meetings carry minimal weight due to squad and tactical turnover.`,
    };
  }

  return {
    available: false,
    totalMeetings: 0,
    recentMeetingsCount: 0,
    homeWins: 0,
    draws: 0,
    awayWins: 0,
    avgGoals: null,
    bttsPct: null,
    over25Pct: null,
    matches: [],
    note: 'No recent direct meetings found in current schedule window; H2H excluded from prediction weights.',
  };
}

function buildDixonColesMarkets(lambdaHome: number, lambdaAway: number) {
  const rho = -0.065;
  let totalWeight = 0;
  let pHomeWin = 0;
  let pDraw = 0;
  let pAwayWin = 0;
  let pOver15 = 0;
  let pOver25 = 0;
  let pOver35 = 0;
  let pBts = 0;
  let pHomeScore = 0;
  let pAwayScore = 0;
  let pHomeOver25 = 0;
  let pHomeUnder25 = 0;
  let pDrawUnder25 = 0;
  let pAwayOver25 = 0;
  let pAwayUnder25 = 0;
  let pHomeCleanSheet = 0;
  let pAwayCleanSheet = 0;
  let pMulti1to3 = 0;
  let pMulti2to4 = 0;
  let pGroup01 = 0;
  let pGroup23 = 0;
  let pGroup4Plus = 0;
  let p00 = 0;
  const cells: Array<{ score: string; prob: number }> = [];

  for (let h = 0; h <= 6; h += 1) {
    const ph = poissonPmf(lambdaHome, h);
    for (let a = 0; a <= 6; a += 1) {
      let tau = 1;
      if (h === 0 && a === 0) tau = Math.max(0.5, 1 - lambdaHome * lambdaAway * rho);
      else if (h === 1 && a === 0) tau = Math.max(0.5, 1 + lambdaAway * rho);
      else if (h === 0 && a === 1) tau = Math.max(0.5, 1 + lambdaHome * rho);
      else if (h === 1 && a === 1) tau = Math.max(0.5, 1 - rho);

      const p = Math.max(0, ph * poissonPmf(lambdaAway, a) * tau);
      totalWeight += p;
      const tot = h + a;
      if (h > a) {
        pHomeWin += p;
        if (tot >= 3) pHomeOver25 += p;
        else pHomeUnder25 += p;
      } else if (a > h) {
        pAwayWin += p;
        if (tot >= 3) pAwayOver25 += p;
        else pAwayUnder25 += p;
      } else {
        pDraw += p;
        if (tot <= 2) pDrawUnder25 += p;
      }
      if (tot >= 2) pOver15 += p;
      if (tot >= 3) pOver25 += p;
      if (tot >= 4) pOver35 += p;
      if (h > 0 && a > 0) pBts += p;
      if (h > 0) pHomeScore += p;
      if (a > 0) pAwayScore += p;
      if (a === 0) pHomeCleanSheet += p;
      if (h === 0) pAwayCleanSheet += p;
      if (tot >= 1 && tot <= 3) pMulti1to3 += p;
      if (tot >= 2 && tot <= 4) pMulti2to4 += p;
      if (tot <= 1) pGroup01 += p;
      else if (tot <= 3) pGroup23 += p;
      else pGroup4Plus += p;
      if (h === 0 && a === 0) p00 += p;
      if (h <= 4 && a <= 4) {
        cells.push({ score: `${h}-${a}`, prob: p });
      }
    }
  }

  const norm = totalWeight > 0 ? totalWeight : 1;
  pHomeWin /= norm;
  pDraw /= norm;
  pAwayWin /= norm;
  pOver15 /= norm;
  pOver25 /= norm;
  pOver35 /= norm;
  pBts /= norm;
  pHomeScore /= norm;
  pAwayScore /= norm;

  const scoreTop = cells
    .map((c) => {
      const p = c.prob / norm;
      return {
        score: c.score,
        rawP: p,
        probabilityPct: Math.max(2, Math.min(30, Math.round(p * 100))),
        fairOdd: (1 / Math.max(0.03, p)).toFixed(2),
      };
    })
    .sort((a, b) => b.rawP - a.rawP)
    .slice(0, 5)
    .map(({ score, probabilityPct, fairOdd }) => ({ score, probabilityPct, fairOdd }));

  // 1st Half (~44% goals) and 2nd Half (~56% goals) analytical Poisson splits
  const lh1 = lambdaHome * 0.44;
  const la1 = lambdaAway * 0.44;
  const lh2 = lambdaHome * 0.56;
  const la2 = lambdaAway * 0.56;

  let p1HHome = 0;
  let p1HDraw = 0;
  let p1HAway = 0;
  let p1HO05 = 0;
  let p1HO15 = 0;
  for (let h1 = 0; h1 <= 4; h1 += 1) {
    const ph = poissonPmf(lh1, h1);
    for (let a1 = 0; a1 <= 4; a1 += 1) {
      const p = ph * poissonPmf(la1, a1);
      if (h1 > a1) p1HHome += p;
      else if (a1 > h1) p1HAway += p;
      else p1HDraw += p;
      if (h1 + a1 >= 1) p1HO05 += p;
      if (h1 + a1 >= 2) p1HO15 += p;
    }
  }

  let p2HO05 = 0;
  let p2HO15 = 0;
  let p2HHome = 0;
  let p2HAway = 0;
  for (let h2 = 0; h2 <= 4; h2 += 1) {
    const ph = poissonPmf(lh2, h2);
    for (let a2 = 0; a2 <= 4; a2 += 1) {
      const p = ph * poissonPmf(la2, a2);
      if (h2 > a2) p2HHome += p;
      else if (a2 > h2) p2HAway += p;
      if (h2 + a2 >= 1) p2HO05 += p;
      if (h2 + a2 >= 2) p2HO15 += p;
    }
  }

  // Win Either Half = 1 - P(not win 1H) * P(not win 2H)
  const pHomeWinEitherHalf = 1 - (1 - p1HHome) * (1 - p2HHome);
  const pAwayWinEitherHalf = 1 - (1 - p1HAway) * (1 - p2HAway);

  // First Goal Team: conditional on at least 1 goal, proportional to arrival rates lambdaHome / (lambdaHome + lambdaAway)
  const totalLam = Math.max(0.2, lambdaHome + lambdaAway);
  const pNoGoal = p00 / norm;
  const pAnyGoal = Math.max(0, 1 - pNoGoal);
  const pFirstGoalHome = pAnyGoal * (lambdaHome / totalLam);
  const pFirstGoalAway = pAnyGoal * (lambdaAway / totalLam);

  // Team totals
  const pHomeO05 = 1 - poissonPmf(lambdaHome, 0);
  const pHomeO15 = 1 - (poissonPmf(lambdaHome, 0) + poissonPmf(lambdaHome, 1));
  const pAwayO05 = 1 - poissonPmf(lambdaAway, 0);
  const pAwayO15 = 1 - (poissonPmf(lambdaAway, 0) + poissonPmf(lambdaAway, 1));

  // Asian Handicap line chosen dynamically from goal difference expectation
  const expDiff = lambdaHome - lambdaAway;
  const ahLineNum =
    expDiff >= 0.75
      ? -0.75
      : expDiff >= 0.35
        ? -0.5
        : expDiff <= -0.75
          ? 0.75
          : expDiff <= -0.35
            ? 0.5
            : 0;
  const ahLineLabel =
    ahLineNum === 0 ? 'Home 0.0 (DNB)' : ahLineNum < 0 ? `Home ${ahLineNum}` : `Home +${ahLineNum}`;

  let ahHomeWin = 0;
  let ahPush = 0;
  let ahAwayWin = 0;
  for (let h = 0; h <= 6; h += 1) {
    const ph = poissonPmf(lambdaHome, h);
    for (let a = 0; a <= 6; a += 1) {
      const p = (ph * poissonPmf(lambdaAway, a)) / norm;
      const adjusted = h + ahLineNum - a;
      if (adjusted > 0.26) ahHomeWin += p;
      else if (adjusted < -0.26) ahAwayWin += p;
      else if (Math.abs(adjusted) < 0.01) ahPush += p;
      else if (adjusted > 0) {
        ahHomeWin += p * 0.5;
        ahPush += p * 0.5;
      } else {
        ahAwayWin += p * 0.5;
        ahPush += p * 0.5;
      }
    }
  }

  return {
    pHomeWin,
    pDraw,
    pAwayWin,
    pOver15,
    pOver25,
    pOver35,
    pBts,
    pHomeScore,
    pAwayScore,
    p1HHome,
    p1HDraw,
    p1HAway,
    p1HO05,
    p1HO15,
    p2HO05,
    p2HO15,
    pHomeO05,
    pHomeO15,
    pAwayO05,
    pAwayO15,
    ah: {
      line: ahLineLabel,
      homeCoverProb: clampPct(5, 95, ahHomeWin * 100),
      awayCoverProb: clampPct(5, 95, ahAwayWin * 100),
      pushProb: clampPct(0, 45, ahPush * 100),
    },
    scoreTop,
    combo1x2Ou25: {
      homeOver25: clampPct(3, 75, (pHomeOver25 / norm) * 100),
      homeUnder25: clampPct(3, 75, (pHomeUnder25 / norm) * 100),
      drawUnder25: clampPct(3, 60, (pDrawUnder25 / norm) * 100),
      awayOver25: clampPct(3, 75, (pAwayOver25 / norm) * 100),
      awayUnder25: clampPct(3, 75, (pAwayUnder25 / norm) * 100),
    },
    winEitherHalf: {
      home: clampPct(15, 92, pHomeWinEitherHalf * 100),
      away: clampPct(12, 90, pAwayWinEitherHalf * 100),
    },
    cleanSheet: {
      home: clampPct(8, 82, (pHomeCleanSheet / norm) * 100),
      away: clampPct(6, 78, (pAwayCleanSheet / norm) * 100),
    },
    multigoals: {
      range1to3: clampPct(25, 88, (pMulti1to3 / norm) * 100),
      range2to4: clampPct(25, 85, (pMulti2to4 / norm) * 100),
    },
    firstGoalTeam: {
      home: clampPct(12, 82, pFirstGoalHome * 100),
      none: clampPct(2, 35, pNoGoal * 100),
      away: clampPct(10, 78, pFirstGoalAway * 100),
    },
    scoreGroups: {
      low01: clampPct(6, 65, (pGroup01 / norm) * 100),
      mid23: clampPct(20, 72, (pGroup23 / norm) * 100),
      high4Plus: clampPct(6, 68, (pGroup4Plus / norm) * 100),
    },
  };
}

export function buildFullDeepAnalysis(params: {
  match: any;
  summaryJson: any;
  homeScheduleJson: any;
  awayScheduleJson: any;
  strengthMap: Map<string, TeamStrength>;
  externalInsights: ExternalFixtureInsights;
  mlModel: TrainedSoftmaxModel;
}): DeepMatchAnalysisPayload {
  const {
    match,
    summaryJson,
    homeScheduleJson,
    awayScheduleJson,
    strengthMap,
    externalInsights,
    mlModel,
  } = params;

  const homeTeamId = String(match.home.team.id);
  const awayTeamId = String(match.away.team.id);
  const homeName = String(match.home.team.shortName || match.home.team.name);
  const awayName = String(match.away.team.shortName || match.away.team.name);
  const cutoffIso = String(match.date || new Date().toISOString());
  const cutoffMs = Date.parse(cutoffIso) || Date.now();

  const homeRecordsAll = extractScheduleRecords(homeScheduleJson, homeTeamId)
    .filter((r) => Date.parse(r.date) < cutoffMs)
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  const awayRecordsAll = extractScheduleRecords(awayScheduleJson, awayTeamId)
    .filter((r) => Date.parse(r.date) < cutoffMs)
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));

  const homeL5 = computeFormWindow(homeRecordsAll, 5, strengthMap);
  const homeL10 = computeFormWindow(homeRecordsAll, 10, strengthMap);
  const homeL15 = computeFormWindow(homeRecordsAll, 15, strengthMap);
  const awayL5 = computeFormWindow(awayRecordsAll, 5, strengthMap);
  const awayL10 = computeFormWindow(awayRecordsAll, 10, strengthMap);
  const awayL15 = computeFormWindow(awayRecordsAll, 15, strengthMap);

  const homeStr = strengthMap.get(homeTeamId);
  const awayStr = strengthMap.get(awayTeamId);

  const homeSplit = computeHomeAwaySplit(homeRecordsAll, homeStr?.rank ?? null, strengthMap);
  const awaySplit = computeHomeAwaySplit(awayRecordsAll, awayStr?.rank ?? null, strengthMap);

  const headToHead = buildHeadToHead({
    homeTeamId,
    awayTeamId,
    homeTeamName: homeName,
    awayTeamName: awayName,
    homeRecords: homeRecordsAll,
    externalH2H: externalInsights.h2hMeetings,
  });

  // Model 2: Chronological Elo built strictly prior to match cutoff
  const historicalGames: HistoricalScheduleGame[] = [...homeRecordsAll, ...awayRecordsAll].map(
    (r) => ({
      id: r.id,
      date: r.date,
      homeTeamId: r.homeTeamId,
      awayTeamId: r.awayTeamId,
      homeName: r.homeName,
      awayName: r.awayName,
      homeScore: r.isHomeForSubject ? r.subjectGoals : r.opponentGoals,
      awayScore: r.isHomeForSubject ? r.opponentGoals : r.subjectGoals,
      competition: r.competition,
    }),
  );
  const elo = computeChronologicalElo({
    leagueCode: match.leagueCode,
    homeTeamId,
    awayTeamId,
    cutoffIso,
    games: historicalGames,
    strengthMap,
  });

  // Model 1: Dixon-Coles Poisson combining league-normalized attack/defense + home/away venue splits + recency form
  const leagueAvgGf = homeStr?.leagueAvgGf ?? awayStr?.leagueAvgGf ?? 1.35;
  const homeAtkBase = homeStr?.attackRating ?? 1.0;
  const homeDefBase = homeStr?.defenseRating ?? 1.0;
  const awayAtkBase = awayStr?.attackRating ?? 1.0;
  const awayDefBase = awayStr?.defenseRating ?? 1.0;

  const homeVenueGfRatio =
    homeSplit.homeAvgGf !== null && homeSplit.homeMatches >= 3
      ? homeSplit.homeAvgGf / leagueAvgGf
      : homeAtkBase;
  const awayVenueGfRatio =
    awaySplit.awayAvgGf !== null && awaySplit.awayMatches >= 3
      ? awaySplit.awayAvgGf / leagueAvgGf
      : awayAtkBase;
  const homeVenueGaRatio =
    homeSplit.homeAvgGa !== null && homeSplit.homeMatches >= 3
      ? homeSplit.homeAvgGa / leagueAvgGf
      : homeDefBase;
  const awayVenueGaRatio =
    awaySplit.awayAvgGa !== null && awaySplit.awayMatches >= 3
      ? awaySplit.awayAvgGa / leagueAvgGf
      : awayDefBase;

  const blendedHomeAtk = homeAtkBase * 0.65 + Math.max(0.55, Math.min(1.85, homeVenueGfRatio)) * 0.35;
  const blendedAwayAtk = awayAtkBase * 0.65 + Math.max(0.55, Math.min(1.85, awayVenueGfRatio)) * 0.35;
  const blendedHomeDef = homeDefBase * 0.65 + Math.max(0.55, Math.min(1.85, homeVenueGaRatio)) * 0.35;
  const blendedAwayDef = awayDefBase * 0.65 + Math.max(0.55, Math.min(1.85, awayVenueGaRatio)) * 0.35;

  const homeFormBoost =
    homeL5.matches >= 3 ? Math.max(0.84, Math.min(1.18, 1 + (homeL5.weightedPpg - 1.38) * 0.06)) : 1.0;
  const awayFormBoost =
    awayL5.matches >= 3 ? Math.max(0.84, Math.min(1.18, 1 + (awayL5.weightedPpg - 1.38) * 0.06)) : 1.0;

  const lambdaHome = Number(
    Math.min(3.35, Math.max(0.45, leagueAvgGf * 1.1 * blendedHomeAtk * blendedAwayDef * homeFormBoost)).toFixed(2),
  );
  const lambdaAway = Number(
    Math.min(3.05, Math.max(0.38, leagueAvgGf * 0.89 * blendedAwayAtk * blendedHomeDef * awayFormBoost)).toFixed(2),
  );

  const poissonMarkets = buildDixonColesMarkets(lambdaHome, lambdaAway);

  // Model 4: Statistical Form Model
  const homeFormComposite =
    homeL5.matches > 0
      ? homeL5.weightedPpg * 0.55 +
        (homeL10.matches > 0 ? homeL10.ppg * 0.3 : homeL5.ppg * 0.3) +
        (homeSplit.homeWinPct !== null ? (homeSplit.homeWinPct / 100) * 3 * 0.15 : 0.2)
      : (homeStr?.ppg ?? 1.35);
  const awayFormComposite =
    awayL5.matches > 0
      ? awayL5.weightedPpg * 0.55 +
        (awayL10.matches > 0 ? awayL10.ppg * 0.3 : awayL5.ppg * 0.3) +
        (awaySplit.awayWinPct !== null ? (awaySplit.awayWinPct / 100) * 3 * 0.15 : 0.2)
      : (awayStr?.ppg ?? 1.3);

  const formGap = homeFormComposite + 0.18 - awayFormComposite;
  const formPHomeRaw = 1 / (1 + Math.exp(-formGap * 1.15));
  const formPDraw = Math.max(0.14, Math.min(0.33, 0.28 * Math.exp(-Math.pow(formGap / 1.4, 2))));
  const formRem = 1 - formPDraw;
  const statisticalForm: StatisticalFormAssessment = {
    homeScore: Number(homeFormComposite.toFixed(2)),
    awayScore: Number(awayFormComposite.toFixed(2)),
    pHome: formRem * formPHomeRaw,
    pDraw: formPDraw,
    pAway: formRem * (1 - formPHomeRaw),
  };

  // Model 3: Shot-Quality Empirical xG Model (computed from verified L5 boxscores, never invented)
  const hasRealProviderXg =
    externalInsights.providerXgAvailable &&
    externalInsights.providerXgHome !== null &&
    externalInsights.providerXgAway !== null;

  // Boxscore shots/possession: prefer live/ended summary, else real empirical L5 boxscore averages
  const boxTeams = Array.isArray(summaryJson?.boxscore?.teams) ? summaryJson.boxscore.teams : [];
  const homeBox = boxTeams.find((t: any) => String(t?.team?.id) === homeTeamId) ?? boxTeams[0];
  const awayBox = boxTeams.find((t: any) => String(t?.team?.id) === awayTeamId) ?? boxTeams[1];
  const readStat = (box: any, name: string): number | null => {
    const found = (box?.statistics ?? []).find((s: any) => s.name === name);
    if (!found) return null;
    const v = parseFloat(String(found.displayValue ?? ''));
    return Number.isFinite(v) ? v : null;
  };
  const empH = externalInsights.homeBoxscoreStats;
  const empA = externalInsights.awayBoxscoreStats;

  const hShots = readStat(homeBox, 'totalShots') ?? empH?.shotsPerGame ?? null;
  const hSot = readStat(homeBox, 'shotsOnTarget') ?? empH?.shotsOnTargetPerGame ?? null;
  const aShots = readStat(awayBox, 'totalShots') ?? empA?.shotsPerGame ?? null;
  const aSot = readStat(awayBox, 'shotsOnTarget') ?? empA?.shotsOnTargetPerGame ?? null;
  const hPoss = readStat(homeBox, 'possessionPct') ?? empH?.possessionAvg ?? null;
  const aPoss = readStat(awayBox, 'possessionPct') ?? empA?.possessionAvg ?? null;
  const shotQualityAvailable = hShots !== null && aShots !== null;

  const homeHistConv =
    hShots && hShots > 0 && homeL5.avgGf > 0
      ? Math.round((homeL5.avgGf / hShots) * 100)
      : null;
  const awayHistConv =
    aShots && aShots > 0 && awayL5.avgGf > 0
      ? Math.round((awayL5.avgGf / aShots) * 100)
      : null;

  const expectedGoals: ExpectedGoalsAnalysis = {
    providerXgAvailable: hasRealProviderXg,
    shotQualityAvailable,
    source: hasRealProviderXg
      ? 'Shot-Quality Empirical xG (L5 Boxscores) + Dixon-Coles Poisson λ'
      : 'Dixon-Coles Poisson λ (Derived from normalized goals for/against)',
    modelLambdaHome: lambdaHome,
    modelLambdaAway: lambdaAway,
    modelTotalXg: Number((lambdaHome + lambdaAway).toFixed(2)),
    providerXgHome: externalInsights.providerXgHome,
    providerXgAgainstHome: empH?.shotQualityXgAgainst ?? null,
    providerXgAway: externalInsights.providerXgAway,
    providerXgAgainstAway: empA?.shotQualityXgAgainst ?? null,
    homeShotsPerGame: hShots,
    homeShotsOnTargetPerGame: hSot,
    homeShotConversionPct:
      match.status?.state !== 'pre' && hShots && hShots > 0 && Number(match.home?.score) >= 0
        ? Math.round((Number(match.home.score) / hShots) * 100)
        : homeHistConv,
    awayShotsPerGame: aShots,
    awayShotsOnTargetPerGame: aSot,
    awayShotConversionPct:
      match.status?.state !== 'pre' && aShots && aShots > 0 && Number(match.away?.score) >= 0
        ? Math.round((Number(match.away.score) / aShots) * 100)
        : awayHistConv,
    note: hasRealProviderXg
      ? externalInsights.xgSourceNote ||
        'Empirical Shot-Quality xG derived from verified recent match boxscores and blended with Poisson λ.'
      : 'Recent boxscore shot volume unavailable for this matchup; goal expectation (λ) relies on verified scoring and conceding rates.',
  };

  // Model 5: Chronological ML Logistic Regression
  const mlFeatures: [number, number, number, number, number] = [
    (poissonMarkets.pHomeWin - poissonMarkets.pAwayWin) * 2.0,
    (poissonMarkets.pHomeWin - 0.33) * 1.5,
    (poissonMarkets.pAwayWin - 0.33) * 1.5,
    (lambdaHome + lambdaAway - 2.5) * 0.5,
    1.0,
  ];
  const mlAssessment = predictWithSoftmaxModel(mlModel, mlFeatures);

  // Model 6: Adaptive Calibrated Ensemble (renormalized over active models only)
  const baseWeights = {
    poisson: 0.44,
    elo: 0.3,
    form: 0.26,
    xg: hasRealProviderXg ? 0.14 : 0,
    ml: mlAssessment.trained ? 0.16 : 0,
  };
  const wSum =
    baseWeights.poisson + baseWeights.elo + baseWeights.form + baseWeights.xg + baseWeights.ml;

  const wPoisson = baseWeights.poisson / wSum;
  const wElo = baseWeights.elo / wSum;
  const wForm = baseWeights.form / wSum;
  const wXg = baseWeights.xg / wSum;
  const wMl = baseWeights.ml / wSum;

  let xgP: { pHome: number; pDraw: number; pAway: number } | null = null;
  if (hasRealProviderXg && externalInsights.providerXgHome !== null && externalInsights.providerXgAway !== null) {
    const xgDiff = externalInsights.providerXgHome + 0.15 - externalInsights.providerXgAway;
    const ph = 1 / (1 + Math.exp(-xgDiff * 1.3));
    const pd = 0.25 * Math.exp(-Math.pow(xgDiff / 1.3, 2));
    xgP = { pHome: (1 - pd) * ph, pDraw: pd, pAway: (1 - pd) * (1 - ph) };
  }

  let ensHome =
    poissonMarkets.pHomeWin * wPoisson +
    elo.pHome * wElo +
    statisticalForm.pHome * wForm +
    (xgP ? xgP.pHome * wXg : 0) +
    (mlAssessment.trained && mlAssessment.pHome !== null ? mlAssessment.pHome * wMl : 0);

  let ensDraw =
    poissonMarkets.pDraw * wPoisson +
    elo.pDraw * wElo +
    statisticalForm.pDraw * wForm +
    (xgP ? xgP.pDraw * wXg : 0) +
    (mlAssessment.trained && mlAssessment.pDraw !== null ? mlAssessment.pDraw * wMl : 0);

  let ensAway =
    poissonMarkets.pAwayWin * wPoisson +
    elo.pAway * wElo +
    statisticalForm.pAway * wForm +
    (xgP ? xgP.pAway * wXg : 0) +
    (mlAssessment.trained && mlAssessment.pAway !== null ? mlAssessment.pAway * wMl : 0);

  const ensTotal = ensHome + ensDraw + ensAway || 1;
  ensHome /= ensTotal;
  ensDraw /= ensTotal;
  ensAway /= ensTotal;

  // Measure pairwise model agreement (100 = identical probabilities across active models)
  const activeModels = [
    { h: poissonMarkets.pHomeWin, d: poissonMarkets.pDraw, a: poissonMarkets.pAwayWin },
    { h: elo.pHome, d: elo.pDraw, a: elo.pAway },
    { h: statisticalForm.pHome, d: statisticalForm.pDraw, a: statisticalForm.pAway },
  ];
  if (mlAssessment.trained && mlAssessment.pHome !== null && mlAssessment.pDraw !== null && mlAssessment.pAway !== null) {
    activeModels.push({ h: mlAssessment.pHome, d: mlAssessment.pDraw, a: mlAssessment.pAway });
  }
  let pairwiseDistSum = 0;
  let pairCount = 0;
  for (let i = 0; i < activeModels.length; i += 1) {
    for (let j = i + 1; j < activeModels.length; j += 1) {
      const tvd =
        0.5 *
        (Math.abs(activeModels[i].h - activeModels[j].h) +
          Math.abs(activeModels[i].d - activeModels[j].d) +
          Math.abs(activeModels[i].a - activeModels[j].a));
      pairwiseDistSum += tvd;
      pairCount += 1;
    }
  }
  const avgTvd = pairCount > 0 ? pairwiseDistSum / pairCount : 0;
  const modelAgreementPct = clampPct(35, 97, (1 - avgTvd * 2.2) * 100);

  // Squad & Lineups extraction from ESPN summary + external provider (NO fabrication)
  const rawInjuries = Array.isArray(summaryJson?.injuries) ? summaryJson.injuries : [];
  const homeAbsences: SquadPlayerAbsence[] = [...externalInsights.homeInjuries];
  const awayAbsences: SquadPlayerAbsence[] = [...externalInsights.awayInjuries];

  for (const grp of rawInjuries) {
    const tId = String(grp?.team?.id ?? '');
    const list = Array.isArray(grp?.injuries) ? grp.injuries : [];
    for (const inj of list) {
      const pName = String(inj?.athlete?.displayName ?? inj?.athlete?.shortName ?? '').trim();
      if (!pName) continue;
      const statusText = String(inj?.status ?? '').toLowerCase();
      const entry: SquadPlayerAbsence = {
        name: pName,
        position: inj?.athlete?.position?.abbreviation
          ? String(inj.athlete.position.abbreviation)
          : undefined,
        status: statusText.includes('out') || statusText.includes('susp') ? 'confirmed' : 'probable',
        reason: String(inj?.type?.description ?? inj?.details?.type ?? inj?.status ?? 'Reported'),
      };
      if (tId === homeTeamId) homeAbsences.push(entry);
      else if (tId === awayTeamId) awayAbsences.push(entry);
    }
  }

  const rosters = Array.isArray(summaryJson?.rosters) ? summaryJson.rosters : [];
  const homeRoster = rosters.find((r: any) => String(r?.team?.id) === homeTeamId);
  const awayRoster = rosters.find((r: any) => String(r?.team?.id) === awayTeamId);
  const homeStarters = Array.isArray(homeRoster?.roster)
    ? homeRoster.roster.filter((p: any) => p?.starter)
    : [];
  const awayStarters = Array.isArray(awayRoster?.roster)
    ? awayRoster.roster.filter((p: any) => p?.starter)
    : [];

  const confirmedLineupsAvailable = homeStarters.length >= 9 && awayStarters.length >= 9;
  const injuriesDataAvailable = externalInsights.injuriesAvailable || rawInjuries.length > 0;

  const squad: SquadAvailabilityAnalysis = {
    confirmedLineupsAvailable,
    injuriesDataAvailable,
    homeStarterCount: homeStarters.length,
    awayStarterCount: awayStarters.length,
    homeAbsences: homeAbsences.slice(0, 8),
    awayAbsences: awayAbsences.slice(0, 8),
    impactSummary: injuriesDataAvailable
      ? `${homeAbsences.length} recorded note(s) for ${homeName} and ${awayAbsences.length} for ${awayName}.`
      : confirmedLineupsAvailable
        ? 'Confirmed starting XI published by match feed; no injury withdrawals reported.'
        : 'Official starting XI will appear once matchday lineups are released (~60 min pre-kickoff).',
  };

  // Context, Rest Days & Motivation
  const calcRestDays = (records: TeamScheduleRecord[]): number | null => {
    if (records.length === 0) return null;
    const prevMs = Date.parse(records[0].date);
    if (Number.isNaN(prevMs)) return null;
    const days = Math.round((cutoffMs - prevMs) / 86_400_000);
    return days >= 0 && days <= 90 ? days : null;
  };
  const calc14dCount = (records: TeamScheduleRecord[]): number | null => {
    if (records.length === 0) return null;
    const minMs = cutoffMs - 14 * 86_400_000;
    return records.filter((r) => Date.parse(r.date) >= minMs).length;
  };

  const homeRestDays = calcRestDays(homeRecordsAll);
  const awayRestDays = calcRestDays(awayRecordsAll);
  const home14d = calc14dCount(homeRecordsAll);
  const away14d = calc14dCount(awayRecordsAll);

  const motivationNotes: string[] = [];
  if (homeStr?.rank && homeStr?.leagueSize) {
    if (homeStr.rank <= 4) {
      motivationNotes.push(`${homeName} sits #${homeStr.rank} (title / Champions League qualification zone).`);
    } else if (homeStr.rank >= homeStr.leagueSize - 3) {
      motivationNotes.push(`${homeName} sits #${homeStr.rank} (relegation pressure zone).`);
    }
  }
  if (awayStr?.rank && awayStr?.leagueSize) {
    if (awayStr.rank <= 4) {
      motivationNotes.push(`${awayName} sits #${awayStr.rank} (title / European qualification zone).`);
    } else if (awayStr.rank >= awayStr.leagueSize - 3) {
      motivationNotes.push(`${awayName} sits #${awayStr.rank} (relegation battle zone).`);
    }
  }
  if (homeRestDays !== null && awayRestDays !== null && Math.abs(homeRestDays - awayRestDays) >= 2) {
    const fresher = homeRestDays > awayRestDays ? homeName : awayName;
    motivationNotes.push(
      `${fresher} holds a rest advantage (${Math.max(homeRestDays, awayRestDays)}d vs ${Math.min(homeRestDays, awayRestDays)}d since last fixture).`,
    );
  }
  if (motivationNotes.length === 0) {
    motivationNotes.push('Balanced mid-schedule fixture context with no extreme rest mismatch detected.');
  }

  const context: MatchContextAnalysis = {
    homeRank: homeStr?.rank ?? null,
    awayRank: awayStr?.rank ?? null,
    leagueSize: homeStr?.leagueSize ?? awayStr?.leagueSize ?? null,
    homeRestDays,
    awayRestDays,
    homeMatchesLast14d: home14d,
    awayMatchesLast14d: away14d,
    venue: String(match.venue || 'Verified Venue Unavailable'),
    competitionStage: match.leagueCode.startsWith('uefa.') ? 'Continental Competition' : 'League Matchday',
    motivationNotes,
  };

  // Tactical profile strictly from verifiable roster formations, boxscore possession & style metrics
  const homeFormation =
    (homeRoster?.formation ? String(homeRoster.formation) : null) ??
    empH?.latestFormation ??
    null;
  const awayFormation =
    (awayRoster?.formation ? String(awayRoster.formation) : null) ??
    empA?.latestFormation ??
    null;
  const tacticalNotes: string[] = [];
  if (homeFormation || awayFormation) {
    tacticalNotes.push(
      `Formations observed: ${homeName} (${homeFormation || 'Pending'}) vs ${awayName} (${awayFormation || 'Pending'}).`,
    );
  }
  if (hPoss !== null && aPoss !== null) {
    const styleNote =
      hPoss >= 55 && aPoss <= 46
        ? `${homeName} dominates territory (${hPoss}% avg possession), while ${awayName} absorbs pressure and counters (${aPoss}%).`
        : aPoss >= 55 && hPoss <= 46
          ? `${awayName} controls possession (${aPoss}%), placing ${homeName} in a compact transitional block (${hPoss}%).`
          : `Balanced possession profile (${hPoss}% vs ${aPoss}%).`;
    tacticalNotes.push(styleNote);
  }
  if (externalInsights.refereeName) {
    tacticalNotes.push(`Appointed match referee: ${externalInsights.refereeName}.`);
  }
  if (tacticalNotes.length === 0) {
    tacticalNotes.push('Pre-match formation and pressing telemetry pending kickoff lineups.');
  }
  const tactical: TacticalProfile = {
    homeFormation,
    awayFormation,
    homePossessionAvg: hPoss,
    awayPossessionAvg: aPoss,
    tacticalNotes,
    dataAvailable: Boolean(homeFormation || awayFormation || (hPoss !== null && aPoss !== null)),
  };

  // Attack / Defense Profiles
  const buildAtkDef = (
    l10: TeamFormWindow,
    str: TeamStrength | undefined,
    firstHalfShare: number | null,
  ): TeamAttackDefenseMetrics => {
    const avgGf = l10.matches > 0 ? l10.avgGf : Number((str?.gfPerGame ?? 1.25).toFixed(2));
    const avgGa = l10.matches > 0 ? l10.avgGa : Number((str?.gaPerGame ?? 1.25).toFixed(2));
    const atkEff = clampPct(15, 95, 45 + (avgGf - 1.25) * 28);
    const defStruct = clampPct(15, 95, 55 + (1.25 - avgGa) * 28 + (l10.cleanSheetRate - 25) * 0.25);
    return {
      avgGoalsScored: avgGf,
      avgGoalsConceded: avgGa,
      cleanSheetRate: l10.matches > 0 ? l10.cleanSheetRate : null,
      failedToScoreRate: l10.matches > 0 ? l10.failedToScoreRate : null,
      firstHalfGoalSharePct: firstHalfShare,
      secondHalfGoalSharePct: firstHalfShare !== null ? Math.max(0, 100 - firstHalfShare) : null,
      attackEfficiencyScore: atkEff,
      defensiveStructureScore: defStruct,
    };
  };
  const homeAtkDef = buildAtkDef(homeL10, homeStr, empH?.firstHalfGoalSharePct ?? null);
  const awayAtkDef = buildAtkDef(awayL10, awayStr, empA?.firstHalfGoalSharePct ?? null);

  // Data Quality & Completeness calculation
  const verifiedData: string[] = ['Live Fixture & Kickoff Time', 'Chronological Elo Ratings'];
  const unavailableData: string[] = [];
  const uncertainData: string[] = [];
  const providersUsed = Array.from(new Set(externalInsights.providersUsed));

  if ((homeStr?.gamesPlayed ?? 0) >= 3 && (awayStr?.gamesPlayed ?? 0) >= 3) {
    verifiedData.push('League Standings & Normalized Attack/Defense Rates');
  } else {
    unavailableData.push('Full Season League Standings Sample (< 3 matches)');
  }
  if (homeL10.matches >= 5 && awayL10.matches >= 5) {
    verifiedData.push(`Recent Team Schedules (${homeL10.matches} & ${awayL10.matches} matches)`);
  } else {
    uncertainData.push('Shallow Recent Match History (< 5 schedule fixtures)');
  }
  if (headToHead.available) verifiedData.push(`Head-to-Head History (${headToHead.totalMeetings} meetings)`);
  else unavailableData.push('Recent Head-to-Head Meetings');

  if (hasRealProviderXg) verifiedData.push('Empirical Shot-Quality xG (L5 Boxscores)');
  else unavailableData.push('Recent Match Shot Boxscores');

  if (externalInsights.cornersAvailable) verifiedData.push('L5 Empirical Corner Averages');
  if (externalInsights.cardsAvailable) verifiedData.push('L5 Empirical Card & Foul Averages');

  if (injuriesDataAvailable) verifiedData.push('Matchday Injury Notes');
  if (confirmedLineupsAvailable) verifiedData.push('Confirmed Starting Lineups');
  else uncertainData.push('Official Starting XI Not Yet Released');

  if (externalInsights.marketOdds.available) verifiedData.push('Pre-Match Market Odds Consensus');

  const completenessScore = Math.round(
    24 +
      ((homeStr?.gamesPlayed ?? 0) >= 3 && (awayStr?.gamesPlayed ?? 0) >= 3 ? 20 : 6) +
      (homeL10.matches >= 5 && awayL10.matches >= 5 ? 20 : homeL5.matches >= 3 ? 10 : 0) +
      (headToHead.available ? 10 : 0) +
      (hasRealProviderXg ? 10 : 0) +
      (externalInsights.cornersAvailable ? 6 : 0) +
      (confirmedLineupsAvailable ? 6 : 0) +
      (externalInsights.marketOdds.available ? 4 : 0),
  );
  const dataCompletenessPct = Math.min(98, Math.max(18, completenessScore));

  // Ensemble Percentages (1X2 normalized integer percentages summing to 100, never 100%)
  const homePct = Math.max(2, Math.min(94, Math.round(ensHome * 100)));
  const drawPct = Math.max(2, Math.min(60, Math.round(ensDraw * 100)));
  const awayPct = Math.max(2, 100 - homePct - drawPct);

  const maxOutcomeProbPct = Math.max(homePct, drawPct, awayPct);
  const uncertaintyPct = clampPct(
    12,
    88,
    (100 - modelAgreementPct) * 0.45 +
      (100 - dataCompletenessPct) * 0.35 +
      (100 - maxOutcomeProbPct) * 0.25,
  );

  const insufficientSample =
    (homeStr?.gamesPlayed ?? 0) < 3 &&
    (awayStr?.gamesPlayed ?? 0) < 3 &&
    homeL5.matches < 3 &&
    awayL5.matches < 3;

  let classification: ConfidenceClassification;
  if (insufficientSample || dataCompletenessPct < 38) {
    classification = 'Insufficient evidence';
  } else if (dataCompletenessPct >= 62 && modelAgreementPct >= 74 && uncertaintyPct <= 36) {
    classification = 'High confidence';
  } else if (dataCompletenessPct >= 48 && modelAgreementPct >= 58 && uncertaintyPct <= 54) {
    classification = 'Moderate confidence';
  } else {
    classification = 'Low confidence';
  }

  const markets: IndependentMarketProbabilities = {
    oneXTwo: { home: homePct, draw: drawPct, away: awayPct },
    doubleChance: {
      oneX: Math.min(97, homePct + drawPct),
      xTwo: Math.min(97, awayPct + drawPct),
      oneTwo: Math.min(97, homePct + awayPct),
    },
    btts: {
      yes: clampPct(8, 92, poissonMarkets.pBts * 100),
      no: clampPct(8, 92, (1 - poissonMarkets.pBts) * 100),
    },
    overUnder: {
      over15: clampPct(15, 95, poissonMarkets.pOver15 * 100),
      under15: clampPct(5, 85, (1 - poissonMarkets.pOver15) * 100),
      over25: clampPct(10, 90, poissonMarkets.pOver25 * 100),
      under25: clampPct(10, 90, (1 - poissonMarkets.pOver25) * 100),
      over35: clampPct(5, 78, poissonMarkets.pOver35 * 100),
      under35: clampPct(22, 95, (1 - poissonMarkets.pOver35) * 100),
    },
    teamToScore: {
      homeYes: clampPct(18, 95, poissonMarkets.pHomeScore * 100),
      awayYes: clampPct(15, 92, poissonMarkets.pAwayScore * 100),
    },
    firstHalfResult: {
      home: clampPct(6, 80, poissonMarkets.p1HHome * 100),
      draw: clampPct(15, 65, poissonMarkets.p1HDraw * 100),
      away: clampPct(6, 75, poissonMarkets.p1HAway * 100),
    },
    firstHalfGoals: {
      over05: clampPct(25, 92, poissonMarkets.p1HO05 * 100),
      over15: clampPct(8, 68, poissonMarkets.p1HO15 * 100),
    },
    secondHalfGoals: {
      over05: clampPct(30, 94, poissonMarkets.p2HO05 * 100),
      over15: clampPct(12, 74, poissonMarkets.p2HO15 * 100),
    },
    drawNoBet: {
      home: clampPct(8, 92, (ensHome / Math.max(0.05, ensHome + ensAway)) * 100),
      away: clampPct(8, 92, (ensAway / Math.max(0.05, ensHome + ensAway)) * 100),
    },
    asianHandicap: poissonMarkets.ah,
    teamTotals: {
      homeOver05: clampPct(18, 95, poissonMarkets.pHomeO05 * 100),
      homeOver15: clampPct(8, 82, poissonMarkets.pHomeO15 * 100),
      awayOver05: clampPct(15, 92, poissonMarkets.pAwayO05 * 100),
      awayOver15: clampPct(6, 75, poissonMarkets.pAwayO15 * 100),
    },
    correctScoreTop: poissonMarkets.scoreTop,
    combo1x2Ou25: poissonMarkets.combo1x2Ou25,
    winEitherHalf: poissonMarkets.winEitherHalf,
    cleanSheet: poissonMarkets.cleanSheet,
    multigoals: poissonMarkets.multigoals,
    firstGoalTeam: poissonMarkets.firstGoalTeam,
    scoreGroups: poissonMarkets.scoreGroups,
    corners: (() => {
      if (!externalInsights.cornersAvailable || externalInsights.expectedCornersTotal === null) {
        return {
          available: false,
          reason: 'Unavailable — insufficient recent match corner boxscores for both clubs.',
        };
      }
      const lam = externalInsights.expectedCornersTotal;
      let pUnder85 = 0;
      for (let k = 0; k <= 8; k += 1) pUnder85 += poissonPmf(lam, k);
      return {
        available: true,
        reason: `Derived from L5 empirical corners won/conceded (${empH?.cornersForPerGame ?? '—'} & ${empA?.cornersForPerGame ?? '—'} won/game).`,
        expectedTotal: lam,
        over85Prob: clampPct(15, 90, (1 - pUnder85) * 100),
      };
    })(),
    cards: (() => {
      if (!externalInsights.cardsAvailable || externalInsights.expectedCardsTotal === null) {
        return {
          available: false,
          reason: 'Unavailable — insufficient recent disciplinary card boxscores for both clubs.',
        };
      }
      const lam = externalInsights.expectedCardsTotal;
      let pUnder35 = 0;
      for (let k = 0; k <= 3; k += 1) pUnder35 += poissonPmf(lam, k);
      return {
        available: true,
        reason: `Derived from L5 empirical booking rates (${empH?.cardsPerGame ?? '—'} & ${empA?.cardsPerGame ?? '—'} cards/game).`,
        expectedTotal: lam,
        over35Prob: clampPct(15, 92, (1 - pUnder35) * 100),
      };
    })(),
  };

  // Value Edge calculation (Fair odds vs Pre-match Market Consensus)
  const fairHomeOdd = (100 / Math.max(4, homePct)).toFixed(2);
  const fairDrawOdd = (100 / Math.max(4, drawPct)).toFixed(2);
  const fairAwayOdd = (100 / Math.max(4, awayPct)).toFixed(2);
  const mkt = externalInsights.marketOdds;
  let valueEdge: DeepMatchAnalysisPayload['valueEdge'];
  if (
    mkt.available &&
    mkt.homeImpliedPct !== null &&
    mkt.drawImpliedPct !== null &&
    mkt.awayImpliedPct !== null
  ) {
    const diffs = [
      { label: 'Home Win' as const, diff: homePct - mkt.homeImpliedPct },
      { label: 'Draw' as const, diff: drawPct - mkt.drawImpliedPct },
      { label: 'Away Win' as const, diff: awayPct - mkt.awayImpliedPct },
    ].sort((a, b) => b.diff - a.diff);
    const top = diffs[0];
    const hasEdge = top.diff >= 3;
    valueEdge = {
      available: true,
      fairHomeOdd,
      fairDrawOdd,
      fairAwayOdd,
      bestOutcome: hasEdge ? top.label : null,
      edgePct: top.diff,
      summary: hasEdge
        ? `Model spots a +${top.diff}% probability edge on ${top.label} versus ${mkt.provider || 'market odds'}.`
        : `Model probabilities align closely within ${Math.abs(top.diff)}% of ${mkt.provider || 'market odds'}.`,
    };
  } else {
    valueEdge = {
      available: false,
      fairHomeOdd,
      fairDrawOdd,
      fairAwayOdd,
      bestOutcome: null,
      edgePct: null,
      summary: 'Live bookmaker odds benchmark unavailable; displaying pure model fair-value decimal odds.',
    };
  }

  // Goalkeeper Save & Clean-Sheet Rating from verified L10 GA/clean-sheets + L5 boxscore saves
  const computeGkRating = (l10: TeamFormWindow, avgGa: number, savesPg: number | null) => {
    const csRate = l10.matches > 0 ? l10.cleanSheetRate : 26;
    const base = 64 + (1.35 - avgGa) * 16 + (csRate - 25) * 0.25 + (savesPg !== null ? Math.min(8, savesPg * 1.4) : 0);
    return clampPct(38, 96, base);
  };
  const homeSavesPg = readStat(homeBox, 'saves') ?? empH?.savesPerGame ?? null;
  const awaySavesPg = readStat(awayBox, 'saves') ?? empA?.savesPerGame ?? null;
  const goalkeeperRating: DeepMatchAnalysisPayload['goalkeeperRating'] = {
    homeRating: computeGkRating(homeL10, homeAtkDef.avgGoalsConceded, homeSavesPg),
    homeCleanSheetPct: homeAtkDef.cleanSheetRate ?? clampPct(15, 65, poissonMarkets.cleanSheet.home),
    homeAvgConceded: Number(homeAtkDef.avgGoalsConceded.toFixed(2)),
    homeSavesPerGame: homeSavesPg,
    awayRating: computeGkRating(awayL10, awayAtkDef.avgGoalsConceded, awaySavesPg),
    awayCleanSheetPct: awayAtkDef.cleanSheetRate ?? clampPct(15, 65, poissonMarkets.cleanSheet.away),
    awayAvgConceded: Number(awayAtkDef.avgGoalsConceded.toFixed(2)),
    awaySavesPerGame: awaySavesPg,
    dataSourceNote:
      homeSavesPg !== null || awaySavesPg !== null
        ? 'Computed from verified clean-sheet rate, goals conceded/match, and L5 goalkeeper saves.'
        : 'Computed from verified L10 clean-sheet rate and goals conceded per match.',
  };

  // Injury & Suspension Impact Badge (strictly verified absences; never fabricated)
  const classifySeverity = (
    count: number,
    feedAvailable: boolean,
  ): 'none' | 'low' | 'moderate' | 'high' | 'unavailable' => {
    if (!feedAvailable) return 'unavailable';
    if (count === 0) return 'none';
    if (count === 1) return 'low';
    if (count <= 3) return 'moderate';
    return 'high';
  };
  const absenceImpact: DeepMatchAnalysisPayload['absenceImpact'] = {
    available: injuriesDataAvailable,
    homeSeverity: classifySeverity(homeAbsences.length, injuriesDataAvailable),
    awaySeverity: classifySeverity(awayAbsences.length, injuriesDataAvailable),
    homeCount: homeAbsences.length,
    awayCount: awayAbsences.length,
    summary: injuriesDataAvailable
      ? `${homeName}: ${homeAbsences.length} listed absence(s) · ${awayName}: ${awayAbsences.length} listed absence(s).`
      : 'Verified injury/suspension feed unavailable for this fixture.',
  };

  const confidence: ConfidenceAssessment = {
    classification,
    modelProbabilityPct: maxOutcomeProbPct,
    dataCompletenessPct,
    modelAgreementPct,
    uncertaintyPct,
    historicalCalibrationNote: mlAssessment.trained
      ? mlAssessment.reason
      : 'Ensemble runs on calibrated statistical priors (Dixon-Coles Poisson + Chronological Elo + Form). Logistic regression activates automatically once >= 30 pre-match tracked fixtures settle.',
    missingInformation: [...unavailableData, ...uncertainData],
    cautionNote:
      'Probability is never a guarantee. Even a 70%+ rated outcome carries meaningful variance from red cards, finishing luck, and late team changes.',
  };

  // Automatic 8-Row Team Comparison Table (Section 7)
  const compareAdvantage = (
    hVal: number | null,
    aVal: number | null,
    higherIsBetter: boolean = true,
    threshold: number = 0.08,
  ): ComparisonTableRow['advantage'] => {
    if (hVal === null || aVal === null) return 'unavailable';
    const diff = hVal - aVal;
    if (Math.abs(diff) < threshold) return 'even';
    return higherIsBetter ? (diff > 0 ? 'home' : 'away') : diff < 0 ? 'home' : 'away';
  };

  const comparisonTable: ComparisonTableRow[] = [
    {
      category: 'Recent Form (L5 / L10)',
      homeValue:
        homeL5.matches > 0
          ? `${homeL5.formString} (${homeL5.ppg} PPG L5)`
          : `${homeStr?.ppg?.toFixed(2) ?? '—'} Season PPG`,
      awayValue:
        awayL5.matches > 0
          ? `${awayL5.formString} (${awayL5.ppg} PPG L5)`
          : `${awayStr?.ppg?.toFixed(2) ?? '—'} Season PPG`,
      advantage: compareAdvantage(
        homeL5.matches > 0 ? homeL5.weightedPpg : homeStr?.ppg ?? null,
        awayL5.matches > 0 ? awayL5.weightedPpg : awayStr?.ppg ?? null,
        true,
        0.2,
      ),
    },
    {
      category: 'Goals Scored / Match',
      homeValue: `${homeAtkDef.avgGoalsScored.toFixed(2)} GF/g`,
      awayValue: `${awayAtkDef.avgGoalsScored.toFixed(2)} GF/g`,
      advantage: compareAdvantage(homeAtkDef.avgGoalsScored, awayAtkDef.avgGoalsScored, true, 0.18),
    },
    {
      category: 'Goals Conceded / Match',
      homeValue: `${homeAtkDef.avgGoalsConceded.toFixed(2)} GA/g`,
      awayValue: `${awayAtkDef.avgGoalsConceded.toFixed(2)} GA/g`,
      advantage: compareAdvantage(homeAtkDef.avgGoalsConceded, awayAtkDef.avgGoalsConceded, false, 0.18),
    },
    {
      category: 'Expected Goals (xG)',
      homeValue: hasRealProviderXg
        ? `${externalInsights.providerXgHome?.toFixed(2)} Shot-xG / ${lambdaHome.toFixed(2)} λ`
        : `${lambdaHome.toFixed(2)} λ`,
      awayValue: hasRealProviderXg
        ? `${externalInsights.providerXgAway?.toFixed(2)} Shot-xG / ${lambdaAway.toFixed(2)} λ`
        : `${lambdaAway.toFixed(2)} λ`,
      advantage: compareAdvantage(
        hasRealProviderXg ? externalInsights.providerXgHome : lambdaHome,
        hasRealProviderXg ? externalInsights.providerXgAway : lambdaAway,
        true,
        0.2,
      ),
    },
    {
      category: 'Defensive Strength',
      homeValue:
        homeAtkDef.cleanSheetRate !== null
          ? `${homeAtkDef.defensiveStructureScore}/100 (${homeAtkDef.cleanSheetRate}% CS)`
          : `${homeAtkDef.defensiveStructureScore}/100`,
      awayValue:
        awayAtkDef.cleanSheetRate !== null
          ? `${awayAtkDef.defensiveStructureScore}/100 (${awayAtkDef.cleanSheetRate}% CS)`
          : `${awayAtkDef.defensiveStructureScore}/100`,
      advantage: compareAdvantage(
        homeAtkDef.defensiveStructureScore,
        awayAtkDef.defensiveStructureScore,
        true,
        6,
      ),
    },
    {
      category: 'Home / Away Performance',
      homeValue:
        homeSplit.homeWinPct !== null
          ? `${homeSplit.homeWinPct}% Home Win (${homeSplit.homeAvgGf} GF / ${homeSplit.homeAvgGa} GA)`
          : 'Venue split unavailable',
      awayValue:
        awaySplit.awayWinPct !== null
          ? `${awaySplit.awayWinPct}% Away Win (${awaySplit.awayAvgGf} GF / ${awaySplit.awayAvgGa} GA)`
          : 'Venue split unavailable',
      advantage: compareAdvantage(homeSplit.homeWinPct, awaySplit.awayWinPct, true, 8),
    },
    {
      category: 'Squad Availability',
      homeValue: injuriesDataAvailable
        ? `${homeAbsences.length} absence(s)`
        : confirmedLineupsAvailable
          ? `${homeStarters.length} confirmed XI`
          : 'Unavailable (No injury feed)',
      awayValue: injuriesDataAvailable
        ? `${awayAbsences.length} absence(s)`
        : confirmedLineupsAvailable
          ? `${awayStarters.length} confirmed XI`
          : 'Unavailable (No injury feed)',
      advantage: injuriesDataAvailable
        ? compareAdvantage(homeAbsences.length, awayAbsences.length, false, 1)
        : 'unavailable',
    },
    {
      category: 'Elo Rating (Baseline)',
      homeValue: `${elo.homeElo} (+55 Home Adj)`,
      awayValue: `${elo.awayElo}`,
      advantage: compareAdvantage(elo.homeElo + 55, elo.awayElo, true, 30),
    },
  ];

  // Intelligent Prediction Outcome + Explanation + Risks (Section 8)
  const noPredictionRecommended = classification === 'Insufficient evidence';
  let predictedOutcome: string;
  if (noPredictionRecommended) {
    predictedOutcome = 'No Prediction Recommended (Insufficient Data)';
  } else if (Math.abs(homePct - awayPct) < 12 && drawPct >= 29) {
    predictedOutcome = `Draw (${drawPct}% · Balanced Matchup)`;
  } else if (homePct >= awayPct + 9 && homePct >= 45) {
    predictedOutcome = `${homeName} Win`;
  } else if (awayPct >= homePct + 9 && awayPct >= 43) {
    predictedOutcome = `${awayName} Win`;
  } else if (drawPct >= 29) {
    predictedOutcome = `Draw (${drawPct}% Stalemate Risk)`;
  } else if (homePct >= awayPct) {
    predictedOutcome = `Lean ${homeName} or Draw (Double Chance 1X)`;
  } else {
    predictedOutcome = `Lean ${awayName} or Draw (Double Chance X2)`;
  }

  const whyThisPrediction: string[] = [
    `Ensemble combines Dixon-Coles Poisson (${Math.round(wPoisson * 100)}%), Chronological Elo (${Math.round(wElo * 100)}%), Statistical Form (${Math.round(wForm * 100)}%)${wXg > 0 ? `, Shot-Quality xG (${Math.round(wXg * 100)}%)` : ''}${wMl > 0 ? `, and Chronological ML (${Math.round(wMl * 100)}%)` : ''}, reaching ${modelAgreementPct}% cross-model agreement.`,
    `Elo assessment rates ${homeName} at ${elo.homeElo} vs ${awayName} at ${elo.awayElo} (effective home-adjusted diff: ${elo.effectiveDiff >= 0 ? '+' : ''}${elo.effectiveDiff}).`,
    `Poisson expected goals stand at ${lambdaHome.toFixed(2)} vs ${lambdaAway.toFixed(2)} (Total λ: ${(lambdaHome + lambdaAway).toFixed(2)}), putting Both Teams To Score at ${markets.btts.yes}% and Over 2.5 Goals at ${markets.overUnder.over25}%.`,
  ];
  if (hasRealProviderXg && externalInsights.providerXgHome !== null && externalInsights.providerXgAway !== null) {
    whyThisPrediction.push(
      `L5 boxscore shot-quality xG projects ${externalInsights.providerXgHome.toFixed(2)} vs ${externalInsights.providerXgAway.toFixed(2)}${hShots !== null && aShots !== null ? ` (${hShots} vs ${aShots} shots/g, ${hSot ?? '—'} vs ${aSot ?? '—'} on target)` : ''}.`,
    );
  }
  if (homeL5.matches > 0 && awayL5.matches > 0) {
    whyThisPrediction.push(
      `Over their last 5 matches, ${homeName} posted ${homeL5.ppg} PPG (${homeL5.avgGf} GF / ${homeL5.avgGa} GA) while ${awayName} posted ${awayL5.ppg} PPG (${awayL5.avgGf} GF / ${awayL5.avgGa} GA).`,
    );
  }

  const risks: string[] = [];
  if (drawPct >= 26) {
    risks.push(`Draw probability remains material at ${drawPct}%, limiting straight 1X2 separation.`);
  }
  if (!injuriesDataAvailable) {
    risks.push('Confirmed squad injury/suspension lists are unavailable; late key-player absences could shift expected goals.');
  }
  if (!hasRealProviderXg) {
    risks.push('Recent shot-level boxscores were unavailable for one or both clubs; goals expectation relies on actual scoring/conceding rates.');
  }
  if (homeL5.consistencyScore < 55 || awayL5.consistencyScore < 55) {
    risks.push('Volatile recent match-to-match results lower outcome predictability.');
  }

  const smartSelectionScore = Math.round(
    dataCompletenessPct * 0.35 +
      modelAgreementPct * 0.35 +
      (100 - uncertaintyPct) * 0.2 +
      ((homeL5.consistencyScore + awayL5.consistencyScore) / 2) * 0.1,
  );
  const smartSelectionEligible =
    !noPredictionRecommended &&
    dataCompletenessPct >= 55 &&
    modelAgreementPct >= 62 &&
    uncertaintyPct <= 50;

  const dataQuality: DataQualityReport = {
    lastUpdated: new Date().toISOString(),
    providersUsed,
    verifiedData,
    unavailableData,
    uncertainData,
    completenessPct: dataCompletenessPct,
  };

  const report: StructuredPredictionReport = {
    match: `${homeName} vs ${awayName}`,
    competition: String(match.leagueName || match.leagueCode),
    matchDate: cutoffIso,
    predictedOutcome,
    noPredictionRecommended,
    winProbabilities: { homePct, drawPct, awayPct },
    expectedGoals: { home: lambdaHome, away: lambdaAway },
    possibleScorelines: markets.correctScoreTop.slice(0, 3).map((s, idx) => ({
      score: s.score,
      probabilityPct: s.probabilityPct,
      label: idx === 0 ? 'Most probable score' : idx === 1 ? 'Alternative score' : 'Plausible score',
    })),
    additionalMarkets: [
      {
        market: 'Double Chance',
        selection: homePct >= awayPct ? '1X (Home or Draw)' : 'X2 (Away or Draw)',
        probabilityPct: Math.max(markets.doubleChance.oneX, markets.doubleChance.xTwo),
      },
      {
        market: 'Both Teams To Score',
        selection: markets.btts.yes >= 50 ? 'BTTS: Yes' : 'BTTS: No',
        probabilityPct: Math.max(markets.btts.yes, markets.btts.no),
      },
      {
        market: 'Total Goals 2.5',
        selection: markets.overUnder.over25 >= 50 ? 'Over 2.5 Goals' : 'Under 2.5 Goals',
        probabilityPct: Math.max(markets.overUnder.over25, markets.overUnder.under25),
      },
      {
        market: 'Draw No Bet',
        selection: markets.drawNoBet.home >= markets.drawNoBet.away ? `${homeName} DNB` : `${awayName} DNB`,
        probabilityPct: Math.max(markets.drawNoBet.home, markets.drawNoBet.away),
      },
    ],
    whyThisPrediction,
    risks,
    dataQuality,
    finalAssessment: noPredictionRecommended
      ? `Insufficient verified historical evidence (${dataCompletenessPct}% completeness). The engine advises skipping this match rather than guessing.`
      : `${classification} (${maxOutcomeProbPct}% top outcome probability, ${modelAgreementPct}% model agreement, ${uncertaintyPct}% uncertainty). Treat probabilities as quantitative guidance rather than guarantees.`,
    smartSelectionScore,
    smartSelectionEligible,
  };

  return {
    matchId: String(match.id),
    leagueCode: String(match.leagueCode),
    lastUpdated: dataQuality.lastUpdated,
    recentForm: {
      home: { last5: homeL5, last10: homeL10, last15: homeL15 },
      away: { last5: awayL5, last10: awayL10, last15: awayL15 },
    },
    homeAway: {
      home: homeSplit,
      away: awaySplit,
    },
    headToHead,
    expectedGoals,
    attackDefense: {
      home: homeAtkDef,
      away: awayAtkDef,
    },
    squad,
    tactical,
    context,
    elo,
    statisticalForm,
    machineLearning: mlAssessment,
    ensemble: {
      poisson: {
        weight: Number(wPoisson.toFixed(2)),
        pHome: Math.round(poissonMarkets.pHomeWin * 100),
        pDraw: Math.round(poissonMarkets.pDraw * 100),
        pAway: Math.round(poissonMarkets.pAwayWin * 100),
        lambdaHome,
        lambdaAway,
      },
      elo: {
        weight: Number(wElo.toFixed(2)),
        pHome: Math.round(elo.pHome * 100),
        pDraw: Math.round(elo.pDraw * 100),
        pAway: Math.round(elo.pAway * 100),
        homeElo: elo.homeElo,
        awayElo: elo.awayElo,
      },
      statisticalForm: {
        weight: Number(wForm.toFixed(2)),
        pHome: Math.round(statisticalForm.pHome * 100),
        pDraw: Math.round(statisticalForm.pDraw * 100),
        pAway: Math.round(statisticalForm.pAway * 100),
      },
      expectedGoalsModel: {
        available: hasRealProviderXg,
        weight: Number(wXg.toFixed(2)),
        pHome: xgP ? Math.round(xgP.pHome * 100) : null,
        pDraw: xgP ? Math.round(xgP.pDraw * 100) : null,
        pAway: xgP ? Math.round(xgP.pAway * 100) : null,
        reason: hasRealProviderXg
          ? 'Empirical Shot-Quality xG (L5 boxscores) blended into ensemble.'
          : 'Recent match shot boxscores unavailable for this matchup; weight redistributed.',
      },
      machineLearning: {
        trained: mlAssessment.trained,
        weight: Number(wMl.toFixed(2)),
        pHome: mlAssessment.pHome !== null ? Math.round(mlAssessment.pHome * 100) : null,
        pDraw: mlAssessment.pDraw !== null ? Math.round(mlAssessment.pDraw * 100) : null,
        pAway: mlAssessment.pAway !== null ? Math.round(mlAssessment.pAway * 100) : null,
        sampleSize: mlAssessment.sampleSize,
        validationLogLoss: mlAssessment.validationLogLoss,
        reason: mlAssessment.reason,
      },
      ensembleProbabilities: { homePct, drawPct, awayPct },
      modelAgreementPct,
      uncertaintyPct,
      calibrationMethod: mlAssessment.trained
        ? 'Historical Validation-Weighted Ensemble (Poisson + Elo + Form + Chronological Softmax ML)'
        : 'Evidence-Adjusted Statistical Ensemble (Poisson + Elo + Form; ML awaiting >=30 pre-match records)',
    },
    markets,
    confidence,
    comparisonTable,
    report,
    externalMarketOdds: externalInsights.marketOdds,
    valueEdge,
    goalkeeperRating,
    absenceImpact,
  };
}
