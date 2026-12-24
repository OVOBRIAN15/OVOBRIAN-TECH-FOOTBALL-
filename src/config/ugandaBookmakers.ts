import type { SlipSelection, UgandaBookmakerId } from '../types/football';

export interface UgandaBookmakerInfo {
  id: UgandaBookmakerId;
  name: string;
  shortName: string;
  url: string;
  currency: string;
  tagColor: string;
  shareHint: string;
}

export const UGANDA_BOOKMAKERS: UgandaBookmakerInfo[] = [
  {
    id: 'betpawa',
    name: 'betPawa Uganda',
    shortName: 'betPawa',
    url: 'https://www.betpawa.ug',
    currency: 'UGX',
    tagColor: '#43A842',
    shareHint: 'On betPawa.ug: open Betslip -> paste official code in Booking Code, or tap Share after adding games to get a real code.',
  },
  {
    id: 'fortebet',
    name: 'Fortebet Uganda',
    shortName: 'Fortebet',
    url: 'https://www.fortebet.ug',
    currency: 'UGX',
    tagColor: '#DDAA18',
    shareHint: 'On Fortebet.ug: use Ticket Check / Booking Code in your betslip to load or create a real code.',
  },
  {
    id: 'gsb',
    name: 'Gal Sport Betting (GSB)',
    shortName: 'GSB',
    url: 'https://gsb.ug',
    currency: 'UGX',
    tagColor: '#E11D48',
    shareHint: 'On GSB.ug: open your Betslip -> Load Booking Code or tap Share to mint a real code.',
  },
  {
    id: 'kagwirawo',
    name: 'Kagwirawo',
    shortName: 'Kagwirawo',
    url: 'https://kagwirawo.ug',
    currency: 'UGX',
    tagColor: '#EA580C',
    shareHint: 'On Kagwirawo.ug: add selections in Sportsbook -> use Share Ticket to copy your real booking code.',
  },
  {
    id: '1xbet',
    name: '1xBet Uganda',
    shortName: '1xBet',
    url: 'https://1xbet.ug',
    currency: 'UGX',
    tagColor: '#2563EB',
    shareHint: 'On 1xBet.ug: open Bet Slip -> Load/Save Bet Slip to generate or paste an official code.',
  },
  {
    id: 'bongobongo',
    name: 'BongoBongo Uganda',
    shortName: 'BongoBongo',
    url: 'https://www.bongobongo.ug',
    currency: 'UGX',
    tagColor: '#16A34A',
    shareHint: 'On BongoBongo.ug: add games to your slip and use Share/Booking Code to get an active site code.',
  },
];

/**
 * Detects legacy app-invented placeholder codes (e.g. PAWA-X7K2Q) that were
 * not generated on the bookmaker's own server and will show "Invalid booking code".
 */
export function isLikelyPlaceholderBookingCode(code: string): boolean {
  const clean = String(code || '').trim().toUpperCase();
  if (!clean) return false;
  return /^(PAWA|FORT|GSB|KAG|1XB|BNG)-[A-Z0-9]{4,6}$/.test(clean) || /^OVB-[A-Z0-9]+$/.test(clean);
}

export function getUgandaBookmaker(id: UgandaBookmakerId | string): UgandaBookmakerInfo {
  return UGANDA_BOOKMAKERS.find((b) => b.id === id) || UGANDA_BOOKMAKERS[0];
}

