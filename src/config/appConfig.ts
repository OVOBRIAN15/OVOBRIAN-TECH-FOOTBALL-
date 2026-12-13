export interface LeagueOption {
  code: string;
  name: string;
  shortName: string;
  country: string;
}

export const APP_CONFIG = {
  brandName: 'OVOBRIAN TECH FOOTBALL',
  homeHeaderTitle: 'WELCOME',
  telegramUrl:
    (import.meta.env.VITE_TELEGRAM_URL as string | undefined)?.trim() ||
    'https://t.me/ovobriantechfootball',
  telegramHandle: '@ovobriantechfootball',
  contactEmail: 'support@ovobriantechfootball.com',
  adminEmail: 'tumusiimeryanpro@gmail.com',
  contactHours: 'Mon – Sun · 08:00 – 22:00 UTC',
  officeLocation: 'Kampala · London · Remote Analytics Desk',
} as const;

export const SUPPORTED_LEAGUES: LeagueOption[] = [
  { code: 'eng.1', name: 'English Premier League', shortName: 'Premier League', country: 'England' },
  { code: 'esp.1', name: 'Spanish La Liga', shortName: 'La Liga', country: 'Spain' },
  { code: 'ita.1', name: 'Italian Serie A', shortName: 'Serie A', country: 'Italy' },
  { code: 'ger.1', name: 'German Bundesliga', shortName: 'Bundesliga', country: 'Germany' },
  { code: 'fra.1', name: 'French Ligue 1', shortName: 'Ligue 1', country: 'France' },
  { code: 'uefa.champions', name: 'UEFA Champions League', shortName: 'Champions League', country: 'Europe' },
  { code: 'uefa.europa', name: 'UEFA Europa League', shortName: 'Europa League', country: 'Europe' },
  { code: 'ksa.1', name: 'Saudi Pro League', shortName: 'Saudi Pro', country: 'Saudi Arabia' },
  { code: 'eng.2', name: 'English League Championship', shortName: 'Championship', country: 'England' },
  { code: 'ned.1', name: 'Dutch Eredivisie', shortName: 'Eredivisie', country: 'Netherlands' },
  { code: 'por.1', name: 'Portuguese Primeira Liga', shortName: 'Primeira Liga', country: 'Portugal' },
  { code: 'usa.1', name: 'MLS', shortName: 'MLS', country: 'USA' },
];
