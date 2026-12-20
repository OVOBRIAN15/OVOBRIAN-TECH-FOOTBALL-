export type TipCategory =
  | 'daily-free-tips'
  | 'sure-odds-vip'
  | 'highstakers-vip'
  | 'fixed-draws-vip'
  | 'fixed-cs-vip'
  | 'fixed-ht-ft-vip'
  | 'tycoons-vip';

export type ConfidenceClassification =
  | 'High confidence'
  | 'Moderate confidence'
  | 'Low confidence'
  | 'Insufficient evidence';

export interface ExactScoreOption {
  score: string;
  odd: string;
  probability: number;
}

export interface MatchProbabilities {
  home: number;
  draw: number;
  away: number;
  over25: number;
  btts: number;
}

export interface TeamStrength {
  teamId: string;
  teamName: string;
  rank: number;
  leagueSize: number;
  ppg: number;
  gfPerGame: number;
  gaPerGame: number;
  attackRating: number;
  defenseRating: number;
  gamesPlayed: number;
  leagueAvgGf: number;
  leagueAvgDrawRate: number;
}

export interface TeamFormWindow {
  windowSize: number;
  matches: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  avgGf: number;
  avgGa: number;
  cleanSheets: number;
  cleanSheetRate: number;
  failedToScore: number;
  failedToScoreRate: number;
  ppg: number;
  weightedPpg: number;
  opponentAvgPpg: number | null;
  consistencyScore: number;
  formString: string;
}

export interface HomeAwaySplitStats {
  homeMatches: number;
  homeWinPct: number | null;
  homeAvgGf: number | null;
  homeAvgGa: number | null;
  homeCleanSheetRate: number | null;
  awayMatches: number;
  awayWinPct: number | null;
  awayAvgGf: number | null;
  awayAvgGa: number | null;
  awayCleanSheetRate: number | null;
  vsSimilarRankPpg: number | null;
}

export interface H2HMeeting {
  date: string;
  homeName: string;
  awayName: string;
  homeScore: number;
  awayScore: number;
  competition: string;
}

export interface HeadToHeadAnalysis {
  available: boolean;
  totalMeetings: number;
  recentMeetingsCount: number;
  homeWins: number;
  draws: number;
  awayWins: number;
  avgGoals: number | null;
  bttsPct: number | null;
  over25Pct: number | null;
  matches: H2HMeeting[];
  note: string;
}

export interface ExpectedGoalsAnalysis {
  providerXgAvailable: boolean;
  shotQualityAvailable: boolean;
  source: string;
  modelLambdaHome: number;
  modelLambdaAway: number;
  modelTotalXg: number;
  providerXgHome: number | null;
  providerXgAgainstHome: number | null;
  providerXgAway: number | null;
  providerXgAgainstAway: number | null;
  homeShotsPerGame: number | null;
  homeShotsOnTargetPerGame: number | null;
  homeShotConversionPct: number | null;
  awayShotsPerGame: number | null;
  awayShotsOnTargetPerGame: number | null;
  awayShotConversionPct: number | null;
  note: string;
}

export interface TeamAttackDefenseMetrics {
  avgGoalsScored: number;
  avgGoalsConceded: number;
  cleanSheetRate: number | null;
  failedToScoreRate: number | null;
  firstHalfGoalSharePct: number | null;
  secondHalfGoalSharePct: number | null;
  attackEfficiencyScore: number;
  defensiveStructureScore: number;
}

export interface SquadPlayerAbsence {
  name: string;
  position?: string;
  status: 'confirmed' | 'probable';
  reason: string;
}

export interface SquadAvailabilityAnalysis {
  confirmedLineupsAvailable: boolean;
  injuriesDataAvailable: boolean;
  homeStarterCount: number;
  awayStarterCount: number;
  homeAbsences: SquadPlayerAbsence[];
  awayAbsences: SquadPlayerAbsence[];
  impactSummary: string;
}

export interface TacticalProfile {
  homeFormation: string | null;
  awayFormation: string | null;
  homePossessionAvg: number | null;
  awayPossessionAvg: number | null;
  tacticalNotes: string[];
  dataAvailable: boolean;
}

export interface MatchContextAnalysis {
  homeRank: number | null;
  awayRank: number | null;
  leagueSize: number | null;
  homeRestDays: number | null;
  awayRestDays: number | null;
  homeMatchesLast14d: number | null;
  awayMatchesLast14d: number | null;
  venue: string;
  competitionStage: string;
  motivationNotes: string[];
}