export function formatMarketForUgandaBookmaker(
  siteId: UgandaBookmakerId,
  tip: string,
): string {
  const clean = String(tip || '').replace(/^TIP:\s*/i, '').trim();
  const lower = clean.toLowerCase();

  if (lower === 'home win') {
    if (siteId === '1xbet') return 'W1 (Home Win)';
    if (siteId === 'gsb') return '1 (Home)';
    return '1 (Home Win)';
  }
  if (lower === 'away win') {
    if (siteId === '1xbet') return 'W2 (Away Win)';
    if (siteId === 'gsb') return '2 (Away)';
    return '2 (Away Win)';
  }
  if (lower === 'draw') {
    return 'X (Draw)';
  }
  if (lower === 'home or draw') {
    return '1X (Double Chance)';
  }
  if (lower === 'away or draw') {
    return 'X2 (Double Chance)';
  }
  if (lower === 'both score (yes)' || lower === 'btts yes') {
    if (siteId === '1xbet') return 'BTTS - Yes';
    if (siteId === 'gsb') return 'GG / BTTS Yes';
    return 'GG (Both Teams Score)';
  }
  if (lower === 'btts no' || lower === 'both teams score (no)') {
    if (siteId === '1xbet') return 'BTTS - No';
    return 'NG (No Both Score)';
  }
  if (lower === 'over 1.5 goals') {
    return siteId === '1xbet' ? 'Total Over 1.5' : 'Over 1.5';
  }
  if (lower === 'over 2.5 goals') {
    return siteId === '1xbet' ? 'Total Over 2.5' : 'Over 2.5';
  }
  if (lower === 'under 2.5 goals') {
    return siteId === '1xbet' ? 'Total Under 2.5' : 'Under 2.5';
  }
  if (lower === 'under 3.5 goals') {
    return siteId === '1xbet' ? 'Total Under 3.5' : 'Under 3.5';
  }
  if (lower === 'home & over 2.5') {
    return siteId === '1xbet' ? 'W1 & Total Over 2.5' : '1 & Over 2.5';
  }
  if (lower === 'home & under 2.5') {
    return siteId === '1xbet' ? 'W1 & Total Under 2.5' : '1 & Under 2.5';
  }
  if (lower === 'draw & under 2.5') {
    return siteId === '1xbet' ? 'X & Total Under 2.5' : 'X & Under 2.5';
  }
  if (lower === 'away & over 2.5') {
    return siteId === '1xbet' ? 'W2 & Total Over 2.5' : '2 & Over 2.5';
  }
  if (lower === 'away & under 2.5') {
    return siteId === '1xbet' ? 'W2 & Total Under 2.5' : '2 & Under 2.5';
  }
  if (lower === 'home win either half') {
    return 'Home Win Either Half';
  }
  if (lower === 'away win either half') {
    return 'Away Win Either Half';
  }
  if (lower === 'home clean sheet (yes)' || lower === 'home clean sheet') {
    return siteId === '1xbet' ? 'Home Clean Sheet - Yes' : 'Home Clean Sheet';
  }
  if (lower === 'away clean sheet (yes)' || lower === 'away clean sheet') {
    return siteId === '1xbet' ? 'Away Clean Sheet - Yes' : 'Away Clean Sheet';
  }
  if (lower === 'multigoals 1-3') {
    return 'Multi Goals 1-3';
  }
  if (lower === 'multigoals 2-4') {
    return 'Multi Goals 2-4';
  }
  if (lower === '1st half home win') {
    return siteId === '1xbet' ? '1st Half W1' : '1H Home (1)';
  }
  if (lower === '1st half draw') {
    return siteId === '1xbet' ? '1st Half X' : '1H Draw (X)';
  }
  if (lower === '1st half away win') {
    return siteId === '1xbet' ? '1st Half W2' : '1H Away (2)';
  }
  if (lower === 'first goal: home') {
    return '1st Goal: Home';
  }
  if (lower === 'first goal: away') {
    return '1st Goal: Away';
  }
  if (lower === 'score group 0-1 goals') {
    return 'Total Goals Group 0-1';
  }
  if (lower === 'score group 2-3 goals') {
    return 'Total Goals Group 2-3';
  }
  if (lower === 'score group 4+ goals') {
    return 'Total Goals Group 4+';
  }
  if (lower.startsWith('cs ') || lower.startsWith('score ')) {
    const scorePart = clean.replace(/^(cs|score)\s+/i, '').trim();
    return `Correct Score ${scorePart}`;
  }
  return clean;
}

export function buildUgandaTicketText(params: {
  bookmaker: UgandaBookmakerInfo;
  legs: SlipSelection[];
  totalOdds: string;
  stake?: number;
  appSlipCode?: string | null;
  officialBookmakerCode?: string | null;
  title?: string;
}): string {
  const { bookmaker, legs, totalOdds, stake, appSlipCode, officialBookmakerCode, title } = params;
  const divider = '━━━━━━━━━━━━━━━━';
  const bold = (val: string | number) => {
    const clean = String(val).replace(/\*/g, '').trim();
    return clean ? `*${clean}*` : '';
  };

  const headerLines: string[] = [
    `⚽ ${bold('OVOBRIAN TECH FOOTBALL')}`,
    `🎫 ${bold(`${bookmaker.name.toUpperCase()} BET SLIP`)}`,
    title ? `📌 ${bold(title)}` : '',
    officialBookmakerCode ? `🔑 ${bookmaker.shortName} Code: ${bold(officialBookmakerCode)}` : '',
    appSlipCode ? `📋 App Slip Code: ${bold(appSlipCode)}` : '',
    divider,
  ].filter(Boolean);

  const legBlocks = legs.map((leg, idx) => {
    const mapped = formatMarketForUgandaBookmaker(bookmaker.id, leg.tip);
    const fixture = `${leg.homeName} vs ${leg.awayName}`;
    return [
      bold(`${idx + 1}. ${fixture}`),
      `🎯 Pick: ${bold(mapped)}  |  Odd: ${bold(leg.odd)}`,
    ].join('\n');
  });

  const footerLines: string[] = [
    divider,
    `📊 Total Games: ${bold(legs.length)}  |  Total Odds: ${bold(`${totalOdds}x`)}`,
  ];

  if (stake && stake > 0) {
    const numOdds = Number.parseFloat(totalOdds);
    const est = Number.isFinite(numOdds) ? Math.round(stake * numOdds).toLocaleString() : '';
    if (est) {
      footerLines.push(
        `💰 Stake: ${bold(`${Math.round(stake).toLocaleString()} ${bookmaker.currency}`)}`,
        `🏆 Est. Payout: ${bold(`${est} ${bookmaker.currency}`)}`,
      );
    }
  }

  footerLines.push(`🔗 Play at: ${bookmaker.url}`);

  return [
    headerLines.join('\n'),
    '',
    legBlocks.join('\n\n'),
    '',
    footerLines.join('\n'),
  ].join('\n');
}
