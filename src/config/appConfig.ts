export interface LeagueOption {
  code: string;
  name: string;
  shortName: string;
  country: string;
}

export const APP_CONFIG = {
  brandName: 'OVOBRIAN TECH FOOTBALL',
  homeHeaderTitle: 'WELCOME',
  freeAccessMode: true,
  telegramUrl:
    (import.meta.env.VITE_TELEGRAM_URL as string | undefined)?.trim() ||
    'https://t.me/ovobriantechfootball',
  telegramHandle: '@ovobriantechfootball',
  contactEmail: 'support@ovobriantechfootball.com',
  adminEmail: 'tumusiimeryanpro@gmail.com',
  supportPhone: '+256704699385',
  supportWhatsAppUrl: 'https://wa.me/256704699385',
  contactHours: 'Mon – Sun · 08:00 – 22:00 UTC',
  officeLocation: 'Kampala · London · Remote Analytics Desk',
  appVersion:
    (import.meta.env.VITE_APP_VERSION as string | undefined)?.trim() || '1.0.0',
  githubRepo: 'OVOBRIAN15/OVOBRIAN-TECH-FOOTBALL-',
  apkAssetName: 'CORRECT.SCORE.V1.0.0.apk',
  apkLatestDownloadUrl:
    'https://github.com/OVOBRIAN15/OVOBRIAN-TECH-FOOTBALL-/releases/latest/download/CORRECT.SCORE.V1.0.0.apk',
  latestReleaseApiUrl:
    'https://api.github.com/repos/OVOBRIAN15/OVOBRIAN-TECH-FOOTBALL-/releases/latest',
  latestReleasePageUrl:
    'https://github.com/OVOBRIAN15/OVOBRIAN-TECH-FOOTBALL-/releases/latest',
} as const;

