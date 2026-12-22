export type PageRoute =
  | 'home'
  | 'daily-free-tips'
  | 'winning-history'
  | 'faqs'
  | 'sure-odds-vip'
  | 'highstakers-vip'
  | 'contact-us'
  | 'fixed-draws-vip'
  | 'fixed-cs-vip'
  | 'fixed-ht-ft-vip'
  | 'tycoons-vip'
  | 'best-matches'
  | 'model-dashboard'
  | 'account'
  | 'assistant'
  | 'feedback'
  | 'privacy'
  | 'admin'
  | 'live-tracker'
  | 'tipster-leaderboard'
  | 'referral-leaderboard'
  | 'vip-checkout'
  | 'ticket-builder'
  | 'match-center'
  | 'rollover-challenge'
  | 'app-support';

export type HomeIconKey =
  | 'soccer'
  | 'history'
  | 'faq'
  | 'badge-check'
  | 'trending'
  | 'contact'
  | 'lock'
  | 'clock'
  | 'crown'
  | 'target'
  | 'activity'
  | 'radio'
  | 'trophy';

export type ConfidenceClassification =
  | 'High confidence'
  | 'Moderate confidence'
  | 'Low confidence'
  | 'Insufficient evidence';

export interface HomeCardItem {
  id: PageRoute;
  title: string;
  badge: string;
  icon: HomeIconKey;
  section: string;
  description: string;
}

export interface HomeSection {
  id: string;
  title: string;
  cards: HomeCardItem[];
}

export interface CompetitorStat {
  name: string;
  abbreviation: string;
  displayValue: string;
}

export interface MatchCompetitor {
  id: string;
  homeAway: 'home' | 'away';
  score: string;
  form: string;
  winner?: boolean;
  team: {
    id: string;
    name: string;
    shortName: string;
    abbreviation: string;
    logo: string;
  };
  statistics: CompetitorStat[];
}

export type TipCategory =
  | 'daily-free-tips'
  | 'sure-odds-vip'
  | 'highstakers-vip'
  | 'fixed-draws-vip'
  | 'fixed-cs-vip'
  | 'fixed-ht-ft-vip'
  | 'tycoons-vip';

export interface ExactScoreOption {
  score: string;
  odd: string;
  probability: number;
}

export interface CsResultInsight {
  verdict: 'exact_hit' | 'alt_hit' | 'outcome_hit' | 'goal_close' | 'missed';
  label: string;
  predictedScore: string;
  actualScore?: string;
  backupMatched?: string;
  goalDelta?: number;
  outcomeMatched: boolean;
}

export interface MatchProbabilities {
  home: number;
  draw: number;
  away: number;
  over25: number;
  btts: number;
}

export interface DrawAlertSignal {
  active: boolean;
  drawPct: number;
  reason: string;
}

export interface SecondaryMarketPick {
  label: string;
  prob: number;
  odd: string;
}

export interface SecondaryMarketsSummary {
  btts: SecondaryMarketPick;
  overUnder25: SecondaryMarketPick;
}

export interface OddsMovementSignal {
  openingOdd: string;
  currentOdd: string;
  delta: number;
  pctChange: number;
  direction: 'dropping' | 'drifting' | 'steady';
  valueEdgePct?: number;
  isValueDrop: boolean;
  label: string;
}

export interface MatchPrediction {
  tip: string;
  odd: string;
  confidence?: number;
  confidenceLabel?: ConfidenceClassification;
  modelAgreementPct?: number;
  dataCompletenessPct?: number;
  eloDiff?: number;
  outcome: 'pending' | 'won' | 'lost';
  projectedScore?: string;
  probabilities?: MatchProbabilities;
  marketReason?: string;
  altScores?: ExactScoreOption[];
  expectedGoals?: number;
  csInsight?: CsResultInsight;
  drawAlert?: DrawAlertSignal;
  secondaryMarkets?: SecondaryMarketsSummary;
  oddsMovement?: OddsMovementSignal;
}

export interface CsResultsSummary {
  totalSettled: number;
  trackedCount: number;
  exactHits: number;
  backupHits: number;
  outcomeHits: number;
  closeCalls: number;
  hitRatePct: number;
  outcomeRatePct: number;
  avgExpectedGoals: number;
  avgActualGoals: number;
  topScorelines: Array<{ score: string; count: number }>;
}

export interface CsResultsPayload {
  trackedResults: FootballMatch[];
  recentFinalScores: FootballMatch[];
  summary: CsResultsSummary;
}

export interface SlipSelection {
  key: string;
  matchId: string;
  leagueCode: string;
  leagueName: string;
  category: TipCategory | string;
  categoryLabel: string;
  homeName: string;
  awayName: string;
  date: string;
  tip: string;
  odd: string;
  confidence: number;
  marketKind?: 'primary' | 'btts' | 'over25' | string;
}

