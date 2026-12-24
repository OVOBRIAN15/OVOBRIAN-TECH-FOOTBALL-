import { APP_CONFIG } from '../config/appConfig';
import type { FootballMatch } from '../types/football';

/**
 * Normalizes local Ugandan (e.g. 0772123456) or international phone numbers
 * into digits-only format suitable for https://wa.me/<digits>.
 */
export function normalizeWhatsAppPhone(raw: string | null | undefined): string {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('00') && digits.length >= 11) {
    return digits.slice(2);
  }
  if (digits.startsWith('0') && digits.length === 10) {
    // Default local Ugandan format (07XXXXXXXX / 03XXXXXXXX) -> 256...
    return `256${digits.slice(1)}`;
  }
  if (digits.length === 9 && (digits.startsWith('7') || digits.startsWith('3'))) {
    return `256${digits}`;
  }
  if (digits.length >= 10 && digits.length <= 15) {
    return digits;
  }
  return '';
}

export function buildWhatsAppUrl(
  rawPhone: string | null | undefined,
  message: string,
): string {
  const encoded = encodeURIComponent(message);
  const digits = normalizeWhatsAppPhone(rawPhone);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

const WA_DIVIDER = '━━━━━━━━━━━━━━━━';

export function waBold(value: string | number | null | undefined): string {
  const clean = String(value ?? '').replace(/\*/g, '').trim();
  return clean ? `*${clean}*` : '';
}

function cleanMatchTeam(team: { shortName?: string; name?: string } | undefined): string {
  return String(team?.shortName || team?.name || 'TBD').trim();
}

function cleanTipLabel(tip: string | null | undefined): string {
  return String(tip || 'Value Pick').replace(/^TIP:\s*/i, '').trim();
}

export function buildApprovalReceiptWhatsAppText(params: {
  userName: string;
  planLabel: string;
  amountUgx: number;
  network: 'mtn' | 'airtel';
  transactionId: string;
  expiresAtIso: string;
  rewardedReferrerName?: string;
  rewardedBonusDays?: number;
}): string {
  const networkLabel = params.network === 'airtel' ? 'Airtel Money' : 'MTN MoMo';
  const expiryLine = params.expiresAtIso
    ? `⏳ Valid Until: ${waBold(new Date(params.expiresAtIso).toLocaleString())}`
    : `⏳ Access: ${waBold('Lifetime (Never expires)')}`;
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : '';

  return [
    `⚽ ${waBold(APP_CONFIG.brandName)}`,
    `✅ ${waBold('VIP PAYMENT RECEIPT')}`,
    WA_DIVIDER,
    '',
    `Hello ${waBold(params.userName)},`,
    `Your Mobile Money payment has been verified and your ${waBold(params.planLabel)} is now *ACTIVE*! All 6 VIP rooms are unlocked.`,
    '',
    `🎫 Pass: ${waBold(params.planLabel)}`,
    `💰 Amount: ${waBold(`UGX ${Math.round(params.amountUgx).toLocaleString()}`)} (${networkLabel})`,
    `🧾 Ref / Tx ID: ${waBold(params.transactionId)}`,
    expiryLine,
    params.rewardedReferrerName && params.rewardedBonusDays
      ? `🎁 Referral Bonus: ${waBold(`+${params.rewardedBonusDays} VIP day(s)`)} credited to ${waBold(params.rewardedReferrerName)}`
      : '',
    '',
    WA_DIVIDER,
    origin ? `📲 Open App: ${origin}` : '',
    `_Thank you for upgrading with ${APP_CONFIG.brandName}!_`,
  ]
    .filter((line) => line !== '')
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function buildRenewalNudgeWhatsAppText(params: {
  userName: string;
  remainingText: string;
  vipDailyUgx: number;
  vipWeeklyUgx: number;
  vipMonthlyUgx: number;
  vipLifetimeUgx: number;
}): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : '';
  return [
    `⚽ ${waBold(APP_CONFIG.brandName)}`,
    `⏰ ${waBold('VIP RENEWAL REMINDER')}`,
    WA_DIVIDER,
    '',
    `Hello ${waBold(params.userName)},`,
    `Your All-Access VIP pass has ${waBold(params.remainingText)}.`,
    'Renew early from your Account page to keep all 6 VIP rooms unlocked with zero interruption:',
    '',
    `• Daily (24h): ${waBold(`UGX ${params.vipDailyUgx.toLocaleString()}`)}`,
    `• Weekly (7d): ${waBold(`UGX ${params.vipWeeklyUgx.toLocaleString()}`)}`,
    `• Monthly (30d): ${waBold(`UGX ${params.vipMonthlyUgx.toLocaleString()}`)}`,
    `• Lifetime (Forever): ${waBold(`UGX ${params.vipLifetimeUgx.toLocaleString()}`)}`,
    '',
    WA_DIVIDER,
    origin ? `📲 Renew here: ${origin}` : '',
  ]
    .filter(Boolean)
    .join('\n')
    .trim();
}

export function buildWelcomeWhatsAppText(params: {
  userName: string;
  referralCode?: string;
  vipDailyUgx: number;
  vipWeeklyUgx: number;
  vipMonthlyUgx: number;
  vipLifetimeUgx: number;
}): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : '';
  return [
    `⚽ ${waBold(`Welcome to ${APP_CONFIG.brandName}, ${params.userName}!`)}`,
    WA_DIVIDER,
    '',
    'Your account is ready with daily football tips, live match tracking, and cloud backup across devices.',
    params.referralCode
      ? APP_CONFIG.freeAccessMode
        ? `🎁 Your Invite Code: ${waBold(params.referralCode)} _(invite friends to join free!)_`
        : `🎁 Your Invite Code: ${waBold(params.referralCode)} _(share it to earn bonus VIP days when friends upgrade!)_`
      : '',
    ...(!APP_CONFIG.freeAccessMode
      ? [
          '',
          `👑 ${waBold('ALL-ACCESS VIP PASSES (6 ROOMS)')}`,
          `• Daily (24h): ${waBold(`UGX ${params.vipDailyUgx.toLocaleString()}`)}`,
          `• Weekly (7d): ${waBold(`UGX ${params.vipWeeklyUgx.toLocaleString()}`)}`,
          `• Monthly (30d): ${waBold(`UGX ${params.vipMonthlyUgx.toLocaleString()}`)}`,
          `• Lifetime (Forever): ${waBold(`UGX ${params.vipLifetimeUgx.toLocaleString()}`)}`,
        ]
      : []),
    '',
    WA_DIVIDER,
    origin ? `📲 Open App: ${origin}` : '',
  ]
    .filter((line) => line !== '')
    .join('\n')
    .trim();
}

