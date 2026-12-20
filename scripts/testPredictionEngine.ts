import assert from 'node:assert/strict';
import { computeChronologicalElo, eloToThreeWayProbabilities } from '../server/prediction/eloEngine.ts';
import {
  predictWithSoftmaxModel,
  trainChronologicalSoftmaxModel,
  type MlTrainingSample,
} from '../server/prediction/mlCalibration.ts';
import { buildBacktestPerformanceSummary } from '../server/prediction/backtestEngine.ts';
import { buildFullDeepAnalysis } from '../server/prediction/deepAnalysisEngine.ts';
import type { TeamStrength } from '../server/prediction/types.ts';

function runTests() {
  // 1. Elo Chronological Filtering & Zero Future Leakage
  const eloProb = eloToThreeWayProbabilities(1620, 1520, 0.25, 55);
  const sumElo = eloProb.pHome + eloProb.pDraw + eloProb.pAway;
  assert.ok(Math.abs(sumElo - 1) < 1e-6, `Elo probs should sum to 1, got ${sumElo}`);
  assert.ok(eloProb.pHome > eloProb.pAway, 'Higher-rated home team must have higher win prob');

  const cutoff = '2026-03-10T15:00:00.000Z';
  const pastAndFutureGames = [
    {
      id: 'g1',
      date: '2026-03-01T15:00:00.000Z',
      homeTeamId: 't1',
      awayTeamId: 't2',
      homeName: 'Team A',
      awayName: 'Team B',
      homeScore: 3,
      awayScore: 0,
      competition: 'eng.1',
    },
    {
      id: 'g_future',
      date: '2026-03-20T15:00:00.000Z',
      homeTeamId: 't1',
      awayTeamId: 't2',
      homeName: 'Team A',
      awayName: 'Team B',
      homeScore: 0,
      awayScore: 5,
      competition: 'eng.1',
    },
  ];
  const eloResult = computeChronologicalElo({
    leagueCode: 'eng.1',
    homeTeamId: 't1',
    awayTeamId: 't2',
    cutoffIso: cutoff,
    games: pastAndFutureGames,
  });
  assert.equal(eloResult.matchesProcessed, 1, 'Future matches after cutoff must be excluded');
  assert.ok(eloResult.homeElo > eloResult.awayElo, 'Past 3-0 win must raise t1 Elo above t2 without future 0-5 leak');

  // 2. ML Logistic Regression: Gated < 30, Active >= 30 with 70/30 Chronological Split
  const smallSamples: MlTrainingSample[] = Array.from({ length: 12 }, (_, idx) => ({
    dateMs: Date.UTC(2026, 0, idx + 1),
    features: [0.4, 0.2, -0.1, 0.1, 1],
    outcomeClass: 0,
  }));
  const untrained = trainChronologicalSoftmaxModel(smallSamples);
  assert.equal(untrained.trained, false, 'ML model must refuse claiming trained when < 30 rows');
  const predUntrained = predictWithSoftmaxModel(untrained, [0.4, 0.2, -0.1, 0.1, 1]);
  assert.equal(predUntrained.trained, false);
  assert.equal(predUntrained.pHome, null);

  const enoughSamples: MlTrainingSample[] = Array.from({ length: 40 }, (_, idx) => {
    const homeStrong = idx % 3 !== 2;
    return {
      dateMs: Date.UTC(2026, 0, idx + 1),
      features: [homeStrong ? 0.65 : -0.65, homeStrong ? 0.35 : -0.25, homeStrong ? -0.25 : 0.35, 0.1, 1],
      outcomeClass: homeStrong ? 0 : 2,
    };
  });
  const trained = trainChronologicalSoftmaxModel(enoughSamples);
  assert.equal(trained.trained, true, 'ML model must train with >= 40 chronological samples');
  assert.equal(trained.trainCount, 28, '70% chronological train split of 40 must be 28');
  assert.equal(trained.valCount, 12, '30% chronological validation split of 40 must be 12');
  assert.ok((trained.validationLogLoss ?? 99) < 1.1, 'Validation log loss must improve over random');

  const predTrained = predictWithSoftmaxModel(trained, [0.65, 0.35, -0.25, 0.1, 1]);
  assert.equal(predTrained.trained, true);
  assert.ok(predTrained.pHome !== null && predTrained.pDraw !== null && predTrained.pAway !== null);
  const mlSum = (predTrained.pHome ?? 0) + (predTrained.pDraw ?? 0) + (predTrained.pAway ?? 0);
  assert.ok(Math.abs(mlSum - 1) < 1e-6, 'ML softmax probabilities must sum to 1');

  // 3. Backtesting Brier & Log Loss Calculations
  const fakeTracked = [
    {
      leagueCode: 'eng.1',
      leagueName: 'Premier League',
      category: 'daily-free-tips',
      date: '2026-02-01T15:00:00Z',
      status: { state: 'post' },
      home: { score: '2' },
      away: { score: '0' },
      prediction: {
        tip: 'TIP: Home Win',
        odd: '1.60',
        confidence: 74,
        outcome: 'won',
        probabilities: { home: 64, draw: 21, away: 15, over25: 48, btts: 42 },
      },
    },
    {
      leagueCode: 'eng.1',
      leagueName: 'Premier League',
      category: 'daily-free-tips',
      date: '2026-02-02T15:00:00Z',
      status: { state: 'post' },
      home: { score: '1' },
      away: { score: '1' },
      prediction: {
        tip: 'TIP: Home Win',
        odd: '1.70',
        confidence: 65,
        outcome: 'lost',
        probabilities: { home: 58, draw: 24, away: 18, over25: 44, btts: 51 },
      },
    },
  ];
  const backtest = buildBacktestPerformanceSummary(fakeTracked);
  assert.equal(backtest.settledPredictions, 2);
  assert.equal(backtest.correctPredictions, 1);
  assert.equal(backtest.accuracyPct, 50);
  assert.ok(backtest.brierScore !== null && backtest.brierScore > 0 && backtest.brierScore < 1);
  assert.ok(backtest.logLoss !== null && backtest.logLoss > 0);

  // 4. Deep Analysis: Insufficient Evidence Triggers Honest Abstention & No Fabricated Stats
  const strengthMap = new Map<string, TeamStrength>();
  const minimalMatch = {
    id: '99999',
    leagueCode: 'eng.1',
    leagueName: 'Premier League',
    date: '2026-04-10T15:00:00Z',
    venue: 'Test Stadium',
    status: { state: 'pre', completed: false, detail: 'Scheduled', shortDetail: 'Scheduled' },
    home: { id: '1', score: '0', team: { id: '1', name: 'Alpha FC', shortName: 'Alpha', abbreviation: 'ALP', logo: '' } },
    away: { id: '2', score: '0', team: { id: '2', name: 'Beta FC', shortName: 'Beta', abbreviation: 'BET', logo: '' } },
  };
  const thinAnalysis = buildFullDeepAnalysis({
    match: minimalMatch,
    summaryJson: {},
    homeScheduleJson: { events: [] },
    awayScheduleJson: { events: [] },
    strengthMap,
    externalInsights: {
      providersUsed: ['ESPN Soccer Live Feed'],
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
      marketOdds: {
        available: false,
        provider: null,
        homeImpliedPct: null,
        drawImpliedPct: null,
        awayImpliedPct: null,
      },
      h2hMeetings: [],
    },
    mlModel: untrained,
  });

  assert.equal(thinAnalysis.confidence.classification, 'Insufficient evidence');
  assert.equal(thinAnalysis.report.noPredictionRecommended, true);
  assert.equal(thinAnalysis.markets.corners.available, false, 'Must not fabricate corners without provider data');
  assert.equal(thinAnalysis.markets.cards.available, false, 'Must not fabricate cards without provider data');
  assert.equal(thinAnalysis.expectedGoals.providerXgAvailable, false, 'Must not claim provider xG when missing');
  assert.ok(thinAnalysis.comparisonTable.length === 8, 'Comparison table must contain 8 structured rows');
  assert.ok(thinAnalysis.confidence.modelProbabilityPct < 100, 'Confidence/probability must never claim 100%');

  // 5. Empirical Shot-Quality xG, Corners & Cards Poisson Probabilities when real boxscore telemetry exists
  const strongHomeMap = new Map<string, TeamStrength>([
    [
      '1',
      {
        teamId: '1',
        teamName: 'Alpha FC',
        rank: 2,
        leagueSize: 20,
        ppg: 2.2,
        gfPerGame: 2.1,
        gaPerGame: 0.9,
        attackRating: 1.45,
        defenseRating: 0.72,
        gamesPlayed: 15,
        leagueAvgGf: 1.35,
        leagueAvgDrawRate: 0.25,
      },
    ],
    [
      '2',
      {
        teamId: '2',
        teamName: 'Beta FC',
        rank: 16,
        leagueSize: 20,
        ppg: 0.95,
        gfPerGame: 0.9,
        gaPerGame: 1.75,
        attackRating: 0.75,
        defenseRating: 1.32,
        gamesPlayed: 15,
        leagueAvgGf: 1.35,
        leagueAvgDrawRate: 0.25,
      },
    ],
  ]);
  const richAnalysis = buildFullDeepAnalysis({
    match: minimalMatch,
    summaryJson: {},
    homeScheduleJson: { events: [] },
    awayScheduleJson: { events: [] },
    strengthMap: strongHomeMap,
    externalInsights: {
      providersUsed: ['ESPN Multi-Feed Telemetry', 'Historical Boxscore & Shot-Quality xG Engine'],
      injuriesAvailable: false,
      homeInjuries: [],
      awayInjuries: [],
      providerXgAvailable: true,
      providerXgHome: 1.78,
      providerXgAway: 1.12,
      xgSourceNote: 'Empirical Shot-Quality xG derived from verified L5 boxscores.',
      cornersAvailable: true,
      expectedCornersTotal: 10.4,
      cardsAvailable: true,
      expectedCardsTotal: 4.3,
      refereeName: 'Anthony Taylor',
      homeBoxscoreStats: {
        matchesSampled: 5,
        shotsPerGame: 15.2,
        shotsOnTargetPerGame: 5.4,
        shotsConcededPerGame: 9.8,
        sotConcededPerGame: 3.1,
        possessionAvg: 58,
        cornersForPerGame: 6.2,
        cornersAgainstPerGame: 4.1,
        cardsPerGame: 1.9,
        foulsPerGame: 10.4,
        shotQualityXgFor: 1.85,
        shotQualityXgAgainst: 0.98,
        firstHalfGoalSharePct: 48,
        savesPerGame: 3.1,
        latestFormation: '4-2-3-1',
      },
      awayBoxscoreStats: {
        matchesSampled: 5,
        shotsPerGame: 10.8,
        shotsOnTargetPerGame: 3.6,
        shotsConcededPerGame: 13.4,
        sotConcededPerGame: 4.8,
        possessionAvg: 44,
        cornersForPerGame: 4.3,
        cornersAgainstPerGame: 5.6,
        cardsPerGame: 2.4,
        foulsPerGame: 12.1,
        shotQualityXgFor: 1.15,
        shotQualityXgAgainst: 1.62,
        firstHalfGoalSharePct: 38,
        savesPerGame: 4.5,
        latestFormation: '4-4-2',
      },
      marketOdds: {
        available: true,
        provider: 'DraftKings',
        homeImpliedPct: 54,
        drawImpliedPct: 25,
        awayImpliedPct: 21,
      },
      h2hMeetings: [],
    },
    mlModel: trained,
  });

  assert.equal(richAnalysis.expectedGoals.providerXgAvailable, true);
  assert.equal(richAnalysis.expectedGoals.shotQualityAvailable, true);
  assert.equal(richAnalysis.markets.corners.available, true);
  assert.ok((richAnalysis.markets.corners.over85Prob ?? 0) > 55, 'Expected corners 10.4 should put Over 8.5 above 55%');
  assert.equal(richAnalysis.markets.cards.available, true);
  assert.ok((richAnalysis.markets.cards.over35Prob ?? 0) > 50, 'Expected cards 4.3 should put Over 3.5 above 50%');
  assert.equal(richAnalysis.tactical.homeFormation, '4-2-3-1');
  assert.equal(richAnalysis.ensemble.machineLearning.trained, true);
  assert.equal(richAnalysis.report.predictedOutcome, 'Alpha Win');

  // 6. Verify evenly matched teams with strong stats produce a balanced Draw prediction
  const balancedMap = new Map<string, TeamStrength>([
    [
      '1',
      {
        teamId: '1',
        teamName: 'Alpha FC',
        rank: 6,
        leagueSize: 20,
        ppg: 1.55,
        gfPerGame: 1.25,
        gaPerGame: 1.15,
        attackRating: 0.96,
        defenseRating: 0.96,
        gamesPlayed: 15,
        leagueAvgGf: 1.35,
        leagueAvgDrawRate: 0.30,
      },
    ],
    [
      '2',
      {
        teamId: '2',
        teamName: 'Beta FC',
        rank: 5,
        leagueSize: 20,
        ppg: 1.65,
        gfPerGame: 1.35,
        gaPerGame: 1.1,
        attackRating: 1.02,
        defenseRating: 0.92,
        gamesPlayed: 15,
        leagueAvgGf: 1.35,
        leagueAvgDrawRate: 0.30,
      },
    ],
  ]);
  const balancedAnalysis = buildFullDeepAnalysis({
    match: minimalMatch,
    summaryJson: {},
    homeScheduleJson: { events: [] },
    awayScheduleJson: { events: [] },
    strengthMap: balancedMap,
    externalInsights: {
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
      marketOdds: {
        available: false,
        provider: null,
        homeImpliedPct: null,
        drawImpliedPct: null,
        awayImpliedPct: null,
      },
      h2hMeetings: [],
    },
    mlModel: untrained,
  });
  assert.ok(
    balancedAnalysis.report.winProbabilities.drawPct >= 28,
    `Balanced teams should retain realistic draw probability, got ${balancedAnalysis.report.winProbabilities.drawPct}%`,
  );

  console.log('ALL PREDICTION ENGINE TESTS PASSED');
}

runTests();