export interface FootballMatch {
  id: string;
  category?: TipCategory | string;
  leagueCode: string;
  leagueName: string;
  country: string;
  countryCode:
    | 'GB'
    | 'ES'
    | 'IT'
    | 'DE'
    | 'FR'
    | 'EU'
    | 'SA'
    | 'NL'
    | 'PT'
    | 'US'
    | 'UG'
    | 'AF'
    | 'TR'
    | 'BE'
    | 'BR'
    | 'CH'
    | 'AT'
    | 'GR'
    | 'DK'
    | 'NO'
    | 'SE'
    | 'AR'
    | 'MX'
    | 'CO'
    | 'CL'
    | 'JP'
    | 'AU'
    | 'ZA'
    | 'CN'
    | 'IN';
  name: string;
  date: string;
  venue: string;
  status: {
    state: 'pre' | 'in' | 'post';
    completed: boolean;
    detail: string;
    shortDetail: string;
    description: string;
  };
  home: MatchCompetitor;
  away: MatchCompetitor;
  prediction: MatchPrediction;
  pinned?: boolean;
  hidden?: boolean;
  isCustom?: boolean;
}

export interface BoxscoreStatRow {
  label: string;
  name: string;
  homeValue: string;
  awayValue: string;
}

export interface KeyMatchEvent {
  id: string;
  type: string;
  clock: string;
  text: string;
  shortText: string;
  scoringPlay: boolean;
  teamId?: string;
  teamName?: string;
}

export interface MatchCommentaryItem {
  id: string;
  clock: string;
  text: string;
  playType: string;
}

export interface MatchBroadcastEntry {
  name: string;
  type: string;
  region: string;
}

export interface OfficialVideoClip {
  id: string;
  headline: string;
  duration: string;
  thumbnail: string;
  url: string;
}

export interface OfficialHighlightLink {
  label: string;
  channelName: string;
  url: string;
  kind: 'match' | 'league';
}

export interface LegalBroadcasterInfo {
  name: string;
  region: string;
  type: 'TV' | 'Streaming' | 'Free-to-Air';
  url: string;
}

export interface MatchCenterPayload {
  match: FootballMatch;
  stats: BoxscoreStatRow[];
  keyEvents: KeyMatchEvent[];
  commentary: MatchCommentaryItem[];
  broadcasts: MatchBroadcastEntry[];
  videos: OfficialVideoClip[];
  officialHighlights: OfficialHighlightLink[];
  legalBroadcasters: LegalBroadcasterInfo[];
  fetchedAtIso: string;
}

export interface MatchChatMessage {
  id: string;
  roomId: string;
  authorType: 'user' | 'guest';
  authorUid: string;
  authorName: string;
  isVip: boolean;
  text: string;
  createdAtIso: string;
}

export interface RecentTeamMatch {
  id: string;
  date: string;
  atVs: string;
  score: string;
  result: 'W' | 'D' | 'L' | string;
  opponentId: string;
  opponentName: string;
  opponentAbbr: string;
  opponentLogo: string;
  leagueName: string;
}

export interface MatchSummaryDetail {
  match: FootballMatch;
  stats: BoxscoreStatRow[];
  keyEvents: KeyMatchEvent[];
  homeLastFive: RecentTeamMatch[];
  awayLastFive: RecentTeamMatch[];
}

export interface StandingEntry {
  rank: number;
  team: {
    id: string;
    name: string;
    shortName: string;
    abbreviation: string;
    logo: string;
  };
  gamesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  ppg?: number;
  overallRecord: string;
  form?: string;
}