export function buildDailyTipsBroadcastText(params: {
  title: string;
  matches: FootballMatch[];
  isVipRoom: boolean;
  maxPicks?: number;
}): string {
  const max = params.maxPicks ?? 8;
  const upcoming = params.matches.filter((m) => m.status.state !== 'post');
  const pool = (upcoming.length > 0 ? upcoming : params.matches).slice(0, max);
  const dateLabel = new Date().toLocaleDateString('en-UG', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : '';

  const pickBlocks = pool.map((m, idx) => {
    const dt = new Date(m.date);
    const timeStr = Number.isNaN(dt.getTime())
      ? ''
      : dt.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
    const fixture = `${cleanMatchTeam(m.home.team)} vs ${cleanMatchTeam(m.away.team)}`;
    const tip = cleanTipLabel(m.prediction?.tip);
    const odd = m.prediction?.odd ? `  |  Odd: ${waBold(m.prediction.odd)}` : '';
    const conf =
      typeof m.prediction?.confidence === 'number' ? `  |  ${Math.round(m.prediction.confidence)}%` : '';
    const headerLine = `${waBold(`${idx + 1}. ${fixture}`)}${timeStr ? `  •  ${timeStr}` : ''}`;
    const leagueLine = m.leagueName ? `🏆 ${m.leagueName}` : '';
    const pickLine = `🎯 Pick: ${waBold(tip)}${odd}${conf}`;

    return [headerLine, leagueLine, pickLine].filter(Boolean).join('\n');
  });

  const roomLabel = APP_CONFIG.freeAccessMode
    ? 'FREE MATCHDAY TIPS'
    : params.isVipRoom
      ? 'VIP BROADCAST'
      : 'DAILY FREE TIPS';
  const closingNote = APP_CONFIG.freeAccessMode
    ? '⚽ _All tips and prediction rooms are currently open free inside the app._'
    : params.isVipRoom
      ? '_Exclusive VIP Picks — please do not share outside our channel._'
      : '👑 _Want all 6 VIP rooms unlocked? Check Daily, Weekly, Monthly & Lifetime passes inside the app._';

  return [
    `⚽ ${waBold(APP_CONFIG.brandName)}`,
    `${!APP_CONFIG.freeAccessMode && params.isVipRoom ? '👑' : '🔥'} ${waBold(`${roomLabel} • ${params.title.toUpperCase()}`)}`,
    `📅 ${dateLabel}  •  ${pool.length} Pick${pool.length === 1 ? '' : 's'}`,
    WA_DIVIDER,
    '',
    pickBlocks.join('\n\n'),
    '',
    WA_DIVIDER,
    closingNote,
    origin ? `📲 Open App: ${origin}` : '',
  ]
    .filter((line) => line !== undefined)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
