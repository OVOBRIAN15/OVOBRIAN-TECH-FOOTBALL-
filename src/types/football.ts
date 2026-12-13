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
  | 'account'
  | 'assistant'
  | 'feedback'
  | 'privacy'
  | 'admin';

export type HomeIconKey =
  | 'soccer'
  | 'history'
  | 'faq'
  | 'badge-check'
  | 'trending'
  | 'contact'
  | 'lock'
  | 'clock'
  | 'crown';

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

export interface MatchPrediction {
  tip: string;
  odd: string;
  confidence?: number;
  outcome: 'pending' | 'won' | 'lost';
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
}

export interface FootballMatch {
  id: string;
  category?: TipCategory | string;
  leagueCode: string;
  leagueName: string;
  country: string;
  countryCode: 'GB' | 'ES' | 'IT' | 'DE' | 'FR' | 'EU' | 'SA' | 'NL' | 'PT' | 'US';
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