export interface TeamScheduleItem {
  id: string;
  date: string;
  name: string;
  statusState: 'pre' | 'in' | 'post';
  statusDetail: string;
  homeTeam: {
    id: string;
    name: string;
    abbreviation: string;
    logo: string;
    score: string;
  };
  awayTeam: {
    id: string;
    name: string;
    abbreviation: string;
    logo: string;
    score: string;
  };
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

export interface SmartAnalysedMatch extends FootballMatch {
  smartAnalysis?: {
    smartScore: number;
    dataCompletenessPct: number;
    modelAgreementPct: number;
    confidenceLabel: ConfidenceClassification;
    minGamesPlayed: number;
  };
}

export interface BestAnalysedMatchesPayload {
  bestMatches: SmartAnalysedMatch[];
  totalAnalysed: number;
  insufficientCount: number;
  disclaimer: string;
  generatedAt: string;
}

export interface LiveMomentumMetrics {
  dataAvailable: boolean;
  homePct: number;
  awayPct: number;
  dominantSide: 'home' | 'away' | 'balanced';
  pressureLabel: string;
  possession: { home: number; away: number } | null;
  shots: {
    homeTotal: number;
    awayTotal: number;
    homeOnTarget: number;
    awayOnTarget: number;
  } | null;
  corners: { home: number; away: number } | null;
  fouls: { home: number; away: number } | null;
  yellowCards: { home: number; away: number } | null;
  redCards: { home: number; away: number } | null;
}

export interface LiveTrackedMatch extends FootballMatch {
  liveClock: string;
  tipLiveStatus: 'on_track' | 'needs_swing' | 'settled_won' | 'settled_lost' | 'pre_match';
  tipLiveStatusLabel: string;
  momentum: LiveMomentumMetrics;
  recentEvents: KeyMatchEvent[];
}

export interface LiveTrackerPayload {
  liveMatches: LiveTrackedMatch[];
  upcomingToday: LiveTrackedMatch[];
  recentlyFinished: LiveTrackedMatch[];
  totalLiveCount: number;
  updatedAt: string;
}

export type UgandaBookmakerId =
  | 'betpawa'
  | 'fortebet'
  | 'gsb'
  | 'kagwirawo'
  | '1xbet'
  | 'bongobongo';

export interface BookmakerCodeRecord {
  id: string;
  bookmakerId: UgandaBookmakerId;
  bookmakerName: string;
  bookingCode: string;
  category: string;
  title: string;
  totalOdds: string;
  legsCount: number;
  legs: SlipSelection[];
  notes: string;
  active: boolean;
  authorLabel: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface SharedSlipRecord {
  code: string;
  creatorType: 'guest' | 'user';
  creatorUid: string;
  authorLabel?: string;
  bookmakerId: UgandaBookmakerId | 'all';
  title: string;
  legsCount: number;
  combinedOdds: string;
  legs: SlipSelection[];
  isPublic?: boolean;
  upvotes?: number;
  createdAtIso: string;
}

export interface SavedSlipLeg extends SlipSelection {
  outcome?: 'pending' | 'won' | 'lost';
  finalScore?: string;
}

export interface SavedSlipRecord {
  id: string;
  title: string;
  bookmakerId: UgandaBookmakerId;
  stakeUgx: number;
  combinedOdds: string;
  potentialPayoutUgx: number;
  legsCount: number;
  legs: SavedSlipLeg[];
  status: 'pending' | 'won' | 'lost';
  settledAtIso?: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface TipsterPickRecord {
  id: string;
  uid: string;
  authorName: string;
  matchId: string;
  leagueCode: string;
  leagueName: string;
  homeName: string;
  awayName: string;
  matchDateIso: string;
  tip: string;
  odd: string;
  confidence: number;
  outcome: 'pending' | 'won' | 'lost';
  finalScore?: string;
  createdAtIso: string;
}

export interface TipsterLeaderboardEntry {
  uid: string;
  authorName: string;
  totalPicks: number;
  settledPicks: number;
  wonPicks: number;
  accuracyPct: number;
  avgOdd: number;
  streak: number;
  updatedAtIso: string;
}

export interface BuiltAiSlipResponse {
  title: string;
  strategySummary: string;
  targetBookmaker: string;
  recommendedStakeUgx: number;
  combinedOdds: number;
  legs: Array<{
    matchId: string;
    leagueCode: string;
    leagueName: string;
    homeName: string;
    awayName: string;
    date: string;
    tip: string;
    odd: string;
    confidence: number;
    reason: string;
  }>;
  disclaimer: string;
}

export interface MorningBriefingResponse {
  dateLabel: string;
  headline: string;
  summary: string;
  topPicks: Array<{
    match: string;
    leagueName: string;
    tip: string;
    odd: string;
    confidence: number;
    angle: string;
  }>;
  riskWatch: string[];
  disclaimer: string;
}

export interface DailyPerformanceHighlight {
  matchName: string;
  leagueName: string;
  tip: string;
  finalScore: string;
  odd: string;
  outcome: 'won' | 'lost';
}

export interface DailyPerformanceCategoryStat {
  category: string;
  label: string;
  won: number;
  total: number;
  winRatePct: number;
}

export interface DailyPerformanceReport {
  id: string;
  dateKey: string;
  label: string;
  sectionKey?: string;
  sectionLabel?: string;
  isCombinedVip?: boolean;
  slotLabel?: string;
  wonCount: number;
  lostCount: number;
  pendingTodayCount: number;
  totalSettled: number;
  winRatePct: number;
  avgWonOdd: string;
  bestCategory: string;
  categoryBreakdown: DailyPerformanceCategoryStat[];
  highlights: DailyPerformanceHighlight[];
  sourceLabel: string;
  title: string;
  message: string;
  level: 'info' | 'warning';
  actionRoute: PageRoute;
  generatedAtIso: string;
}