export interface EloRatingAssessment {
  homeElo: number;
  awayElo: number;
  homeAdvantageApplied: number;
  effectiveDiff: number;
  competitionWeight: number;
  matchesProcessed: number;
  pHome: number;
  pDraw: number;
  pAway: number;
}

export interface StatisticalFormAssessment {
  homeScore: number;
  awayScore: number;
  pHome: number;
  pDraw: number;
  pAway: number;
}

export interface LogisticRegressionAssessment {
  trained: boolean;
  sampleSize: number;
  validationAccuracyPct: number | null;
  validationLogLoss: number | null;
  pHome: number | null;
  pDraw: number | null;
  pAway: number | null;
  reason: string;
}

export interface ModelEnsembleBreakdown {
  poisson: {
    weight: number;
    pHome: number;
    pDraw: number;
    pAway: number;
    lambdaHome: number;
    lambdaAway: number;
  };
  elo: {
    weight: number;
    pHome: number;
    pDraw: number;
    pAway: number;
    homeElo: number;
    awayElo: number;
  };
  statisticalForm: {
    weight: number;
    pHome: number;
    pDraw: number;
    pAway: number;
  };
  expectedGoalsModel: {
    available: boolean;
    weight: number;
    pHome: number | null;
    pDraw: number | null;
    pAway: number | null;
    reason: string;
  };
  machineLearning: {
    trained: boolean;
    weight: number;
    pHome: number | null;
    pDraw: number | null;
    pAway: number | null;
    sampleSize: number;
    validationLogLoss: number | null;
    reason: string;
  };
  ensembleProbabilities: {
    homePct: number;
    drawPct: number;
    awayPct: number;
  };
  modelAgreementPct: number;
  uncertaintyPct: number;
  calibrationMethod: string;
}

export interface IndependentMarketProbabilities {
  oneXTwo: { home: number; draw: number; away: number };
  doubleChance: { oneX: number; xTwo: number; oneTwo: number };
  btts: { yes: number; no: number };
  overUnder: {
    over15: number;
    under15: number;
    over25: number;
    under25: number;
    over35: number;
    under35: number;
  };
  teamToScore: { homeYes: number; awayYes: number };
  firstHalfResult: { home: number; draw: number; away: number };
  firstHalfGoals: { over05: number; over15: number };
  secondHalfGoals: { over05: number; over15: number };
  drawNoBet: { home: number; away: number };
  asianHandicap: {
    line: string;
    homeCoverProb: number;
    awayCoverProb: number;
    pushProb: number;
  };
  teamTotals: {
    homeOver05: number;
    homeOver15: number;
    awayOver05: number;
    awayOver15: number;
  };
  correctScoreTop: Array<{
    score: string;
    probabilityPct: number;
    fairOdd: string;
  }>;
  combo1x2Ou25: {
    homeOver25: number;
    homeUnder25: number;
    drawUnder25: number;
    awayOver25: number;
    awayUnder25: number;
  };
  winEitherHalf: {
    home: number;
    away: number;
  };
  cleanSheet: {
    home: number;
    away: number;
  };
  multigoals: {
    range1to3: number;
    range2to4: number;
  };
  firstGoalTeam: {
    home: number;
    none: number;
    away: number;
  };
  scoreGroups: {
    low01: number;
    mid23: number;
    high4Plus: number;
  };
  corners: {
    available: boolean;
    reason: string;
    expectedTotal?: number;
    over85Prob?: number;
  };
  cards: {
    available: boolean;
    reason: string;
    expectedTotal?: number;
    over35Prob?: number;
  };
}

export interface ConfidenceAssessment {
  classification: ConfidenceClassification;
  modelProbabilityPct: number;
  dataCompletenessPct: number;
  modelAgreementPct: number;
  uncertaintyPct: number;
  historicalCalibrationNote: string;
  missingInformation: string[];
  cautionNote: string;
}

export interface ComparisonTableRow {
  category: string;
  homeValue: string;
  awayValue: string;
  advantage: 'home' | 'away' | 'even' | 'unavailable';
}

export interface DataQualityReport {
  lastUpdated: string;
  providersUsed: string[];
  verifiedData: string[];
  unavailableData: string[];
  uncertainData: string[];
  completenessPct: number;
}