export const SUPPORTED_LEAGUES: LeagueOption[] = [
  { code: 'eng.1', name: 'English Premier League', shortName: 'Premier League', country: 'England' },
  { code: 'esp.1', name: 'Spanish La Liga', shortName: 'La Liga', country: 'Spain' },
  { code: 'ita.1', name: 'Italian Serie A', shortName: 'Serie A', country: 'Italy' },
  { code: 'ger.1', name: 'German Bundesliga', shortName: 'Bundesliga', country: 'Germany' },
  { code: 'fra.1', name: 'French Ligue 1', shortName: 'Ligue 1', country: 'France' },
  { code: 'uefa.champions', name: 'UEFA Champions League', shortName: 'Champions League', country: 'Europe' },
  { code: 'uefa.europa', name: 'UEFA Europa League', shortName: 'Europa League', country: 'Europe' },
  { code: 'uefa.europa.conf', name: 'UEFA Conference League', shortName: 'Conference Lg', country: 'Europe' },
  { code: 'eng.2', name: 'English League Championship', shortName: 'Championship', country: 'England' },
  { code: 'eng.fa', name: 'English FA Cup', shortName: 'FA Cup', country: 'England' },
  { code: 'eng.league_cup', name: 'English EFL Cup', shortName: 'EFL Cup', country: 'England' },
  { code: 'esp.2', name: 'Spanish LALIGA 2', shortName: 'La Liga 2', country: 'Spain' },
  { code: 'esp.copa_del_rey', name: 'Spanish Copa del Rey', shortName: 'Copa del Rey', country: 'Spain' },
  { code: 'ita.2', name: 'Italian Serie B', shortName: 'Serie B', country: 'Italy' },
  { code: 'ita.coppa_italia', name: 'Coppa Italia', shortName: 'Coppa Italia', country: 'Italy' },
  { code: 'ger.2', name: 'German 2. Bundesliga', shortName: '2. Bundesliga', country: 'Germany' },
  { code: 'ger.dfb_pokal', name: 'German DFB-Pokal', shortName: 'DFB-Pokal', country: 'Germany' },
  { code: 'fra.2', name: 'French Ligue 2', shortName: 'Ligue 2', country: 'France' },
  { code: 'fra.coupe_de_france', name: 'Coupe de France', shortName: 'Coupe de France', country: 'France' },
  { code: 'ned.1', name: 'Dutch Eredivisie', shortName: 'Eredivisie', country: 'Netherlands' },
  { code: 'ned.2', name: 'Dutch Keuken Kampioen Divisie', shortName: 'Eerste Divisie', country: 'Netherlands' },
  { code: 'por.1', name: 'Portuguese Primeira Liga', shortName: 'Primeira Liga', country: 'Portugal' },
  { code: 'bel.1', name: 'Belgian Pro League', shortName: 'Belgian Pro', country: 'Belgium' },
  { code: 'tur.1', name: 'Turkish Süper Lig', shortName: 'Süper Lig', country: 'Turkey' },
  { code: 'tur.2', name: 'Turkish 1. Ligi', shortName: 'Turkish 1. Ligi', country: 'Turkey' },
  { code: 'sco.1', name: 'Scottish Premiership', shortName: 'Scottish Prem', country: 'Scotland' },
  { code: 'sui.1', name: 'Swiss Super League', shortName: 'Swiss Super', country: 'Switzerland' },
  { code: 'aut.1', name: 'Austrian Bundesliga', shortName: 'Austria BL', country: 'Austria' },
  { code: 'gre.1', name: 'Greek Super League', shortName: 'Greece SL', country: 'Greece' },
  { code: 'den.1', name: 'Danish Superliga', shortName: 'Denmark SL', country: 'Denmark' },
  { code: 'nor.1', name: 'Norwegian Eliteserien', shortName: 'Eliteserien', country: 'Norway' },
  { code: 'swe.1', name: 'Swedish Allsvenskan', shortName: 'Allsvenskan', country: 'Sweden' },
  { code: 'bra.1', name: 'Brazilian Série A', shortName: 'Série A BR', country: 'Brazil' },
  { code: 'arg.1', name: 'Argentine Liga Profesional', shortName: 'Argentina LPF', country: 'Argentina' },
  { code: 'conmebol.libertadores', name: 'CONMEBOL Libertadores', shortName: 'Libertadores', country: 'South America' },
  { code: 'conmebol.sudamericana', name: 'CONMEBOL Sudamericana', shortName: 'Sudamericana', country: 'South America' },
  { code: 'col.1', name: 'Colombian Primera A', shortName: 'Colombia PA', country: 'Colombia' },
  { code: 'chi.1', name: 'Chilean Primera División', shortName: 'Chile PD', country: 'Chile' },
  { code: 'mex.1', name: 'Mexican Liga MX', shortName: 'Liga MX', country: 'Mexico' },
  { code: 'usa.1', name: 'MLS', shortName: 'MLS', country: 'USA' },
  { code: 'caf.champions', name: 'CAF Champions League', shortName: 'CAF Champions', country: 'Africa' },
  { code: 'caf.confed', name: 'CAF Confederation Cup', shortName: 'CAF Confed', country: 'Africa' },
  { code: 'caf.nations', name: 'Africa Cup of Nations (AFCON)', shortName: 'AFCON', country: 'Africa' },
  { code: 'rsa.1', name: 'South African Premiership', shortName: 'South Africa PL', country: 'South Africa' },
  { code: 'upl.ug', name: 'Uganda Premier League', shortName: 'Uganda PL', country: 'Uganda' },
  { code: 'ksa.1', name: 'Saudi Pro League', shortName: 'Saudi Pro', country: 'Saudi Arabia' },
  { code: 'jpn.1', name: 'Japanese J.League', shortName: 'J.League', country: 'Japan' },
  { code: 'aus.1', name: 'Australian A-League Men', shortName: 'A-League', country: 'Australia' },
  { code: 'chn.1', name: 'Chinese Super League', shortName: 'China SL', country: 'China' },
  { code: 'ind.1', name: 'Indian Super League', shortName: 'India SL', country: 'India' },
];
