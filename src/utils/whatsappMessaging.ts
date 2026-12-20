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
    ? `Active Until: ${new Date(params.expiresAtIso).toLocaleString()}`
    : 'Access: Lifetime (Never expires)';
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : '';

  return [
    `*${APP_CONFIG.brandName}* — Payment Receipt`,
    '',
    `Hello ${params.userName},`,
    `Your Mobile Money payment has been verified and your *${params.planLabel}* is now ACTIVE! All 6 VIP rooms are unlocked.`,
    '',
    `• Pass: ${params.planLabel}`,
    `• Amount: UGX ${Math.round(params.amountUgx).toLocaleString()} (${networkLabel})`,
    `• Ref / Tx ID: ${params.transactionId}`,
    `• ${expiryLine}`,
    params.rewardedReferrerName && params.rewardedBonusDays
      ? `• Referral Bonus: +${params.rewardedBonusDays} VIP day(s) credited to ${params.rewardedReferrerName}`
      : '',
    '',
    origin ? `Open App: ${origin}` : '',
    'Thank you for upgrading with OVOBRIAN TECH FOOTBALL!',
  ]
    .filter((line) => line !== null && line !== undefined)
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
    `*${APP_CONFIG.brandName}* — VIP Renewal Reminder`,
    '',
    `Hello ${params.userName},`,
    `Your All-Access VIP pass has *${params.remainingText}*.`,
    'Renew early on your Account page to keep all 6 VIP rooms unlocked with zero interruption:',
    '',
    `• Daily (24h): UGX ${params.vipDailyUgx.toLocaleString()}`,
    `• Weekly (7d): UGX ${params.vipWeeklyUgx.toLocaleString()}`,
    `• Monthly (30d): UGX ${params.vipMonthlyUgx.toLocaleString()}`,
    `• Lifetime (Forever): UGX ${params.vipLifetimeUgx.toLocaleString()}`,
    '',
    origin ? `Renew here: ${origin}` : '',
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
    `Welcome to *${APP_CONFIG.brandName}*, ${params.userName}!`,
    '',
    'Your account is ready with daily football tips, live match tracking, and cloud backup across devices.',
    params.referralCode
      ? `Your Invite Code: *${params.referralCode}* (share it to earn bonus VIP days when friends upgrade!).`
      : '',
    '',
    'All-Access VIP Passes (all 6 VIP rooms):',
    `• Daily (24h): UGX ${params.vipDailyUgx.toLocaleString()}`,
    `• Weekly (7d): UGX ${params.vipWeeklyUgx.toLocaleString()}`,
    `• Monthly (30d): UGX ${params.vipMonthlyUgx.toLocaleString()}`,
    `• Lifetime (Forever): UGX ${params.vipLifetimeUgx.toLocaleString()}`,
    '',
    origin ? `Open App: ${origin}` : '',
  ]
    .filter(Boolean)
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

  const lines = pool.map((m, idx) => {
    const dt = new Date(m.date);
    const timeStr = Number.isNaN(dt.getTime())
      ? '--:--'
      : dt.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
    const tip = String(m.prediction?.tip || 'Value Pick').replace(/^TIP:\s*/i, '');
    const odd = m.prediction?.odd ? ` @ ${m.prediction.odd}` : '';
    const conf =
      typeof m.prediction?.confidence === 'number' ? ` (${m.prediction.confidence}%)` : '';
    return `${idx + 1}. ${m.home.team.shortName} vs ${m.away.team.shortName} (${timeStr})\n   Pick: *${tip}*${odd}${conf}`;
  });

  return [
    `*${APP_CONFIG.brandName}*`,
    `${params.isVipRoom ? 'VIP BROADCAST' : 'DAILY FREE TIPS'} — ${params.title}`,
    `Date: ${dateLabel}`,
    '',
    ...lines,
    '',
    params.isVipRoom
      ? 'Exclusive VIP Picks — please do not redistribute outside our channel.'
      : 'Want all 6 VIP rooms unlocked? Check our Daily, Weekly, Monthly & Lifetime passes inside the app!',
    origin ? `Open App: ${origin}` : '',
  ]
    .filter(Boolean)
    .join('\n')
    .trim();
}