export interface StructuredPredictionReport {
  match: string;
  competition: string;
  matchDate: string;
  predictedOutcome: string;
  noPredictionRecommended: boolean;
  winProbabilities: {
    homePct: number;
    drawPct: number;
    awayPct: number;
  };
  expectedGoals: {
    home: number;
    away: number;
  };
  possibleScorelines: Array<{
    score: string;
    probabilityPct: number;
    label: string;
  }>;
  additionalMarkets: Array<{
    market: string;
    selection: string;
    probabilityPct: number;
  }>;
  whyThisPrediction: string[];
  risks: string[];
  dataQuality: DataQualityReport;
  finalAssessment: string;
  smartSelectionScore: number;
  smartSelectionEligible: boolean;
}

export interface DeepMatchAnalysisPayload {
  matchId: string;
  leagueCode: string;
  lastUpdated: string;
  recentForm: {
    home: { last5: TeamFormWindow; last10: TeamFormWindow; last15: TeamFormWindow };
    away: { last5: TeamFormWindow; last10: TeamFormWindow; last15: TeamFormWindow };
  };
  homeAway: {
    home: HomeAwaySplitStats;
    away: HomeAwaySplitStats;
  };
  headToHead: HeadToHeadAnalysis;
  expectedGoals: ExpectedGoalsAnalysis;
  attackDefense: {
    home: TeamAttackDefenseMetrics;
    away: TeamAttackDefenseMetrics;
  };
  squad: SquadAvailabilityAnalysis;
  tactical: TacticalProfile;
  context: MatchContextAnalysis;
  elo: EloRatingAssessment;
  statisticalForm: StatisticalFormAssessment;
  machineLearning: LogisticRegressionAssessment;
  ensemble: ModelEnsembleBreakdown;
  markets: IndependentMarketProbabilities;
  confidence: ConfidenceAssessment;
  comparisonTable: ComparisonTableRow[];
  report: StructuredPredictionReport;
  externalMarketOdds: {
    available: boolean;
    provider: string | null;
    homeImpliedPct: number | null;
    drawImpliedPct: number | null;
    awayImpliedPct: number | null;
  };
  valueEdge: {
    available: boolean;
    fairHomeOdd: string;
    fairDrawOdd: string;
    fairAwayOdd: string;
    bestOutcome: 'Home Win' | 'Draw' | 'Away Win' | null;
    edgePct: number | null;
    summary: string;
  };
  goalkeeperRating: {
    homeRating: number;
    homeCleanSheetPct: number;
    homeAvgConceded: number;
    homeSavesPerGame: number | null;
    awayRating: number;
    awayCleanSheetPct: number;
    awayAvgConceded: number;
    awaySavesPerGame: number | null;
    dataSourceNote: string;
  };
  absenceImpact: {
    available: boolean;
    homeSeverity: 'none' | 'low' | 'moderate' | 'high' | 'unavailable';
    awaySeverity: 'none' | 'low' | 'moderate' | 'high' | 'unavailable';
    homeCount: number;
    awayCount: number;
    summary: string;
  };
}

export interface BacktestCalibrationBin {
  label: string;
  minPct: number;
  maxPct: number;
  count: number;
  avgPredictedPct: number;
  actualWinRatePct: number;
}

export interface BacktestBreakdownItem {
  key: string;
  label: string;
  total: number;
  correct: number;
  incorrect: number;
  accuracyPct: number;
  brierScore: number | null;
}

export interface BacktestPerformanceSummary {
  totalTracked: number;
  settledPredictions: number;
  pendingPredictions: number;
  correctPredictions: number;
  incorrectPredictions: number;
  accuracyPct: number;
  brierScore: number | null;
  logLoss: number | null;
  calibrationBins: BacktestCalibrationBin[];
  byMarket: BacktestBreakdownItem[];
  byCompetition: BacktestBreakdownItem[];
  byConfidence: BacktestBreakdownItem[];
  byModel: Array<{
    model: string;
    evaluatedCount: number;
    accuracyPct: number;
    brierScore: number | null;
    logLoss: number | null;
    note: string;
  }>;
  mlStatus: {
    trained: boolean;
    sampleSize: number;
    validationAccuracyPct: number | null;
    validationLogLoss: number | null;
    reason: string;
  };
  leakagePreventionNote: string;
  lastEvaluatedAt: string;
}

export interface ProviderConfigurationStatus {
  id: string;
  name: string;
  envVar: string;
  configured: boolean;
  capabilities: string[];
  statusNote: string;
}
