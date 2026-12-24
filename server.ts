import { GoogleGenAI } from '@google/genai';
import express from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as webpush from 'web-push';
import { mountGoalAlertEngine } from './server/goalAlertEngine.ts';
import { buildOfficialHighlightLinks, getLegalBroadcastersForLeague } from './server/matchCenterData.ts';
import { annotateOddsMovementForMatches } from './server/oddsMovementTracker.ts';
import { buildBacktestPerformanceSummary } from './server/prediction/backtestEngine.ts';
import { buildFullDeepAnalysis } from './server/prediction/deepAnalysisEngine.ts';
import { eloToThreeWayProbabilities, getBaselineEloForTeam } from './server/prediction/eloEngine.ts';
import { fetchExternalProviderInsights, getProviderStatuses } from './server/prediction/externalProviders.ts';
import {
  getCsvCalibrationForMatch,
  getCsvCalibrationSummary,
  warmCsvSnapshots,
} from './server/prediction/footballDataCsvEngine.ts';
import { getWalkForwardHistoricalBacktest } from './server/prediction/historicalBacktester.ts';
import { trainChronologicalSoftmaxModel, type MlTrainingSample } from './server/prediction/mlCalibration.ts';
import type { ConfidenceClassification, TeamStrength as EngineTeamStrength } from './server/prediction/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TRACKED_DIR = path.resolve(__dirname, '.data');
const TRACKED_FILE = path.resolve(TRACKED_DIR, 'tracked-predictions.json');
const ADMIN_AUTH_FILE = path.resolve(TRACKED_DIR, 'admin-auth.json');
const ADMIN_COADMINS_FILE = path.resolve(TRACKED_DIR, 'admin-roles.json');
const ADMIN_CUSTOM_TIPS_FILE = path.resolve(TRACKED_DIR, 'admin-custom-tips.json');
const ADMIN_OVERRIDES_FILE = path.resolve(TRACKED_DIR, 'admin-tip-overrides.json');
const ADMIN_RUNTIME_CONFIG_FILE = path.resolve(TRACKED_DIR, 'admin-site-config.json');
const DAILY_PERF_NOTIFS_FILE = path.resolve(TRACKED_DIR, 'daily-performance-notifs.json');
const PUSH_VAPID_FILE = path.resolve(TRACKED_DIR, 'push-vapid.json');
const PUSH_SUBSCRIPTIONS_FILE = path.resolve(TRACKED_DIR, 'push-subscriptions.json');
const PUSH_SENT_DAYS_FILE = path.resolve(TRACKED_DIR, 'push-sent-days.json');
const WELCOME_IMAGE_FILE = path.resolve(TRACKED_DIR, 'welcome-avatar.bin');
const WELCOME_IMAGE_META_FILE = path.resolve(TRACKED_DIR, 'welcome-avatar-meta.json');

interface StoredPushSubscription {
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
  subscribedAtIso: string;
  userAgent?: string;
}

interface PushBroadcastPayload {
  title: string;
  body: string;
  tag: string;
  url?: string;
  actionRoute?: string;
}

function ensureTrackedDirExists() {
  if (!fs.existsSync(TRACKED_DIR)) {
    fs.mkdirSync(TRACKED_DIR, { recursive: true });
  }
}

function loadOrCreateVapidKeys(): { publicKey: string; privateKey: string } {
  ensureTrackedDirExists();
  try {
    if (fs.existsSync(PUSH_VAPID_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(PUSH_VAPID_FILE, 'utf8'));
      if (parsed?.publicKey && parsed?.privateKey) {
        return { publicKey: String(parsed.publicKey), privateKey: String(parsed.privateKey) };
      }
    }
  } catch {
    // Regenerate if unreadable
  }
  const generated = webpush.generateVAPIDKeys();
  fs.writeFileSync(
    PUSH_VAPID_FILE,
    JSON.stringify(
      {
        publicKey: generated.publicKey,
        privateKey: generated.privateKey,
        createdAtIso: new Date().toISOString(),
      },
      null,
      2,
    ),
    'utf8',
  );
  return generated;
}

const VAPID_KEYS = loadOrCreateVapidKeys();
webpush.setVapidDetails('mailto:tumusiimeryanpro@gmail.com', VAPID_KEYS.publicKey, VAPID_KEYS.privateKey);

function loadPushSubscriptions(): StoredPushSubscription[] {
  try {
    if (!fs.existsSync(PUSH_SUBSCRIPTIONS_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(PUSH_SUBSCRIPTIONS_FILE, 'utf8'));
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s: any) => s?.endpoint && s?.keys?.p256dh && s?.keys?.auth,
    );
  } catch {
    return [];
  }
}

function savePushSubscriptions(list: StoredPushSubscription[]): void {
  ensureTrackedDirExists();
  fs.writeFileSync(PUSH_SUBSCRIPTIONS_FILE, JSON.stringify(list, null, 2), 'utf8');
}

interface SentPushSlotRecord {
  totalSettled: number;
  sentAtIso: string;
  subscriberCount: number;
  slot?: '15' | '22' | 'manual';
  sectionsSent?: number;
}

interface KampalaClockInfo {
  dateKey: string;
  yesterdayKey: string;
  cutoff7DayKey: string;
  hour: number;
  minute: number;
}

function getKampalaClockInfo(now = new Date()): KampalaClockInfo {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Kampala',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = fmt.formatToParts(now);
  const pick = (type: string) => parts.find((p) => p.type === type)?.value || '';
  const y = Number(pick('year')) || now.getUTCFullYear();
  const m = Number(pick('month')) || now.getUTCMonth() + 1;
  const d = Number(pick('day')) || now.getUTCDate();
  const hour = Number(pick('hour')) || 0;
  const minute = Number(pick('minute')) || 0;

  const pad2 = (n: number) => String(n).padStart(2, '0');
  const formatUtcDay = (dt: Date) =>
    `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;

  const dateKey = `${y}-${pad2(m)}-${pad2(d)}`;
  const yesterdayDt = new Date(Date.UTC(y, m - 1, d - 1));
  const cutoffDt = new Date(Date.UTC(y, m - 1, d - 6));

  return {
    dateKey,
    yesterdayKey: formatUtcDay(yesterdayDt),
    cutoff7DayKey: formatUtcDay(cutoffDt),
    hour,
    minute,
  };
}

function getNextEatSlotIso(now = new Date()): string {
  const clock = getKampalaClockInfo(now);
  const [y, m, d] = clock.dateKey.split('-').map(Number);
  // EAT is UTC+3 (no DST): 15:00 EAT = 12:00 UTC, 22:00 EAT = 19:00 UTC
  if (clock.hour < 15) {
    return new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).toISOString();
  }
  if (clock.hour < 22) {
    return new Date(Date.UTC(y, m - 1, d, 19, 0, 0)).toISOString();
  }
  return new Date(Date.UTC(y, m - 1, d + 1, 12, 0, 0)).toISOString();
}

function loadPushSentDays(): Record<string, SentPushSlotRecord> {
  try {
    if (!fs.existsSync(PUSH_SENT_DAYS_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(PUSH_SENT_DAYS_FILE, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function savePushSentDays(record: Record<string, SentPushSlotRecord>): void {
  ensureTrackedDirExists();
  const cutoffMs = Date.now() - 14 * 86_400_000;
  const trimmed: Record<string, SentPushSlotRecord> = {};
  for (const k of Object.keys(record).sort().slice(-40)) {
    const entry = record[k];
    const sentMs = Date.parse(entry?.sentAtIso || '');
    if (Number.isNaN(sentMs) || sentMs >= cutoffMs) {
      trimmed[k] = entry;
    }
  }
  fs.writeFileSync(PUSH_SENT_DAYS_FILE, JSON.stringify(trimmed, null, 2), 'utf8');
}

async function broadcastPushToAll(payload: PushBroadcastPayload): Promise<{
  sentCount: number;
  removedCount: number;
  totalSubscribers: number;
}> {
  const subs = loadPushSubscriptions();
  if (subs.length === 0) {
    return { sentCount: 0, removedCount: 0, totalSubscribers: 0 };
  }
  const serialized = JSON.stringify({
    title: payload.title,
    body: payload.body,
    tag: payload.tag,
    url: payload.url || '/',
    actionRoute: payload.actionRoute || 'winning-history',
    timestamp: Date.now(),
  });

  const expiredEndpoints = new Set<string>();
  let sentCount = 0;

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            expirationTime: sub.expirationTime ?? null,
            keys: sub.keys,
          },
          serialized,
          { TTL: 60 * 60 * 12 },
        );
        sentCount += 1;
      } catch (err: any) {
        const status = Number(err?.statusCode || 0);
        if (status === 404 || status === 410) {
          expiredEndpoints.add(sub.endpoint);
        }
      }
    }),
  );

  let remaining = subs;
  if (expiredEndpoints.size > 0) {
    remaining = subs.filter((s) => !expiredEndpoints.has(s.endpoint));
    savePushSubscriptions(remaining);
  }

  return {
    sentCount,
    removedCount: expiredEndpoints.size,
    totalSubscribers: remaining.length,
  };
}

async function maybeAutoBroadcastDailyPush(
  reports: Array<{
    id: string;
    dateKey: string;
    sectionKey?: string;
    isCombinedVip?: boolean;
    totalSettled: number;
    title: string;
    message: string;
    actionRoute?: string;
  }>,
): Promise<void> {
  if (!Array.isArray(reports) || reports.length === 0) return;
  const subs = loadPushSubscriptions();
  if (subs.length === 0) return;

  const clock = getKampalaClockInfo();
  const activeSlot: '15' | '22' | null =
    clock.hour >= 22 ? '22' : clock.hour >= 15 ? '15' : null;
  if (!activeSlot) return;

  const slotKey = `${clock.dateKey}-${activeSlot}`;
  const sentDays = loadPushSentDays();
  if (sentDays[slotKey]) return;

  // Pick today's settled per-section notifications (and fallback to combined VIP if needed)
  const todaySectionReports = reports.filter(
    (r) => r.dateKey === clock.dateKey && r.totalSettled > 0 && !r.isCombinedVip,
  );
  if (todaySectionReports.length === 0) return;

  const targets = todaySectionReports.slice(0, 8);
  let maxSent = 0;
  for (const rep of targets) {
    const res = await broadcastPushToAll({
      title: rep.title,
      body: rep.message,
      tag: `ovobrian-${rep.sectionKey || rep.id}-${slotKey}`,
      url: '/',
      actionRoute: rep.actionRoute,
    });
    maxSent = Math.max(maxSent, res.sentCount);
  }

  const totalSettledToday = targets.reduce((sum, r) => sum + r.totalSettled, 0);
  sentDays[slotKey] = {
    totalSettled: totalSettledToday,
    sentAtIso: new Date().toISOString(),
    subscriberCount: maxSent,
    slot: activeSlot,
    sectionsSent: targets.length,
  };
  savePushSentDays(sentDays);
}

const ADMIN_EMAIL = 'tumusiimeryanpro@gmail.com';
const ADMIN_SESSION_SECRET =
  (process.env.ADMIN_SESSION_SECRET || '').trim() ||
  crypto.randomBytes(32).toString('hex');
const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseProjectId = fs.existsSync(firebaseConfigPath)
  ? (JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8'))?.projectId as string | undefined)
  : undefined;

const adminApp = firebaseProjectId
  ? getApps().length
    ? getApp()
    : initializeApp({ projectId: firebaseProjectId })
  : null;

const geminiApiKey = (process.env.GEMINI_API_KEY || '').trim();
const aiClient = geminiApiKey
  ? new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getEmailProvider(): 'resend' | 'none' {
  if ((process.env.RESEND_API_KEY || '').trim()) {
    return 'resend';
  }
  return 'none';
}

async function sendRealEmailOnce(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  idempotencyKey?: string;
}): Promise<void> {
  const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
  if (!resendApiKey) {
    throw new Error(
      'Resend email delivery is not configured on the server. Set RESEND_API_KEY and EMAIL_FROM in Settings -> Secrets.',
    );
  }

  const emailFrom =
    (process.env.EMAIL_FROM || '').trim() ||
    'OVOBRIAN TECH FOOTBALL <onboarding@resend.dev>';

  const headers: Record<string, string> = {
    Authorization: `Bearer ${resendApiKey}`,
    'Content-Type': 'application/json',
  };
  if (params.idempotencyKey) {
    headers['Idempotency-Key'] = params.idempotencyKey.slice(0, 256);
  }

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      from: emailFrom,
      to: [params.to],
      reply_to: params.replyTo || undefined,
      subject: params.subject,
      text: params.text,
      html: params.html,
    }),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    const err = new Error(`Resend API error (${res.status}): ${errBody.slice(0, 180)}`) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
}

async function sendEmailWithRetry(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  idempotencyKey?: string;
}): Promise<{ sent: boolean; attempts: number; configured: boolean; error?: string }> {
  if (getEmailProvider() === 'none') {
    return {
      sent: false,
      attempts: 0,
      configured: false,
      error:
        'Resend is not configured on the server (set RESEND_API_KEY and EMAIL_FROM). Message was saved safely in the database.',
    };
  }

  const maxAttempts = 3;
  let lastError = 'Resend email delivery failed.';
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await sendRealEmailOnce(params);
      return { sent: true, attempts: attempt, configured: true };
    } catch (err: any) {
      lastError = err?.message || 'Unknown Resend delivery error.';
      const status = Number(err?.status || 0);
      if (status >= 400 && status < 500 && status !== 429) {
        return {
          sent: false,
          attempts: attempt,
          configured: true,
          error: lastError,
        };
      }
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, attempt * 500));
      }
    }
  }

  return {
    sent: false,
    attempts: maxAttempts,
    configured: true,
    error: lastError,
  };
}

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const CORE_LEAGUE_CODES = new Set<string>([
  'eng.1',
  'esp.1',
  'ita.1',
  'ger.1',
  'fra.1',
  'uefa.champions',
  'uefa.europa',
  'eng.league_cup',
  'eng.2',
  'tur.1',
  'ned.1',
  'por.1',
  'bel.1',
  'bra.1',
  'caf.champions',
  'caf.nations',
  'upl.ug',
  'ksa.1',
  'usa.1',
]);

const ALL_LEAGUE_CODES = [
  'eng.1',
  'esp.1',
  'ita.1',
  'ger.1',
  'fra.1',
  'uefa.champions',
  'uefa.europa',
  'uefa.europa.conf',
  'eng.2',
  'eng.fa',
  'eng.league_cup',
  'esp.2',
  'esp.copa_del_rey',
  'ita.2',
  'ita.coppa_italia',
  'ger.2',
  'ger.dfb_pokal',
  'fra.2',
  'fra.coupe_de_france',
  'ned.1',
  'ned.2',
  'por.1',
  'bel.1',
  'tur.1',
  'tur.2',
  'sco.1',
  'sui.1',
  'aut.1',
  'gre.1',
  'den.1',
  'nor.1',
  'swe.1',
  'bra.1',
  'arg.1',
  'conmebol.libertadores',
  'conmebol.sudamericana',
  'col.1',
  'chi.1',
  'mex.1',
  'usa.1',
  'caf.champions',
  'caf.confed',
  'caf.nations',
  'rsa.1',
  'upl.ug',
  'ksa.1',
  'jpn.1',
  'aus.1',
  'chn.1',
  'ind.1',
] as const;

const ESPN_LEAGUE_CODES = new Set<string>(
  ALL_LEAGUE_CODES.filter((code) => code !== 'upl.ug'),
);

const ALLOWED_LEAGUES = new Set<string>(ALL_LEAGUE_CODES);

const LEAGUE_NAMES: Record<string, string> = {
  'eng.1': 'English Premier League',
  'esp.1': 'Spanish La Liga',
  'ita.1': 'Italian Serie A',
  'ger.1': 'German Bundesliga',
  'fra.1': 'French Ligue 1',
  'uefa.champions': 'UEFA Champions League',
  'uefa.europa': 'UEFA Europa League',
  'uefa.europa.conf': 'UEFA Conference League',
  'eng.2': 'English League Championship',
  'eng.fa': 'English FA Cup',
  'eng.league_cup': 'English Carabao Cup',
  'esp.2': 'Spanish LALIGA 2',
  'esp.copa_del_rey': 'Spanish Copa del Rey',
  'ita.2': 'Italian Serie B',
  'ita.coppa_italia': 'Coppa Italia',
  'ger.2': 'German 2. Bundesliga',
  'ger.dfb_pokal': 'German DFB-Pokal',
  'fra.2': 'French Ligue 2',
  'fra.coupe_de_france': 'Coupe de France',
  'ned.1': 'Dutch Eredivisie',
  'ned.2': 'Dutch Keuken Kampioen Divisie',
  'por.1': 'Portuguese Primeira Liga',
  'bel.1': 'Belgian Pro League',
  'tur.1': 'Turkish Süper Lig',
  'tur.2': 'Turkish 1. Ligi',
  'sco.1': 'Scottish Premiership',
  'sui.1': 'Swiss Super League',
  'aut.1': 'Austrian Bundesliga',
  'gre.1': 'Greek Super League',
  'den.1': 'Danish Superliga',
  'nor.1': 'Norwegian Eliteserien',
  'swe.1': 'Swedish Allsvenskan',
  'bra.1': 'Brazilian Série A',
  'arg.1': 'Argentine Liga Profesional',
  'conmebol.libertadores': 'CONMEBOL Libertadores',
  'conmebol.sudamericana': 'CONMEBOL Sudamericana',
  'col.1': 'Colombian Primera A',
  'chi.1': 'Chilean Primera División',
  'mex.1': 'Mexican Liga MX',
  'usa.1': 'MLS',
  'caf.champions': 'CAF Champions League',
  'caf.confed': 'CAF Confederation Cup',
  'caf.nations': 'Africa Cup of Nations (AFCON)',
  'rsa.1': 'South African Premiership',
  'upl.ug': 'Uganda Premier League',
  'ksa.1': 'Saudi Pro League',
  'jpn.1': 'Japanese J.League',
  'aus.1': 'Australian A-League Men',
  'chn.1': 'Chinese Super League',
  'ind.1': 'Indian Super League',
};

const LEAGUE_COUNTRIES: Record<
  string,
  {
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
  }
> = {
  'eng.1': { country: 'ENGLAND', countryCode: 'GB' },
  'esp.1': { country: 'SPAIN', countryCode: 'ES' },
  'ita.1': { country: 'ITALY', countryCode: 'IT' },
  'ger.1': { country: 'GERMANY', countryCode: 'DE' },
  'fra.1': { country: 'FRANCE', countryCode: 'FR' },
  'uefa.champions': { country: 'EUROPE', countryCode: 'EU' },
  'uefa.europa': { country: 'EUROPE', countryCode: 'EU' },
  'uefa.europa.conf': { country: 'EUROPE', countryCode: 'EU' },
  'eng.2': { country: 'ENGLAND', countryCode: 'GB' },
  'eng.fa': { country: 'ENGLAND', countryCode: 'GB' },
  'eng.league_cup': { country: 'ENGLAND', countryCode: 'GB' },
  'esp.2': { country: 'SPAIN', countryCode: 'ES' },
  'esp.copa_del_rey': { country: 'SPAIN', countryCode: 'ES' },
  'ita.2': { country: 'ITALY', countryCode: 'IT' },
  'ita.coppa_italia': { country: 'ITALY', countryCode: 'IT' },
  'ger.2': { country: 'GERMANY', countryCode: 'DE' },
  'ger.dfb_pokal': { country: 'GERMANY', countryCode: 'DE' },
  'fra.2': { country: 'FRANCE', countryCode: 'FR' },
  'fra.coupe_de_france': { country: 'FRANCE', countryCode: 'FR' },
  'ned.1': { country: 'NETHERLANDS', countryCode: 'NL' },
  'ned.2': { country: 'NETHERLANDS', countryCode: 'NL' },
  'por.1': { country: 'PORTUGAL', countryCode: 'PT' },
  'bel.1': { country: 'BELGIUM', countryCode: 'BE' },
  'tur.1': { country: 'TURKEY', countryCode: 'TR' },
  'tur.2': { country: 'TURKEY', countryCode: 'TR' },
  'sco.1': { country: 'SCOTLAND', countryCode: 'GB' },
  'sui.1': { country: 'SWITZERLAND', countryCode: 'CH' },
  'aut.1': { country: 'AUSTRIA', countryCode: 'AT' },
  'gre.1': { country: 'GREECE', countryCode: 'GR' },
  'den.1': { country: 'DENMARK', countryCode: 'DK' },
  'nor.1': { country: 'NORWAY', countryCode: 'NO' },
  'swe.1': { country: 'SWEDEN', countryCode: 'SE' },
  'bra.1': { country: 'BRAZIL', countryCode: 'BR' },
  'arg.1': { country: 'ARGENTINA', countryCode: 'AR' },
  'conmebol.libertadores': { country: 'SOUTH AMERICA', countryCode: 'BR' },
  'conmebol.sudamericana': { country: 'SOUTH AMERICA', countryCode: 'AR' },
  'col.1': { country: 'COLOMBIA', countryCode: 'CO' },
  'chi.1': { country: 'CHILE', countryCode: 'CL' },
  'mex.1': { country: 'MEXICO', countryCode: 'MX' },
  'usa.1': { country: 'USA', countryCode: 'US' },
  'caf.champions': { country: 'AFRICA', countryCode: 'AF' },
  'caf.confed': { country: 'AFRICA', countryCode: 'AF' },
  'caf.nations': { country: 'AFRICA', countryCode: 'AF' },
  'rsa.1': { country: 'SOUTH AFRICA', countryCode: 'ZA' },
  'upl.ug': { country: 'UGANDA', countryCode: 'UG' },
  'ksa.1': { country: 'SAUDI ARABIA', countryCode: 'SA' },
  'jpn.1': { country: 'JAPAN', countryCode: 'JP' },
  'aus.1': { country: 'AUSTRALIA', countryCode: 'AU' },
  'chn.1': { country: 'CHINA', countryCode: 'CN' },
  'ind.1': { country: 'INDIA', countryCode: 'IN' },
};

interface CacheEntry {
  expiresAt: number;
  data: unknown;
}

type TeamStrength = EngineTeamStrength;

const apiCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 90_000;
const LIVE_CACHE_TTL_MS = 25_000;

async function fetchJsonCachedWithTtl(url: string, ttlMs: number): Promise<any> {
  const now = Date.now();
  const cached = apiCache.get(url);
  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'OvobrianTechFootball/1.0',
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      throw new Error(`Upstream football API error (${res.status})`);
    }
    const json = await res.json();
    apiCache.set(url, { expiresAt: now + ttlMs, data: json });
    return json;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJsonCached(url: string): Promise<any> {
  return fetchJsonCachedWithTtl(url, CACHE_TTL_MS);
}

async function getLeagueStrengthMap(leagueCode: string): Promise<Map<string, TeamStrength>> {
  const map = new Map<string, TeamStrength>();
  if (!ESPN_LEAGUE_CODES.has(leagueCode)) {
    return map;
  }
  try {
    const url = `https://site.api.espn.com/apis/v2/sports/soccer/${leagueCode}/standings`;
    const json = await fetchJsonCached(url);
    const groups = Array.isArray(json?.children) && json.children.length > 0
      ? json.children
      : json?.standings
        ? [{ standings: json.standings }]
        : [];

    const rawTeams: Array<{
      teamId: string;
      teamName: string;
      rank: number;
      gp: number;
      pts: number;
      gf: number;
      ga: number;
      ties: number;
    }> = [];

    let totalGoals = 0;
    let totalMatches = 0;
    let totalDraws = 0;

    for (const group of groups) {
      const entries = Array.isArray(group?.standings?.entries)
        ? group.standings.entries
        : [];
      for (let idx = 0; idx < entries.length; idx += 1) {
        const entry = entries[idx];
        const teamId = String(entry?.team?.id ?? '');
        if (!teamId) continue;
        const teamName = String(entry?.team?.shortDisplayName ?? entry?.team?.displayName ?? '');
        const statMap = new Map<string, number>();
        for (const s of entry?.stats ?? []) {
          statMap.set(String(s.name), Number(s.value ?? 0));
        }
        const gp = Math.max(1, statMap.get('gamesPlayed') ?? 1);
        const pts = statMap.get('points') ?? 0;
        const gf = statMap.get('pointsFor') ?? 0;
        const ga = statMap.get('pointsAgainst') ?? 0;
        const ties = statMap.get('ties') ?? 0;
        const rank = statMap.get('rank') ?? idx + 1;
        totalGoals += gf;
        totalMatches += gp;
        totalDraws += ties;
        rawTeams.push({ teamId, teamName, rank, gp, pts, gf, ga, ties });
      }
    }

    const leagueAvgGf =
      totalMatches > 0 ? Math.max(0.85, Math.min(2.1, totalGoals / totalMatches)) : 1.35;
    const leagueAvgDrawRate =
      totalMatches > 0 ? Math.max(0.18, Math.min(0.32, totalDraws / totalMatches)) : 0.255;
    const leagueSize = rawTeams.length;

    for (const t of rawTeams) {
      const gfPerGame = t.gf / t.gp;
      const gaPerGame = t.ga / t.gp;
      const shrinkWeight = t.gp / (t.gp + 4);
      const rawAtk = gfPerGame / leagueAvgGf;
      const rawDef = gaPerGame / leagueAvgGf;
      map.set(t.teamId, {
        teamId: t.teamId,
        teamName: t.teamName,
        rank: t.rank,
        leagueSize,
        ppg: t.pts / t.gp,
        gfPerGame,
        gaPerGame,
        attackRating: Math.max(0.55, Math.min(1.85, 1 + (rawAtk - 1) * shrinkWeight)),
        defenseRating: Math.max(0.55, Math.min(1.85, 1 + (rawDef - 1) * shrinkWeight)),
        gamesPlayed: t.gp,
        leagueAvgGf,
        leagueAvgDrawRate,
      });
    }
  } catch {
    // Fallback to neutral averages if standings fail for a tournament
  }
  return map;
}

function clampOdd(min: number, max: number, value: number): string {
  return Math.min(max, Math.max(min, value)).toFixed(2);
}

type TipCategory =
  | 'daily-free-tips'
  | 'sure-odds-vip'
  | 'highstakers-vip'
  | 'fixed-draws-vip'
  | 'fixed-cs-vip'
  | 'fixed-ht-ft-vip'
  | 'tycoons-vip';

const ALLOWED_CATEGORIES = new Set<TipCategory>([
  'daily-free-tips',
  'sure-odds-vip',
  'highstakers-vip',
  'fixed-draws-vip',
  'fixed-cs-vip',
  'fixed-ht-ft-vip',
  'tycoons-vip',
]);

function sanitizeCategory(raw: unknown): TipCategory {
  const val = String(raw || 'daily-free-tips').trim() as TipCategory;
  return ALLOWED_CATEGORIES.has(val) ? val : 'daily-free-tips';
}

function hashMatchSeed(matchId: string, salt: string): number {
  const s = `${matchId}:${salt}`;
  let h = 0;
  for (let i = 0; i < s.length; i += 1) {
    h = (h * 31 + s.charCodeAt(i)) >>> 0;
  }
  return h;
}

const LEGACY_TIP_MAP: Record<string, string> = {
  'TIP: Home': 'TIP: Home Win',
  'TIP: Away': 'TIP: Away Win',
  'TIP: Over 1.5': 'TIP: Over 1.5 Goals',
  'TIP: Over 2.5': 'TIP: Over 2.5 Goals',
  'TIP: 1X': 'TIP: Home or Draw',
  'TIP: X2': 'TIP: Away or Draw',
  'TIP: BTS+ 2.5': 'TIP: Both Score & Over 2.5',
  'TIP: Home & +1.5': 'TIP: Home & Over 1.5',
  'TIP: Away & +1.5': 'TIP: Away & Over 1.5',
  'TIP: Home & +2.5': 'TIP: Home & Over 2.5',
  'TIP: Away & +2.5': 'TIP: Away & Over 2.5',
  'TIP: Home & BTS': 'TIP: Home & Both Score',
  'TIP: Away & BTS': 'TIP: Away & Both Score',
  'TIP: Draw & BTS': 'TIP: Draw & Both Score',
  'TIP: Draw & U2.5': 'TIP: Draw & Under 2.5',
  'TIP: 1/1': 'TIP: Half Home / Full Home',
  'TIP: 2/2': 'TIP: Half Away / Full Away',
  'TIP: X/X': 'TIP: Half Draw / Full Draw',
  'TIP: X/1': 'TIP: Half Draw / Full Home',
  'TIP: X/2': 'TIP: Half Draw / Full Away',
  'TIP: X/1 & +1.5': 'TIP: Half Draw / Home & Over 1.5',
  'TIP: X/2 & +1.5': 'TIP: Half Draw / Away & Over 1.5',
};

function humanizeTipLabel(tip: string): string {
  const trimmed = String(tip || '').trim();
  if (LEGACY_TIP_MAP[trimmed]) {
    return LEGACY_TIP_MAP[trimmed];
  }
  if (trimmed.startsWith('TIP: CS ')) {
    return `TIP: Score ${trimmed.slice('TIP: CS '.length).trim()}`;
  }
  return trimmed;
}

function evaluateTipOutcome(
  rawTip: string,
  homeScore: number,
  awayScore: number,
  htHome?: number,
  htAway?: number,
  firstGoalSide?: 'home' | 'away' | 'none',
): 'won' | 'lost' {
  const tip = humanizeTipLabel(rawTip);
  const total = homeScore + awayScore;
  const bothScored = homeScore > 0 && awayScore > 0;

  if (tip.startsWith('TIP: Score ')) {
    const scorePart = tip.replace('TIP: Score ', '').trim();
    const [expH, expA] = scorePart.split('-').map(Number);
    if (!Number.isNaN(expH) && !Number.isNaN(expA)) {
      return homeScore === expH && awayScore === expA ? 'won' : 'lost';
    }
    return 'lost';
  }

  switch (tip) {
    case 'TIP: Home Win':
      return homeScore > awayScore ? 'won' : 'lost';
    case 'TIP: Away Win':
      return awayScore > homeScore ? 'won' : 'lost';
    case 'TIP: Draw':
      return homeScore === awayScore ? 'won' : 'lost';
    case 'TIP: Over 3.5 Goals':
      return total >= 4 ? 'won' : 'lost';
    case 'TIP: Over 2.5 Goals':
      return total >= 3 ? 'won' : 'lost';
    case 'TIP: Over 1.5 Goals':
      return total >= 2 ? 'won' : 'lost';
    case 'TIP: Under 3.5 Goals':
      return total <= 3 ? 'won' : 'lost';
    case 'TIP: Under 2.5 Goals':
      return total <= 2 ? 'won' : 'lost';
    case 'TIP: Under 1.5 Goals':
      return total <= 1 ? 'won' : 'lost';
    case 'TIP: Both Teams Score':
    case 'TIP: Both Score':
    case 'TIP: Both Score (Yes)':
    case 'TIP: BTTS':
    case 'TIP: BTTS Yes':
    case 'TIP: GG':
      return bothScored ? 'won' : 'lost';
    case 'TIP: BTTS No':
    case 'TIP: Both Teams Score (No)':
      return !bothScored ? 'won' : 'lost';
    case 'TIP: Home or Draw':
      return homeScore >= awayScore ? 'won' : 'lost';
    case 'TIP: Away or Draw':
      return awayScore >= homeScore ? 'won' : 'lost';
    case 'TIP: Home or Away':
    case 'TIP: 12':
      return homeScore !== awayScore ? 'won' : 'lost';
    case 'TIP: Both Score & Over 2.5':
      return bothScored && total >= 3 ? 'won' : 'lost';
    case 'TIP: Home & Over 1.5':
      return homeScore > awayScore && total >= 2 ? 'won' : 'lost';
    case 'TIP: Away & Over 1.5':
      return awayScore > homeScore && total >= 2 ? 'won' : 'lost';
    case 'TIP: Home & Over 2.5':
      return homeScore > awayScore && total >= 3 ? 'won' : 'lost';
    case 'TIP: Home & Under 2.5':
      return homeScore > awayScore && total <= 2 ? 'won' : 'lost';
    case 'TIP: Away & Over 2.5':
      return awayScore > homeScore && total >= 3 ? 'won' : 'lost';
    case 'TIP: Away & Under 2.5':
      return awayScore > homeScore && total <= 2 ? 'won' : 'lost';
    case 'TIP: Home & Both Score':
      return homeScore > awayScore && bothScored ? 'won' : 'lost';
    case 'TIP: Away & Both Score':
      return awayScore > homeScore && bothScored ? 'won' : 'lost';
    case 'TIP: Draw & Both Score':
      return homeScore === awayScore && bothScored ? 'won' : 'lost';
    case 'TIP: Draw & Under 2.5':
      return homeScore === awayScore && total <= 2 ? 'won' : 'lost';
    case 'TIP: Home Clean Sheet (Yes)':
    case 'TIP: Home Clean Sheet':
      return awayScore === 0 ? 'won' : 'lost';
    case 'TIP: Away Clean Sheet (Yes)':
    case 'TIP: Away Clean Sheet':
      return homeScore === 0 ? 'won' : 'lost';
    case 'TIP: Multigoals 1-3':
      return total >= 1 && total <= 3 ? 'won' : 'lost';
    case 'TIP: Multigoals 2-4':
      return total >= 2 && total <= 4 ? 'won' : 'lost';
    case 'TIP: Score Group 0-1 Goals':
      return total <= 1 ? 'won' : 'lost';
    case 'TIP: Score Group 2-3 Goals':
      return total >= 2 && total <= 3 ? 'won' : 'lost';
    case 'TIP: Score Group 4+ Goals':
      return total >= 4 ? 'won' : 'lost';
    default:
      break;
  }

  if (tip === 'TIP: First Goal: Home' && firstGoalSide) {
    return firstGoalSide === 'home' ? 'won' : 'lost';
  }
  if (tip === 'TIP: First Goal: Away' && firstGoalSide) {
    return firstGoalSide === 'away' ? 'won' : 'lost';
  }
  if (tip === 'TIP: First Goal: None') {
    return total === 0 ? 'won' : 'lost';
  }

  if (typeof htHome === 'number' && typeof htAway === 'number') {
    const htRes = htHome > htAway ? 'Home' : htAway > htHome ? 'Away' : 'Draw';
    const ftRes = homeScore > awayScore ? 'Home' : awayScore > homeScore ? 'Away' : 'Draw';
    const shHome = homeScore - htHome;
    const shAway = awayScore - htAway;

    if (tip === 'TIP: 1st Half Home Win') return htHome > htAway ? 'won' : 'lost';
    if (tip === 'TIP: 1st Half Draw') return htHome === htAway ? 'won' : 'lost';
    if (tip === 'TIP: 1st Half Away Win') return htAway > htHome ? 'won' : 'lost';
    if (tip === 'TIP: Home Win Either Half') {
      return htHome > htAway || shHome > shAway ? 'won' : 'lost';
    }
    if (tip === 'TIP: Away Win Either Half') {
      return htAway > htHome || shAway > shHome ? 'won' : 'lost';
    }

    if (tip === `TIP: Half ${htRes} / Full ${ftRes}`) return 'won';
    if (tip === 'TIP: Half Draw / Home & Over 1.5') {
      return htRes === 'Draw' && ftRes === 'Home' && total >= 2 ? 'won' : 'lost';
    }
    if (tip === 'TIP: Half Draw / Away & Over 1.5') {
      return htRes === 'Draw' && ftRes === 'Away' && total >= 2 ? 'won' : 'lost';
    }
  }

  return 'lost';
}

function parseWeightedForm(form: unknown): { ppg: number; momentum: number } | null {
  const letters = String(form || '')
    .toUpperCase()
    .replace(/[^WDL]/g, '');
  if (!letters) return null;
  // Assume rightmost or leftmost? ESPN form strings list most recent match last or first;
  // applying gentle recency blend from index weight keeps both balanced while respecting streaks
  let weightedPts = 0;
  let totalWeight = 0;
  const len = letters.length;
  for (let i = 0; i < len; i += 1) {
    const ch = letters[i];
    const w = 0.75 + (i / Math.max(1, len - 1)) * 0.5;
    const pts = ch === 'W' ? 3 : ch === 'D' ? 1 : 0;
    weightedPts += pts * w;
    totalWeight += w;
  }
  const ppg = totalWeight > 0 ? weightedPts / totalWeight : 1.35;
  const momentum = Math.max(-0.18, Math.min(0.18, (ppg - 1.35) * 0.085));
  return { ppg, momentum };
}

function poissonPmf(lambda: number, k: number): number {
  let fact = 1;
  for (let i = 2; i <= k; i += 1) fact *= i;
  return (Math.exp(-lambda) * Math.pow(lambda, k)) / fact;
}

function clampConfidence(min: number, max: number, raw: number): number {
  return Math.round(Math.min(max, Math.max(min, raw)));
}

function deriveFallbackConfidence(category: TipCategory, oddStr: string): number {
  const odd = parseFloat(oddStr || '1.50') || 1.5;
  switch (category) {
    case 'daily-free-tips':
      return clampConfidence(72, 92, 108 - odd * 18);
    case 'sure-odds-vip':
      return clampConfidence(64, 86, 104 - odd * 14);
    case 'highstakers-vip':
      return clampConfidence(55, 78, 95 - odd * 10);
    case 'fixed-draws-vip':
      return clampConfidence(46, 70, 88 - odd * 10);
    case 'fixed-ht-ft-vip':
      return clampConfidence(38, 64, 78 - odd * 6);
    case 'fixed-cs-vip':
      return clampConfidence(30, 54, 66 - odd * 4);
    case 'tycoons-vip':
      return clampConfidence(34, 58, 70 - odd * 4);
    default:
      return 74;
  }
}

interface ExactScoreOptionServer {
  score: string;
  odd: string;
  probability: number;
}

interface CsResultInsightServer {
  verdict: 'exact_hit' | 'alt_hit' | 'outcome_hit' | 'goal_close' | 'missed';
  label: string;
  predictedScore: string;
  actualScore?: string;
  backupMatched?: string;
  goalDelta?: number;
  outcomeMatched: boolean;
}

interface MatchProbabilitiesServer {
  home: number;
  draw: number;
  away: number;
  over25: number;
  btts: number;
}

interface MatchPoissonModel {
  lambdaHome: number;
  lambdaAway: number;
  expectedGoals: number;
  ppgDiff: number;
  pHomeWin: number;
  pDraw: number;
  pAwayWin: number;
  pHomeOrDraw: number;
  pAwayOrDraw: number;
  pOver15: number;
  pOver25: number;
  pUnder25: number;
  pBts: number;
  pHomeAndOver15: number;
  pAwayAndOver15: number;
  pHomeAndOver25: number;
  pAwayAndOver25: number;
  pHomeAndBts: number;
  pAwayAndBts: number;
  pDrawAndBts: number;
  pDrawAndUnder25: number;
  pBtsAndOver25: number;
  pHalfHomeFullHome: number;
  pHalfDrawFullHome: number;
  pHalfAwayFullAway: number;
  pHalfDrawFullAway: number;
  pHalfDrawFullDraw: number;
  pHalfDrawHomeOver15: number;
  pHalfDrawAwayOver15: number;
  scoreMatrix: ExactScoreOptionServer[];
  projectedScore: string;
  probabilities: MatchProbabilitiesServer;
  modelAgreementPct: number;
  dataCompletenessPct: number;
  confidenceLabel: ConfidenceClassification;
  eloDiff: number;
  smartScore: number;
}

function computeExactScoreMatrix(lambdaHome: number, lambdaAway: number): ExactScoreOptionServer[] {
  const rho = -0.025;
  const cells: Array<{ score: string; p: number }> = [];
  let sumP = 0;

  for (let h = 0; h <= 5; h += 1) {
    const ph = poissonPmf(lambdaHome, h);
    for (let a = 0; a <= 5; a += 1) {
      let tau = 1;
      if (h === 0 && a === 0) tau = Math.max(0.5, 1 - lambdaHome * lambdaAway * rho);
      else if (h === 1 && a === 0) tau = Math.max(0.5, 1 + lambdaAway * rho);
      else if (h === 0 && a === 1) tau = Math.max(0.5, 1 + lambdaHome * rho);
      else if (h === 1 && a === 1) tau = Math.max(0.5, 1 - rho);

      const p = Math.max(0, ph * poissonPmf(lambdaAway, a) * tau);
      sumP += p;
      if (h <= 4 && a <= 4) {
        cells.push({ score: `${h}-${a}`, p });
      }
    }
  }

  return cells
    .map((c) => {
      const normP = sumP > 0 ? c.p / sumP : c.p;
      return {
        score: c.score,
        prob: normP,
        odd: clampOdd(5.4, 29.0, (1 / Math.max(0.025, normP)) * 0.92),
        probability: Math.max(1, Math.min(28, Math.round(normP * 100))),
      };
    })
    .sort((x, y) => y.prob - x.prob)
    .map(({ score, odd, probability }) => ({ score, odd, probability }));
}

function pickRealisticProjectedScore(
  scoreMatrix: ExactScoreOptionServer[],
  calHome: number,
  calDraw: number,
  calAway: number,
  lambdaHome: number,
  lambdaAway: number,
  expectedGoals: number,
): string {
  const targetH = Math.min(4, Math.max(0, Math.round(lambdaHome)));
  const targetA = Math.min(4, Math.max(0, Math.round(lambdaAway)));

  const parseScore = (s: string): [number, number] => {
    const [h, a] = s.split('-').map(Number);
    return [Number.isFinite(h) ? h : 0, Number.isFinite(a) ? a : 0];
  };

  // Match each fixture's true expected goals (lambdaHome, lambdaAway) across the full
  // 0-4 x 0-4 matrix instead of defaulting to Poisson's floor(lambda) mode (1-0 / 0-1).
  const pickNearestExpected = (
    candidates: ExactScoreOptionServer[],
    fallback: string,
  ): string => {
    if (candidates.length === 0) return fallback;
    let best = candidates[0];
    let bestRank = -Infinity;
    for (const c of candidates) {
      const [h, a] = parseScore(c.score);
      const distSq = Math.pow(h - lambdaHome, 2) + Math.pow(a - lambdaAway, 2);
      const totalGap = Math.abs(h + a - expectedGoals);
      const probWeight = Math.max(0.01, c.probability / 100);
      const exactAnchorBonus = h === targetH && a === targetA ? 0.35 : 0;
      const rank =
        -distSq * 1.15 - totalGap * 0.45 + Math.log(probWeight) * 0.18 + exactAnchorBonus;
      if (rank > bestRank) {
        bestRank = rank;
        best = c;
      }
    }
    return best.score;
  };

  const homeScores = scoreMatrix.filter((s) => {
    const [h, a] = parseScore(s.score);
    return h > a;
  });
  const awayScores = scoreMatrix.filter((s) => {
    const [h, a] = parseScore(s.score);
    return a > h;
  });
  const drawScores = scoreMatrix.filter((s) => {
    const [h, a] = parseScore(s.score);
    return h === a;
  });

  const edge = calHome - calAway;
  const lambdaEdge = lambdaHome - lambdaAway;

  if (edge >= 0.055 || lambdaEdge >= 0.22) {
    const fbH = Math.max(1, targetH);
    const fbA = Math.min(fbH - 1, targetA);
    return pickNearestExpected(homeScores, `${fbH}-${Math.max(0, fbA)}`);
  }
  if (edge <= -0.055 || lambdaEdge <= -0.22) {
    const fbA = Math.max(1, targetA);
    const fbH = Math.min(fbA - 1, targetH);
    return pickNearestExpected(awayScores, `${Math.max(0, fbH)}-${fbA}`);
  }
  if (Math.abs(lambdaEdge) <= 0.22 && calDraw >= 0.24) {
    const clampedDraw = Math.min(4, Math.max(0, Math.round(expectedGoals / 2)));
    const exactDraw = drawScores.find((s) => s.score === `${clampedDraw}-${clampedDraw}`);
    if (exactDraw) return exactDraw.score;
    return pickNearestExpected(drawScores, `${clampedDraw}-${clampedDraw}`);
  }
  if (lambdaEdge >= 0) {
    return pickNearestExpected(homeScores, '2-1');
  }
  return pickNearestExpected(awayScores, '1-2');
}

function computeMatchPoissonModel(
  match: any,
  strengthMap?: Map<string, TeamStrength>,
): MatchPoissonModel {
  const homeStr = strengthMap?.get(match?.home?.team?.id);
  const awayStr = strengthMap?.get(match?.away?.team?.id);

  const homeBasePpg = homeStr?.ppg ?? 1.4;
  const awayBasePpg = awayStr?.ppg ?? 1.35;
  const homeForm = parseWeightedForm(match?.home?.form);
  const awayForm = parseWeightedForm(match?.away?.form);

  const homePpg = homeForm ? homeBasePpg * 0.7 + homeForm.ppg * 0.3 : homeBasePpg;
  const awayPpg = awayForm ? awayBasePpg * 0.7 + awayForm.ppg * 0.3 : awayBasePpg;

  const leagueAvgGf = homeStr?.leagueAvgGf ?? awayStr?.leagueAvgGf ?? 1.35;
  const homeAtk = homeStr?.attackRating ?? 1.0;
  const homeDef = homeStr?.defenseRating ?? 1.0;
  const awayAtk = awayStr?.attackRating ?? 1.0;
  const awayDef = awayStr?.defenseRating ?? 1.0;

  const homeFormMult = 1 + (homeForm?.momentum ?? 0) * 0.55;
  const awayFormMult = 1 + (awayForm?.momentum ?? 0) * 0.55;

  // Free keyless calibration from live football-data.co.uk season CSVs (real Elo + HxG/AxG + form)
  const csvCal = getCsvCalibrationForMatch(
    String(match?.leagueCode || 'eng.1'),
    homeStr?.teamName || match?.home?.team?.name || '',
    awayStr?.teamName || match?.away?.team?.name || '',
  );

  // League-normalized Dixon-Coles attack * defense expectation + ~11% home advantage
  const rawLambdaHome = leagueAvgGf * 1.11 * homeAtk * awayDef * homeFormMult;
  const rawLambdaAway = leagueAvgGf * 0.89 * awayAtk * homeDef * awayFormMult;
  let blendedLambdaHome = rawLambdaHome;
  let blendedLambdaAway = rawLambdaAway;
  if (csvCal) {
    const hCsvAtk =
      csvCal.homeTeamStats.xgForAvg !== null
        ? csvCal.homeTeamStats.xgForAvg * 0.6 + csvCal.homeTeamStats.goalsForAvg * 0.4
        : csvCal.homeTeamStats.goalsForAvg;
    const hCsvDef =
      csvCal.homeTeamStats.xgAgainstAvg !== null
        ? csvCal.homeTeamStats.xgAgainstAvg * 0.6 + csvCal.homeTeamStats.goalsAgainstAvg * 0.4
        : csvCal.homeTeamStats.goalsAgainstAvg;
    const aCsvAtk =
      csvCal.awayTeamStats.xgForAvg !== null
        ? csvCal.awayTeamStats.xgForAvg * 0.6 + csvCal.awayTeamStats.goalsForAvg * 0.4
        : csvCal.awayTeamStats.goalsForAvg;
    const aCsvDef =
      csvCal.awayTeamStats.xgAgainstAvg !== null
        ? csvCal.awayTeamStats.xgAgainstAvg * 0.6 + csvCal.awayTeamStats.goalsAgainstAvg * 0.4
        : csvCal.awayTeamStats.goalsAgainstAvg;
    const csvExpHome = ((hCsvAtk + aCsvDef) / 2) * 1.07;
    const csvExpAway = ((aCsvAtk + hCsvDef) / 2) * 0.93;
    blendedLambdaHome = rawLambdaHome * 0.74 + csvExpHome * 0.26;
    blendedLambdaAway = rawLambdaAway * 0.74 + csvExpAway * 0.26;
  }

  const lambdaHome = Math.min(3.85, Math.max(0.35, blendedLambdaHome));
  const lambdaAway = Math.min(3.45, Math.max(0.3, blendedLambdaAway));
  const expectedGoals = Number((lambdaHome + lambdaAway).toFixed(2));
  const csvPpgBoostHome = csvCal ? csvCal.homeTeamStats.ppg * 0.25 : 0;
  const csvPpgBoostAway = csvCal ? csvCal.awayTeamStats.ppg * 0.25 : 0;
  const ppgDiff =
    (csvCal ? homePpg * 0.75 + csvPpgBoostHome : homePpg) +
    0.24 -
    (csvCal ? awayPpg * 0.75 + csvPpgBoostAway : awayPpg);

  const rho = -0.025;
  let totalWeight = 0;
  let pHomeWin = 0;
  let pDraw = 0;
  let pAwayWin = 0;
  let pOver15 = 0;
  let pOver25 = 0;
  let pUnder25 = 0;
  let pBts = 0;
  let pHomeAndOver15 = 0;
  let pAwayAndOver15 = 0;
  let pHomeAndOver25 = 0;
  let pAwayAndOver25 = 0;
  let pHomeAndBts = 0;
  let pAwayAndBts = 0;
  let pDrawAndBts = 0;
  let pDrawAndUnder25 = 0;
  let pBtsAndOver25 = 0;

  for (let h = 0; h <= 5; h += 1) {
    const ph = poissonPmf(lambdaHome, h);
    for (let a = 0; a <= 5; a += 1) {
      let tau = 1;
      if (h === 0 && a === 0) tau = Math.max(0.5, 1 - lambdaHome * lambdaAway * rho);
      else if (h === 1 && a === 0) tau = Math.max(0.5, 1 + lambdaAway * rho);
      else if (h === 0 && a === 1) tau = Math.max(0.5, 1 + lambdaHome * rho);
      else if (h === 1 && a === 1) tau = Math.max(0.5, 1 - rho);

      const p = Math.max(0, ph * poissonPmf(lambdaAway, a) * tau);
      totalWeight += p;

      const tot = h + a;
      const bts = h > 0 && a > 0;
      if (h > a) {
        pHomeWin += p;
        if (tot >= 2) pHomeAndOver15 += p;
        if (tot >= 3) pHomeAndOver25 += p;
        if (bts) pHomeAndBts += p;
      } else if (a > h) {
        pAwayWin += p;
        if (tot >= 2) pAwayAndOver15 += p;
        if (tot >= 3) pAwayAndOver25 += p;
        if (bts) pAwayAndBts += p;
      } else {
        pDraw += p;
        if (bts) pDrawAndBts += p;
        if (tot <= 2) pDrawAndUnder25 += p;
      }
      if (tot >= 2) pOver15 += p;
      if (tot >= 3) pOver25 += p;
      else pUnder25 += p;
      if (bts) pBts += p;
      if (bts && tot >= 3) pBtsAndOver25 += p;
    }
  }

  const norm = totalWeight > 0 ? totalWeight : 1;
  pHomeWin /= norm;
  pDraw /= norm;
  pAwayWin /= norm;
  pOver15 /= norm;
  pOver25 /= norm;
  pUnder25 /= norm;
  pBts /= norm;
  pHomeAndOver15 /= norm;
  pAwayAndOver15 /= norm;
  pHomeAndOver25 /= norm;
  pAwayAndOver25 /= norm;
  pHomeAndBts /= norm;
  pAwayAndBts /= norm;
  pDrawAndBts /= norm;
  pDrawAndUnder25 /= norm;
  pBtsAndOver25 /= norm;

  // Analytical Half-Time / Full-Time split (typically ~44% of goals in 1H, ~56% in 2H)
  const lh1 = lambdaHome * 0.44;
  const la1 = lambdaAway * 0.44;
  const lh2 = lambdaHome * 0.56;
  const la2 = lambdaAway * 0.56;

  let pHalfHomeFullHome = 0;
  let pHalfDrawFullHome = 0;
  let pHalfAwayFullAway = 0;
  let pHalfDrawFullAway = 0;
  let pHalfDrawFullDraw = 0;
  let pHalfDrawHomeOver15 = 0;
  let pHalfDrawAwayOver15 = 0;

  for (let h1 = 0; h1 <= 3; h1 += 1) {
    const ph1 = poissonPmf(lh1, h1);
    for (let a1 = 0; a1 <= 3; a1 += 1) {
      const p1 = ph1 * poissonPmf(la1, a1);
      for (let h2 = 0; h2 <= 3; h2 += 1) {
        const ph2 = poissonPmf(lh2, h2);
        for (let a2 = 0; a2 <= 3; a2 += 1) {
          const p = p1 * ph2 * poissonPmf(la2, a2);
          const ftH = h1 + h2;
          const ftA = a1 + a2;
          if (h1 > a1 && ftH > ftA) pHalfHomeFullHome += p;
          else if (h1 === a1 && ftH > ftA) {
            pHalfDrawFullHome += p;
            if (ftH + ftA >= 2) pHalfDrawHomeOver15 += p;
          } else if (a1 > h1 && ftA > ftH) pHalfAwayFullAway += p;
          else if (h1 === a1 && ftA > ftH) {
            pHalfDrawFullAway += p;
            if (ftH + ftA >= 2) pHalfDrawAwayOver15 += p;
          } else if (h1 === a1 && ftH === ftA) pHalfDrawFullDraw += p;
        }
      }
    }
  }

  const scoreMatrix = computeExactScoreMatrix(lambdaHome, lambdaAway);

  // Fast Multi-Model Ensemble Blend (Poisson 52% + Elo 28% + Form 20%)
  const homeElo = csvCal
    ? csvCal.homeElo
    : getBaselineEloForTeam(String(match?.leagueCode || 'eng.1'), homeStr);
  const awayElo = csvCal
    ? csvCal.awayElo
    : getBaselineEloForTeam(String(match?.leagueCode || 'eng.1'), awayStr);
  const calibratedDrawRate = csvCal
    ? csvCal.leagueDrawRate
    : homeStr?.leagueAvgDrawRate ?? awayStr?.leagueAvgDrawRate ?? 0.255;
  const eloProbs = eloToThreeWayProbabilities(homeElo, awayElo, calibratedDrawRate, 55);
  const formGap = ppgDiff - 0.06;
  const fRaw = 1 / (1 + Math.exp(-formGap * 1.1));
  const fDraw = Math.max(0.14, Math.min(0.32, 0.27 * Math.exp(-Math.pow(formGap / 1.4, 2))));
  const fHome = (1 - fDraw) * fRaw;
  const fAway = (1 - fDraw) * (1 - fRaw);

  const ensHome = pHomeWin * 0.52 + eloProbs.pHome * 0.28 + fHome * 0.2;
  const ensDraw = pDraw * 0.52 + eloProbs.pDraw * 0.28 + fDraw * 0.2;
  const ensAway = pAwayWin * 0.52 + eloProbs.pAway * 0.28 + fAway * 0.2;
  const ensSum = ensHome + ensDraw + ensAway || 1;
  const calHome = ensHome / ensSum;
  const calDraw = ensDraw / ensSum;
  const calAway = ensAway / ensSum;
  const projectedScore = pickRealisticProjectedScore(
    scoreMatrix,
    calHome,
    calDraw,
    calAway,
    lambdaHome,
    lambdaAway,
    expectedGoals,
  );

  const tvdPE = 0.5 * (Math.abs(pHomeWin - eloProbs.pHome) + Math.abs(pDraw - eloProbs.pDraw) + Math.abs(pAwayWin - eloProbs.pAway));
  const tvdPF = 0.5 * (Math.abs(pHomeWin - fHome) + Math.abs(pDraw - fDraw) + Math.abs(pAwayWin - fAway));
  const tvdEF = 0.5 * (Math.abs(eloProbs.pHome - fHome) + Math.abs(eloProbs.pDraw - fDraw) + Math.abs(eloProbs.pAway - fAway));
  const avgTvd = (tvdPE + tvdPF + tvdEF) / 3;
  const modelAgreementPct = clampConfidence(40, 96, (1 - avgTvd * 2.2) * 100);

  const gpMin = Math.min(homeStr?.gamesPlayed ?? 0, awayStr?.gamesPlayed ?? 0);
  const hasForms = Boolean(homeForm && awayForm);
  const dataCompletenessPct = Math.min(
    94,
    24 + (gpMin >= 6 ? 26 : gpMin >= 3 ? 16 : 4) + (hasForms ? 22 : 6),
  );
  const maxOutcomeProb = Math.max(calHome, calDraw, calAway) * 100;
  const uncertaintyPct = clampConfidence(
    14,
    85,
    (100 - modelAgreementPct) * 0.45 + (100 - dataCompletenessPct) * 0.35 + (100 - maxOutcomeProb) * 0.25,
  );
  const confidenceLabel: ConfidenceClassification =
    gpMin < 3 && !hasForms
      ? 'Insufficient evidence'
      : dataCompletenessPct >= 62 && modelAgreementPct >= 74 && uncertaintyPct <= 38
        ? 'High confidence'
        : dataCompletenessPct >= 48 && modelAgreementPct >= 58 && uncertaintyPct <= 54
          ? 'Moderate confidence'
          : 'Low confidence';

  const smartScore = Math.round(
    dataCompletenessPct * 0.4 + modelAgreementPct * 0.35 + (100 - uncertaintyPct) * 0.25,
  );

  const homePct = Math.max(2, Math.min(93, Math.round(calHome * 100)));
  const drawPct = Math.max(2, Math.min(58, Math.round(calDraw * 100)));
  const awayPct = Math.max(2, 100 - homePct - drawPct);

  return {
    lambdaHome,
    lambdaAway,
    expectedGoals,
    ppgDiff,
    pHomeWin: calHome,
    pDraw: calDraw,
    pAwayWin: calAway,
    pHomeOrDraw: calHome + calDraw,
    pAwayOrDraw: calAway + calDraw,
    pOver15,
    pOver25,
    pUnder25,
    pBts,
    pHomeAndOver15,
    pAwayAndOver15,
    pHomeAndOver25,
    pAwayAndOver25,
    pHomeAndBts,
    pAwayAndBts,
    pDrawAndBts,
    pDrawAndUnder25,
    pBtsAndOver25,
    pHalfHomeFullHome,
    pHalfDrawFullHome,
    pHalfAwayFullAway,
    pHalfDrawFullAway,
    pHalfDrawFullDraw,
    pHalfDrawHomeOver15,
    pHalfDrawAwayOver15,
    scoreMatrix,
    projectedScore,
    probabilities: {
      home: homePct,
      draw: drawPct,
      away: awayPct,
      over25: Math.round(pOver25 * 100),
      btts: Math.round(pBts * 100),
    },
    modelAgreementPct,
    dataCompletenessPct,
    confidenceLabel,
    eloDiff: eloProbs.effectiveDiff,
    smartScore,
  };
}

function parsePredictedScorePair(rawTip: string): [number, number] | null {
  const clean = humanizeTipLabel(rawTip);
  const m = /TIP:\s*Score\s*(\d+)\s*-\s*(\d+)/i.exec(clean);
  if (!m) return null;
  const h = Number(m[1]);
  const a = Number(m[2]);
  if (Number.isNaN(h) || Number.isNaN(a)) return null;
  return [h, a];
}

function evaluateCsInsight(
  match: any,
  altScores: ExactScoreOptionServer[],
): CsResultInsightServer | undefined {
  const pair = parsePredictedScorePair(String(match?.prediction?.tip || ''));
  const predictedScore = pair ? `${pair[0]}-${pair[1]}` : '1-1';
  const state = match?.status?.state;
  if (state !== 'post' && state !== 'in') {
    return undefined;
  }

  const actualH = Number(match?.home?.score);
  const actualA = Number(match?.away?.score);
  if (Number.isNaN(actualH) || Number.isNaN(actualA)) {
    return undefined;
  }
  const actualScore = `${actualH}-${actualA}`;

  if (!pair) {
    const outcomeWon = match?.prediction?.outcome === 'won';
    return {
      verdict: outcomeWon ? 'exact_hit' : 'missed',
      label: outcomeWon ? 'Exact Score Hit' : 'Missed',
      predictedScore,
      actualScore,
      outcomeMatched: outcomeWon,
    };
  }

  const [predH, predA] = pair;
  const goalDelta = Math.abs(actualH - predH) + Math.abs(actualA - predA);
  const predSign = Math.sign(predH - predA);
  const actualSign = Math.sign(actualH - actualA);
  const outcomeMatched = predSign === actualSign;

  if (actualH === predH && actualA === predA) {
    return {
      verdict: 'exact_hit',
      label: 'Exact Score Hit',
      predictedScore,
      actualScore,
      goalDelta: 0,
      outcomeMatched: true,
    };
  }

  const altHit = altScores.find((s) => s.score === actualScore);
  if (altHit) {
    return {
      verdict: 'alt_hit',
      label: 'Backup Score Hit',
      predictedScore,
      actualScore,
      backupMatched: altHit.score,
      goalDelta,
      outcomeMatched,
    };
  }

  if (outcomeMatched) {
    return {
      verdict: 'outcome_hit',
      label: '1X2 Result Right',
      predictedScore,
      actualScore,
      goalDelta,
      outcomeMatched: true,
    };
  }

  if (goalDelta <= 1) {
    return {
      verdict: 'goal_close',
      label: '1-Goal Near Miss',
      predictedScore,
      actualScore,
      goalDelta,
      outcomeMatched: false,
    };
  }

  return {
    verdict: 'missed',
    label: 'Missed',
    predictedScore,
    actualScore,
    goalDelta,
    outcomeMatched: false,
  };
}

function buildExtraPredictionSignals(m: MatchPoissonModel) {
  const gapPct = Math.abs(m.probabilities.home - m.probabilities.away);
  const drawPct = m.probabilities.draw;
  const drawAlertActive = drawPct >= 33 && gapPct < 9;

  const bttsYes = m.pBts >= 0.5;
  const bttsProbPct = Math.round((bttsYes ? m.pBts : 1 - m.pBts) * 100);
  const bttsOdd = clampOdd(
    1.48,
    2.35,
    (1 / Math.max(0.38, bttsYes ? m.pBts : 1 - m.pBts)) * 0.93,
  );

  const over25Yes = m.pOver25 >= 0.5;
  const ouProbPct = Math.round((over25Yes ? m.pOver25 : m.pUnder25) * 100);
  const ouOdd = clampOdd(
    1.45,
    2.35,
    (1 / Math.max(0.38, over25Yes ? m.pOver25 : m.pUnder25)) * 0.93,
  );

  return {
    drawAlert: {
      active: drawAlertActive,
      drawPct,
      reason: drawAlertActive
        ? `Evenly matched fixture (${m.probabilities.home}% H vs ${m.probabilities.away}% A) with ${drawPct}% Draw likelihood.`
        : `Draw probability stands at ${drawPct}%.`,
    },
    secondaryMarkets: {
      btts: {
        label: bttsYes ? 'TIP: Both Score (Yes)' : 'TIP: BTTS No',
        prob: bttsProbPct,
        odd: bttsOdd,
      },
      overUnder25: {
        label: over25Yes ? 'TIP: Over 2.5 Goals' : 'TIP: Under 2.5 Goals',
        prob: ouProbPct,
        odd: ouOdd,
      },
    },
  };
}

function enrichMatchAnalytics(
  match: any,
  strengthMap?: Map<string, TeamStrength>,
  categoryOverride?: TipCategory,
): any {
  const cat = sanitizeCategory(match?.category || categoryOverride);
  const model = computeMatchPoissonModel(match, strengthMap);
  const extraSignals = buildExtraPredictionSignals(model);

  const primaryPair = parsePredictedScorePair(String(match?.prediction?.tip || ''));
  const primaryStr = primaryPair ? `${primaryPair[0]}-${primaryPair[1]}` : '';
  const existingAlts = Array.isArray(match?.prediction?.altScores)
    ? match.prediction.altScores
    : null;
  const altScores: ExactScoreOptionServer[] =
    cat === 'fixed-cs-vip'
      ? existingAlts && existingAlts.length > 0
        ? existingAlts
        : model.scoreMatrix.filter((opt) => opt.score !== primaryStr).slice(0, 2)
      : [];

  const csInsight =
    cat === 'fixed-cs-vip' ? evaluateCsInsight(match, altScores) : undefined;

  return {
    ...match,
    prediction: {
      ...match.prediction,
      projectedScore:
        typeof match?.prediction?.projectedScore === 'string' && match.prediction.projectedScore
          ? match.prediction.projectedScore
          : model.projectedScore,
      expectedGoals:
        typeof match?.prediction?.expectedGoals === 'number'
          ? match.prediction.expectedGoals
          : model.expectedGoals,
      probabilities: match?.prediction?.probabilities ?? model.probabilities,
      confidenceLabel: match?.prediction?.confidenceLabel ?? model.confidenceLabel,
      modelAgreementPct:
        typeof match?.prediction?.modelAgreementPct === 'number'
          ? match.prediction.modelAgreementPct
          : model.modelAgreementPct,
      dataCompletenessPct:
        typeof match?.prediction?.dataCompletenessPct === 'number'
          ? match.prediction.dataCompletenessPct
          : model.dataCompletenessPct,
      eloDiff:
        typeof match?.prediction?.eloDiff === 'number'
          ? match.prediction.eloDiff
          : model.eloDiff,
      drawAlert: match?.prediction?.drawAlert ?? extraSignals.drawAlert,
      secondaryMarkets: match?.prediction?.secondaryMarkets ?? extraSignals.secondaryMarkets,
      ...(cat === 'fixed-cs-vip' ? { altScores } : {}),
      ...(csInsight ? { csInsight } : {}),
    },
  };
}

function enrichCsMatch(match: any, strengthMap?: Map<string, TeamStrength>): any {
  return enrichMatchAnalytics(match, strengthMap, 'fixed-cs-vip');
}

function computePredictionForCategory(
  match: any,
  strengthMap?: Map<string, TeamStrength>,
  category: TipCategory = 'daily-free-tips',
) {
  const m = computeMatchPoissonModel(match, strengthMap);
  const extraSignals = buildExtraPredictionSignals(m);
  let tip: string;
  let odd: string;
  let confidence: number;
  let altScores: ExactScoreOptionServer[] | undefined;

  const gap = Math.abs(m.pHomeWin - m.pAwayWin);
  const pUnder35 =
    Math.exp(-m.expectedGoals) *
    (1 +
      m.expectedGoals +
      Math.pow(m.expectedGoals, 2) / 2 +
      Math.pow(m.expectedGoals, 3) / 6);
  const pMg13 =
    Math.exp(-m.expectedGoals) *
    (m.expectedGoals +
      Math.pow(m.expectedGoals, 2) / 2 +
      Math.pow(m.expectedGoals, 3) / 6);
  const pHomeCleanSheet = Math.exp(-m.lambdaAway);
  const pAwayCleanSheet = Math.exp(-m.lambdaHome);
  const pBttsNo = Math.max(0.05, 1 - m.pBts);

  switch (category) {
    case 'sure-odds-vip': {
      // Sure Odds VIP: prioritize high-probability straight winners, Double Chance & safe goal bands.
      // Never force weak 29% draws or spam Both Score & Over 2.5.
      const candidates: Array<{ tip: string; prob: number; score: number; odd: string }> = [
        {
          tip: 'TIP: Home Win',
          prob: m.pHomeWin,
          score: m.pHomeWin >= 0.46 && m.pHomeWin - m.pAwayWin >= 0.09 ? m.pHomeWin + 0.16 : m.pHomeWin * 0.85,
          odd: clampOdd(1.38, 2.35, (1 / Math.max(0.36, m.pHomeWin)) * 0.94),
        },
        {
          tip: 'TIP: Away Win',
          prob: m.pAwayWin,
          score: m.pAwayWin >= 0.44 && m.pAwayWin - m.pHomeWin >= 0.09 ? m.pAwayWin + 0.16 : m.pAwayWin * 0.85,
          odd: clampOdd(1.42, 2.45, (1 / Math.max(0.35, m.pAwayWin)) * 0.94),
        },
        {
          tip: 'TIP: Home or Draw',
          prob: m.pHomeOrDraw,
          score: gap < 0.14 && m.pHomeOrDraw >= 0.72 ? m.pHomeOrDraw - 0.08 : m.pHomeOrDraw * 0.72,
          odd: clampOdd(1.25, 1.62, (1 / Math.max(0.62, m.pHomeOrDraw)) * 0.94),
        },
        {
          tip: 'TIP: Away or Draw',
          prob: m.pAwayOrDraw,
          score: gap < 0.14 && m.pAwayOrDraw >= 0.7 ? m.pAwayOrDraw - 0.08 : m.pAwayOrDraw * 0.72,
          odd: clampOdd(1.28, 1.68, (1 / Math.max(0.6, m.pAwayOrDraw)) * 0.94),
        },
        {
          tip: 'TIP: Home & Over 1.5',
          prob: m.pHomeAndOver15,
          score: m.expectedGoals >= 2.45 ? m.pHomeAndOver15 + 0.08 : m.pHomeAndOver15 * 0.8,
          odd: clampOdd(1.85, 2.45, (1 / Math.max(0.34, m.pHomeAndOver15)) * 0.94),
        },
        {
          tip: 'TIP: Away & Over 1.5',
          prob: m.pAwayAndOver15,
          score: m.expectedGoals >= 2.45 ? m.pAwayAndOver15 + 0.08 : m.pAwayAndOver15 * 0.8,
          odd: clampOdd(1.9, 2.5, (1 / Math.max(0.32, m.pAwayAndOver15)) * 0.94),
        },
        {
          tip: 'TIP: Under 3.5 Goals',
          prob: pUnder35,
          score: m.expectedGoals <= 2.35 && pUnder35 >= 0.72 ? pUnder35 - 0.12 : 0,
          odd: clampOdd(1.28, 1.68, (1 / Math.max(0.58, pUnder35)) * 0.94),
        },
        {
          tip: 'TIP: Over 1.5 Goals',
          prob: m.pOver15,
          score: m.expectedGoals >= 2.6 && m.pOver15 >= 0.74 ? m.pOver15 - 0.14 : 0,
          odd: clampOdd(1.25, 1.55, (1 / Math.max(0.64, m.pOver15)) * 0.94),
        },
      ];

      if (m.expectedGoals >= 3.1 && m.pBts >= 0.58 && m.pOver25 >= 0.6) {
        candidates.push({
          tip: 'TIP: Both Score & Over 2.5',
          prob: m.pBtsAndOver25,
          score: m.pBtsAndOver25 + 0.05,
          odd: clampOdd(1.95, 2.45, (1 / Math.max(0.35, m.pBtsAndOver25)) * 0.94),
        });
      }

      candidates.sort((a, b) => b.score - a.score);
      const best = candidates[0];
      tip = best.tip;
      odd = best.odd;
      confidence = clampConfidence(64, 88, 45 + best.prob * 64);
      break;
    }

    case 'highstakers-vip': {
      // Highstakers VIP: diversified value markets matching each fixture's actual goal profile.
      // Strictly gate Over 2.5 & BTTS combos so they NEVER flood every match.
      const candidates: Array<{ tip: string; prob: number; score: number; odd: string }> = [
        {
          tip: 'TIP: Home & Over 1.5',
          prob: m.pHomeAndOver15,
          score: m.pHomeWin >= 0.44 && m.expectedGoals >= 2.2 ? m.pHomeAndOver15 : 0,
          odd: clampOdd(1.95, 2.65, (1 / Math.max(0.33, m.pHomeAndOver15)) * 0.93),
        },
        {
          tip: 'TIP: Away & Over 1.5',
          prob: m.pAwayAndOver15,
          score: m.pAwayWin >= 0.42 && m.expectedGoals >= 2.2 ? m.pAwayAndOver15 : 0,
          odd: clampOdd(2.05, 2.75, (1 / Math.max(0.31, m.pAwayAndOver15)) * 0.93),
        },
        {
          tip: 'TIP: Home & Under 2.5',
          prob: Math.max(0.1, m.pHomeWin * (1 - m.pOver25) * 1.1),
          score: m.pHomeWin >= 0.4 && m.expectedGoals <= 2.35 ? m.pHomeWin * m.pUnder25 * 1.35 : 0,
          odd: clampOdd(2.65, 3.45, (1 / Math.max(0.24, m.pHomeWin * m.pUnder25)) * 0.9),
        },
        {
          tip: 'TIP: Away & Under 2.5',
          prob: Math.max(0.1, m.pAwayWin * (1 - m.pOver25) * 1.1),
          score: m.pAwayWin >= 0.38 && m.expectedGoals <= 2.35 ? m.pAwayWin * m.pUnder25 * 1.35 : 0,
          odd: clampOdd(2.75, 3.55, (1 / Math.max(0.23, m.pAwayWin * m.pUnder25)) * 0.9),
        },
        {
          tip: 'TIP: Home Clean Sheet',
          prob: pHomeCleanSheet,
          score: pHomeCleanSheet >= 0.42 ? pHomeCleanSheet * 0.92 : 0,
          odd: clampOdd(1.95, 2.75, (1 / Math.max(0.32, pHomeCleanSheet)) * 0.92),
        },
        {
          tip: 'TIP: Away Clean Sheet',
          prob: pAwayCleanSheet,
          score: pAwayCleanSheet >= 0.4 ? pAwayCleanSheet * 0.92 : 0,
          odd: clampOdd(2.15, 3.05, (1 / Math.max(0.28, pAwayCleanSheet)) * 0.92),
        },
        {
          tip: 'TIP: Under 2.5 Goals',
          prob: m.pUnder25,
          score: m.expectedGoals <= 2.2 && m.pUnder25 >= 0.56 ? m.pUnder25 * 0.85 : 0,
          odd: clampOdd(1.65, 2.25, (1 / Math.max(0.42, m.pUnder25)) * 0.93),
        },
        {
          tip: 'TIP: BTTS No',
          prob: pBttsNo,
          score: pBttsNo >= 0.56 ? pBttsNo * 0.8 : 0,
          odd: clampOdd(1.75, 2.35, (1 / Math.max(0.4, pBttsNo)) * 0.93),
        },
        {
          tip: 'TIP: Home & Both Score',
          prob: m.pHomeAndBts,
          score: m.pHomeWin >= 0.44 && m.pBts >= 0.52 ? m.pHomeAndBts * 1.15 : 0,
          odd: clampOdd(2.65, 3.35, (1 / Math.max(0.24, m.pHomeAndBts)) * 0.92),
        },
        {
          tip: 'TIP: Away & Both Score',
          prob: m.pAwayAndBts,
          score: m.pAwayWin >= 0.42 && m.pBts >= 0.52 ? m.pAwayAndBts * 1.15 : 0,
          odd: clampOdd(2.75, 3.35, (1 / Math.max(0.23, m.pAwayAndBts)) * 0.92),
        },
        {
          tip: 'TIP: Home Win',
          prob: m.pHomeWin,
          score: m.pHomeWin >= 0.42 && m.pHomeWin <= 0.58 ? m.pHomeWin * 0.88 : m.pHomeWin * 0.5,
          odd: clampOdd(1.75, 2.45, (1 / Math.max(0.38, m.pHomeWin)) * 0.94),
        },
        {
          tip: 'TIP: Away Win',
          prob: m.pAwayWin,
          score: m.pAwayWin >= 0.4 && m.pAwayWin <= 0.56 ? m.pAwayWin * 0.88 : m.pAwayWin * 0.5,
          odd: clampOdd(1.85, 2.6, (1 / Math.max(0.36, m.pAwayWin)) * 0.94),
        },
        {
          tip: 'TIP: Multigoals 1-3',
          prob: pMg13,
          score: m.expectedGoals <= 2.55 && pMg13 >= 0.62 ? pMg13 * 0.68 : 0,
          odd: clampOdd(1.42, 1.85, (1 / Math.max(0.54, pMg13)) * 0.94),
        },
      ];

      if (m.expectedGoals >= 3.1 && m.pBts >= 0.58 && m.pOver25 >= 0.6) {
        candidates.push({
          tip: 'TIP: Both Score & Over 2.5',
          prob: m.pBtsAndOver25,
          score: m.pBtsAndOver25 * 1.12,
          odd: clampOdd(2.05, 2.65, (1 / Math.max(0.33, m.pBtsAndOver25)) * 0.92),
        });
      }
      if (m.expectedGoals >= 2.85 && m.pHomeAndOver25 >= 0.34) {
        candidates.push({
          tip: 'TIP: Home & Over 2.5',
          prob: m.pHomeAndOver25,
          score: m.pHomeAndOver25 * 1.15,
          odd: clampOdd(2.35, 3.1, (1 / Math.max(0.27, m.pHomeAndOver25)) * 0.92),
        });
      }
      if (m.expectedGoals >= 2.85 && m.pAwayAndOver25 >= 0.32) {
        candidates.push({
          tip: 'TIP: Away & Over 2.5',
          prob: m.pAwayAndOver25,
          score: m.pAwayAndOver25 * 1.15,
          odd: clampOdd(2.45, 3.2, (1 / Math.max(0.26, m.pAwayAndOver25)) * 0.92),
        });
      }

      candidates.sort((a, b) => b.score - a.score);
      const best = candidates[0];
      tip = best.tip;
      odd = best.odd;
      confidence = clampConfidence(58, 82, 44 + best.prob * 66);
      break;
    }

    case 'fixed-draws-vip': {
      // Removed high-failure "Draw & Both Score" combos completely!
      // Focus strictly on realistic low-scoring deadlocks & safer Double Chance fallbacks.
      if (m.expectedGoals <= 2.4 && m.pDrawAndUnder25 >= 0.145 && gap < 0.18) {
        tip = 'TIP: Draw & Under 2.5';
        odd = clampOdd(3.2, 3.85, (1 / Math.max(0.2, m.pDrawAndUnder25)) * 0.88);
        confidence = clampConfidence(50, 72, 42 + m.pDrawAndUnder25 * 95);
      } else if (m.pDraw >= 0.285 && gap < 0.12) {
        tip = 'TIP: Draw';
        odd = clampOdd(2.95, 3.55, (1 / Math.max(0.24, m.pDraw)) * 0.92);
        confidence = clampConfidence(52, 74, 39 + m.pDraw * 85);
      } else if (gap < 0.1 && m.expectedGoals <= 2.35 && m.pHalfDrawFullDraw >= 0.13) {
        tip = 'TIP: Half Draw / Full Draw';
        odd = clampOdd(4.1, 5.2, (1 / Math.max(0.15, m.pHalfDrawFullDraw)) * 0.9);
        confidence = clampConfidence(46, 66, 36 + m.pHalfDrawFullDraw * 120);
      } else if (m.pHomeWin >= m.pAwayWin) {
        const dcProb = Math.min(0.86, m.pHomeWin + m.pDraw);
        tip = 'TIP: Home or Draw';
        odd = clampOdd(1.22, 1.65, (1 / Math.max(0.5, dcProb)) * 0.93);
        confidence = clampConfidence(62, 84, 44 + dcProb * 46);
      } else {
        const dcProb = Math.min(0.86, m.pAwayWin + m.pDraw);
        tip = 'TIP: Away or Draw';
        odd = clampOdd(1.25, 1.72, (1 / Math.max(0.48, dcProb)) * 0.93);
        confidence = clampConfidence(60, 82, 42 + dcProb * 46);
      }
      break;
    }

    case 'fixed-cs-vip': {
      // Match the exact scoreline to the model's projected winner & xG
      // instead of spamming Score 1-1 across most matches.
      const preferred = m.scoreMatrix.find((s) => s.score === m.projectedScore);
      let chosen = preferred ?? m.scoreMatrix[0] ?? { score: '2-1', odd: '7.20', probability: 11 };
      if (!preferred && m.projectedScore) {
        const fallbackOdd =
          m.projectedScore === '0-0'
            ? '7.50'
            : m.projectedScore === '2-2'
              ? '10.50'
              : m.projectedScore === '2-1' || m.projectedScore === '1-2'
                ? '7.60'
                : '6.80';
        chosen = { score: m.projectedScore, odd: fallbackOdd, probability: 10 };
      }
      tip = `TIP: Score ${chosen.score}`;
      odd = chosen.odd;
      altScores = m.scoreMatrix.filter((s) => s.score !== chosen.score).slice(0, 2);
      confidence = clampConfidence(
        34,
        58,
        28 + (chosen.probability / 100) * 195 + Math.min(8, Math.abs(m.ppgDiff) * 4),
      );
      break;
    }

    case 'fixed-ht-ft-vip': {
      // Boost realistic Half Draw / Full Win combos in tight or lower-scoring matches
      const tightMatch = gap < 0.22 && m.expectedGoals <= 2.65;
      const htFtCandidates = [
        {
          tip: 'TIP: Half Home / Full Home',
          prob: m.pHalfHomeFullHome,
          score: tightMatch && m.pHomeWin < 0.56 ? m.pHalfHomeFullHome * 0.78 : m.pHalfHomeFullHome,
          odd: clampOdd(3.4, 4.65, (1 / Math.max(0.18, m.pHalfHomeFullHome)) * 0.9),
        },
        {
          tip: 'TIP: Half Draw / Full Home',
          prob: m.pHalfDrawFullHome,
          score: tightMatch && m.pHomeWin >= m.pAwayWin ? m.pHalfDrawFullHome * 1.28 : m.pHalfDrawFullHome,
          odd: clampOdd(4.15, 5.2, (1 / Math.max(0.16, m.pHalfDrawFullHome)) * 0.9),
        },
        {
          tip: 'TIP: Half Away / Full Away',
          prob: m.pHalfAwayFullAway,
          score: tightMatch && m.pAwayWin < 0.54 ? m.pHalfAwayFullAway * 0.78 : m.pHalfAwayFullAway,
          odd: clampOdd(3.7, 4.95, (1 / Math.max(0.17, m.pHalfAwayFullAway)) * 0.9),
        },
        {
          tip: 'TIP: Half Draw / Full Away',
          prob: m.pHalfDrawFullAway,
          score: tightMatch && m.pAwayWin > m.pHomeWin ? m.pHalfDrawFullAway * 1.28 : m.pHalfDrawFullAway,
          odd: clampOdd(4.4, 5.6, (1 / Math.max(0.15, m.pHalfDrawFullAway)) * 0.9),
        },
        {
          tip: 'TIP: Half Draw / Full Draw',
          prob: m.pHalfDrawFullDraw,
          score: gap < 0.08 && m.expectedGoals <= 2.25 ? m.pHalfDrawFullDraw * 1.3 : m.pHalfDrawFullDraw * 0.85,
          odd: clampOdd(4.5, 5.9, (1 / Math.max(0.14, m.pHalfDrawFullDraw)) * 0.9),
        },
      ].sort((a, b) => b.score - a.score);

      const best = htFtCandidates[0];
      tip = best.tip;
      odd = best.odd;
      confidence = clampConfidence(38, 66, 32 + best.prob * 115);
      break;
    }

    case 'tycoons-vip': {
      // Tycoon's VIP: completely removed high-failure "Draw & Both Score" and Score 1-1 spam!
      // Focus on realistic winning combos and winning exact scorelines matching actual xG.
      const nonDrawScores = m.scoreMatrix.filter((s) => {
        const [h, a] = s.score.split('-').map(Number);
        return h !== a;
      });
      const sideScores = nonDrawScores.filter((s) => {
        const [h, a] = s.score.split('-').map(Number);
        return m.pHomeWin >= m.pAwayWin ? h > a : a > h;
      });
      const topFavScore =
        sideScores[0] ??
        nonDrawScores[0] ?? { score: m.pHomeWin >= m.pAwayWin ? '2-1' : '1-2', odd: '7.20', probability: 11 };

      const tycoonCandidates: Array<{ tip: string; prob: number; score: number; odd: string }> = [
        {
          tip: 'TIP: Half Draw / Home & Over 1.5',
          prob: m.pHalfDrawHomeOver15,
          score: m.pHomeWin >= m.pAwayWin ? m.pHalfDrawHomeOver15 * 1.32 : 0,
          odd: clampOdd(4.6, 6.2, (1 / Math.max(0.14, m.pHalfDrawHomeOver15)) * 0.9),
        },
        {
          tip: 'TIP: Half Draw / Away & Over 1.5',
          prob: m.pHalfDrawAwayOver15,
          score: m.pAwayWin > m.pHomeWin ? m.pHalfDrawAwayOver15 * 1.32 : 0,
          odd: clampOdd(4.9, 6.6, (1 / Math.max(0.13, m.pHalfDrawAwayOver15)) * 0.9),
        },
        {
          tip: 'TIP: Home & Both Score',
          prob: m.pHomeAndBts,
          score: m.pHomeWin >= 0.41 && m.pBts >= 0.48 ? m.pHomeAndBts * 1.05 : 0,
          odd: clampOdd(3.05, 4.4, (1 / Math.max(0.2, m.pHomeAndBts)) * 0.9),
        },
        {
          tip: 'TIP: Away & Both Score',
          prob: m.pAwayAndBts,
          score: m.pAwayWin >= 0.39 && m.pBts >= 0.48 ? m.pAwayAndBts * 1.05 : 0,
          odd: clampOdd(3.25, 4.8, (1 / Math.max(0.18, m.pAwayAndBts)) * 0.9),
        },
        {
          tip: 'TIP: Home & Over 1.5',
          prob: m.pHomeAndOver15,
          score: m.pHomeWin >= 0.48 ? m.pHomeAndOver15 * 0.85 : 0,
          odd: clampOdd(1.75, 2.55, (1 / Math.max(0.32, m.pHomeAndOver15)) * 0.92),
        },
        {
          tip: 'TIP: Away & Over 1.5',
          prob: m.pAwayAndOver15,
          score: m.pAwayWin >= 0.45 ? m.pAwayAndOver15 * 0.85 : 0,
          odd: clampOdd(1.9, 2.85, (1 / Math.max(0.3, m.pAwayAndOver15)) * 0.92),
        },
        {
          tip: `TIP: Score ${topFavScore.score}`,
          prob: topFavScore.probability / 100,
          score: (topFavScore.probability / 100) * 1.15,
          odd: clampOdd(5.2, 8.2, parseFloat(topFavScore.odd)),
        },
      ];

      if (m.expectedGoals >= 2.75 && m.pHomeAndOver25 >= 0.3) {
        tycoonCandidates.push({
          tip: 'TIP: Home & Over 2.5',
          prob: m.pHomeAndOver25,
          score: m.pHomeAndOver25 * 1.02,
          odd: clampOdd(2.75, 3.85, (1 / Math.max(0.22, m.pHomeAndOver25)) * 0.9),
        });
      }
      if (m.expectedGoals >= 2.75 && m.pAwayAndOver25 >= 0.28) {
        tycoonCandidates.push({
          tip: 'TIP: Away & Over 2.5',
          prob: m.pAwayAndOver25,
          score: m.pAwayAndOver25 * 1.02,
          odd: clampOdd(2.9, 4.1, (1 / Math.max(0.2, m.pAwayAndOver25)) * 0.9),
        });
      }

      tycoonCandidates.sort((a, b) => b.score - a.score);
      const best = tycoonCandidates[0];
      tip = best.tip;
      odd = best.odd;
      confidence = clampConfidence(40, 68, 34 + best.prob * 130);
      break;
    }

    case 'daily-free-tips':
    default: {
      // Accuracy-first free tips:
      // 1. Only call straight Draw in rare, truly deadlocked, low-scoring games (>= 34.5%).
      // 2. Prioritize clear straight Home/Away winners.
      // 3. On balanced/uncertain games, pick safer high-probability Double Chance, Under 3.5,
      //    Multigoals 1-3, Under 2.5, BTTS No, or Over 1.5 — NEVER spam Over 2.5 or Draw!
      if (gap < 0.06 && m.pDraw >= 0.345 && m.expectedGoals <= 2.35) {
        tip = 'TIP: Draw';
        odd = clampOdd(2.85, 3.55, (1 / Math.max(0.28, m.pDraw)) * 0.93);
        confidence = clampConfidence(58, 76, 36 + m.pDraw * 92);
        break;
      }

      if (m.pHomeWin >= 0.45 && m.pHomeWin - m.pAwayWin >= 0.09) {
        tip = 'TIP: Home Win';
        odd = clampOdd(1.28, 2.25, (1 / Math.max(0.42, m.pHomeWin)) * 0.94);
        confidence = clampConfidence(62, 91, 40 + m.pHomeWin * 64);
        break;
      }

      if (m.pAwayWin >= 0.43 && m.pAwayWin - m.pHomeWin >= 0.09) {
        tip = 'TIP: Away Win';
        odd = clampOdd(1.32, 2.35, (1 / Math.max(0.4, m.pAwayWin)) * 0.94);
        confidence = clampConfidence(60, 90, 39 + m.pAwayWin * 64);
        break;
      }

      const safeMarkets: Array<{ tip: string; prob: number; odd: string }> = [
        {
          tip: 'TIP: Home or Draw',
          prob: m.pHomeOrDraw,
          odd: clampOdd(1.25, 1.55, (1 / Math.max(0.64, m.pHomeOrDraw)) * 0.95),
        },
        {
          tip: 'TIP: Away or Draw',
          prob: m.pAwayOrDraw,
          odd: clampOdd(1.28, 1.6, (1 / Math.max(0.62, m.pAwayOrDraw)) * 0.95),
        },
        {
          tip: 'TIP: Under 3.5 Goals',
          prob: m.expectedGoals <= 2.65 ? pUnder35 : 0,
          odd: clampOdd(1.24, 1.58, (1 / Math.max(0.62, pUnder35)) * 0.95),
        },
        {
          tip: 'TIP: Over 1.5 Goals',
          prob: m.expectedGoals >= 2.55 ? m.pOver15 : 0,
          odd: clampOdd(1.22, 1.52, (1 / Math.max(0.65, m.pOver15)) * 0.95),
        },
        {
          tip: 'TIP: Multigoals 1-3',
          prob: m.expectedGoals <= 2.45 ? pMg13 : 0,
          odd: clampOdd(1.38, 1.75, (1 / Math.max(0.56, pMg13)) * 0.94),
        },
        {
          tip: 'TIP: Under 2.5 Goals',
          prob: m.expectedGoals <= 2.15 && m.pUnder25 >= 0.58 ? m.pUnder25 : 0,
          odd: clampOdd(1.55, 2.05, (1 / Math.max(0.48, m.pUnder25)) * 0.94),
        },
        {
          tip: 'TIP: BTTS No',
          prob: pBttsNo >= 0.58 ? pBttsNo : 0,
          odd: clampOdd(1.62, 2.15, (1 / Math.max(0.46, pBttsNo)) * 0.94),
        },
      ];

      if (m.expectedGoals >= 3.05 && m.pOver25 >= 0.62) {
        safeMarkets.push({
          tip: 'TIP: Over 2.5 Goals',
          prob: m.pOver25,
          odd: clampOdd(1.45, 1.92, (1 / Math.max(0.48, m.pOver25)) * 0.94),
        });
      }

      safeMarkets.sort((a, b) => b.prob - a.prob);
      const best = safeMarkets[0];
      tip = best.tip;
      odd = best.odd;
      confidence = clampConfidence(66, 90, 44 + best.prob * 50);
      break;
    }
  }

  return {
    tip,
    odd,
    confidence: Math.min(92, confidence),
    confidenceLabel: m.confidenceLabel,
    modelAgreementPct: m.modelAgreementPct,
    dataCompletenessPct: m.dataCompletenessPct,
    eloDiff: m.eloDiff,
    outcome: 'pending' as const,
    projectedScore: m.projectedScore,
    expectedGoals: m.expectedGoals,
    probabilities: m.probabilities,
    drawAlert: extraSignals.drawAlert,
    secondaryMarkets: extraSignals.secondaryMarkets,
    ...(altScores ? { altScores } : {}),
  };
}

function trackedKey(category: TipCategory, leagueCode: string, id: string): string {
  return `${category}-${leagueCode}-${id}`;
}

const trackedPredictionsMap = new Map<string, any>();

function loadTrackedPredictionsFromDisk() {
  try {
    if (!fs.existsSync(TRACKED_FILE)) return;
    const raw = fs.readFileSync(TRACKED_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    let updatedLegacy = false;
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (item?.id && item?.leagueCode) {
          const cat = sanitizeCategory(item.category);
          const originalTip = String(item?.prediction?.tip || '');
          const cleanTip = humanizeTipLabel(originalTip);
          const hasConfidence = typeof item?.prediction?.confidence === 'number';
          const resolvedConfidence = hasConfidence
            ? item.prediction.confidence
            : deriveFallbackConfidence(cat, String(item?.prediction?.odd || '1.50'));
          if (cleanTip !== originalTip || !hasConfidence) {
            updatedLegacy = true;
          }
          trackedPredictionsMap.set(trackedKey(cat, item.leagueCode, item.id), {
            ...item,
            category: cat,
            prediction: item.prediction
              ? {
                  ...item.prediction,
                  tip: cleanTip,
                  confidence: resolvedConfidence,
                }
              : item.prediction,
          });
        }
      }
    }
    if (updatedLegacy) {
      saveTrackedPredictionsToDisk();
    }
  } catch (err) {
    console.error('Could not load tracked predictions:', err);
  }
}

function saveTrackedPredictionsToDisk() {
  try {
    if (!fs.existsSync(TRACKED_DIR)) {
      fs.mkdirSync(TRACKED_DIR, { recursive: true });
    }
    const sorted = Array.from(trackedPredictionsMap.values())
      .sort((a, b) => Date.parse(b.date || '') - Date.parse(a.date || ''))
      .slice(0, 1500);
    fs.writeFileSync(TRACKED_FILE, JSON.stringify(sorted, null, 2), 'utf8');
  } catch (err) {
    console.error('Could not save tracked predictions:', err);
  }
}

loadTrackedPredictionsFromDisk();

interface AdminCoAdminEntry {
  uid: string;
  email: string;
  addedAt: string;
}

interface AdminTipOverride {
  tip?: string;
  odd?: string;
  confidence?: number;
  pinned?: boolean;
  hidden?: boolean;
  outcome?: 'pending' | 'won' | 'lost';
  homeScore?: string;
  awayScore?: string;
  state?: 'pre' | 'in' | 'post';
  homeName?: string;
  awayName?: string;
  date?: string;
  venue?: string;
  overrideLeagueCode?: string;
  overrideCategory?: TipCategory;
  updatedAt: string;
}

interface AdminRuntimeConfig {
  assistantEnabled: boolean;
  assistantSystemNotes: string;
  assistantQuickPrompts: string[];
  disabledLeagues: string[];
  welcomeImageEnabled: boolean;
  updatedAt: string;
}

const DEFAULT_RUNTIME_CONFIG: AdminRuntimeConfig = {
  assistantEnabled: true,
  assistantSystemNotes: '',
  assistantQuickPrompts: [
    'Explain Over 1.5 and Over 2.5 goals',
    'How do Winning History WOON and X outcomes work?',
    'What do possession % and shots on target show?',
    'How does optional cloud sync work for guests?',
  ],
  disabledLeagues: [],
  welcomeImageEnabled: true,
  updatedAt: new Date().toISOString(),
};

interface AdminCustomTip {
  id: string;
  category: TipCategory;
  leagueCode: string;
  leagueName: string;
  country: string;
  countryCode: string;
  homeName: string;
  awayName: string;
  date: string;
  tip: string;
  odd: string;
  confidence: number;
  pinned: boolean;
  hidden: boolean;
  state: 'pre' | 'in' | 'post';
  homeScore: string;
  awayScore: string;
  outcome: 'pending' | 'won' | 'lost';
  createdAt: string;
}

const coAdminsMap = new Map<string, AdminCoAdminEntry>();
const adminOverridesMap = new Map<string, AdminTipOverride>();
const adminCustomTipsMap = new Map<string, AdminCustomTip>();

function ensureTrackedDir() {
  if (!fs.existsSync(TRACKED_DIR)) {
    fs.mkdirSync(TRACKED_DIR, { recursive: true });
  }
}

function loadAdminStoresFromDisk() {
  try {
    if (fs.existsSync(ADMIN_COADMINS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ADMIN_COADMINS_FILE, 'utf8'));
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item?.uid && item?.email) {
            coAdminsMap.set(String(item.uid), {
              uid: String(item.uid),
              email: String(item.email).toLowerCase(),
              addedAt: String(item.addedAt || new Date().toISOString()),
            });
          }
        }
      }
    }
  } catch (err) {
    console.error('Could not load co-admins:', err);
  }

  try {
    if (fs.existsSync(ADMIN_OVERRIDES_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ADMIN_OVERRIDES_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (k && v && typeof v === 'object') {
            adminOverridesMap.set(k, v as AdminTipOverride);
          }
        }
      }
    }
  } catch (err) {
    console.error('Could not load tip overrides:', err);
  }

  try {
    if (fs.existsSync(ADMIN_CUSTOM_TIPS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ADMIN_CUSTOM_TIPS_FILE, 'utf8'));
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item?.id) {
            adminCustomTipsMap.set(String(item.id), item as AdminCustomTip);
          }
        }
      }
    }
  } catch (err) {
    console.error('Could not load custom tips:', err);
  }
}

function saveCoAdminsToDisk() {
  ensureTrackedDir();
  fs.writeFileSync(
    ADMIN_COADMINS_FILE,
    JSON.stringify(Array.from(coAdminsMap.values()), null, 2),
    'utf8',
  );
}

function saveAdminOverridesToDisk() {
  ensureTrackedDir();
  fs.writeFileSync(
    ADMIN_OVERRIDES_FILE,
    JSON.stringify(Object.fromEntries(adminOverridesMap.entries()), null, 2),
    'utf8',
  );
}

function saveAdminCustomTipsToDisk() {
  ensureTrackedDir();
  fs.writeFileSync(
    ADMIN_CUSTOM_TIPS_FILE,
    JSON.stringify(Array.from(adminCustomTipsMap.values()), null, 2),
    'utf8',
  );
}

let adminRuntimeConfig: AdminRuntimeConfig = { ...DEFAULT_RUNTIME_CONFIG };

function loadAdminRuntimeConfigFromDisk() {
  try {
    if (fs.existsSync(ADMIN_RUNTIME_CONFIG_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ADMIN_RUNTIME_CONFIG_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        adminRuntimeConfig = {
          assistantEnabled:
            typeof parsed.assistantEnabled === 'boolean' ? parsed.assistantEnabled : true,
          assistantSystemNotes:
            typeof parsed.assistantSystemNotes === 'string'
              ? parsed.assistantSystemNotes.slice(0, 2000)
              : '',
          assistantQuickPrompts: Array.isArray(parsed.assistantQuickPrompts)
            ? parsed.assistantQuickPrompts
                .map((s: unknown) => String(s || '').trim().slice(0, 140))
                .filter(Boolean)
                .slice(0, 8)
            : [...DEFAULT_RUNTIME_CONFIG.assistantQuickPrompts],
          disabledLeagues: Array.isArray(parsed.disabledLeagues)
            ? parsed.disabledLeagues
                .map((l: unknown) => String(l || '').trim())
                .filter((l: string) => ALLOWED_LEAGUES.has(l))
            : [],
          welcomeImageEnabled:
            typeof parsed.welcomeImageEnabled === 'boolean' ? parsed.welcomeImageEnabled : true,
          updatedAt: String(parsed.updatedAt || new Date().toISOString()),
        };
      }
    }
  } catch (err) {
    console.error('Could not load runtime config:', err);
  }
}

function saveAdminRuntimeConfigToDisk() {
  ensureTrackedDir();
  fs.writeFileSync(
    ADMIN_RUNTIME_CONFIG_FILE,
    JSON.stringify(adminRuntimeConfig, null, 2),
    'utf8',
  );
}

loadAdminStoresFromDisk();
loadAdminRuntimeConfigFromDisk();

function customTipToMatch(c: AdminCustomTip) {
  return {
    id: c.id,
    category: c.category,
    leagueCode: c.leagueCode,
    leagueName: c.leagueName,
    country: c.country,
    countryCode: c.countryCode,
    name: `${c.homeName} vs ${c.awayName}`,
    date: c.date,
    venue: 'Admin Curated Pick',
    status: {
      state: c.state,
      completed: c.state === 'post',
      detail: c.state === 'post' ? 'Full Time' : c.state === 'in' ? 'LIVE' : 'Scheduled',
      shortDetail: c.state === 'post' ? 'FT' : c.state === 'in' ? 'LIVE' : 'Scheduled',
      description: c.state === 'post' ? 'Final' : 'Scheduled',
    },
    home: {
      id: `custom-home-${c.id}`,
      homeAway: 'home' as const,
      score: c.homeScore || '0',
      form: '',
      winner: c.state === 'post' && Number(c.homeScore) > Number(c.awayScore),
      team: {
        id: `custom-home-${c.id}`,
        name: c.homeName,
        shortName: c.homeName,
        abbreviation: c.homeName.slice(0, 3).toUpperCase(),
        logo: '',
      },
      statistics: [],
    },
    away: {
      id: `custom-away-${c.id}`,
      homeAway: 'away' as const,
      score: c.awayScore || '0',
      form: '',
      winner: c.state === 'post' && Number(c.awayScore) > Number(c.homeScore),
      team: {
        id: `custom-away-${c.id}`,
        name: c.awayName,
        shortName: c.awayName,
        abbreviation: c.awayName.slice(0, 3).toUpperCase(),
        logo: '',
      },
      statistics: [],
    },
    prediction: {
      tip: c.tip,
      odd: c.odd,
      confidence: c.confidence,
      outcome: c.outcome,
    },
    pinned: Boolean(c.pinned),
    hidden: Boolean(c.hidden),
    isCustom: true,
  };
}

function applyAdminOverridesToMatch(match: any, cat?: TipCategory) {
  const effectiveCat = sanitizeCategory(match?.category || cat);
  const key = trackedKey(effectiveCat, match.leagueCode, match.id);
  const ov = adminOverridesMap.get(key);
  if (!ov) return match;

  const nextState = ov.state || match.status?.state || 'pre';
  const nextLeagueCode =
    ov.overrideLeagueCode && ALLOWED_LEAGUES.has(ov.overrideLeagueCode)
      ? ov.overrideLeagueCode
      : match.leagueCode;
  const nextCountryInfo = LEAGUE_COUNTRIES[nextLeagueCode] ?? {
    country: match.country,
    countryCode: match.countryCode,
  };
  const nextHomeName = ov.homeName ? ov.homeName : match.home?.team?.shortName;
  const nextAwayName = ov.awayName ? ov.awayName : match.away?.team?.shortName;

  return {
    ...match,
    category: ov.overrideCategory ? sanitizeCategory(ov.overrideCategory) : match.category,
    leagueCode: nextLeagueCode,
    leagueName: LEAGUE_NAMES[nextLeagueCode] || match.leagueName,
    country: nextCountryInfo.country,
    countryCode: nextCountryInfo.countryCode,
    date: ov.date || match.date,
    venue: ov.venue !== undefined ? ov.venue : match.venue,
    name: `${nextHomeName} vs ${nextAwayName}`,
    status: {
      ...match.status,
      state: nextState,
      completed: nextState === 'post' ? true : match.status?.completed,
      shortDetail: nextState === 'post' ? 'FT' : match.status?.shortDetail,
    },
    home: {
      ...match.home,
      score: ov.homeScore !== undefined ? ov.homeScore : match.home?.score,
      team: ov.homeName
        ? {
            ...match.home?.team,
            name: ov.homeName,
            shortName: ov.homeName,
            abbreviation: ov.homeName.slice(0, 3).toUpperCase(),
          }
        : match.home?.team,
    },
    away: {
      ...match.away,
      score: ov.awayScore !== undefined ? ov.awayScore : match.away?.score,
      team: ov.awayName
        ? {
            ...match.away?.team,
            name: ov.awayName,
            shortName: ov.awayName,
            abbreviation: ov.awayName.slice(0, 3).toUpperCase(),
          }
        : match.away?.team,
    },
    prediction: {
      ...match.prediction,
      tip: ov.tip !== undefined ? ov.tip : match.prediction?.tip,
      odd: ov.odd !== undefined ? ov.odd : match.prediction?.odd,
      confidence: ov.confidence !== undefined ? ov.confidence : match.prediction?.confidence,
      outcome: ov.outcome !== undefined ? ov.outcome : match.prediction?.outcome,
    },
    pinned: ov.pinned !== undefined ? ov.pinned : match.pinned,
    hidden: ov.hidden !== undefined ? ov.hidden : match.hidden,
  };
}

function lockPreMatchPredictionIfNew(match: any, category: TipCategory): boolean {
  if (!match?.id || !match?.leagueCode) return false;
  if (match.status?.state !== 'pre') return false;
  const key = trackedKey(category, match.leagueCode, match.id);
  if (trackedPredictionsMap.has(key)) return false;

  trackedPredictionsMap.set(key, {
    ...match,
    category,
    prediction: {
      tip: match.prediction.tip,
      odd: match.prediction.odd,
      confidence: match.prediction.confidence,
      outcome: 'pending' as const,
      ...(typeof match.prediction?.projectedScore === 'string'
        ? { projectedScore: match.prediction.projectedScore }
        : {}),
      ...(match.prediction?.probabilities
        ? { probabilities: match.prediction.probabilities }
        : {}),
      ...(Array.isArray(match.prediction?.altScores)
        ? { altScores: match.prediction.altScores }
        : {}),
      ...(typeof match.prediction?.expectedGoals === 'number'
        ? { expectedGoals: match.prediction.expectedGoals }
        : {}),
    },
    predictedAt: new Date().toISOString(),
  });
  return true;
}

function formatEspnDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

function getSingleDates(offsetStartDays: number, offsetEndDays: number): string[] {
  const now = new Date();
  const dates: string[] = [];
  for (let d = offsetStartDays; d <= offsetEndDays; d += 1) {
    const dt = new Date(now.getTime() + d * 86_400_000);
    dates.push(formatEspnDate(dt));
  }
  return dates;
}

function normalizeCompetitor(comp: any) {
  const team = comp?.team ?? {};
  const scoreVal =
    typeof comp?.score === 'object' && comp?.score !== null
      ? String(comp.score.displayValue ?? comp.score.value ?? '0')
      : String(comp?.score ?? '0');

  return {
    id: String(comp?.id ?? team?.id ?? ''),
    homeAway: (comp?.homeAway === 'away' ? 'away' : 'home') as 'home' | 'away',
    score: scoreVal,
    form: String(comp?.form ?? ''),
    winner: Boolean(comp?.winner),
    team: {
      id: String(team?.id ?? comp?.id ?? ''),
      name: String(team?.displayName ?? team?.name ?? 'Unknown Team'),
      shortName: String(team?.shortDisplayName ?? team?.displayName ?? 'Unknown'),
      abbreviation: String(team?.abbreviation ?? 'TBD'),
      logo: String(team?.logo ?? team?.logos?.[0]?.href ?? ''),
    },
    statistics: Array.isArray(comp?.statistics)
      ? comp.statistics.map((s: any) => ({
          name: String(s?.name ?? ''),
          abbreviation: String(s?.abbreviation ?? ''),
          displayValue: String(s?.displayValue ?? '0'),
        }))
      : [],
  };
}

function normalizeEvent(
  ev: any,
  leagueCode: string,
  leagueName?: string,
  strengthMap?: Map<string, TeamStrength>,
  category: TipCategory = 'daily-free-tips',
) {
  const competition = ev?.competitions?.[0];
  const competitors = Array.isArray(competition?.competitors) ? competition.competitors : [];
  const homeRaw = competitors.find((c: any) => c.homeAway === 'home') ?? competitors[0] ?? {};
  const awayRaw = competitors.find((c: any) => c.homeAway === 'away') ?? competitors[1] ?? {};
  const statusType = ev?.status?.type ?? competition?.status?.type ?? {};
  const state = (statusType?.state === 'in' || statusType?.state === 'post'
    ? statusType.state
    : 'pre') as 'pre' | 'in' | 'post';

  const countryInfo = LEAGUE_COUNTRIES[leagueCode] ?? {
    country: 'FOOTBALL',
    countryCode: 'EU' as const,
  };

  const baseMatch = {
    id: String(ev?.id ?? ''),
    category,
    leagueCode,
    leagueName: leagueName || LEAGUE_NAMES[leagueCode] || leagueCode,
    country: countryInfo.country,
    countryCode: countryInfo.countryCode,
    name: String(ev?.name ?? ''),
    date: String(ev?.date ?? ''),
    venue: String(competition?.venue?.fullName ?? ''),
    status: {
      state,
      completed: Boolean(statusType?.completed),
      detail: String(statusType?.detail ?? ''),
      shortDetail: String(statusType?.shortDetail ?? ''),
      description: String(statusType?.description ?? ''),
    },
    home: normalizeCompetitor(homeRaw),
    away: normalizeCompetitor(awayRaw),
  };

  return {
    ...baseMatch,
    prediction: computePredictionForCategory(baseMatch, strengthMap, category),
  };
}

function sanitizeLeague(raw: unknown): string {
  const league = String(raw || 'eng.1').trim();
  return ALLOWED_LEAGUES.has(league) ? league : 'eng.1';
}

function parseRecentGames(block: any) {
  const events = Array.isArray(block?.events) ? block.events : [];
  return events.map((ev: any) => ({
    id: String(ev?.id ?? ''),
    date: String(ev?.gameDate ?? ''),
    atVs: String(ev?.atVs ?? 'vs'),
    score: String(ev?.score ?? ''),
    result: String(ev?.gameResult ?? ''),
    opponentId: String(ev?.opponent?.id ?? ''),
    opponentName: String(ev?.opponent?.displayName ?? 'Opponent'),
    opponentAbbr: String(ev?.opponent?.abbreviation ?? 'OPP'),
    opponentLogo: String(ev?.opponentLogo ?? ev?.opponent?.logo ?? ''),
    leagueName: String(ev?.leagueAbbreviation ?? ev?.leagueName ?? ''),
  }));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '6mb' }));

  app.get('/api/football/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get('/api/app/runtime-config', (_req, res) => {
    const hasWelcomeImage =
      fs.existsSync(WELCOME_IMAGE_FILE) && fs.existsSync(WELCOME_IMAGE_META_FILE);
    let welcomeImageVersion = '';
    if (hasWelcomeImage) {
      try {
        const meta = JSON.parse(fs.readFileSync(WELCOME_IMAGE_META_FILE, 'utf8'));
        welcomeImageVersion = String(meta?.updatedAt || '');
      } catch {
        welcomeImageVersion = '';
      }
    }
    res.json({
      assistantEnabled: adminRuntimeConfig.assistantEnabled,
      assistantQuickPrompts: adminRuntimeConfig.assistantQuickPrompts,
      disabledLeagues: adminRuntimeConfig.disabledLeagues,
      welcomeImageEnabled: adminRuntimeConfig.welcomeImageEnabled,
      hasWelcomeImage,
      welcomeImageVersion,
      updatedAt: adminRuntimeConfig.updatedAt,
    });
  });

  app.get('/api/app/version', (_req, res) => {
    const releaseFile = path.join(TRACKED_DIR, 'app-release.json');
    let fileCfg: Record<string, unknown> = {};
    try {
      if (fs.existsSync(releaseFile)) {
        fileCfg = JSON.parse(fs.readFileSync(releaseFile, 'utf8')) || {};
      }
    } catch {
      fileCfg = {};
    }
    const version = String(
      process.env.LATEST_APK_VERSION || fileCfg.version || '',
    ).trim();
    const downloadUrl = String(
      process.env.LATEST_APK_DOWNLOAD_URL || fileCfg.downloadUrl || '',
    ).trim();
    if (!version || !downloadUrl) {
      return res.json({ available: false });
    }
    return res.json({
      available: true,
      version,
      title: String(fileCfg.title || `OVOBRIAN TECH FOOTBALL v${version}`),
      downloadUrl,
      releaseUrl: String(fileCfg.releaseUrl || downloadUrl),
      sizeLabel: fileCfg.sizeLabel ? String(fileCfg.sizeLabel) : null,
      summary: fileCfg.summary ? String(fileCfg.summary) : null,
      mandatory: Boolean(fileCfg.mandatory),
    });
  });

  app.get('/api/app/welcome-image', (_req, res) => {
    try {
      if (!fs.existsSync(WELCOME_IMAGE_FILE) || !fs.existsSync(WELCOME_IMAGE_META_FILE)) {
        return res.status(404).end();
      }
      const meta = JSON.parse(fs.readFileSync(WELCOME_IMAGE_META_FILE, 'utf8'));
      const mime = String(meta?.mimeType || '');
      if (mime !== 'image/png' && mime !== 'image/jpeg' && mime !== 'image/webp') {
        return res.status(404).end();
      }
      const buf = fs.readFileSync(WELCOME_IMAGE_FILE);
      res.setHeader('Content-Type', mime);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-cache');
      return res.send(buf);
    } catch {
      return res.status(404).end();
    }
  });

  function needsHalfTimeScore(tip: string): boolean {
    const clean = humanizeTipLabel(tip);
    return /Half\s+(Home|Away|Draw)/i.test(clean);
  }

  async function fetchFirstHalfScores(
    leagueCode: string,
    eventId: string,
    homeTeamId: string,
    awayTeamId: string,
  ): Promise<{ htHome?: number; htAway?: number }> {
    try {
      const sumUrl = `https://site.api.espn.com/apis/site/v2/sports/soccer/${leagueCode}/summary?event=${eventId}`;
      const sum = await fetchJsonCached(sumUrl);
      const events = Array.isArray(sum?.keyEvents) ? sum.keyEvents : [];
      let htHome = 0;
      let htAway = 0;
      let foundScoringEvents = false;
      for (const ev of events) {
        if (!ev?.scoringPlay) continue;
        foundScoringEvents = true;
        const periodNum = Number(ev?.period?.number ?? 0);
        const clockStr = String(ev?.clock?.displayValue ?? '');
        const baseMinute = parseInt(clockStr, 10);
        const isFirstHalf =
          periodNum === 1 || (!Number.isNaN(baseMinute) && baseMinute <= 45);
        if (!isFirstHalf) continue;
        const tId = String(ev?.team?.id ?? '');
        if (tId === homeTeamId) htHome += 1;
        else if (tId === awayTeamId) htAway += 1;
      }

      if (!foundScoringEvents) {
        const headerComps = Array.isArray(sum?.header?.competitions?.[0]?.competitors)
          ? sum.header.competitions[0].competitors
          : [];
        const hComp = headerComps.find((c: any) => String(c?.team?.id ?? c?.id) === homeTeamId);
        const aComp = headerComps.find((c: any) => String(c?.team?.id ?? c?.id) === awayTeamId);
        const hFirst = Number(hComp?.linescores?.[0]?.value ?? hComp?.linescores?.[0]?.displayValue);
        const aFirst = Number(aComp?.linescores?.[0]?.value ?? aComp?.linescores?.[0]?.displayValue);
        if (Number.isFinite(hFirst) && Number.isFinite(aFirst)) {
          return { htHome: hFirst, htAway: aFirst };
        }
      }

      return { htHome, htAway };
    } catch {
      return {};
    }
  }

  async function syncTrackedMatchesWithLiveEspn(
    prefetchedByLeagueEvent?: Map<string, any>,
  ): Promise<void> {
    const now = Date.now();
    let changed = false;

    const needsCheck: any[] = [];
    for (const [key, tracked] of trackedPredictionsMap.entries()) {
      if (tracked.status?.state === 'post') continue;

      const leKey = `${tracked.leagueCode}-${tracked.id}`;
      const freshFromBatch = prefetchedByLeagueEvent?.get(leKey);
      if (freshFromBatch) {
        const nextState = freshFromBatch.status?.state;
        if (
          nextState !== tracked.status?.state ||
          freshFromBatch.home?.score !== tracked.home?.score ||
          freshFromBatch.away?.score !== tracked.away?.score ||
          freshFromBatch.status?.shortDetail !== tracked.status?.shortDetail
        ) {
          let htScores: { htHome?: number; htAway?: number } = {};
          if (nextState === 'post' && needsHalfTimeScore(tracked.prediction.tip)) {
            htScores = await fetchFirstHalfScores(
              tracked.leagueCode,
              tracked.id,
              tracked.home.team.id,
              tracked.away.team.id,
            );
          }
          const outcome =
            nextState === 'post'
              ? evaluateTipOutcome(
                  tracked.prediction.tip,
                  Number(freshFromBatch.home.score),
                  Number(freshFromBatch.away.score),
                  htScores.htHome,
                  htScores.htAway,
                )
              : 'pending';
          trackedPredictionsMap.set(key, {
            ...freshFromBatch,
            category: tracked.category,
            prediction: {
              ...tracked.prediction,
              outcome,
            },
            predictedAt: tracked.predictedAt,
          });
          changed = true;
        }
        continue;
      }

      const kickoffMs = Date.parse(tracked.date || '');
      if (!Number.isNaN(kickoffMs) && kickoffMs <= now) {
        needsCheck.push(tracked);
      }
    }

    if (needsCheck.length > 0) {
      const datePairs = new Map<string, { code: string; dateStr: string }>();
      for (const m of needsCheck) {
        if (!ESPN_LEAGUE_CODES.has(m.leagueCode)) continue;
        const dt = new Date(m.date);
        if (Number.isNaN(dt.getTime())) continue;
        const dateStr = formatEspnDate(dt);
        datePairs.set(`${m.leagueCode}-${dateStr}`, { code: m.leagueCode, dateStr });
      }

      const scoreboardMap = new Map<string, any>();
      await Promise.allSettled(
        Array.from(datePairs.values()).map(async ({ code, dateStr }) => {
          const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${code}/scoreboard?dates=${dateStr}`;
          const json = await fetchJsonCached(url);
          const lName = String(json?.leagues?.[0]?.name ?? LEAGUE_NAMES[code] ?? code);
          const events = Array.isArray(json?.events) ? json.events : [];
          for (const ev of events) {
            const normalized = normalizeEvent(ev, code, lName);
            if (normalized.id) {
              scoreboardMap.set(`${code}-${normalized.id}`, normalized);
            }
          }
        }),
      );

      for (const tracked of needsCheck) {
        const key = trackedKey(
          sanitizeCategory(tracked.category),
          tracked.leagueCode,
          tracked.id,
        );
        let liveMatch = scoreboardMap.get(`${tracked.leagueCode}-${tracked.id}`);

        if (!liveMatch && Date.now() - Date.parse(tracked.date || '') > 90 * 60_000) {
          try {
            const sumUrl = `https://site.api.espn.com/apis/site/v2/sports/soccer/${tracked.leagueCode}/summary?event=${tracked.id}`;
            const sum = await fetchJsonCached(sumUrl);
            const headerComp = sum?.header?.competitions?.[0];
            if (headerComp) {
              liveMatch = normalizeEvent(
                {
                  id: tracked.id,
                  name:
                    headerComp?.competitors?.map((c: any) => c?.team?.displayName).join(' vs ') ||
                    tracked.name,
                  date: headerComp?.date || tracked.date,
                  competitions: [headerComp],
                  status: headerComp?.status,
                },
                tracked.leagueCode,
                sum?.header?.league?.name || tracked.leagueName,
              );
            }
          } catch {
            // Keep existing tracked record if provider is temporarily unreachable
          }
        }

        if (liveMatch) {
          const nextState = liveMatch.status?.state;
          let htScores: { htHome?: number; htAway?: number } = {};
          if (nextState === 'post' && needsHalfTimeScore(tracked.prediction.tip)) {
            htScores = await fetchFirstHalfScores(
              tracked.leagueCode,
              tracked.id,
              tracked.home.team.id,
              tracked.away.team.id,
            );
          }
          const outcome =
            nextState === 'post'
              ? evaluateTipOutcome(
                  tracked.prediction.tip,
                  Number(liveMatch.home.score),
                  Number(liveMatch.away.score),
                  htScores.htHome,
                  htScores.htAway,
                )
              : 'pending';
          if (
            nextState !== tracked.status?.state ||
            liveMatch.home?.score !== tracked.home?.score ||
            liveMatch.away?.score !== tracked.away?.score ||
            outcome !== tracked.prediction?.outcome
          ) {
            trackedPredictionsMap.set(key, {
              ...liveMatch,
              category: tracked.category,
              prediction: {
                ...tracked.prediction,
                outcome,
              },
              predictedAt: tracked.predictedAt,
            });
            changed = true;
          }
        }
      }
    }

    if (changed) {
      saveTrackedPredictionsToDisk();
    }
  }

  app.get('/api/football/calibration-status', (_req, res) => {
    const snapshots = getCsvCalibrationSummary();
    res.json({
      source: 'football-data.co.uk',
      leaguesTracked: ALL_LEAGUE_CODES.length,
      csvCalibratedLeagues: snapshots.length,
      totalCsvMatches: snapshots.reduce((sum, s) => sum + s.matchesCount, 0),
      snapshots,
    });
  });

  app.get('/api/football/fixtures', async (req, res) => {
    try {
      const leagueParam = String(req.query.league || 'eng.1');
      const mode = String(req.query.mode || 'upcoming');
      const categoryParam = String(req.query.category || 'daily-free-tips');
      const category = sanitizeCategory(categoryParam);

      const disabledSet = new Set(adminRuntimeConfig.disabledLeagues);
      const leaguesToFetch = (
        leagueParam === 'all'
          ? [...ALL_LEAGUE_CODES]
          : [sanitizeLeague(leagueParam)]
      ).filter((code) => leagueParam !== 'all' || !disabledSet.has(code));
      const leagueFilterSet = new Set(leaguesToFetch);

      // Winning History: ONLY genuinely tracked predicted matches + custom tips that have ended
      if (mode === 'results') {
        await syncTrackedMatchesWithLiveEspn();
        const trackedEnded = Array.from(trackedPredictionsMap.values()).map((m) =>
          applyAdminOverridesToMatch(m),
        );
        const customEnded = Array.from(adminCustomTipsMap.values())
          .filter((c) => c.state === 'post')
          .map((c) => customTipToMatch(c));

        const filteredHistory = [...trackedEnded, ...customEnded]
          .filter((m) => {
            if (m.hidden) return false;
            if (!leagueFilterSet.has(m.leagueCode) || m.status?.state !== 'post') {
              return false;
            }
            if (categoryParam !== 'all' && req.query.category) {
              return sanitizeCategory(m.category) === category;
            }
            return true;
          })
          .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));

        const historyLeagues = Array.from(new Set(filteredHistory.map((m) => m.leagueCode)));
        const strengthByHistoryLeague = new Map<string, Map<string, TeamStrength>>(
          await Promise.all(
            historyLeagues.map(async (code) => [code, await getLeagueStrengthMap(code)] as const),
          ),
        );
        const historyMatches = filteredHistory.map((m) =>
          enrichMatchAnalytics(m, strengthByHistoryLeague.get(m.leagueCode)),
        );
        return res.json({ matches: historyMatches });
      }

      let dateParams: string[] = [''];
      if (mode === 'upcoming') {
        dateParams = ['', ...getSingleDates(0, 7)];
      } else if (mode === 'boxscores') {
        dateParams = getSingleDates(-5, 0);
      } else if (mode === 'live') {
        dateParams = ['', ...getSingleDates(0, 0)];
      } else if (mode === 'tips') {
        dateParams = ['', ...getSingleDates(0, 7)];
      }

      const espnLeaguesToFetch = leaguesToFetch.filter((code) => ESPN_LEAGUE_CODES.has(code));
      const strengthEntries = await Promise.all(
        espnLeaguesToFetch.map(async (code) => [code, await getLeagueStrengthMap(code)] as const),
      );
      const strengthByLeague = new Map<string, Map<string, TeamStrength>>(strengthEntries);

      const requests: Array<{ code: string; dateStr: string }> = [];
      for (const code of espnLeaguesToFetch) {
        const useFastWindow =
          leagueParam === 'all' &&
          (mode === 'upcoming' || mode === 'tips') &&
          !CORE_LEAGUE_CODES.has(code);
        const perLeagueDates = useFastWindow ? [''] : dateParams;
        for (const dateStr of perLeagueDates) {
          requests.push({ code, dateStr });
        }
      }

      const settled = await Promise.allSettled(
        requests.map(async ({ code, dateStr }) => {
          const query = dateStr ? `?dates=${dateStr}` : '';
          const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${code}/scoreboard${query}`;
          const json = await fetchJsonCached(url);
          const lName = String(json?.leagues?.[0]?.name ?? LEAGUE_NAMES[code] ?? code);
          const events = Array.isArray(json?.events) ? json.events : [];
          const strengthMap = strengthByLeague.get(code);
          return events.map((ev: any) =>
            normalizeEvent(ev, code, lName, strengthMap, category),
          );
        }),
      );

      if (espnLeaguesToFetch.length > 0 && settled.every((r) => r.status === 'rejected')) {
        return res.status(502).json({
          error: 'Could not reach live football data provider. Please retry shortly.',
        });
      }

      const dedupedMap = new Map<string, any>();
      for (const result of settled) {
        if (result.status !== 'fulfilled') continue;
        for (const match of result.value) {
          if (!match.id) continue;
          dedupedMap.set(`${match.leagueCode}-${match.id}`, match);
        }
      }

      let matches = Array.from(dedupedMap.values());

      if (mode === 'tips') {
        let lockedNew = false;
        for (const match of matches) {
          if (lockPreMatchPredictionIfNew(match, category)) {
            lockedNew = true;
          }
        }
        if (lockedNew) {
          saveTrackedPredictionsToDisk();
        }
        await syncTrackedMatchesWithLiveEspn(dedupedMap);

        const trackedForScope = Array.from(trackedPredictionsMap.values())
          .map((m) => applyAdminOverridesToMatch(m))
          .filter(
            (m) =>
              leagueFilterSet.has(m.leagueCode) &&
              sanitizeCategory(m.category) === category,
          );

        const customForScope = Array.from(adminCustomTipsMap.values())
          .filter(
            (c) =>
              leagueFilterSet.has(c.leagueCode) &&
              sanitizeCategory(c.category) === category,
          )
          .map((c) => customTipToMatch(c));

        const combinedScope = [...customForScope, ...trackedForScope]
          .filter((m) => !m.hidden)
          .map((m) =>
            enrichMatchAnalytics(m, strengthByLeague.get(m.leagueCode), category),
          );
        const active = combinedScope
          .filter((m) => m.status?.state === 'pre' || m.status?.state === 'in')
          .sort((a, b) => {
            const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
            return pinDiff !== 0 ? pinDiff : Date.parse(a.date) - Date.parse(b.date);
          });
        const ended = combinedScope
          .filter((m) => m.status?.state === 'post')
          .sort((a, b) => {
            const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
            return pinDiff !== 0 ? pinDiff : Date.parse(b.date) - Date.parse(a.date);
          });
        matches = [...active, ...ended];
      } else if (mode === 'upcoming') {
        matches = matches
          .filter((m) => m.status.state === 'pre' || m.status.state === 'in')
          .map((m) =>
            enrichMatchAnalytics(
              applyAdminOverridesToMatch(
                trackedPredictionsMap.get(trackedKey(category, m.leagueCode, m.id)) ?? m,
                category,
              ),
              strengthByLeague.get(m.leagueCode),
              category,
            ),
          )
          .filter((m) => !m.hidden)
          .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
      } else if (mode === 'boxscores') {
        matches = matches
          .filter((m) => m.status.state === 'post')
          .map((m) => enrichMatchAnalytics(m, strengthByLeague.get(m.leagueCode), category))
          .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
      } else if (mode === 'live') {
        const rankOrder: Record<string, number> = { in: 0, pre: 1, post: 2 };
        matches = matches
          .map((m) =>
            enrichMatchAnalytics(
              applyAdminOverridesToMatch(
                trackedPredictionsMap.get(trackedKey(category, m.leagueCode, m.id)) ?? m,
                category,
              ),
              strengthByLeague.get(m.leagueCode),
              category,
            ),
          )
          .filter((m) => !m.hidden)
          .sort((a, b) => {
            const diff = (rankOrder[a.status.state] ?? 1) - (rankOrder[b.status.state] ?? 1);
            return diff !== 0 ? diff : Date.parse(a.date) - Date.parse(b.date);
          });
      }

      return res.json({ matches: annotateOddsMovementForMatches(matches) });
    } catch (err: any) {
      return res.status(500).json({
        error: err?.message || 'Failed to load football fixtures.',
      });
    }
  });

  app.get('/api/football/cs-results', async (req, res) => {
    try {
      const leagueParam = String(req.query.league || 'all');
      const disabledSet = new Set(adminRuntimeConfig.disabledLeagues);
      const leaguesToFetch = (
        leagueParam === 'all'
          ? [...ALL_LEAGUE_CODES]
          : [sanitizeLeague(leagueParam)]
      ).filter((code) => leagueParam !== 'all' || !disabledSet.has(code));
      const leagueFilterSet = new Set(leaguesToFetch);

      await syncTrackedMatchesWithLiveEspn();

      const espnLeagues = leaguesToFetch.filter((code) => ESPN_LEAGUE_CODES.has(code));
      const strengthEntries = await Promise.all(
        espnLeagues.map(async (code) => [code, await getLeagueStrengthMap(code)] as const),
      );
      const strengthByLeague = new Map<string, Map<string, TeamStrength>>(strengthEntries);

      const trackedEnded = Array.from(trackedPredictionsMap.values())
        .map((m) => applyAdminOverridesToMatch(m))
        .filter(
          (m) =>
            !m.hidden &&
            leagueFilterSet.has(m.leagueCode) &&
            sanitizeCategory(m.category) === 'fixed-cs-vip' &&
            m.status?.state === 'post',
        );

      const customEnded = Array.from(adminCustomTipsMap.values())
        .filter(
          (c) =>
            !c.hidden &&
            leagueFilterSet.has(c.leagueCode) &&
            sanitizeCategory(c.category) === 'fixed-cs-vip' &&
            c.state === 'post',
        )
        .map((c) => customTipToMatch(c));

      const trackedResults = [...customEnded, ...trackedEnded]
        .map((m) => enrichCsMatch(m, strengthByLeague.get(m.leagueCode)))
        .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));

      const seenIds = new Set(trackedResults.map((m) => `${m.leagueCode}-${m.id}`));

      const recentDates = getSingleDates(-4, 0);
      const recentRequests: Array<{ code: string; dateStr: string }> = [];
      for (const code of espnLeagues) {
        for (const dateStr of recentDates) {
          recentRequests.push({ code, dateStr });
        }
      }

      const settledRecent = await Promise.allSettled(
        recentRequests.map(async ({ code, dateStr }) => {
          const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${code}/scoreboard?dates=${dateStr}`;
          const json = await fetchJsonCached(url);
          const lName = String(json?.leagues?.[0]?.name ?? LEAGUE_NAMES[code] ?? code);
          const events = Array.isArray(json?.events) ? json.events : [];
          const strengthMap = strengthByLeague.get(code);
          return events.map((ev: any) =>
            normalizeEvent(ev, code, lName, strengthMap, 'fixed-cs-vip'),
          );
        }),
      );

      const recentMap = new Map<string, any>();
      for (const r of settledRecent) {
        if (r.status !== 'fulfilled') continue;
        for (const match of r.value) {
          if (!match.id || match.status?.state !== 'post') continue;
          const leKey = `${match.leagueCode}-${match.id}`;
          if (seenIds.has(leKey)) continue;
          const withOverrides = applyAdminOverridesToMatch(match, 'fixed-cs-vip');
          if (withOverrides.hidden) continue;
          const evaluatedOutcome = evaluateTipOutcome(
            withOverrides.prediction.tip,
            Number(withOverrides.home.score),
            Number(withOverrides.away.score),
          );
          const enriched = enrichCsMatch(
            {
              ...withOverrides,
              prediction: {
                ...withOverrides.prediction,
                outcome: evaluatedOutcome,
              },
            },
            strengthByLeague.get(withOverrides.leagueCode),
          );
          recentMap.set(leKey, enriched);
        }
      }

      const recentFinalScores = Array.from(recentMap.values())
        .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
        .slice(0, 60);

      const allAnalyzed = [...trackedResults, ...recentFinalScores];
      let exactHits = 0;
      let backupHits = 0;
      let outcomeHits = 0;
      let closeCalls = 0;
      let sumXg = 0;
      let xgCount = 0;
      let sumActualGoals = 0;
      const scoreCounts = new Map<string, number>();

      for (const item of allAnalyzed) {
        const verdict = item?.prediction?.csInsight?.verdict;
        if (verdict === 'exact_hit') exactHits += 1;
        else if (verdict === 'alt_hit') backupHits += 1;
        else if (verdict === 'goal_close') closeCalls += 1;
        if (item?.prediction?.csInsight?.outcomeMatched) outcomeHits += 1;

        if (typeof item?.prediction?.expectedGoals === 'number') {
          sumXg += item.prediction.expectedGoals;
          xgCount += 1;
        }
        const h = Number(item?.home?.score);
        const a = Number(item?.away?.score);
        if (!Number.isNaN(h) && !Number.isNaN(a)) {
          sumActualGoals += h + a;
          const sc = `${h}-${a}`;
          scoreCounts.set(sc, (scoreCounts.get(sc) || 0) + 1);
        }
      }

      const totalSettled = allAnalyzed.length;
      const topScorelines = Array.from(scoreCounts.entries())
        .map(([score, count]) => ({ score, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 4);

      return res.json({
        trackedResults,
        recentFinalScores,
        summary: {
          totalSettled,
          trackedCount: trackedResults.length,
          exactHits,
          backupHits,
          outcomeHits,
          closeCalls,
          hitRatePct:
            totalSettled > 0 ? Math.round(((exactHits + backupHits) / totalSettled) * 100) : 0,
          outcomeRatePct: totalSettled > 0 ? Math.round((outcomeHits / totalSettled) * 100) : 0,
          avgExpectedGoals: xgCount > 0 ? Number((sumXg / xgCount).toFixed(2)) : 0,
          avgActualGoals: totalSettled > 0 ? Number((sumActualGoals / totalSettled).toFixed(2)) : 0,
          topScorelines,
        },
      });
    } catch (err: any) {
      return res.status(500).json({
        error: err?.message || 'Failed to load exact score results.',
      });
    }
  });

  app.get('/api/football/summary', async (req, res) => {
    try {
      const league = sanitizeLeague(req.query.league);
      const eventId = String(req.query.eventId || '').replace(/[^0-9]/g, '');
      if (!eventId) {
        return res.status(400).json({ error: 'A valid eventId is required.' });
      }

      const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${league}/summary?event=${eventId}`;
      const [sum, strengthMap] = await Promise.all([
        fetchJsonCached(url),
        getLeagueStrengthMap(league),
      ]);

      const headerComp = sum?.header?.competitions?.[0];
      const headerEvent = {
        id: eventId,
        name: headerComp?.competitors?.map((c: any) => c?.team?.displayName).join(' vs ') || '',
        date: headerComp?.date || '',
        competitions: headerComp ? [headerComp] : [],
        status: headerComp?.status,
      };
      const match = normalizeEvent(headerEvent, league, sum?.header?.league?.name, strengthMap);

      const boxTeams = Array.isArray(sum?.boxscore?.teams) ? sum.boxscore.teams : [];
      const homeBox =
        boxTeams.find((t: any) => String(t?.team?.id) === match.home.team.id) ?? boxTeams[0];
      const awayBox =
        boxTeams.find((t: any) => String(t?.team?.id) === match.away.team.id) ?? boxTeams[1];

      const desiredStats = [
        { name: 'possessionPct', label: 'Possession %' },
        { name: 'totalShots', label: 'Total Shots' },
        { name: 'shotsOnTarget', label: 'Shots on Target' },
        { name: 'wonCorners', label: 'Corner Kicks' },
        { name: 'foulsCommitted', label: 'Fouls Committed' },
        { name: 'accuratePasses', label: 'Accurate Passes' },
        { name: 'passPct', label: 'Pass Accuracy %' },
        { name: 'effectiveTackles', label: 'Tackles Won' },
        { name: 'saves', label: 'Goalkeeper Saves' },
        { name: 'yellowCards', label: 'Yellow Cards' },
        { name: 'redCards', label: 'Red Cards' },
        { name: 'offsides', label: 'Offsides' },
      ];

      const homeStatsMap = new Map<string, string>();
      const awayStatsMap = new Map<string, string>();
      for (const s of homeBox?.statistics ?? []) {
        homeStatsMap.set(String(s.name), String(s.displayValue));
      }
      for (const s of awayBox?.statistics ?? []) {
        awayStatsMap.set(String(s.name), String(s.displayValue));
      }

      const stats = desiredStats
        .filter((d) => homeStatsMap.has(d.name) || awayStatsMap.has(d.name))
        .map((d) => ({
          name: d.name,
          label: d.label,
          homeValue: homeStatsMap.get(d.name) ?? '0',
          awayValue: awayStatsMap.get(d.name) ?? '0',
        }));

      const keyEvents = Array.isArray(sum?.keyEvents)
        ? sum.keyEvents
            .filter((e: any) => e?.scoringPlay || e?.type?.type === 'yellow-card' || e?.type?.type === 'red-card')
            .map((e: any) => ({
              id: String(e?.id ?? ''),
              type: String(e?.type?.text ?? e?.type?.type ?? ''),
              clock: String(e?.clock?.displayValue ?? ''),
              text: String(e?.text ?? ''),
              shortText: String(e?.shortText ?? e?.type?.text ?? ''),
              scoringPlay: Boolean(e?.scoringPlay),
              teamId: e?.team?.id ? String(e.team.id) : undefined,
              teamName: e?.team?.displayName ? String(e.team.displayName) : undefined,
            }))
        : [];

      const lastFiveBlocks = Array.isArray(sum?.lastFiveGames) ? sum.lastFiveGames : [];
      const homeBlock = lastFiveBlocks.find(
        (b: any) => String(b?.team?.id) === match.home.team.id,
      ) ?? lastFiveBlocks[0];
      const awayBlock = lastFiveBlocks.find(
        (b: any) => String(b?.team?.id) === match.away.team.id,
      ) ?? lastFiveBlocks[1];

      return res.json({
        match,
        stats,
        keyEvents,
        homeLastFive: parseRecentGames(homeBlock),
        awayLastFive: parseRecentGames(awayBlock),
      });
    } catch (err: any) {
      return res.status(500).json({
        error: err?.message || 'Failed to load match summary.',
      });
    }
  });

  app.get('/api/football/match-center', async (req, res) => {
    try {
      const league = sanitizeLeague(req.query.league);
      const eventId = String(req.query.eventId || '').replace(/[^0-9]/g, '');
      if (!eventId) {
        return res.status(400).json({ error: 'A valid eventId is required.' });
      }

      const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${league}/summary?event=${eventId}`;
      const [sum, strengthMap] = await Promise.all([
        fetchJsonCachedWithTtl(url, LIVE_CACHE_TTL_MS),
        getLeagueStrengthMap(league),
      ]);

      const headerComp = sum?.header?.competitions?.[0];
      const headerEvent = {
        id: eventId,
        name: headerComp?.competitors?.map((c: any) => c?.team?.displayName).join(' vs ') || '',
        date: headerComp?.date || '',
        competitions: headerComp ? [headerComp] : [],
        status: headerComp?.status,
      };
      const match = normalizeEvent(headerEvent, league, sum?.header?.league?.name, strengthMap);

      const boxTeams = Array.isArray(sum?.boxscore?.teams) ? sum.boxscore.teams : [];
      const homeBox =
        boxTeams.find((t: any) => String(t?.team?.id) === match.home.team.id) ?? boxTeams[0];
      const awayBox =
        boxTeams.find((t: any) => String(t?.team?.id) === match.away.team.id) ?? boxTeams[1];

      const desiredStats = [
        { name: 'possessionPct', label: 'Possession %' },
        { name: 'totalShots', label: 'Total Shots' },
        { name: 'shotsOnTarget', label: 'Shots on Target' },
        { name: 'wonCorners', label: 'Corner Kicks' },
        { name: 'foulsCommitted', label: 'Fouls Committed' },
        { name: 'passPct', label: 'Pass Accuracy %' },
        { name: 'saves', label: 'Saves' },
        { name: 'yellowCards', label: 'Yellow Cards' },
        { name: 'redCards', label: 'Red Cards' },
        { name: 'offsides', label: 'Offsides' },
      ];
      const homeStatsMap = new Map<string, string>();
      const awayStatsMap = new Map<string, string>();
      for (const s of homeBox?.statistics ?? []) {
        homeStatsMap.set(String(s.name), String(s.displayValue));
      }
      for (const s of awayBox?.statistics ?? []) {
        awayStatsMap.set(String(s.name), String(s.displayValue));
      }
      const stats = desiredStats
        .filter((d) => homeStatsMap.has(d.name) || awayStatsMap.has(d.name))
        .map((d) => ({
          name: d.name,
          label: d.label,
          homeValue: homeStatsMap.get(d.name) ?? '0',
          awayValue: awayStatsMap.get(d.name) ?? '0',
        }));

      const keyEvents = Array.isArray(sum?.keyEvents)
        ? sum.keyEvents
            .map((e: any) => ({
              id: String(e?.id ?? ''),
              type: String(e?.type?.text ?? e?.type?.type ?? 'Moment'),
              clock: String(e?.clock?.displayValue ?? ''),
              text: String(e?.text ?? ''),
              shortText: String(e?.shortText ?? e?.type?.text ?? ''),
              scoringPlay: Boolean(e?.scoringPlay),
              teamId: e?.team?.id ? String(e.team.id) : undefined,
              teamName: e?.team?.displayName ? String(e.team.displayName) : undefined,
            }))
            .filter((e: any) => Boolean(e.text || e.shortText))
            .slice(-40)
            .reverse()
        : [];

      const commentary = Array.isArray(sum?.commentary)
        ? sum.commentary
            .map((c: any, idx: number) => ({
              id: String(c?.sequence ?? idx),
              clock: String(c?.time?.displayValue ?? ''),
              text: String(c?.text ?? '').trim(),
              playType: String(c?.play?.type?.text ?? ''),
            }))
            .filter((c: any) => Boolean(c.text))
            .slice(-80)
            .reverse()
        : [];

      const rawBroadcasts = [
        ...(Array.isArray(headerComp?.broadcasts) ? headerComp.broadcasts : []),
        ...(Array.isArray(sum?.broadcasts) ? sum.broadcasts : []),
      ];
      const seenBroadcasts = new Set<string>();
      const broadcasts: Array<{ name: string; type: string; region: string }> = [];
      for (const b of rawBroadcasts) {
        const name = String(b?.media?.shortName || (Array.isArray(b?.names) ? b.names[0] : '') || '').trim();
        if (!name) continue;
        const type = String(b?.type?.shortName || b?.market || 'TV').trim();
        const region = String(b?.region || 'US').toUpperCase();
        const dedupeKey = `${name.toLowerCase()}-${type.toLowerCase()}`;
        if (seenBroadcasts.has(dedupeKey)) continue;
        seenBroadcasts.add(dedupeKey);
        broadcasts.push({ name, type, region });
      }

      const videos = Array.isArray(sum?.videos)
        ? sum.videos
            .map((v: any) => {
              const rawUrl = String(v?.links?.web?.href || v?.links?.source?.href || '').trim();
              if (!rawUrl.startsWith('https://')) return null;
              const thumb = String(v?.thumbnail || '').trim();
              return {
                id: String(v?.id ?? rawUrl),
                headline: String(v?.headline || v?.title || 'Official Match Clip').slice(0, 140),
                duration: String(v?.duration || ''),
                thumbnail: thumb.startsWith('https://') ? thumb : '',
                url: rawUrl,
              };
            })
            .filter(Boolean)
            .slice(0, 6)
        : [];

      const officialHighlights = buildOfficialHighlightLinks(
        league,
        match.leagueName,
        match.home.team.shortName || match.home.team.name,
        match.away.team.shortName || match.away.team.name,
      );

      const legalBroadcasters = getLegalBroadcastersForLeague(league);

      return res.json({
        match,
        stats,
        keyEvents,
        commentary,
        broadcasts,
        videos,
        officialHighlights,
        legalBroadcasters,
        fetchedAtIso: new Date().toISOString(),
      });
    } catch (err: any) {
      return res.status(500).json({
        error: err?.message || 'Failed to load Live Match Center.',
      });
    }
  });

  app.get('/api/football/analysis', async (req, res) => {
    try {
      const league = sanitizeLeague(req.query.league);
      const eventId = String(req.query.eventId || '').replace(/[^0-9]/g, '');
      if (!eventId) {
        return res.status(400).json({ error: 'A valid eventId is required.' });
      }

      const sumUrl = `https://site.api.espn.com/apis/site/v2/sports/soccer/${league}/summary?event=${eventId}`;
      const [sum, strengthMap] = await Promise.all([
        fetchJsonCached(sumUrl),
        getLeagueStrengthMap(league),
      ]);

      const headerComp = sum?.header?.competitions?.[0];
      const headerEvent = {
        id: eventId,
        name: headerComp?.competitors?.map((c: any) => c?.team?.displayName).join(' vs ') || '',
        date: headerComp?.date || '',
        competitions: headerComp ? [headerComp] : [],
        status: headerComp?.status,
      };
      const match = normalizeEvent(headerEvent, league, sum?.header?.league?.name, strengthMap);

      const homeTeamId = String(match.home.team.id || '').replace(/[^0-9]/g, '');
      const awayTeamId = String(match.away.team.id || '').replace(/[^0-9]/g, '');

      const [homeSched, awaySched, walkForward] = await Promise.all([
        homeTeamId
          ? fetchJsonCached(
              `https://site.api.espn.com/apis/site/v2/sports/soccer/${league}/teams/${homeTeamId}/schedule`,
            ).catch(() => null)
          : Promise.resolve(null),
        awayTeamId
          ? fetchJsonCached(
              `https://site.api.espn.com/apis/site/v2/sports/soccer/${league}/teams/${awayTeamId}/schedule`,
            ).catch(() => null)
          : Promise.resolve(null),
        getWalkForwardHistoricalBacktest().catch(() => ({
          trackedMatches: [],
          mlSamples: [],
          generatedAt: new Date().toISOString(),
        })),
      ]);

      const extractRecentCompletedIds = (schedJson: any): string[] => {
        const evs = Array.isArray(schedJson?.events) ? schedJson.events : [];
        return evs
          .filter((ev: any) => {
            const st = ev?.competitions?.[0]?.status?.type;
            return st?.state === 'post' || st?.completed === true;
          })
          .sort((a: any, b: any) => Date.parse(b?.date || '') - Date.parse(a?.date || ''))
          .slice(0, 5)
          .map((ev: any) => String(ev?.id || ''))
          .filter(Boolean);
      };

      const externalInsights = await fetchExternalProviderInsights({
        leagueCode: league,
        homeTeamId,
        awayTeamId,
        homeTeamName: match.home.team.name || match.home.team.shortName,
        awayTeamName: match.away.team.name || match.away.team.shortName,
        matchDateIso: match.date,
        summaryJson: sum,
        homeRecentEventIds: extractRecentCompletedIds(homeSched),
        awayRecentEventIds: extractRecentCompletedIds(awaySched),
      });

      const mlSamples: MlTrainingSample[] = [...walkForward.mlSamples];
      for (const m of trackedPredictionsMap.values()) {
        if (m?.status?.state !== 'post') continue;
        const h = Number(m?.home?.score);
        const a = Number(m?.away?.score);
        const probs = m?.prediction?.probabilities;
        const dtMs = Date.parse(m?.date || '');
        if (!Number.isNaN(h) && !Number.isNaN(a) && !Number.isNaN(dtMs) && probs) {
          const ph = Math.max(0.02, probs.home / 100);
          const pa = Math.max(0.02, probs.away / 100);
          mlSamples.push({
            dateMs: dtMs,
            features: [
              (ph - pa) * 2.0,
              (ph - 0.33) * 1.5,
              (pa - 0.33) * 1.5,
              (Number(m?.prediction?.expectedGoals ?? 2.5) - 2.5) * 0.5,
              1.0,
            ],
            outcomeClass: h > a ? 0 : h === a ? 1 : 2,
          });
        }
      }
      const mlModel = trainChronologicalSoftmaxModel(mlSamples);

      const analysis = buildFullDeepAnalysis({
        match,
        summaryJson: sum,
        homeScheduleJson: homeSched,
        awayScheduleJson: awaySched,
        strengthMap,
        externalInsights,
        mlModel,
      });

      return res.json({ match, analysis });
    } catch (err: any) {
      return res.status(500).json({
        error: err?.message || 'Failed to compute deep match analysis.',
      });
    }
  });

  app.get('/api/football/best-matches', async (req, res) => {
    try {
      const leagueParam = String(req.query.league || 'all');
      const disabledSet = new Set(adminRuntimeConfig.disabledLeagues);
      const leaguesToFetch = (
        leagueParam === 'all'
          ? [...ALL_LEAGUE_CODES]
          : [sanitizeLeague(leagueParam)]
      ).filter((code) => ESPN_LEAGUE_CODES.has(code) && (leagueParam !== 'all' || !disabledSet.has(code)));

      const dateParams = ['', ...getSingleDates(0, 7)];
      const strengthEntries = await Promise.all(
        leaguesToFetch.map(async (code) => [code, await getLeagueStrengthMap(code)] as const),
      );
      const strengthByLeague = new Map<string, Map<string, TeamStrength>>(strengthEntries);

      const requests: Array<{ code: string; dateStr: string }> = [];
      for (const code of leaguesToFetch) {
        for (const dateStr of dateParams) {
          requests.push({ code, dateStr });
        }
      }

      const settled = await Promise.allSettled(
        requests.map(async ({ code, dateStr }) => {
          const query = dateStr ? `?dates=${dateStr}` : '';
          const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${code}/scoreboard${query}`;
          const json = await fetchJsonCached(url);
          const lName = String(json?.leagues?.[0]?.name ?? LEAGUE_NAMES[code] ?? code);
          const events = Array.isArray(json?.events) ? json.events : [];
          const strengthMap = strengthByLeague.get(code);
          return events.map((ev: any) =>
            normalizeEvent(ev, code, lName, strengthMap, 'daily-free-tips'),
          );
        }),
      );

      const deduped = new Map<string, any>();
      for (const r of settled) {
        if (r.status !== 'fulfilled') continue;
        for (const m of r.value) {
          if (!m.id || m.status?.state === 'post') continue;
          const withOv = applyAdminOverridesToMatch(m, 'daily-free-tips');
          if (withOv.hidden) continue;
          deduped.set(`${withOv.leagueCode}-${withOv.id}`, withOv);
        }
      }

      const candidates = Array.from(deduped.values());
      const scored = candidates.map((m) => {
        const sMap = strengthByLeague.get(m.leagueCode);
        const model = computeMatchPoissonModel(m, sMap);
        const hStr = sMap?.get(m.home.team.id);
        const aStr = sMap?.get(m.away.team.id);
        const minGp = Math.min(hStr?.gamesPlayed ?? 0, aStr?.gamesPlayed ?? 0);
        const eligible =
          model.confidenceLabel !== 'Insufficient evidence' &&
          model.dataCompletenessPct >= 52 &&
          model.modelAgreementPct >= 62;
        return {
          match: enrichMatchAnalytics(m, sMap, 'daily-free-tips'),
          smartScore: model.smartScore,
          eligible,
          dataCompletenessPct: model.dataCompletenessPct,
          modelAgreementPct: model.modelAgreementPct,
          confidenceLabel: model.confidenceLabel,
          minGamesPlayed: minGp,
        };
      });

      const bestMatches = scored
        .filter((s) => s.eligible)
        .sort((a, b) => b.smartScore - a.smartScore)
        .slice(0, 18)
        .map((s) => ({
          ...s.match,
          smartAnalysis: {
            smartScore: s.smartScore,
            dataCompletenessPct: s.dataCompletenessPct,
            modelAgreementPct: s.modelAgreementPct,
            confidenceLabel: s.confidenceLabel,
            minGamesPlayed: s.minGamesPlayed,
          },
        }));

      const insufficientCount = scored.filter((s) => !s.eligible).length;

      return res.json({
        bestMatches,
        totalAnalysed: scored.length,
        insufficientCount,
        disclaimer:
          'Ranked strictly by verified data completeness, multi-model agreement, and statistical consistency rather than club reputation or odds. Model assessments are probabilistic and never guaranteed.',
        generatedAt: new Date().toISOString(),
      });
    } catch (err: any) {
      return res.status(500).json({
        error: err?.message || 'Failed to evaluate best analysed matches.',
      });
    }
  });

  app.get('/api/football/model-performance', async (_req, res) => {
    try {
      const [_, walkForward] = await Promise.all([
        syncTrackedMatchesWithLiveEspn(),
        getWalkForwardHistoricalBacktest().catch(() => ({
          trackedMatches: [],
          mlSamples: [],
          generatedAt: new Date().toISOString(),
        })),
      ]);
      const allTracked = Array.from(trackedPredictionsMap.values()).map((m) =>
        applyAdminOverridesToMatch(m),
      );
      const performance = buildBacktestPerformanceSummary([
        ...walkForward.trackedMatches,
        ...allTracked,
      ]);
      const providers = getProviderStatuses();
      return res.json({ performance, providers });
    } catch (err: any) {
      return res.status(500).json({
        error: err?.message || 'Failed to compute model performance metrics.',
      });
    }
  });

  function computeLiveTipStatus(
    tip: string,
    homeScore: number,
    awayScore: number,
    state: 'pre' | 'in' | 'post',
  ): {
    status: 'on_track' | 'needs_swing' | 'settled_won' | 'settled_lost' | 'pre_match';
    label: string;
  } {
    if (state === 'pre') {
      return { status: 'pre_match', label: 'Pre-Match' };
    }
    if (state === 'post') {
      const won = evaluateTipOutcome(tip, homeScore, awayScore) === 'won';
      return {
        status: won ? 'settled_won' : 'settled_lost',
        label: won ? 'Settled Won' : 'Settled Lost',
      };
    }

    const total = homeScore + awayScore;
    let onTrack = false;
    const norm = String(tip || '');
    if (norm === 'TIP: Home Win') onTrack = homeScore > awayScore;
    else if (norm === 'TIP: Away Win') onTrack = awayScore > homeScore;
    else if (norm === 'TIP: Draw') onTrack = homeScore === awayScore;
    else if (norm === 'TIP: Home or Draw') onTrack = homeScore >= awayScore;
    else if (norm === 'TIP: Away or Draw') onTrack = awayScore >= homeScore;
    else if (norm === 'TIP: Over 1.5 Goals') onTrack = total >= 2;
    else if (norm === 'TIP: Over 2.5 Goals') onTrack = total >= 3;
    else if (norm === 'TIP: Under 2.5 Goals') onTrack = total <= 2;
    else if (norm === 'TIP: Under 3.5 Goals') onTrack = total <= 3;
    else if (norm === 'TIP: Both Score (Yes)' || norm === 'TIP: BTTS Yes') {
      onTrack = homeScore >= 1 && awayScore >= 1;
    } else if (norm === 'TIP: BTTS No' || norm === 'TIP: Both Teams Score (No)') {
      onTrack = homeScore === 0 || awayScore === 0;
    } else {
      onTrack = evaluateTipOutcome(tip, homeScore, awayScore) === 'won';
    }

    return onTrack
      ? { status: 'on_track', label: 'On Track Live' }
      : { status: 'needs_swing', label: 'Needs Swing' };
  }

  function parseStatPair(
    homeMap: Map<string, string>,
    awayMap: Map<string, string>,
    key: string,
  ): { home: number; away: number } | null {
    const hRaw = homeMap.get(key);
    const aRaw = awayMap.get(key);
    if (hRaw === undefined && aRaw === undefined) return null;
    const hVal = Number.parseFloat(String(hRaw ?? '0').replace('%', ''));
    const aVal = Number.parseFloat(String(aRaw ?? '0').replace('%', ''));
    if (!Number.isFinite(hVal) && !Number.isFinite(aVal)) return null;
    return {
      home: Number.isFinite(hVal) ? hVal : 0,
      away: Number.isFinite(aVal) ? aVal : 0,
    };
  }

  function buildLiveMomentum(
    homeMap: Map<string, string>,
    awayMap: Map<string, string>,
    homeName: string,
    awayName: string,
    isLive: boolean,
  ) {
    const possession = parseStatPair(homeMap, awayMap, 'possessionPct');
    const totalShots = parseStatPair(homeMap, awayMap, 'totalShots');
    const shotsOnTarget = parseStatPair(homeMap, awayMap, 'shotsOnTarget');
    const corners = parseStatPair(homeMap, awayMap, 'wonCorners');
    const fouls = parseStatPair(homeMap, awayMap, 'foulsCommitted');
    const yellowCards = parseStatPair(homeMap, awayMap, 'yellowCards');
    const redCards = parseStatPair(homeMap, awayMap, 'redCards');

    const hasAttackStats =
      Boolean(shotsOnTarget) || Boolean(totalShots) || Boolean(corners) || Boolean(possession);

    if (!hasAttackStats) {
      return {
        dataAvailable: false,
        homePct: 50,
        awayPct: 50,
        dominantSide: 'balanced' as const,
        pressureLabel: isLive
          ? 'Live Score Active · Live Boxscore Pending'
          : 'Match Stats Pending',
        possession: null,
        shots: null,
        corners: null,
        fouls,
        yellowCards,
        redCards,
      };
    }

    let weightedHome = 0;
    let totalWeights = 0;

    if (shotsOnTarget && shotsOnTarget.home + shotsOnTarget.away > 0) {
      weightedHome += 0.4 * (shotsOnTarget.home / (shotsOnTarget.home + shotsOnTarget.away));
      totalWeights += 0.4;
    }
    if (totalShots && totalShots.home + totalShots.away > 0) {
      weightedHome += 0.25 * (totalShots.home / (totalShots.home + totalShots.away));
      totalWeights += 0.25;
    }
    if (corners && corners.home + corners.away > 0) {
      weightedHome += 0.2 * (corners.home / (corners.home + corners.away));
      totalWeights += 0.2;
    }
    if (possession && possession.home + possession.away > 0) {
      weightedHome += 0.15 * (possession.home / (possession.home + possession.away));
      totalWeights += 0.15;
    }

    const homeRatio = totalWeights > 0 ? weightedHome / totalWeights : 0.5;
    const homePct = Math.max(12, Math.min(88, Math.round(homeRatio * 100)));
    const awayPct = 100 - homePct;
    const dominantSide: 'home' | 'away' | 'balanced' =
      homePct >= 57 ? 'home' : awayPct >= 57 ? 'away' : 'balanced';

    const pressureLabel =
      dominantSide === 'home'
        ? `${homeName} Controlling Tempo`
        : dominantSide === 'away'
          ? `${awayName} Pressing Forward`
          : 'Balanced Momentum';

    return {
      dataAvailable: true,
      homePct,
      awayPct,
      dominantSide,
      pressureLabel,
      possession,
      shots:
        totalShots || shotsOnTarget
          ? {
              homeTotal: totalShots?.home ?? 0,
              awayTotal: totalShots?.away ?? 0,
              homeOnTarget: shotsOnTarget?.home ?? 0,
              awayOnTarget: shotsOnTarget?.away ?? 0,
            }
          : null,
      corners,
      fouls,
      yellowCards,
      redCards,
    };
  }

  app.get('/api/football/live-tracker', async (req, res) => {
    try {
      const leagueParam = String(req.query.league || 'all');
      const disabledSet = new Set(adminRuntimeConfig.disabledLeagues);
      const leaguesToFetch = (
        leagueParam === 'all'
          ? [...ALL_LEAGUE_CODES]
          : [sanitizeLeague(leagueParam)]
      ).filter((code) => ESPN_LEAGUE_CODES.has(code) && (leagueParam !== 'all' || !disabledSet.has(code)));

      const todayDates = Array.from(new Set(['', ...getSingleDates(0, 0)]));
      const strengthEntries = await Promise.all(
        leaguesToFetch.map(async (code) => [code, await getLeagueStrengthMap(code)] as const),
      );
      const strengthByLeague = new Map<string, Map<string, TeamStrength>>(strengthEntries);

      const boardRequests: Array<{ code: string; dateStr: string }> = [];
      for (const code of leaguesToFetch) {
        for (const dateStr of todayDates) {
          boardRequests.push({ code, dateStr });
        }
      }

      const settled = await Promise.allSettled(
        boardRequests.map(async ({ code, dateStr }) => {
          const query = dateStr ? `?dates=${dateStr}` : '';
          const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${code}/scoreboard${query}`;
          const json = await fetchJsonCachedWithTtl(url, LIVE_CACHE_TTL_MS);
          const lName = String(json?.leagues?.[0]?.name ?? LEAGUE_NAMES[code] ?? code);
          const events = Array.isArray(json?.events) ? json.events : [];
          const strengthMap = strengthByLeague.get(code);
          return events.map((ev: any) =>
            normalizeEvent(ev, code, lName, strengthMap, 'daily-free-tips'),
          );
        }),
      );

      const deduped = new Map<string, any>();
      for (const r of settled) {
        if (r.status !== 'fulfilled') continue;
        for (const m of r.value) {
          if (!m?.id) continue;
          const withOverrides = applyAdminOverridesToMatch(
            trackedPredictionsMap.get(trackedKey('daily-free-tips', m.leagueCode, m.id)) ?? m,
            'daily-free-tips',
          );
          if (withOverrides.hidden) continue;
          const enriched = enrichMatchAnalytics(
            withOverrides,
            strengthByLeague.get(m.leagueCode),
            'daily-free-tips',
          );
          deduped.set(`${m.leagueCode}-${m.id}`, enriched);
        }
      }

      const allToday = Array.from(deduped.values());
      const liveRaw = allToday.filter((m) => m.status?.state === 'in').slice(0, 16);

      const liveMatches = await Promise.all(
        liveRaw.map(async (m) => {
          const homeStatsMap = new Map<string, string>();
          const awayStatsMap = new Map<string, string>();
          for (const s of m.home?.statistics ?? []) {
            homeStatsMap.set(String(s.name), String(s.displayValue));
          }
          for (const s of m.away?.statistics ?? []) {
            awayStatsMap.set(String(s.name), String(s.displayValue));
          }

          let recentEvents: any[] = [];
          try {
            const sumUrl = `https://site.api.espn.com/apis/site/v2/sports/soccer/${m.leagueCode}/summary?event=${m.id}`;
            const sum = await fetchJsonCachedWithTtl(sumUrl, LIVE_CACHE_TTL_MS);
            const boxTeams = Array.isArray(sum?.boxscore?.teams) ? sum.boxscore.teams : [];
            const homeBox =
              boxTeams.find((t: any) => String(t?.team?.id) === m.home.team.id) ?? boxTeams[0];
            const awayBox =
              boxTeams.find((t: any) => String(t?.team?.id) === m.away.team.id) ?? boxTeams[1];
            for (const s of homeBox?.statistics ?? []) {
              homeStatsMap.set(String(s.name), String(s.displayValue));
            }
            for (const s of awayBox?.statistics ?? []) {
              awayStatsMap.set(String(s.name), String(s.displayValue));
            }
            recentEvents = Array.isArray(sum?.keyEvents)
              ? sum.keyEvents
                  .filter(
                    (e: any) =>
                      e?.scoringPlay ||
                      e?.type?.type === 'yellow-card' ||
                      e?.type?.type === 'red-card',
                  )
                  .slice(-5)
                  .reverse()
                  .map((e: any) => ({
                    id: String(e?.id ?? ''),
                    type: String(e?.type?.text ?? e?.type?.type ?? ''),
                    clock: String(e?.clock?.displayValue ?? ''),
                    text: String(e?.text ?? ''),
                    shortText: String(e?.shortText ?? e?.type?.text ?? ''),
                    scoringPlay: Boolean(e?.scoringPlay),
                    teamId: e?.team?.id ? String(e.team.id) : undefined,
                    teamName: e?.team?.displayName ? String(e.team.displayName) : undefined,
                  }))
              : [];
          } catch {
            // Keep scoreboard-only stats when summary is unavailable
          }

          const tipStatus = computeLiveTipStatus(
            m.prediction?.tip || '',
            Number(m.home?.score ?? 0),
            Number(m.away?.score ?? 0),
            'in',
          );

          return {
            ...m,
            liveClock: String(m.status?.shortDetail || m.status?.detail || 'LIVE'),
            tipLiveStatus: tipStatus.status,
            tipLiveStatusLabel: tipStatus.label,
            momentum: buildLiveMomentum(
              homeStatsMap,
              awayStatsMap,
              m.home?.team?.shortName || 'Home',
              m.away?.team?.shortName || 'Away',
              true,
            ),
            recentEvents,
          };
        }),
      );

      const nowMs = Date.now();
      const upcomingToday = allToday
        .filter((m) => {
          if (m.status?.state !== 'pre') return false;
          const dt = Date.parse(m.date);
          return Number.isFinite(dt) && dt - nowMs <= 24 * 3600_000;
        })
        .sort((a, b) => Date.parse(a.date) - Date.parse(b.date))
        .slice(0, 14)
        .map((m) => ({
          ...m,
          liveClock: m.status?.shortDetail || 'Pre-Match',
          tipLiveStatus: 'pre_match' as const,
          tipLiveStatusLabel: 'Pre-Match',
          momentum: buildLiveMomentum(
            new Map(),
            new Map(),
            m.home?.team?.shortName || 'Home',
            m.away?.team?.shortName || 'Away',
            false,
          ),
          recentEvents: [],
        }));

      const recentlyFinished = allToday
        .filter((m) => m.status?.state === 'post')
        .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
        .slice(0, 12)
        .map((m) => {
          const tipStatus = computeLiveTipStatus(
            m.prediction?.tip || '',
            Number(m.home?.score ?? 0),
            Number(m.away?.score ?? 0),
            'post',
          );
          return {
            ...m,
            liveClock: m.status?.shortDetail || 'FT',
            tipLiveStatus: tipStatus.status,
            tipLiveStatusLabel: tipStatus.label,
            momentum: buildLiveMomentum(
              new Map(),
              new Map(),
              m.home?.team?.shortName || 'Home',
              m.away?.team?.shortName || 'Away',
              false,
            ),
            recentEvents: [],
          };
        });

      return res.json({
        liveMatches,
        upcomingToday,
        recentlyFinished,
        totalLiveCount: liveMatches.length,
        updatedAt: new Date().toISOString(),
      });
    } catch (err: any) {
      return res.status(500).json({
        error: err?.message || 'Failed to load live match tracker.',
      });
    }
  });

  app.get('/api/football/standings', async (req, res) => {
    try {
      const league = sanitizeLeague(req.query.league);
      if (!ESPN_LEAGUE_CODES.has(league)) {
        return res.json({ league, standings: [] });
      }
      const url = `https://site.api.espn.com/apis/v2/sports/soccer/${league}/standings`;
      const json = await fetchJsonCached(url);
      const groups = Array.isArray(json?.children) && json.children.length > 0
        ? json.children
        : json?.standings
          ? [{ standings: json.standings }]
          : [];

      const standings: any[] = [];
      for (const group of groups) {
        const rawEntries = group?.standings?.entries ?? [];
        for (let idx = 0; idx < rawEntries.length; idx += 1) {
          const entry = rawEntries[idx];
          const statMap = new Map<string, any>();
          for (const s of entry?.stats ?? []) {
            statMap.set(String(s.name), s);
          }
          const getNum = (key: string) => Number(statMap.get(key)?.value ?? 0);
          const gp = Math.max(1, getNum('gamesPlayed'));
          const pts = getNum('points');
          const team = entry?.team ?? {};
          standings.push({
            rank: getNum('rank') || idx + 1,
            team: {
              id: String(team?.id ?? ''),
              name: String(team?.displayName ?? team?.name ?? ''),
              shortName: String(team?.shortDisplayName ?? team?.displayName ?? ''),
              abbreviation: String(team?.abbreviation ?? ''),
              logo: String(team?.logos?.[0]?.href ?? ''),
            },
            gamesPlayed: getNum('gamesPlayed'),
            wins: getNum('wins'),
            draws: getNum('ties'),
            losses: getNum('losses'),
            goalsFor: getNum('pointsFor'),
            goalsAgainst: getNum('pointsAgainst'),
            goalDifference: getNum('pointDifferential'),
            points: pts,
            ppg: Number((pts / gp).toFixed(2)),
            overallRecord: String(statMap.get('overall')?.displayValue ?? ''),
          });
        }
      }

      standings.sort((a: any, b: any) => a.rank - b.rank || b.points - a.points);
      return res.json({ league, standings });
    } catch (err: any) {
      return res.status(500).json({
        error: err?.message || 'Failed to load league standings.',
      });
    }
  });

  app.get('/api/football/team-schedule', async (req, res) => {
    try {
      const league = sanitizeLeague(req.query.league);
      const teamId = String(req.query.teamId || '').replace(/[^0-9]/g, '');
      if (!teamId) {
        return res.status(400).json({ error: 'A valid teamId is required.' });
      }

      const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${league}/teams/${teamId}/schedule`;
      const json = await fetchJsonCached(url);
      const events = Array.isArray(json?.events) ? json.events : [];

      const schedule = events.map((ev: any) => {
        const comp = ev?.competitions?.[0];
        const competitors = comp?.competitors ?? [];
        const home = competitors.find((c: any) => c.homeAway === 'home') ?? competitors[0];
        const away = competitors.find((c: any) => c.homeAway === 'away') ?? competitors[1];
        const statusType = comp?.status?.type ?? {};
        const state = (statusType?.state === 'in' || statusType?.state === 'post'
          ? statusType.state
          : 'pre') as 'pre' | 'in' | 'post';

        return {
          id: String(ev?.id ?? ''),
          date: String(ev?.date ?? ''),
          name: String(ev?.name ?? ''),
          statusState: state,
          statusDetail: String(statusType?.shortDetail ?? statusType?.detail ?? ''),
          homeTeam: {
            id: String(home?.team?.id ?? home?.id ?? ''),
            name: String(home?.team?.displayName ?? ''),
            abbreviation: String(home?.team?.abbreviation ?? ''),
            logo: String(home?.team?.logo ?? home?.team?.logos?.[0]?.href ?? ''),
            score: String(home?.score?.displayValue ?? home?.score ?? ''),
          },
          awayTeam: {
            id: String(away?.team?.id ?? away?.id ?? ''),
            name: String(away?.team?.displayName ?? ''),
            abbreviation: String(away?.team?.abbreviation ?? ''),
            logo: String(away?.team?.logo ?? away?.team?.logos?.[0]?.href ?? ''),
            score: String(away?.score?.displayValue ?? away?.score ?? ''),
          },
        };
      });

      return res.json({
        team: {
          id: String(json?.team?.id ?? teamId),
          name: String(json?.team?.displayName ?? ''),
          recordSummary: String(json?.team?.recordSummary ?? ''),
          standingSummary: String(json?.team?.standingSummary ?? ''),
          logo: String(json?.team?.logo ?? ''),
        },
        schedule,
      });
    } catch (err: any) {
      return res.status(500).json({
        error: err?.message || 'Failed to load team schedule.',
      });
    }
  });

function stripRawMarkdownSymbols(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, (block) =>
      block.replace(/```[^\n]*\n?/g, '').replace(/```/g, ''),
    )
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*([*\-_])\1{2,}\s*$/gm, '')
    .replace(/^\s*\*\s+/gm, '- ')
    .replace(/\*\*\*([^*]+)\*\*\*/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,!?;:]|$)/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*{2,}|#{2,}/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

  app.post('/api/assistant/chat', async (req, res) => {
    try {
      if (!adminRuntimeConfig.assistantEnabled) {
        return res.status(503).json({
          error:
            'The Football Assistant is currently paused by the administrator. You can still send a message in Comments & Feedback.',
        });
      }
      if (!aiClient) {
        return res.status(503).json({
          error:
            'Assistant AI key is not configured on the server yet. You can still submit your question directly to the administrator.',
        });
      }

      const rawMessage = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
      if (!rawMessage || rawMessage.length > 2000) {
        return res.status(400).json({
          error: 'Please enter a question between 1 and 2000 characters.',
        });
      }

      const historyRaw = Array.isArray(req.body?.history) ? req.body.history.slice(-12) : [];
      const historyContext = historyRaw
        .filter(
          (item: any) =>
            item &&
            (item.role === 'user' || item.role === 'assistant') &&
            typeof item.content === 'string',
        )
        .map((item: any) => `${item.role === 'user' ? 'User' : 'Assistant'}: ${item.content.slice(0, 600)}`)
        .join('\n');

      const promptText = historyContext
        ? `Previous conversation:\n${historyContext}\n\nLatest user message:\n${rawMessage}`
        : rawMessage;

      const extraAdminNotes = adminRuntimeConfig.assistantSystemNotes.trim()
        ? `\n\nAdministrator Updates & App Instructions:\n${adminRuntimeConfig.assistantSystemNotes.trim()}`
        : '';

      const interaction = await aiClient.interactions.create({
        model: 'gemini-4-hydrogen',
        input: promptText,
        store: false,
        system_instruction:
          'You are the in-app Football & App Assistant for OVOBRIAN TECH FOOTBALL. Communicate like an intelligent, experienced, and confident human.\n\n' +
          'Voice & Intelligence:\n' +
          '- Be direct and straight to the point using simple, natural, everyday English.\n' +
          '- Understand the exact question and the ongoing conversation before answering. Answer only what was asked.\n' +
          '- Give thoughtful, meaningful answers. Do not sound robotic, generic, or repetitive.\n' +
          '- Match length to the question: short questions and greetings get short, natural replies; technical or complex questions get clear, focused explanations without padding, unnecessary introductions, or generic closing lines.\n' +
          '- Be confident without pretending to know things. If something is uncertain or live data is unavailable, state it plainly. Politely correct misunderstandings when needed.\n' +
          '- Avoid asking unnecessary follow-up questions; only ask for clarification if a question cannot be answered without it.\n' +
          '- Never promise guaranteed betting outcomes or invent match scores.\n\n' +
          'Formatting Rules (Strict):\n' +
          '- Do NOT use raw Markdown symbols anywhere. Never output *, **, ***, #, ##, ###, backticks, or decorative characters.\n' +
          '- Avoid excessive emojis.\n' +
          '- Use clean, short paragraphs. Only use a brief heading or short dash list when it genuinely improves clarity.\n\n' +
          'App Knowledge:\n' +
          '- Tip sections: Daily Free Tips, 10+ Sure Odds VIP, Highstakers VIP, Fixed Draws VIP, Fixed CS VIP (Exact Score), Fixed Ht/Ft VIP (Half / Full), and Tycoon\'s VIP.\n' +
          '- Tips include calibrated confidence percentages, 19 supported football competitions (Premier League, La Liga, Serie A, Bundesliga, Ligue 1, Champions League, Europa League, Championship, Carabao Cup, Turkish Super Lig, Eredivisie, Primeira Liga, Belgian Pro League, Brazilian Serie A, CAF Champions League, AFCON, Uganda Premier League, Saudi Pro League, MLS), and a Ugandan Smart UGX Slip builder supporting betPawa Uganda, Fortebet Uganda, Gal Sport Betting (GSB), Kagwirawo, 1xBet Uganda, and BongoBongo Uganda.\n' +
          '- Winning History and Saved Slip Auto-Settle only record tracked pre-match tips once real matches finish.\n' +
          '- Users can browse freely as guests with local offline storage or optionally sign in with Google or Email/Password for cloud sync.' +
          extraAdminNotes,
      });

      const rawText = (interaction as { output_text?: string }).output_text || '';
      const reply = stripRawMarkdownSymbols(rawText);
      if (!reply) {
        return res.status(502).json({
          error: 'The assistant returned an empty response. Please try again.',
        });
      }

      return res.json({ reply });
    } catch (err: any) {
      return res.status(502).json({
        error: err?.message || 'Unable to generate assistant response right now.',
      });
    }
  });

  app.get('/api/email/status', (_req, res) => {
    const provider = getEmailProvider();
    res.json({ configured: provider !== 'none', provider });
  });

  app.post('/api/email/notify', async (req, res) => {
    try {
      const body = req.body ?? {};
      if (body.consentGiven !== true) {
        return res.status(400).json({
          sent: false,
          error: 'Explicit user consent is required before forwarding personal details.',
        });
      }

      const messageId = String(body.messageId || '').slice(0, 128);
      const senderName = String(body.senderName || 'Guest User').slice(0, 80);
      const senderType = body.senderType === 'user' ? 'Registered User' : 'Guest User';
      const voluntaryEmail = String(body.voluntaryEmail || '').trim().slice(0, 254);
      const category = String(body.category || 'feedback').slice(0, 40);
      const subject = String(body.subject || 'New Football App Message').slice(0, 120);
      const message = String(body.message || '').trim().slice(0, 2500);
      const conversationExcerpt = String(body.conversationExcerpt || '').slice(0, 4000);
      const submittedAt = String(body.submittedAt || new Date().toISOString()).slice(0, 64);

      if (!messageId || !message) {
        return res.status(400).json({
          sent: false,
          error: 'Message ID and content are required.',
        });
      }

      const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(voluntaryEmail)
        ? voluntaryEmail
        : '';

      const emailSubject = `[OVOBRIAN TECH FOOTBALL] [${category.toUpperCase()}] ${subject}`;
      const plainText = [
        `New message submitted in OVOBRIAN TECH FOOTBALL`,
        `Reference ID: ${messageId}`,
        `Sender: ${senderName} (${senderType})`,
        `Contact Email: ${validEmail || 'Not provided'}`,
        `Category: ${category}`,
        `Submitted At: ${submittedAt}`,
        '',
        'Message:',
        message,
        conversationExcerpt ? `\nConversation Context:\n${conversationExcerpt}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const htmlBody = `
        <div style="font-family: sans-serif; max-width: 600px; background: #080808; color: #ffffff; padding: 20px; border: 2px solid #DDAA18; border-radius: 12px;">
          <h2 style="color: #DDAA18; margin-top: 0;">OVOBRIAN TECH FOOTBALL — New ${escapeHtml(category)}</h2>
          <p><strong>Reference ID:</strong> ${escapeHtml(messageId)}</p>
          <p><strong>Sender:</strong> ${escapeHtml(senderName)} (${escapeHtml(senderType)})</p>
          <p><strong>Reply Email:</strong> ${escapeHtml(validEmail || 'Not provided')}</p>
          <p><strong>Submitted At:</strong> ${escapeHtml(submittedAt)}</p>
          <div style="background: #292929; padding: 14px; border-radius: 8px; margin-top: 12px;">
            <p style="margin: 0; white-space: pre-wrap;">${escapeHtml(message)}</p>
          </div>
          ${
            conversationExcerpt
              ? `<div style="background: #1a1a1a; padding: 12px; border-radius: 8px; margin-top: 12px; border-left: 3px solid #DDAA18;">
                  <strong style="color: #DDAA18;">Assistant Conversation Context</strong>
                  <pre style="white-space: pre-wrap; font-family: inherit; margin: 8px 0 0;">${escapeHtml(conversationExcerpt)}</pre>
                </div>`
              : ''
          }
        </div>
      `;

      const result = await sendEmailWithRetry({
        to: ADMIN_EMAIL,
        subject: emailSubject,
        text: plainText,
        html: htmlBody,
        replyTo: validEmail || undefined,
      });

      return res.status(result.sent ? 200 : 503).json(result);
    } catch (err: any) {
      return res.status(500).json({
        sent: false,
        error: err?.message || 'Failed to process email notification.',
      });
    }
  });

  const vipAlertRateMap = new Map<string, number[]>();
  const vipAlertDedupMap = new Map<string, number>();

  app.post('/api/email/vip-payment-alert', async (req, res) => {
    try {
      const authHeader = String(req.headers.authorization || '');
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!token || !adminApp) {
        return res.status(401).json({
          sent: false,
          error: 'Sign in with Google is required before sending a payment alert.',
        });
      }

      let decoded;
      try {
        decoded = await getAuth(adminApp).verifyIdToken(token);
      } catch {
        return res.status(401).json({
          sent: false,
          error: 'Your sign-in session expired. Refresh and try again.',
        });
      }

      const body = req.body ?? {};
      const requestId = String(body.requestId || '').trim().slice(0, 128);
      const rawPlanId = String(body.planId || '').trim();
      const planId =
        rawPlanId === 'daily' ||
        rawPlanId === 'weekly' ||
        rawPlanId === 'monthly' ||
        rawPlanId === 'lifetime'
          ? rawPlanId
          : 'weekly';
      const planLabel = String(body.planLabel || 'All-Access VIP Pass').trim().slice(0, 80);
      const durationDays =
        planId === 'lifetime'
          ? 0
          : Math.max(1, Math.min(365, Math.round(Number(body.durationDays) || 7)));
      const durationText =
        planId === 'lifetime'
          ? 'Lifetime (Never expires)'
          : `${durationDays} day${durationDays === 1 ? '' : 's'}`;
      const amountUgx = Math.max(
        1000,
        Math.min(50_000_000, Math.round(Number(body.amountUgx) || 0)),
      );
      const rawNetwork = String(body.network || '').trim().toLowerCase();
      const network = rawNetwork === 'airtel' ? 'Airtel Money' : rawNetwork === 'mtn' ? 'MTN MoMo' : '';
      const payerPhone = String(body.payerPhone || '').trim().slice(0, 32);
      const transactionId = String(body.transactionId || '').trim().slice(0, 64);
      const notes = String(body.notes || '').trim().slice(0, 240);

      if (!requestId || !/^[a-zA-Z0-9_-]{6,128}$/.test(requestId)) {
        return res.status(400).json({ sent: false, error: 'Valid payment request ID is required.' });
      }
      if (!network) {
        return res.status(400).json({ sent: false, error: 'Valid Mobile Money network is required.' });
      }
      if (payerPhone.length < 6 || transactionId.length < 4 || amountUgx <= 0) {
        return res.status(400).json({
          sent: false,
          error: 'Valid phone number, transaction ID, and amount are required.',
        });
      }

      const now = Date.now();
      const dedupKey = `${decoded.uid}:${requestId}`;
      const lastSentForRequest = vipAlertDedupMap.get(dedupKey) || 0;
      if (now - lastSentForRequest < 10 * 60_000) {
        return res.json({ sent: true, deduplicated: true, configured: getEmailProvider() !== 'none' });
      }

      const recentTimestamps = (vipAlertRateMap.get(decoded.uid) || []).filter(
        (ts) => now - ts < 60 * 60_000,
      );
      if (recentTimestamps.length >= 5) {
        return res.status(429).json({
          sent: false,
          error: 'Too many payment alerts submitted this hour. Your proof is saved in the database.',
        });
      }

      const memberEmail = String(decoded.email || '').trim().slice(0, 254);
      const validMemberEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(memberEmail)
        ? memberEmail
        : '';
      const memberName = String(
        decoded.name || body.userName || validMemberEmail.split('@')[0] || 'Member',
      )
        .trim()
        .slice(0, 80);
      const submittedAt = new Date().toISOString();
      const amountLabel = `UGX ${amountUgx.toLocaleString('en-US')}`;

      const emailSubject = `[VIP PAYMENT] ${planLabel} · ${amountLabel} · ${network} (${memberName})`;
      const plainText = [
        'New VIP Mobile Money Payment Submitted — OVOBRIAN TECH FOOTBALL',
        `Request ID: ${requestId}`,
        `Member: ${memberName}`,
        `Member Email: ${validMemberEmail || 'Not available'}`,
        `Plan: ${planLabel} (${planId}, ${durationText})`,
        `Amount: ${amountLabel}`,
        `Network: ${network}`,
        `Mobile Money Phone: ${payerPhone}`,
        `Transaction ID: ${transactionId}`,
        notes ? `Sender Note: ${notes}` : '',
        `Submitted At: ${submittedAt}`,
        '',
        'Open Admin Dashboard -> Members & VIP to verify the SMS and tap Approve VIP.',
      ]
        .filter(Boolean)
        .join('\n');

      const htmlBody = `
        <div style="font-family: sans-serif; max-width: 600px; background: #080808; color: #ffffff; padding: 20px; border: 2px solid #DDAA18; border-radius: 12px;">
          <h2 style="color: #DDAA18; margin-top: 0;">New VIP Mobile Money Payment</h2>
          <p style="margin: 4px 0;"><strong>Plan:</strong> ${escapeHtml(planLabel)} (${escapeHtml(durationText)})</p>
          <p style="margin: 4px 0;"><strong>Amount:</strong> <span style="color: #42B874; font-weight: bold;">${escapeHtml(amountLabel)}</span></p>
          <p style="margin: 4px 0;"><strong>Network:</strong> ${escapeHtml(network)}</p>
          <p style="margin: 4px 0;"><strong>Mobile Money Phone:</strong> ${escapeHtml(payerPhone)}</p>
          <div style="background: #181818; padding: 12px 14px; border-radius: 8px; margin: 12px 0; border-left: 3px solid #DDAA18;">
            <p style="margin: 0; font-size: 12px; color: #cccccc;">Transaction ID / Reference</p>
            <p style="margin: 4px 0 0; font-size: 18px; font-weight: bold; color: #DDAA18; font-family: monospace;">${escapeHtml(transactionId)}</p>
          </div>
          <p style="margin: 4px 0;"><strong>Member:</strong> ${escapeHtml(memberName)}</p>
          <p style="margin: 4px 0;"><strong>Email:</strong> ${escapeHtml(validMemberEmail || 'Not available')}</p>
          <p style="margin: 4px 0;"><strong>Request ID:</strong> ${escapeHtml(requestId)}</p>
          ${notes ? `<p style="margin: 8px 0 0;"><strong>Sender Note:</strong> ${escapeHtml(notes)}</p>` : ''}
          <p style="margin: 14px 0 0; font-size: 12px; color: #bbbbbb;">Open <strong>Admin Dashboard → Members &amp; VIP</strong> to confirm your Mobile Money SMS and tap <strong>Approve VIP</strong>.</p>
        </div>
      `;

      const result = await sendEmailWithRetry({
        to: ADMIN_EMAIL,
        subject: emailSubject,
        text: plainText,
        html: htmlBody,
        replyTo: validMemberEmail || undefined,
        idempotencyKey: `vip-payment-alert/${requestId}`,
      });

      if (result.sent) {
        vipAlertDedupMap.set(dedupKey, now);
        recentTimestamps.push(now);
        vipAlertRateMap.set(decoded.uid, recentTimestamps);
        if (vipAlertDedupMap.size > 500) {
          const cutoff = now - 15 * 60_000;
          for (const [k, ts] of vipAlertDedupMap) {
            if (ts < cutoff) vipAlertDedupMap.delete(k);
          }
        }
      }

      return res.status(result.sent ? 200 : 503).json(result);
    } catch (err: any) {
      return res.status(500).json({
        sent: false,
        error: err?.message || 'Failed to send VIP payment email alert.',
      });
    }
  });

  app.post('/api/email/vip-approval-receipt', async (req, res) => {
    try {
      await requireActivatedAdmin(req);

      const body = req.body ?? {};
      const requestId = String(body.requestId || '').trim().slice(0, 128);
      const recipientEmail = String(body.recipientEmail || '').trim().slice(0, 254);
      const recipientName = String(body.recipientName || 'Member').trim().slice(0, 80);
      const planLabel = String(body.planLabel || 'All-Access VIP Pass').trim().slice(0, 80);
      const amountUgx = Math.max(
        1000,
        Math.min(50_000_000, Math.round(Number(body.amountUgx) || 0)),
      );
      const network =
        String(body.network || '').trim().toLowerCase() === 'airtel'
          ? 'Airtel Money'
          : 'MTN MoMo';
      const transactionId = String(body.transactionId || '').trim().slice(0, 64);
      const expiresAtIso = String(body.expiresAtIso || '').trim().slice(0, 64);

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
        return res.status(400).json({
          sent: false,
          error: 'Valid member email address is required to send receipt.',
        });
      }
      if (!requestId) {
        return res.status(400).json({
          sent: false,
          error: 'Payment request ID is required.',
        });
      }

      const amountLabel = `UGX ${amountUgx.toLocaleString('en-US')}`;
      const expiryDate = expiresAtIso ? new Date(expiresAtIso) : null;
      const expiryText = !expiresAtIso
        ? 'Lifetime (Never expires)'
        : expiryDate && !Number.isNaN(expiryDate.getTime())
          ? expiryDate.toLocaleDateString('en-UG', {
              weekday: 'short',
              year: 'numeric',
              month: 'short',
              day: 'numeric',
            })
          : 'Active';

      const emailSubject = `[OVOBRIAN TECH FOOTBALL] VIP Pass Activated — ${planLabel}`;
      const plainText = [
        `Hello ${recipientName},`,
        '',
        `Your ${planLabel} has been verified and activated! All 6 VIP rooms are now unlocked on your account.`,
        '',
        `Receipt Reference: ${requestId}`,
        `Amount Paid: ${amountLabel} (${network})`,
        transactionId ? `Transaction ID: ${transactionId}` : '',
        `VIP Active Until: ${expiryText}`,
        '',
        'Thank you for choosing OVOBRIAN TECH FOOTBALL.',
      ]
        .filter(Boolean)
        .join('\n');

      const htmlBody = `
        <div style="font-family: sans-serif; max-width: 600px; background: #080808; color: #ffffff; padding: 20px; border: 2px solid #DDAA18; border-radius: 12px;">
          <h2 style="color: #DDAA18; margin-top: 0;">All-Access VIP Pass Activated</h2>
          <p>Hello ${escapeHtml(recipientName)},</p>
          <p>Your Mobile Money payment has been verified and all 6 VIP rooms are now unlocked.</p>
          <div style="background: #181818; padding: 14px; border-radius: 10px; margin: 14px 0; border-left: 3px solid #42B874;">
            <p style="margin: 4px 0;"><strong>Pass:</strong> ${escapeHtml(planLabel)}</p>
            <p style="margin: 4px 0;"><strong>Amount Paid:</strong> <span style="color: #42B874; font-weight: bold;">${escapeHtml(amountLabel)}</span> (${escapeHtml(network)})</p>
            ${transactionId ? `<p style="margin: 4px 0;"><strong>Transaction ID:</strong> <span style="font-family: monospace;">${escapeHtml(transactionId)}</span></p>` : ''}
            <p style="margin: 4px 0;"><strong>Active Until:</strong> <span style="color: #DDAA18; font-weight: bold;">${escapeHtml(expiryText)}</span></p>
            <p style="margin: 4px 0; font-size: 12px; color: #aaaaaa;">Receipt Ref: ${escapeHtml(requestId)}</p>
          </div>
          <p style="color: #DDAA18; font-size: 12px; margin-bottom: 0;">OVOBRIAN TECH FOOTBALL · Thank you for upgrading!</p>
        </div>
      `;

      const result = await sendEmailWithRetry({
        to: recipientEmail,
        subject: emailSubject,
        text: plainText,
        html: htmlBody,
        replyTo: ADMIN_EMAIL,
        idempotencyKey: `vip-approval-receipt/${requestId}`,
      });

      return res.status(result.sent ? 200 : 503).json(result);
    } catch (err: any) {
      return res.status(err?.status || 500).json({
        sent: false,
        error: err?.message || 'Failed to send member VIP approval receipt email.',
      });
    }
  });

  type AdminPasscodeConfig =
    | { mode: 'env'; configured: true; envPasscode: string }
    | { mode: 'claimed'; configured: true; salt: string; hash: string }
    | { mode: 'unclaimed'; configured: false };

  function getAdminPasscodeConfig(): AdminPasscodeConfig {
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPasscode) {
      return { mode: 'env', configured: true, envPasscode };
    }
    try {
      if (fs.existsSync(ADMIN_AUTH_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(ADMIN_AUTH_FILE, 'utf8'));
        if (
          typeof parsed?.salt === 'string' &&
          typeof parsed?.hash === 'string' &&
          parsed.salt &&
          parsed.hash
        ) {
          return {
            mode: 'claimed',
            configured: true,
            salt: parsed.salt,
            hash: parsed.hash,
          };
        }
      }
    } catch {
      // Treat corrupted claim file as unclaimed only if unreadable
    }
    return { mode: 'unclaimed', configured: false };
  }

  function hashAdminPasscode(passcode: string, saltHex: string): string {
    return crypto.scryptSync(passcode, saltHex, 64).toString('hex');
  }

  function verifyPasscodeAgainstConfig(
    submittedPasscode: string,
    cfg: AdminPasscodeConfig,
  ): boolean {
    if (!submittedPasscode) return false;
    if (cfg.mode === 'env') {
      const a = crypto.createHash('sha256').update(submittedPasscode).digest();
      const b = crypto.createHash('sha256').update(cfg.envPasscode).digest();
      return crypto.timingSafeEqual(a, b);
    }
    if (cfg.mode === 'claimed') {
      const computed = Buffer.from(hashAdminPasscode(submittedPasscode, cfg.salt), 'hex');
      const expected = Buffer.from(cfg.hash, 'hex');
      return computed.length === expected.length && crypto.timingSafeEqual(computed, expected);
    }
    return false;
  }

  function isAuthorizedAdminIdentity(uid: string, email: string): boolean {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (cleanEmail === ADMIN_EMAIL.toLowerCase()) return true;
    const byUid = coAdminsMap.get(uid);
    if (byUid && byUid.email === cleanEmail) return true;
    for (const entry of coAdminsMap.values()) {
      if (entry.email === cleanEmail) return true;
    }
    return false;
  }

  function signAdminSessionToken(uid: string, email: string): string {
    const payload = Buffer.from(
      JSON.stringify({
        uid,
        email: email.toLowerCase(),
        exp: Date.now() + 2 * 60 * 60 * 1000,
      }),
      'utf8',
    ).toString('base64url');
    const sig = crypto
      .createHmac('sha256', ADMIN_SESSION_SECRET)
      .update(payload)
      .digest('base64url');
    return `${payload}.${sig}`;
  }

  function verifyAdminSessionToken(token: string, expectedUid: string): boolean {
    const parts = String(token || '').split('.');
    if (parts.length !== 2) return false;
    const [payloadB64, sigB64] = parts;
    if (!payloadB64 || !sigB64) return false;
    const expectedSig = crypto
      .createHmac('sha256', ADMIN_SESSION_SECRET)
      .update(payloadB64)
      .digest('base64url');
    const a = Buffer.from(sigB64, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

    try {
      const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
      return (
        typeof decoded?.exp === 'number' &&
        decoded.exp > Date.now() &&
        decoded.uid === expectedUid &&
        isAuthorizedAdminIdentity(decoded.uid, String(decoded.email || ''))
      );
    } catch {
      return false;
    }
  }

  async function requireFirebaseAdminUser(req: express.Request) {
    const authHeader = String(req.headers.authorization || '');
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token || !adminApp) {
      throw Object.assign(new Error('Administrator sign-in is required.'), { status: 401 });
    }
    const decoded = await getAuth(adminApp).verifyIdToken(token);
    const decodedEmail = String(decoded.email || '').toLowerCase();
    if (
      decoded.email_verified !== true ||
      !isAuthorizedAdminIdentity(decoded.uid, decodedEmail)
    ) {
      throw Object.assign(new Error('Only a verified administrator account is permitted.'), {
        status: 403,
      });
    }
    return decoded;
  }

  async function requireActivatedAdmin(req: express.Request) {
    const decoded = await requireFirebaseAdminUser(req);
    const sessionToken = String(req.headers['x-admin-session'] || '').trim();
    if (!verifyAdminSessionToken(sessionToken, decoded.uid)) {
      throw Object.assign(
        new Error('Administrator activation session required.'),
        { status: 403 },
      );
    }
    return decoded;
  }

  const adminFailedAttempts = new Map<string, { count: number; lockedUntil: number }>();

  app.get('/api/admin/status', async (req, res) => {
    try {
      const decoded = await requireFirebaseAdminUser(req);
      const cfg = getAdminPasscodeConfig();
      const sessionHeader = String(req.headers['x-admin-session'] || '').trim();
      return res.json({
        configured: cfg.configured,
        mode: cfg.mode,
        sessionActive: sessionHeader ? verifyAdminSessionToken(sessionHeader, decoded.uid) : false,
      });
    } catch (err: any) {
      return res.status(err?.status || 401).json({
        error: err?.message || 'Unauthorized.',
      });
    }
  });

  app.post('/api/admin/setup', async (req, res) => {
    try {
      const decoded = await requireFirebaseAdminUser(req);
      const cfg = getAdminPasscodeConfig();
      if (cfg.mode !== 'unclaimed') {
        return res.status(409).json({
          error: 'Administrator passcode is already configured. Please verify your credentials.',
        });
      }

      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      const confirmPassword = String(req.body?.confirmPassword || '');

      if (email !== ADMIN_EMAIL.toLowerCase()) {
        return res.status(403).json({
          error: 'Invalid administrator email address.',
        });
      }
      if (password.length < 8 || password.length > 128) {
        return res.status(400).json({
          error: 'Administrator password must be between 8 and 128 characters.',
        });
      }
      if (password !== confirmPassword) {
        return res.status(400).json({
          error: 'Passwords do not match.',
        });
      }

      const salt = crypto.randomBytes(16).toString('hex');
      const hash = hashAdminPasscode(password, salt);
      if (!fs.existsSync(TRACKED_DIR)) {
        fs.mkdirSync(TRACKED_DIR, { recursive: true });
      }
      fs.writeFileSync(
        ADMIN_AUTH_FILE,
        JSON.stringify(
          {
            email: ADMIN_EMAIL,
            salt,
            hash,
            claimedAt: new Date().toISOString(),
          },
          null,
          2,
        ),
        { encoding: 'utf8', flag: 'wx' },
      );

      const adminToken = signAdminSessionToken(decoded.uid, ADMIN_EMAIL);
      return res.json({ ok: true, adminToken });
    } catch (err: any) {
      if (err?.code === 'EEXIST') {
        return res.status(409).json({
          error: 'Administrator passcode was already claimed.',
        });
      }
      return res.status(err?.status || 500).json({
        error: err?.message || 'Could not complete administrator setup.',
      });
    }
  });

  app.post('/api/admin/verify', async (req, res) => {
    try {
      const decoded = await requireFirebaseAdminUser(req);
      const throttleKey = `${decoded.uid}:${req.ip || 'unknown'}`;
      const now = Date.now();
      const attemptState = adminFailedAttempts.get(throttleKey);
      if (attemptState && attemptState.lockedUntil > now) {
        const waitMin = Math.ceil((attemptState.lockedUntil - now) / 60_000);
        return res.status(429).json({
          error: `Too many failed attempts. Try again in ${waitMin} minute(s).`,
        });
      }

      const cfg = getAdminPasscodeConfig();
      if (!cfg.configured) {
        return res.status(400).json({
          error: 'Administrator passcode has not been configured yet.',
        });
      }

      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      const decodedEmail = String(decoded.email || '').toLowerCase();
      const emailValid = Boolean(email) && email === decodedEmail;
      const passcodeValid = verifyPasscodeAgainstConfig(password, cfg);

      if (!emailValid || !passcodeValid) {
        const prevCount =
          attemptState && attemptState.lockedUntil <= now ? attemptState.count : 0;
        const nextCount = prevCount + 1;
        adminFailedAttempts.set(throttleKey, {
          count: nextCount,
          lockedUntil: nextCount >= 5 ? now + 15 * 60_000 : 0,
        });
        return res.status(401).json({
          error: 'Invalid administrator credentials. Access denied.',
        });
      }

      adminFailedAttempts.delete(throttleKey);
      const adminToken = signAdminSessionToken(decoded.uid, decodedEmail);
      return res.json({ ok: true, adminToken });
    } catch (err: any) {
      return res.status(err?.status || 401).json({
        error: err?.message || 'Invalid administrator credentials.',
      });
    }
  });

  app.get('/api/admin/co-admins', async (req, res) => {
    try {
      await requireActivatedAdmin(req);
      return res.json({
        primaryEmail: ADMIN_EMAIL,
        coAdmins: Array.from(coAdminsMap.values()),
      });
    } catch (err: any) {
      return res.status(err?.status || 401).json({ error: err?.message || 'Unauthorized.' });
    }
  });

  app.post('/api/admin/co-admins', async (req, res) => {
    try {
      await requireActivatedAdmin(req);
      const uid = String(req.body?.uid || '').trim();
      const email = String(req.body?.email || '').trim().toLowerCase();
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
        return res.status(400).json({ error: 'Valid user UID is required.' });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        return res.status(400).json({ error: 'Valid administrator email is required.' });
      }
      if (email === ADMIN_EMAIL.toLowerCase()) {
        return res.status(400).json({ error: 'Primary administrator already holds permanent access.' });
      }
      const entry: AdminCoAdminEntry = {
        uid,
        email,
        addedAt: new Date().toISOString(),
      };
      coAdminsMap.set(uid, entry);
      saveCoAdminsToDisk();
      return res.json({ ok: true, entry });
    } catch (err: any) {
      return res.status(err?.status || 500).json({ error: err?.message || 'Could not add co-admin.' });
    }
  });

  app.delete('/api/admin/co-admins/:uid', async (req, res) => {
    try {
      const decoded = await requireActivatedAdmin(req);
      const uid = String(req.params.uid || '').trim();
      const target = coAdminsMap.get(uid);
      if (target && target.email === ADMIN_EMAIL.toLowerCase()) {
        return res.status(400).json({ error: 'Cannot remove primary administrator.' });
      }
      if (decoded.uid === uid && String(decoded.email || '').toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
        return res.status(400).json({ error: 'Cannot remove your own active session role.' });
      }
      coAdminsMap.delete(uid);
      saveCoAdminsToDisk();
      return res.json({ ok: true });
    } catch (err: any) {
      return res.status(err?.status || 500).json({ error: err?.message || 'Could not remove co-admin.' });
    }
  });

  app.get('/api/admin/tips', async (req, res) => {
    try {
      await requireActivatedAdmin(req);
      const categoryParam = String(req.query.category || 'all');
      const filterCat = categoryParam !== 'all' ? sanitizeCategory(categoryParam) : null;

      const tracked = Array.from(trackedPredictionsMap.values())
        .filter((m) => !filterCat || sanitizeCategory(m.category) === filterCat)
        .map((m) => applyAdminOverridesToMatch(m))
        .sort((a, b) => Date.parse(b.date || '') - Date.parse(a.date || ''));

      const custom = Array.from(adminCustomTipsMap.values())
        .filter((c) => !filterCat || sanitizeCategory(c.category) === filterCat)
        .map((c) => customTipToMatch(c))
        .sort((a, b) => Date.parse(b.date || '') - Date.parse(a.date || ''));

      const allItems = [...custom, ...tracked];
      return res.json({
        items: allItems.slice(0, 200),
        counts: {
          totalTracked: trackedPredictionsMap.size,
          totalCustom: adminCustomTipsMap.size,
          totalEnded: allItems.filter((i) => i.status?.state === 'post').length,
          totalPinned: allItems.filter((i) => Boolean(i.pinned)).length,
          totalHidden: allItems.filter((i) => Boolean(i.hidden)).length,
        },
      });
    } catch (err: any) {
      return res.status(err?.status || 401).json({ error: err?.message || 'Unauthorized.' });
    }
  });

  app.post('/api/admin/tips/custom', async (req, res) => {
    try {
      await requireActivatedAdmin(req);
      const category = sanitizeCategory(req.body?.category);
      const leagueCode = sanitizeLeague(req.body?.leagueCode);
      const homeName = String(req.body?.homeName || '').trim().slice(0, 60);
      const awayName = String(req.body?.awayName || '').trim().slice(0, 60);
      const tip = humanizeTipLabel(String(req.body?.tip || '').trim().slice(0, 80));
      const oddNum = Number(req.body?.odd);
      const confNum = Number(req.body?.confidence);
      const dateRaw = String(req.body?.date || new Date().toISOString());
      const parsedDate = Number.isNaN(Date.parse(dateRaw))
        ? new Date().toISOString()
        : new Date(Date.parse(dateRaw)).toISOString();

      if (!homeName || !awayName || !tip) {
        return res.status(400).json({ error: 'Home team, away team, and tip are required.' });
      }
      if (!Number.isFinite(oddNum) || oddNum < 1.01 || oddNum > 500) {
        return res.status(400).json({ error: 'Odds must be between 1.01 and 500.' });
      }
      const confidence = clampConfidence(25, 99, Number.isFinite(confNum) ? confNum : 78);
      const stateRaw = String(req.body?.state || 'pre');
      const state = (stateRaw === 'in' || stateRaw === 'post' ? stateRaw : 'pre') as 'pre' | 'in' | 'post';
      const outcomeRaw = String(req.body?.outcome || 'pending');
      const outcome = (outcomeRaw === 'won' || outcomeRaw === 'lost' ? outcomeRaw : 'pending') as
        | 'pending'
        | 'won'
        | 'lost';

      const countryInfo = LEAGUE_COUNTRIES[leagueCode] ?? {
        country: 'FOOTBALL',
        countryCode: 'EU' as const,
      };
      const id = `custom_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const entry: AdminCustomTip = {
        id,
        category,
        leagueCode,
        leagueName: LEAGUE_NAMES[leagueCode] || leagueCode,
        country: countryInfo.country,
        countryCode: countryInfo.countryCode,
        homeName,
        awayName,
        date: parsedDate,
        tip: tip.startsWith('TIP:') ? tip : `TIP: ${tip}`,
        odd: oddNum.toFixed(2),
        confidence,
        pinned: Boolean(req.body?.pinned),
        hidden: false,
        state,
        homeScore: String(req.body?.homeScore ?? '0').slice(0, 4),
        awayScore: String(req.body?.awayScore ?? '0').slice(0, 4),
        outcome,
        createdAt: new Date().toISOString(),
      };
      adminCustomTipsMap.set(id, entry);
      saveAdminCustomTipsToDisk();
      return res.json({ ok: true, item: customTipToMatch(entry) });
    } catch (err: any) {
      return res.status(err?.status || 500).json({ error: err?.message || 'Could not create custom tip.' });
    }
  });

  app.patch('/api/admin/tips/override', async (req, res) => {
    try {
      await requireActivatedAdmin(req);
      const category = sanitizeCategory(req.body?.category);
      const leagueCode = sanitizeLeague(req.body?.leagueCode);
      const matchId = String(req.body?.matchId || '').trim();
      if (!matchId || !/^[a-zA-Z0-9_-]{1,128}$/.test(matchId)) {
        return res.status(400).json({ error: 'Valid matchId is required.' });
      }

      if (adminCustomTipsMap.has(matchId)) {
        const existingCustom = adminCustomTipsMap.get(matchId)!;
        const nextLeagueCode =
          req.body?.overrideLeagueCode && ALLOWED_LEAGUES.has(String(req.body.overrideLeagueCode))
            ? String(req.body.overrideLeagueCode)
            : existingCustom.leagueCode;
        const nextCountryInfo = LEAGUE_COUNTRIES[nextLeagueCode] ?? {
          country: existingCustom.country,
          countryCode: existingCustom.countryCode,
        };
        const nextDate =
          req.body?.date && !Number.isNaN(Date.parse(String(req.body.date)))
            ? new Date(Date.parse(String(req.body.date))).toISOString()
            : existingCustom.date;
        const nextCustom: AdminCustomTip = {
          ...existingCustom,
          category: req.body?.overrideCategory
            ? sanitizeCategory(req.body.overrideCategory)
            : existingCustom.category,
          leagueCode: nextLeagueCode,
          leagueName: LEAGUE_NAMES[nextLeagueCode] || existingCustom.leagueName,
          country: nextCountryInfo.country,
          countryCode: nextCountryInfo.countryCode,
          homeName:
            req.body?.homeName !== undefined && String(req.body.homeName).trim()
              ? String(req.body.homeName).trim().slice(0, 60)
              : existingCustom.homeName,
          awayName:
            req.body?.awayName !== undefined && String(req.body.awayName).trim()
              ? String(req.body.awayName).trim().slice(0, 60)
              : existingCustom.awayName,
          date: nextDate,
          tip:
            req.body?.tip !== undefined
              ? humanizeTipLabel(String(req.body.tip).trim().slice(0, 80))
              : existingCustom.tip,
          odd:
            req.body?.odd !== undefined && Number.isFinite(Number(req.body.odd))
              ? Math.max(1.01, Math.min(500, Number(req.body.odd))).toFixed(2)
              : existingCustom.odd,
          confidence:
            req.body?.confidence !== undefined && Number.isFinite(Number(req.body.confidence))
              ? clampConfidence(20, 99, Number(req.body.confidence))
              : existingCustom.confidence,
          pinned: req.body?.pinned !== undefined ? Boolean(req.body.pinned) : existingCustom.pinned,
          hidden: req.body?.hidden !== undefined ? Boolean(req.body.hidden) : existingCustom.hidden,
          state:
            req.body?.state === 'pre' || req.body?.state === 'in' || req.body?.state === 'post'
              ? req.body.state
              : existingCustom.state,
          outcome:
            req.body?.outcome === 'pending' || req.body?.outcome === 'won' || req.body?.outcome === 'lost'
              ? req.body.outcome
              : existingCustom.outcome,
          homeScore:
            req.body?.homeScore !== undefined
              ? String(req.body.homeScore).slice(0, 4)
              : existingCustom.homeScore,
          awayScore:
            req.body?.awayScore !== undefined
              ? String(req.body.awayScore).slice(0, 4)
              : existingCustom.awayScore,
        };
        adminCustomTipsMap.set(matchId, nextCustom);
        saveAdminCustomTipsToDisk();
        return res.json({ ok: true, item: customTipToMatch(nextCustom) });
      }

      const key = trackedKey(category, leagueCode, matchId);
      const prev = adminOverridesMap.get(key) || { updatedAt: new Date().toISOString() };
      const nextOverride: AdminTipOverride = {
        ...prev,
        updatedAt: new Date().toISOString(),
      };
      if (req.body?.tip !== undefined) {
        const cleanTip = humanizeTipLabel(String(req.body.tip).trim().slice(0, 80));
        if (cleanTip) nextOverride.tip = cleanTip.startsWith('TIP:') ? cleanTip : `TIP: ${cleanTip}`;
      }
      if (req.body?.odd !== undefined && Number.isFinite(Number(req.body.odd))) {
        nextOverride.odd = Math.max(1.01, Math.min(500, Number(req.body.odd))).toFixed(2);
      }
      if (req.body?.confidence !== undefined && Number.isFinite(Number(req.body.confidence))) {
        nextOverride.confidence = clampConfidence(20, 99, Number(req.body.confidence));
      }
      if (req.body?.pinned !== undefined) nextOverride.pinned = Boolean(req.body.pinned);
      if (req.body?.hidden !== undefined) nextOverride.hidden = Boolean(req.body.hidden);
      if (req.body?.outcome === 'pending' || req.body?.outcome === 'won' || req.body?.outcome === 'lost') {
        nextOverride.outcome = req.body.outcome;
      }
      if (req.body?.state === 'pre' || req.body?.state === 'in' || req.body?.state === 'post') {
        nextOverride.state = req.body.state;
      }
      if (req.body?.homeScore !== undefined) nextOverride.homeScore = String(req.body.homeScore).slice(0, 4);
      if (req.body?.awayScore !== undefined) nextOverride.awayScore = String(req.body.awayScore).slice(0, 4);
      if (req.body?.homeName !== undefined && String(req.body.homeName).trim()) {
        nextOverride.homeName = String(req.body.homeName).trim().slice(0, 60);
      }
      if (req.body?.awayName !== undefined && String(req.body.awayName).trim()) {
        nextOverride.awayName = String(req.body.awayName).trim().slice(0, 60);
      }
      if (req.body?.date && !Number.isNaN(Date.parse(String(req.body.date)))) {
        nextOverride.date = new Date(Date.parse(String(req.body.date))).toISOString();
      }
      if (req.body?.venue !== undefined) {
        nextOverride.venue = String(req.body.venue).trim().slice(0, 100);
      }
      if (req.body?.overrideLeagueCode && ALLOWED_LEAGUES.has(String(req.body.overrideLeagueCode))) {
        nextOverride.overrideLeagueCode = String(req.body.overrideLeagueCode);
      }
      if (req.body?.overrideCategory) {
        nextOverride.overrideCategory = sanitizeCategory(req.body.overrideCategory);
      }

      adminOverridesMap.set(key, nextOverride);
      saveAdminOverridesToDisk();

      const tracked = trackedPredictionsMap.get(key);
      if (tracked) {
        const updatedTracked = applyAdminOverridesToMatch(tracked, category);
        trackedPredictionsMap.set(key, updatedTracked);
        saveTrackedPredictionsToDisk();
        return res.json({ ok: true, item: updatedTracked });
      }
      return res.json({ ok: true, override: nextOverride });
    } catch (err: any) {
      return res.status(err?.status || 500).json({ error: err?.message || 'Could not update tip override.' });
    }
  });

  app.post('/api/admin/tips/bulk-action', async (req, res) => {
    try {
      await requireActivatedAdmin(req);
      const action = String(req.body?.action || '');
      if (action === 'unhide_all') {
        for (const [k, ov] of adminOverridesMap.entries()) {
          if (ov.hidden) {
            adminOverridesMap.set(k, { ...ov, hidden: false, updatedAt: new Date().toISOString() });
          }
        }
        saveAdminOverridesToDisk();
        for (const [id, c] of adminCustomTipsMap.entries()) {
          if (c.hidden) {
            adminCustomTipsMap.set(id, { ...c, hidden: false });
          }
        }
        saveAdminCustomTipsToDisk();
        return res.json({ ok: true, message: 'All hidden tips are now visible again.' });
      }
      if (action === 'unpin_all') {
        for (const [k, ov] of adminOverridesMap.entries()) {
          if (ov.pinned) {
            adminOverridesMap.set(k, { ...ov, pinned: false, updatedAt: new Date().toISOString() });
          }
        }
        saveAdminOverridesToDisk();
        for (const [id, c] of adminCustomTipsMap.entries()) {
          if (c.pinned) {
            adminCustomTipsMap.set(id, { ...c, pinned: false });
          }
        }
        saveAdminCustomTipsToDisk();
        return res.json({ ok: true, message: 'Unpinned all featured tips.' });
      }
      if (action === 'clear_overrides') {
        adminOverridesMap.clear();
        saveAdminOverridesToDisk();
        return res.json({ ok: true, message: 'Cleared all match overrides back to default feed.' });
      }
      return res.status(400).json({ error: 'Unknown bulk action.' });
    } catch (err: any) {
      return res.status(err?.status || 500).json({ error: err?.message || 'Bulk action failed.' });
    }
  });

  app.get('/api/admin/runtime-config', async (req, res) => {
    try {
      await requireActivatedAdmin(req);
      const hasWelcomeImage =
        fs.existsSync(WELCOME_IMAGE_FILE) && fs.existsSync(WELCOME_IMAGE_META_FILE);
      return res.json({
        ...adminRuntimeConfig,
        hasWelcomeImage,
      });
    } catch (err: any) {
      return res.status(err?.status || 401).json({ error: err?.message || 'Unauthorized.' });
    }
  });

  app.put('/api/admin/runtime-config', async (req, res) => {
    try {
      await requireActivatedAdmin(req);
      const body = req.body ?? {};
      adminRuntimeConfig = {
        assistantEnabled:
          typeof body.assistantEnabled === 'boolean'
            ? body.assistantEnabled
            : adminRuntimeConfig.assistantEnabled,
        assistantSystemNotes:
          typeof body.assistantSystemNotes === 'string'
            ? body.assistantSystemNotes.trim().slice(0, 2000)
            : adminRuntimeConfig.assistantSystemNotes,
        assistantQuickPrompts: Array.isArray(body.assistantQuickPrompts)
          ? body.assistantQuickPrompts
              .map((s: unknown) => String(s || '').trim().slice(0, 140))
              .filter(Boolean)
              .slice(0, 8)
          : adminRuntimeConfig.assistantQuickPrompts,
        disabledLeagues: Array.isArray(body.disabledLeagues)
          ? body.disabledLeagues
              .map((l: unknown) => String(l || '').trim())
              .filter((l: string) => ALLOWED_LEAGUES.has(l))
          : adminRuntimeConfig.disabledLeagues,
        welcomeImageEnabled:
          typeof body.welcomeImageEnabled === 'boolean'
            ? body.welcomeImageEnabled
            : adminRuntimeConfig.welcomeImageEnabled,
        updatedAt: new Date().toISOString(),
      };
      saveAdminRuntimeConfigToDisk();
      return res.json({ ok: true, config: adminRuntimeConfig });
    } catch (err: any) {
      return res.status(err?.status || 500).json({ error: err?.message || 'Could not save runtime config.' });
    }
  });

  app.post('/api/admin/welcome-image', async (req, res) => {
    try {
      await requireActivatedAdmin(req);
      const dataUrl = String(req.body?.dataUrl || '').trim();
      const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
      if (!match) {
        return res.status(400).json({
          error: 'Please upload a valid PNG, JPEG, or WebP image file.',
        });
      }
      const mimeType = match[1];
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length === 0 || buffer.length > 4 * 1024 * 1024) {
        return res.status(400).json({
          error: 'Image size must be under 4 MB.',
        });
      }
      ensureTrackedDir();
      const updatedAt = new Date().toISOString();
      fs.writeFileSync(WELCOME_IMAGE_FILE, buffer);
      fs.writeFileSync(
        WELCOME_IMAGE_META_FILE,
        JSON.stringify({ mimeType, updatedAt }, null, 2),
        'utf8',
      );
      adminRuntimeConfig = {
        ...adminRuntimeConfig,
        welcomeImageEnabled: true,
        updatedAt,
      };
      saveAdminRuntimeConfigToDisk();
      return res.json({ ok: true, updatedAt });
    } catch (err: any) {
      return res.status(err?.status || 500).json({ error: err?.message || 'Could not upload welcome image.' });
    }
  });

  app.delete('/api/admin/welcome-image', async (req, res) => {
    try {
      await requireActivatedAdmin(req);
      if (fs.existsSync(WELCOME_IMAGE_FILE)) fs.unlinkSync(WELCOME_IMAGE_FILE);
      if (fs.existsSync(WELCOME_IMAGE_META_FILE)) fs.unlinkSync(WELCOME_IMAGE_META_FILE);
      return res.json({ ok: true });
    } catch (err: any) {
      return res.status(err?.status || 500).json({ error: err?.message || 'Could not remove welcome image.' });
    }
  });

  app.delete('/api/admin/tips/item', async (req, res) => {
    try {
      await requireActivatedAdmin(req);
      const category = sanitizeCategory(req.body?.category);
      const leagueCode = sanitizeLeague(req.body?.leagueCode);
      const matchId = String(req.body?.matchId || '').trim();
      if (!matchId || !/^[a-zA-Z0-9_-]{1,128}$/.test(matchId)) {
        return res.status(400).json({ error: 'Valid matchId is required.' });
      }
      if (adminCustomTipsMap.has(matchId)) {
        adminCustomTipsMap.delete(matchId);
        saveAdminCustomTipsToDisk();
      }
      const key = trackedKey(category, leagueCode, matchId);
      if (trackedPredictionsMap.has(key)) {
        trackedPredictionsMap.delete(key);
        saveTrackedPredictionsToDisk();
      }
      if (adminOverridesMap.has(key)) {
        adminOverridesMap.delete(key);
        saveAdminOverridesToDisk();
      }
      return res.json({ ok: true });
    } catch (err: any) {
      return res.status(err?.status || 500).json({ error: err?.message || 'Could not delete match tip.' });
    }
  });

  app.post('/api/email/admin-reply', async (req, res) => {
    try {
      const decoded = await requireFirebaseAdminUser(req);
      const sessionToken = String(req.headers['x-admin-session'] || '').trim();
      if (!verifyAdminSessionToken(sessionToken, decoded.uid)) {
        return res.status(403).json({
          sent: false,
          error: 'Administrator passcode activation is required before sending admin replies.',
        });
      }

      const recipientEmail = String(req.body?.recipientEmail || '').trim().slice(0, 254);
      const recipientName = String(req.body?.recipientName || 'User').trim().slice(0, 80);
      const originalSubject = String(req.body?.originalSubject || 'Your Inquiry').trim().slice(0, 120);
      const replyText = String(req.body?.replyText || '').trim().slice(0, 2500);
      const ticketId = String(req.body?.ticketId || '').trim().slice(0, 128);

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
        return res.status(400).json({
          sent: false,
          error: 'A valid recipient email address is required to send an email reply.',
        });
      }
      if (!replyText) {
        return res.status(400).json({ sent: false, error: 'Reply content cannot be empty.' });
      }

      const result = await sendEmailWithRetry({
        to: recipientEmail,
        subject: `Re: [OVOBRIAN TECH FOOTBALL] ${originalSubject}`,
        text: `Hello ${recipientName},\n\nAn administrator has replied to your message (Ref: ${ticketId}):\n\n${replyText}\n\n— OVOBRIAN TECH FOOTBALL`,
        html: `
          <div style="font-family: sans-serif; max-width: 600px; background: #080808; color: #ffffff; padding: 20px; border: 2px solid #DDAA18; border-radius: 12px;">
            <h2 style="color: #DDAA18; margin-top: 0;">OVOBRIAN TECH FOOTBALL — Administrator Reply</h2>
            <p>Hello ${escapeHtml(recipientName)},</p>
            <p style="color: #cccccc; font-size: 13px;">Reference ID: ${escapeHtml(ticketId)}</p>
            <div style="background: #292929; padding: 14px; border-radius: 8px; margin: 14px 0;">
              <p style="margin: 0; white-space: pre-wrap;">${escapeHtml(replyText)}</p>
            </div>
            <p style="color: #DDAA18; font-size: 12px; margin-bottom: 0;">OVOBRIAN TECH FOOTBALL Support Desk</p>
          </div>
        `,
        replyTo: ADMIN_EMAIL,
      });

      return res.status(result.sent ? 200 : 503).json(result);
    } catch (err: any) {
      return res.status(err?.status || 500).json({
        sent: false,
        error: err?.message || 'Failed to send administrator reply email.',
      });
    }
  });

  const CATEGORY_DISPLAY_NAMES: Record<string, string> = {
    'daily-free-tips': 'Daily Free Tips',
    'sure-odds-vip': '10+ Sure Odds VIP',
    'highstakers-vip': 'Highstakers VIP',
    'fixed-draws-vip': 'Fixed Draws VIP',
    'fixed-cs-vip': 'Fixed CS VIP',
    'fixed-ht-ft-vip': 'Fixed HT/FT VIP',
    'tycoons-vip': "Tycoon's VIP",
  };

  const CATEGORY_SECTION_ORDER: TipCategory[] = [
    'sure-odds-vip',
    'highstakers-vip',
    'fixed-draws-vip',
    'fixed-cs-vip',
    'fixed-ht-ft-vip',
    'tycoons-vip',
    'daily-free-tips',
  ];

  interface DailyPerfHighlightServer {
    matchName: string;
    leagueName: string;
    tip: string;
    finalScore: string;
    odd: string;
    outcome: 'won' | 'lost';
  }

  interface DailyPerfCategoryStatServer {
    category: string;
    label: string;
    won: number;
    total: number;
    winRatePct: number;
  }

  interface DailyPerfReportServer {
    id: string;
    dateKey: string;
    label: string;
    sectionKey: string;
    sectionLabel: string;
    isCombinedVip?: boolean;
    slotLabel?: string;
    wonCount: number;
    lostCount: number;
    pendingTodayCount: number;
    totalSettled: number;
    winRatePct: number;
    avgWonOdd: string;
    bestCategory: string;
    categoryBreakdown: DailyPerfCategoryStatServer[];
    highlights: DailyPerfHighlightServer[];
    sourceLabel: string;
    title: string;
    message: string;
    level: 'info' | 'warning';
    actionRoute: TipCategory | 'winning-history';
    generatedAtIso: string;
  }

  function loadDailyPerfReportsFromDisk(): DailyPerfReportServer[] {
    try {
      if (!fs.existsSync(DAILY_PERF_NOTIFS_FILE)) return [];
      const parsed = JSON.parse(fs.readFileSync(DAILY_PERF_NOTIFS_FILE, 'utf8'));
      if (!Array.isArray(parsed)) return [];
      const cutoff = getKampalaClockInfo().cutoff7DayKey;
      return parsed.filter(
        (r: any) =>
          typeof r?.sectionKey === 'string' &&
          Number(r?.totalSettled || 0) > 0 &&
          String(r?.dateKey || '') >= cutoff,
      );
    } catch {
      return [];
    }
  }

  function saveDailyPerfReportsToDisk(reports: DailyPerfReportServer[]) {
    try {
      ensureTrackedDir();
      fs.writeFileSync(
        DAILY_PERF_NOTIFS_FILE,
        JSON.stringify(reports.slice(0, 60), null, 2),
        'utf8',
      );
    } catch (err) {
      console.error('Could not save daily performance reports:', err);
    }
  }

  let dailyPerfCache: DailyPerfReportServer[] = loadDailyPerfReportsFromDisk();
  let lastDailyPerfRefreshMs = 0;
  let lastPreMatchSeedMs = 0;
  const recentHtScoreCache = new Map<string, { htHome?: number; htAway?: number }>();

  function toKampalaDateKey(iso: string): string {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) {
      return getKampalaClockInfo().dateKey;
    }
    return getKampalaClockInfo(dt).dateKey;
  }

  function formatShortDateLabel(dateKey: string): string {
    const dt = new Date(`${dateKey}T12:00:00Z`);
    if (Number.isNaN(dt.getTime())) return dateKey;
    return dt.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
  }

  function getDayWord(dateKey: string, clock: KampalaClockInfo): string {
    if (dateKey === clock.dateKey) return 'Today';
    if (dateKey === clock.yesterdayKey) return 'Yesterday';
    return formatShortDateLabel(dateKey);
  }

  function formatWinLossSentence(prefix: string, wonCount: number, lostCount: number): string {
    const gameWord = wonCount === 1 ? 'game' : 'games';
    const lossWord = lostCount === 1 ? 'loss' : 'losses';
    return `${prefix} won ${wonCount} ${gameWord} and ${lostCount} ${lossWord}.`;
  }

  function buildSectionReport(params: {
    dateKey: string;
    clock: KampalaClockInfo;
    sectionKey: string;
    sectionLabel: string;
    isCombinedVip: boolean;
    items: any[];
    pendingTodayCount: number;
    actionRoute: TipCategory | 'winning-history';
  }): DailyPerfReportServer {
    const {
      dateKey,
      clock,
      sectionKey,
      sectionLabel,
      isCombinedVip,
      items,
      pendingTodayCount,
      actionRoute,
    } = params;
    const dayWord = getDayWord(dateKey, clock);
    const id = `daily_perf_${dateKey.replace(/-/g, '_')}_${sectionKey.replace(/[^a-z0-9]+/gi, '_')}`;

    let wonCount = 0;
    let lostCount = 0;
    let wonOddSum = 0;
    const catMap = new Map<string, { won: number; total: number }>();

    for (const m of items) {
      const outcome = m?.prediction?.outcome === 'won' ? 'won' : 'lost';
      if (outcome === 'won') {
        wonCount += 1;
        const o = Number.parseFloat(String(m?.prediction?.odd || '1.50'));
        if (Number.isFinite(o) && o > 1) wonOddSum += o;
      } else {
        lostCount += 1;
      }
      const cat = sanitizeCategory(m?.category);
      const cur = catMap.get(cat) || { won: 0, total: 0 };
      cur.total += 1;
      if (outcome === 'won') cur.won += 1;
      catMap.set(cat, cur);
    }

    const totalSettled = wonCount + lostCount;
    const winRatePct = totalSettled > 0 ? Math.round((wonCount / totalSettled) * 100) : 0;
    const avgWonOdd = wonCount > 0 ? (wonOddSum / wonCount).toFixed(2) : '0.00';

    const categoryBreakdown: DailyPerfCategoryStatServer[] = Array.from(catMap.entries())
      .map(([cat, stats]) => ({
        category: cat,
        label: CATEGORY_DISPLAY_NAMES[cat] || cat,
        won: stats.won,
        total: stats.total,
        winRatePct: stats.total > 0 ? Math.round((stats.won / stats.total) * 100) : 0,
      }))
      .sort((a, b) => b.won - a.won || b.winRatePct - a.winRatePct);

    const slotLabel =
      clock.hour >= 22 ? '10:00 PM EAT' : clock.hour >= 15 ? '3:00 PM EAT' : '3:00 PM EAT';

    const title = isCombinedVip ? `VIP · ${dayWord}` : `${sectionLabel} · ${dayWord}`;
    const subject = isCombinedVip ? `${dayWord} VIP` : `${dayWord} ${sectionLabel}`;
    const message = formatWinLossSentence(subject, wonCount, lostCount);

    return {
      id,
      dateKey,
      label: dayWord,
      sectionKey,
      sectionLabel,
      isCombinedVip,
      slotLabel,
      wonCount,
      lostCount,
      pendingTodayCount,
      totalSettled,
      winRatePct,
      avgWonOdd,
      bestCategory: sectionLabel,
      categoryBreakdown,
      highlights: [],
      sourceLabel: sectionLabel,
      title,
      message,
      level: wonCount >= lostCount ? 'info' : 'warning',
      actionRoute,
      generatedAtIso: new Date().toISOString(),
    };
  }

  async function seedDailySectionPredictions(force = false): Promise<void> {
    const now = Date.now();
    if (!force && now - lastPreMatchSeedMs < 15 * 60_000) return;
    lastPreMatchSeedMs = now;

    const disabledSet = new Set(adminRuntimeConfig.disabledLeagues);
    const activeLeagues = ALL_LEAGUE_CODES.filter(
      (code) => ESPN_LEAGUE_CODES.has(code) && !disabledSet.has(code),
    ).slice(0, 8);
    const dateParams = ['', ...getSingleDates(0, 1)];
    const strengthEntries = await Promise.all(
      activeLeagues.map(async (code) => [code, await getLeagueStrengthMap(code)] as const),
    );
    const strengthByLeague = new Map<string, Map<string, TeamStrength>>(strengthEntries);

    const requests: Array<{ code: string; dateStr: string }> = [];
    for (const code of activeLeagues) {
      for (const dateStr of dateParams) {
        requests.push({ code, dateStr });
      }
    }

    const settled = await Promise.allSettled(
      requests.map(async ({ code, dateStr }) => {
        const query = dateStr ? `?dates=${dateStr}` : '';
        const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${code}/scoreboard${query}`;
        const json = await fetchJsonCached(url);
        const lName = String(json?.leagues?.[0]?.name ?? LEAGUE_NAMES[code] ?? code);
        const events = Array.isArray(json?.events) ? json.events : [];
        return { code, lName, events };
      }),
    );

    let lockedAny = false;
    for (const res of settled) {
      if (res.status !== 'fulfilled') continue;
      const { code, lName, events } = res.value;
      const strengthMap = strengthByLeague.get(code);
      for (const ev of events) {
        for (const cat of CATEGORY_SECTION_ORDER) {
          const normalized = normalizeEvent(ev, code, lName, strengthMap, cat);
          if (lockPreMatchPredictionIfNew(normalized, cat)) {
            lockedAny = true;
          }
        }
      }
    }

    if (lockedAny) {
      saveTrackedPredictionsToDisk();
    }
  }

  async function buildBackfillSectionItems(
    recentBaseMatches: any[],
    existingByDayCat: Set<string>,
  ): Promise<any[]> {
    const extras: any[] = [];
    const sortedRecent = [...recentBaseMatches]
      .sort((a, b) => Date.parse(b.date || '') - Date.parse(a.date || ''))
      .slice(0, 28);

    // Prefetch 1H scores once for top recent matches so HT/FT & Tycoon VIP outcomes are accurate
    const topForHt = sortedRecent.slice(0, 10);
    await Promise.allSettled(
      topForHt.map(async (m) => {
        const rawId = String(m.id || '').replace(/^wf-[^-]+-/, '');
        if (!/^\d+$/.test(rawId) || !m.leagueCode) return;
        const cacheKey = `${m.leagueCode}-${rawId}`;
        if (recentHtScoreCache.has(cacheKey)) return;
        const ht = await fetchFirstHalfScores(
          m.leagueCode,
          rawId,
          String(m.home?.team?.id || m.home?.id || ''),
          String(m.away?.team?.id || m.away?.id || ''),
        );
        recentHtScoreCache.set(cacheKey, ht);
      }),
    );

    for (const base of sortedRecent) {
      const dateKey = toKampalaDateKey(base.date || new Date().toISOString());
      const hs = Number(base.home?.score);
      const as = Number(base.away?.score);
      if (!Number.isFinite(hs) || !Number.isFinite(as)) continue;

      const rawId = String(base.id || '').replace(/^wf-[^-]+-/, '');
      const htScores = recentHtScoreCache.get(`${base.leagueCode}-${rawId}`) || {};

      for (const cat of CATEGORY_SECTION_ORDER) {
        if (existingByDayCat.has(`${dateKey}::${cat}`)) continue;
        if (cat === 'daily-free-tips') {
          extras.push(base);
          continue;
        }
        const pred = computePredictionForCategory(base, undefined, cat);
        if (
          needsHalfTimeScore(pred.tip) &&
          (typeof htScores.htHome !== 'number' || typeof htScores.htAway !== 'number')
        ) {
          continue;
        }
        const outcome = evaluateTipOutcome(
          pred.tip,
          hs,
          as,
          htScores.htHome,
          htScores.htAway,
        );
        extras.push({
          ...base,
          id: `${base.id}-${cat}`,
          category: cat,
          prediction: {
            ...pred,
            outcome,
          },
        });
      }
    }

    return extras;
  }

  async function generateDailyPerformanceReports(
    forceRefresh = false,
  ): Promise<DailyPerfReportServer[]> {
    const now = Date.now();
    if (!forceRefresh && dailyPerfCache.length > 0 && now - lastDailyPerfRefreshMs < 5 * 60_000) {
      return dailyPerfCache;
    }

    await seedDailySectionPredictions(forceRefresh);
    await syncTrackedMatchesWithLiveEspn();

    const clock = getKampalaClockInfo();
    const trackedAll = Array.from(trackedPredictionsMap.values())
      .map((m) => applyAdminOverridesToMatch(m))
      .filter((m) => !m.hidden);
    const customAll = Array.from(adminCustomTipsMap.values())
      .filter((c) => !c.hidden)
      .map((c) => customTipToMatch(c));

    const combined = [...customAll, ...trackedAll];
    const pendingByCategoryToday = new Map<string, number>();
    let pendingTodayTotal = 0;

    for (const m of combined) {
      if (m.status?.state !== 'post' && toKampalaDateKey(m.date || '') >= clock.dateKey) {
        pendingTodayTotal += 1;
        const cat = sanitizeCategory(m.category);
        pendingByCategoryToday.set(cat, (pendingByCategoryToday.get(cat) || 0) + 1);
      }
    }

    let settledItems = combined.filter(
      (m) => m.status?.state === 'post' && toKampalaDateKey(m.date || '') >= clock.cutoff7DayKey,
    );

    const existingDayCatKeys = new Set(
      settledItems.map((m) => `${toKampalaDateKey(m.date || '')}::${sanitizeCategory(m.category)}`),
    );

    // Ensure recent 7-day real matches populate active Free & VIP sections cleanly if not yet tracked
    if (existingDayCatKeys.size < CATEGORY_SECTION_ORDER.length) {
      const walkForward = await getWalkForwardHistoricalBacktest().catch(() => ({
        trackedMatches: [],
        mlSamples: [],
        generatedAt: new Date().toISOString(),
      }));
      const recentWf = walkForward.trackedMatches.filter(
        (m: any) => toKampalaDateKey(m.date || '') >= clock.cutoff7DayKey,
      );
      if (recentWf.length > 0) {
        const backfilled = await buildBackfillSectionItems(recentWf, existingDayCatKeys);
        settledItems = [...settledItems, ...backfilled];
      }
    }

    const byDayAndCat = new Map<string, Map<TipCategory, any[]>>();
    for (const m of settledItems) {
      const dateKey = toKampalaDateKey(m.date || new Date().toISOString());
      if (dateKey < clock.cutoff7DayKey) continue;
      const cat = sanitizeCategory(m.category);
      let catMap = byDayAndCat.get(dateKey);
      if (!catMap) {
        catMap = new Map<TipCategory, any[]>();
        byDayAndCat.set(dateKey, catMap);
      }
      const list = catMap.get(cat) || [];
      list.push(m);
      catMap.set(cat, list);
    }

    const sortedDayKeys = Array.from(byDayAndCat.keys())
      .sort((a, b) => b.localeCompare(a))
      .slice(0, 7);

    const reports: DailyPerfReportServer[] = [];
    for (const dayKey of sortedDayKeys) {
      const catMap = byDayAndCat.get(dayKey);
      if (!catMap) continue;

      const vipItemsForDay: any[] = [];
      const sectionReportsForDay: DailyPerfReportServer[] = [];

      for (const cat of CATEGORY_SECTION_ORDER) {
        const items = catMap.get(cat) || [];
        if (items.length === 0) continue;
        if (cat !== 'daily-free-tips') {
          vipItemsForDay.push(...items);
        }
        sectionReportsForDay.push(
          buildSectionReport({
            dateKey: dayKey,
            clock,
            sectionKey: cat,
            sectionLabel: CATEGORY_DISPLAY_NAMES[cat] || cat,
            isCombinedVip: false,
            items,
            pendingTodayCount: dayKey === clock.dateKey ? pendingByCategoryToday.get(cat) || 0 : 0,
            actionRoute: cat,
          }),
        );
      }

      if (vipItemsForDay.length > 0) {
        reports.push(
          buildSectionReport({
            dateKey: dayKey,
            clock,
            sectionKey: 'vip-combined',
            sectionLabel: 'VIP Daily Recap',
            isCombinedVip: true,
            items: vipItemsForDay,
            pendingTodayCount: dayKey === clock.dateKey ? pendingTodayTotal : 0,
            actionRoute: 'winning-history',
          }),
        );
      }

      reports.push(...sectionReportsForDay);
    }

    dailyPerfCache = reports.slice(0, 60);
    lastDailyPerfRefreshMs = Date.now();
    saveDailyPerfReportsToDisk(dailyPerfCache);
    if (dailyPerfCache.length > 0) {
      void maybeAutoBroadcastDailyPush(dailyPerfCache).catch(() => {
        // Ignore background push failures
      });
    }
    return dailyPerfCache;
  }

  app.get('/api/notifications/daily-performance', async (_req, res) => {
    try {
      const reports = await generateDailyPerformanceReports(false);
      return res.json({
        reports,
        latest: reports[0] ?? null,
        nextAutoCheckIso: getNextEatSlotIso(),
      });
    } catch (err: any) {
      return res.status(500).json({
        error: err?.message || 'Failed to load daily prediction performance notifications.',
      });
    }
  });

  app.post('/api/notifications/daily-performance/generate', async (_req, res) => {
    try {
      const reports = await generateDailyPerformanceReports(true);
      return res.json({
        generated: true,
        report: reports[0] ?? null,
        reports,
      });
    } catch (err: any) {
      return res.status(500).json({
        error: err?.message || 'Could not generate today performance recap.',
      });
    }
  });

  app.get('/api/push/vapid-public-key', (_req, res) => {
    return res.json({
      publicKey: VAPID_KEYS.publicKey,
      subscriberCount: loadPushSubscriptions().length,
    });
  });

  app.post('/api/push/subscribe', async (req, res) => {
    try {
      const sub = req.body?.subscription;
      const endpoint = String(sub?.endpoint || '').trim();
      const p256dh = String(sub?.keys?.p256dh || '').trim();
      const auth = String(sub?.keys?.auth || '').trim();
      if (!endpoint || !p256dh || !auth) {
        return res.status(400).json({ error: 'Valid Web Push subscription object is required.' });
      }
      const existing = loadPushSubscriptions();
      const nextItem: StoredPushSubscription = {
        endpoint,
        expirationTime: typeof sub?.expirationTime === 'number' ? sub.expirationTime : null,
        keys: { p256dh, auth },
        subscribedAtIso: new Date().toISOString(),
        userAgent: String(req.headers['user-agent'] || '').slice(0, 160),
      };
      const isNew = !existing.some((s) => s.endpoint === endpoint);
      const filtered = existing.filter((s) => s.endpoint !== endpoint);
      filtered.push(nextItem);
      savePushSubscriptions(filtered.slice(-500));

      if (Boolean(req.body?.sendWelcome) || isNew) {
        const latest = dailyPerfCache[0];
        const welcomePayload: PushBroadcastPayload = latest
          ? {
              title: latest.title,
              body: latest.message,
              tag: `ovobrian-welcome-${latest.id}`,
              url: '/',
              actionRoute: latest.actionRoute,
            }
          : {
              title: 'OVOBRIAN TECH FOOTBALL — Daily Alerts Active',
              body: 'Automatic VIP & Free win/loss recaps arrive daily at 3:00 PM and 10:00 PM EAT.',
              tag: 'ovobrian-welcome-active',
              url: '/',
              actionRoute: 'winning-history',
            };
        try {
          await webpush.sendNotification(
            {
              endpoint: nextItem.endpoint,
              expirationTime: nextItem.expirationTime ?? null,
              keys: nextItem.keys,
            },
            JSON.stringify({ ...welcomePayload, timestamp: Date.now() }),
            { TTL: 3600 },
          );
        } catch {
          // Ignore welcome send error if push gateway throttles
        }
      }

      return res.json({
        subscribed: true,
        subscriberCount: filtered.length,
      });
    } catch (err: any) {
      return res.status(500).json({
        error: err?.message || 'Could not register push subscription.',
      });
    }
  });

  app.post('/api/push/unsubscribe', (req, res) => {
    const endpoint = String(req.body?.endpoint || '').trim();
    if (!endpoint) {
      return res.status(400).json({ error: 'Endpoint is required.' });
    }
    const filtered = loadPushSubscriptions().filter((s) => s.endpoint !== endpoint);
    savePushSubscriptions(filtered);
    return res.json({ subscribed: false, subscriberCount: filtered.length });
  });

  app.post('/api/push/send-daily', async (_req, res) => {
    try {
      const reports = await generateDailyPerformanceReports(true);
      if (reports.length === 0) {
        return res.status(404).json({ error: 'No daily performance report available yet.' });
      }
      const latestDayKey = reports[0].dateKey;
      const sectionBatch = reports.filter((r) => r.dateKey === latestDayKey && !r.isCombinedVip);
      const targets = sectionBatch.length > 0 ? sectionBatch.slice(0, 8) : [reports[0]];

      let maxSentCount = 0;
      let totalRemoved = 0;
      let totalSubs = 0;
      for (const rep of targets) {
        const result = await broadcastPushToAll({
          title: rep.title,
          body: rep.message,
          tag: `ovobrian-manual-${rep.sectionKey}-${rep.dateKey}`,
          url: '/',
          actionRoute: rep.actionRoute,
        });
        maxSentCount = Math.max(maxSentCount, result.sentCount);
        totalRemoved += result.removedCount;
        totalSubs = result.totalSubscribers;
      }

      return res.json({
        ok: true,
        report: reports[0],
        reports: targets,
        sentCount: maxSentCount,
        removedCount: totalRemoved,
        totalSubscribers: totalSubs,
        slotLabel: reports[0].slotLabel || '3:00 PM EAT',
      });
    } catch (err: any) {
      return res.status(500).json({
        error: err?.message || 'Could not send daily Web Push broadcast.',
      });
    }
  });

  app.post('/api/push/broadcast', async (req, res) => {
    try {
      await requireActivatedAdmin(req);
      const title = String(req.body?.title || '').trim().slice(0, 120);
      const body = String(req.body?.body || '').trim().slice(0, 400);
      const actionRoute = String(req.body?.actionRoute || 'daily-free-tips').trim();
      if (!title || !body) {
        return res.status(400).json({ error: 'Title and message body are required.' });
      }
      const result = await broadcastPushToAll({
        title,
        body,
        tag: `ovobrian-admin-${Date.now()}`,
        url: '/',
        actionRoute,
      });
      return res.json({ ok: true, ...result });
    } catch (err: any) {
      return res.status(err?.status || 500).json({
        error: err?.message || 'Could not send administrator push broadcast.',
      });
    }
  });

  const goalAlertEngine = mountGoalAlertEngine({
    app,
    dataDir: TRACKED_DIR,
    adminApp,
    leagueCodes: [...ALL_LEAGUE_CODES].filter((code) => ESPN_LEAGUE_CODES.has(code)),
    leagueNames: LEAGUE_NAMES,
    getDisabledLeagues: () => adminRuntimeConfig.disabledLeagues,
    loadWebPushSubscriptions: loadPushSubscriptions,
    saveWebPushSubscriptions: savePushSubscriptions,
    webpushClient: webpush,
  });

  app.post('/api/slips/settle', async (req, res) => {
    try {
      const legsRaw = Array.isArray(req.body?.legs) ? req.body.legs.slice(0, 25) : [];
      if (legsRaw.length === 0) {
        return res.status(400).json({ error: 'Provide at least one leg to settle.' });
      }

      const settledLegs = await Promise.all(
        legsRaw.map(async (leg: any) => {
          const matchId = String(leg?.matchId || '').trim();
          const leagueCode = sanitizeLeague(leg?.leagueCode || 'eng.1');
          const tip = String(leg?.tip || '').trim();
          if (!matchId || !tip) {
            return {
              matchId,
              leagueCode,
              tip,
              outcome: 'pending' as const,
              finalScore: undefined as string | undefined,
            };
          }

          // 1. Check tracked predictions map first
          const trackedMatch =
            trackedPredictionsMap.get(trackedKey('daily-free-tips', leagueCode, matchId)) ||
            Array.from(trackedPredictionsMap.values()).find(
              (m) => String(m?.id) === matchId && m?.leagueCode === leagueCode,
            );

          let homeScore: number | null = null;
          let awayScore: number | null = null;
          let htHome: number | undefined;
          let htAway: number | undefined;
          let firstGoalSide: 'home' | 'away' | 'none' | undefined;
          let state: 'pre' | 'in' | 'post' = 'pre';

          if (trackedMatch?.status?.state === 'post') {
            const hs = Number(trackedMatch?.home?.score);
            const as = Number(trackedMatch?.away?.score);
            if (Number.isFinite(hs) && Number.isFinite(as)) {
              homeScore = hs;
              awayScore = as;
              state = 'post';
            }
          }

          // 2. Query live ESPN summary when needed or for HT / First Goal precision
          const needsHtOrFirstGoal =
            /1st Half|Win Either Half|Half |First Goal/i.test(tip);
          if (
            ESPN_LEAGUE_CODES.has(leagueCode) &&
            /^\d+$/.test(matchId) &&
            (state !== 'post' || needsHtOrFirstGoal)
          ) {
            try {
              const sumUrl = `https://site.api.espn.com/apis/site/v2/sports/soccer/${leagueCode}/summary?event=${matchId}`;
              const sum = await fetchJsonCached(sumUrl);
              const headerComp = sum?.header?.competitions?.[0];
              const compState = headerComp?.status?.type?.state;
              if (compState === 'post' || headerComp?.status?.type?.completed) {
                state = 'post';
                const comps = Array.isArray(headerComp?.competitors) ? headerComp.competitors : [];
                const hComp = comps.find((c: any) => c?.homeAway === 'home') ?? comps[0];
                const aComp = comps.find((c: any) => c?.homeAway === 'away') ?? comps[1];
                const hs = Number(hComp?.score);
                const as = Number(aComp?.score);
                if (Number.isFinite(hs) && Number.isFinite(as)) {
                  homeScore = hs;
                  awayScore = as;
                }
                const hId = String(hComp?.team?.id || '');
                const aId = String(aComp?.team?.id || '');
                const keyEvents = Array.isArray(sum?.keyEvents) ? sum.keyEvents : [];
                const scoringEvents = keyEvents.filter((e: any) => e?.scoringPlay);
                if (scoringEvents.length > 0) {
                  let h1 = 0;
                  let a1 = 0;
                  const firstTeamId = String(scoringEvents[0]?.team?.id || '');
                  if (firstTeamId === hId) firstGoalSide = 'home';
                  else if (firstTeamId === aId) firstGoalSide = 'away';
                  for (const ev of scoringEvents) {
                    const pNum = Number(ev?.period?.number ?? 0);
                    const min = Number.parseInt(String(ev?.clock?.displayValue || ''), 10);
                    if (pNum === 1 || (!Number.isNaN(min) && min <= 45)) {
                      const tId = String(ev?.team?.id || '');
                      if (tId === hId) h1 += 1;
                      else if (tId === aId) a1 += 1;
                    }
                  }
                  htHome = h1;
                  htAway = a1;
                } else if (homeScore === 0 && awayScore === 0) {
                  htHome = 0;
                  htAway = 0;
                  firstGoalSide = 'none';
                }
              }
            } catch {
              // Keep pending if upstream unavailable
            }
          }

          if (state !== 'post' || homeScore === null || awayScore === null) {
            return {
              matchId,
              leagueCode,
              tip,
              outcome: 'pending' as const,
              finalScore: undefined as string | undefined,
            };
          }

          const outcome = evaluateTipOutcome(
            tip,
            homeScore,
            awayScore,
            htHome,
            htAway,
            firstGoalSide,
          );
          return {
            matchId,
            leagueCode,
            tip,
            outcome,
            finalScore: `${homeScore}-${awayScore}`,
          };
        }),
      );

      const hasLost = settledLegs.some((l) => l.outcome === 'lost');
      const allSettled = settledLegs.every((l) => l.outcome !== 'pending');
      const slipStatus: 'pending' | 'won' | 'lost' = hasLost
        ? 'lost'
        : allSettled
          ? 'won'
          : 'pending';

      return res.json({
        status: slipStatus,
        legs: settledLegs,
        settledAtIso: new Date().toISOString(),
      });
    } catch (err: any) {
      return res.status(500).json({
        error: err?.message || 'Could not settle slip selections.',
      });
    }
  });

  async function gatherUpcomingGroundedCandidates(limitLeagues = 8) {
    const disabledSet = new Set(adminRuntimeConfig.disabledLeagues);
    const activeLeagues = ALL_LEAGUE_CODES.filter(
      (code) => ESPN_LEAGUE_CODES.has(code) && !disabledSet.has(code),
    ).slice(0, limitLeagues);

    const dateParams = ['', ...getSingleDates(0, 3)];
    const strengthEntries = await Promise.all(
      activeLeagues.map(async (code) => [code, await getLeagueStrengthMap(code)] as const),
    );
    const strengthByLeague = new Map<string, Map<string, TeamStrength>>(strengthEntries);

    const requests: Array<{ code: string; dateStr: string }> = [];
    for (const code of activeLeagues) {
      for (const dateStr of dateParams) {
        requests.push({ code, dateStr });
      }
    }

    const settled = await Promise.allSettled(
      requests.map(async ({ code, dateStr }) => {
        const query = dateStr ? `?dates=${dateStr}` : '';
        const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${code}/scoreboard${query}`;
        const json = await fetchJsonCached(url);
        const lName = String(json?.leagues?.[0]?.name ?? LEAGUE_NAMES[code] ?? code);
        const events = Array.isArray(json?.events) ? json.events : [];
        const strengthMap = strengthByLeague.get(code);
        return events.map((ev: any) => normalizeEvent(ev, code, lName, strengthMap, 'daily-free-tips'));
      }),
    );

    const deduped = new Map<string, any>();
    for (const r of settled) {
      if (r.status !== 'fulfilled') continue;
      for (const m of r.value) {
        if (!m?.id || m.status?.state !== 'pre') continue;
        const withOv = applyAdminOverridesToMatch(m, 'daily-free-tips');
        if (withOv.hidden) continue;
        const enriched = enrichMatchAnalytics(withOv, strengthByLeague.get(withOv.leagueCode), 'daily-free-tips');
        deduped.set(`${enriched.leagueCode}-${enriched.id}`, enriched);
      }
    }

    return Array.from(deduped.values())
      .sort((a, b) => (b.prediction?.confidence ?? 0) - (a.prediction?.confidence ?? 0))
      .slice(0, 24);
  }

  app.post('/api/assistant/build-slip', async (req, res) => {
    try {
      if (!adminRuntimeConfig.assistantEnabled) {
        return res.status(503).json({
          error: 'The Football Assistant is currently paused by the administrator.',
        });
      }
      const bankrollUgx = Math.max(1000, Math.min(100_000_000, Number(req.body?.bankrollUgx) || 50000));
      const targetOdds = Math.max(1.5, Math.min(25, Number(req.body?.targetOdds) || 4.5));
      const legsTarget = Math.max(2, Math.min(7, Math.round(Number(req.body?.legsCount) || 3)));
      const bookmaker = String(req.body?.bookmaker || 'betPawa Uganda').slice(0, 40);
      const preference = String(req.body?.preference || 'Balanced value').slice(0, 140);

      const candidates = await gatherUpcomingGroundedCandidates(8);
      if (candidates.length === 0) {
        return res.status(404).json({
          error: 'No upcoming live fixtures are scheduled in the next 72 hours to build a slip from.',
        });
      }

      const candidateMap = new Map<string, any>();
      const compactCandidates = candidates.map((m) => {
        const key = `${m.leagueCode}:${m.id}`;
        candidateMap.set(key, m);
        const alt1 = m.prediction?.secondaryMarkets?.btts;
        const alt2 = m.prediction?.secondaryMarkets?.overUnder25;
        return {
          key,
          leagueName: m.leagueName,
          match: `${m.home.team.shortName} vs ${m.away.team.shortName}`,
          date: m.date,
          primaryTip: m.prediction.tip,
          primaryOdd: m.prediction.odd,
          primaryConfidence: m.prediction.confidence,
          bttsOption: alt1 ? `${alt1.label} @ ${alt1.odd} (${alt1.prob}%)` : null,
          ou25Option: alt2 ? `${alt2.label} @ ${alt2.odd} (${alt2.prob}%)` : null,
        };
      });

      const fallbackBuild = () => {
        const picked: any[] = [];
        let prod = 1;
        for (const m of candidates) {
          if (picked.length >= legsTarget) break;
          picked.push({
            matchId: m.id,
            leagueCode: m.leagueCode,
            leagueName: m.leagueName,
            homeName: m.home.team.shortName,
            awayName: m.away.team.shortName,
            date: m.date,
            tip: m.prediction.tip,
            odd: m.prediction.odd,
            confidence: Number(m.prediction.confidence || 70),
            reason: `Statistical model consensus (${m.prediction.confidence}% confidence).`,
          });
          prod *= parseFloat(m.prediction.odd) || 1.5;
        }
        return res.json({
          title: `${legsTarget}-Leg Smart UGX Slip`,
          strategySummary: `Built directly from the highest-confidence upcoming model fixtures targeting ~${targetOdds}x.`,
          targetBookmaker: bookmaker,
          recommendedStakeUgx: Math.max(1000, Math.round((bankrollUgx * 0.05) / 500) * 500),
          combinedOdds: Number(prod.toFixed(2)),
          legs: picked,
          disclaimer: 'Probabilistic football guidance based strictly on live fixture models. Stake responsibly.',
        });
      };

      if (!aiClient) {
        return fallbackBuild();
      }

      const slipSchema = {
        type: 'object',
        properties: {
          title: { type: 'string' },
          strategySummary: { type: 'string' },
          recommendedStakeUgx: { type: 'number' },
          legs: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                key: { type: 'string' },
                marketChoice: { type: 'string', enum: ['primary', 'btts', 'over25'] },
                reason: { type: 'string' },
              },
              required: ['key', 'marketChoice', 'reason'],
            },
          },
        },
        required: ['title', 'strategySummary', 'recommendedStakeUgx', 'legs'],
      };

      let parsed: any = null;
      try {
        const interaction = await aiClient.interactions.create({
          model: 'gemini-4-hydrogen',
          store: false,
          system_instruction:
            'You are a Ugandan football analyst building an accumulator slip strictly from the provided candidate fixtures. Select ONLY keys present in the JSON list. Never invent fixtures, teams, or odds. Keep reasons plain-English and under 120 chars.',
          input:
            `User preferences: bookmaker=${bookmaker}, bankrollUGX=${bankrollUgx}, targetOdds=${targetOdds}, desiredLegs=${legsTarget}, style="${preference}".\n` +
            `Available live upcoming fixtures:\n${JSON.stringify(compactCandidates)}`,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: slipSchema,
          },
        });

        const rawJsonText = (interaction as { output_text?: string }).output_text || '';
        parsed = JSON.parse(rawJsonText);
      } catch {
        return fallbackBuild();
      }

      const seen = new Set<string>();
      const validatedLegs: any[] = [];
      let combined = 1;
      for (const item of Array.isArray(parsed?.legs) ? parsed.legs : []) {
        const m = candidateMap.get(String(item?.key || ''));
        if (!m || seen.has(m.id)) continue;
        seen.add(m.id);
        let tip = m.prediction.tip;
        let odd = m.prediction.odd;
        let conf = Number(m.prediction.confidence || 70);
        if (item.marketChoice === 'btts' && m.prediction?.secondaryMarkets?.btts) {
          tip = m.prediction.secondaryMarkets.btts.label;
          odd = m.prediction.secondaryMarkets.btts.odd;
          conf = m.prediction.secondaryMarkets.btts.prob;
        } else if (item.marketChoice === 'over25' && m.prediction?.secondaryMarkets?.overUnder25) {
          tip = m.prediction.secondaryMarkets.overUnder25.label;
          odd = m.prediction.secondaryMarkets.overUnder25.odd;
          conf = m.prediction.secondaryMarkets.overUnder25.prob;
        }
        combined *= parseFloat(odd) || 1.5;
        validatedLegs.push({
          matchId: m.id,
          leagueCode: m.leagueCode,
          leagueName: m.leagueName,
          homeName: m.home.team.shortName,
          awayName: m.away.team.shortName,
          date: m.date,
          tip,
          odd,
          confidence: conf,
          reason: stripRawMarkdownSymbols(String(item?.reason || 'Model consensus pick')),
        });
      }

      if (validatedLegs.length === 0) {
        return fallbackBuild();
      }

      const safeStake = Math.max(
        1000,
        Math.min(
          Math.round(bankrollUgx * 0.2),
          Math.round((Number(parsed?.recommendedStakeUgx) || bankrollUgx * 0.05) / 500) * 500,
        ),
      );

      return res.json({
        title: stripRawMarkdownSymbols(String(parsed?.title || `${validatedLegs.length}-Leg UGX Smart Slip`)),
        strategySummary: stripRawMarkdownSymbols(String(parsed?.strategySummary || 'Grounded in today model projections.')),
        targetBookmaker: bookmaker,
        recommendedStakeUgx: safeStake,
        combinedOdds: Number(combined.toFixed(2)),
        legs: validatedLegs,
        disclaimer: 'Probabilistic football guidance based strictly on live fixture models. Stake responsibly.',
      });
    } catch (err: any) {
      return res.status(502).json({
        error: err?.message || 'Unable to generate custom UGX slip right now.',
      });
    }
  });

  app.get('/api/assistant/morning-briefing', async (_req, res) => {
    try {
      const candidates = await gatherUpcomingGroundedCandidates(8);
      const dateLabel = new Date().toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
        timeZone: 'Africa/Kampala',
      });

      const topReal = candidates.slice(0, 5);
      const fallbackBriefing = {
        dateLabel,
        headline: `${dateLabel} Matchday Analysis Briefing`,
        summary:
          topReal.length > 0
            ? `Tracked ${candidates.length} upcoming fixtures across active leagues. Top statistical edges highlight ${topReal[0].home.team.shortName} vs ${topReal[0].away.team.shortName}.`
            : 'No live upcoming fixtures are scheduled in the immediate matchday window.',
        topPicks: topReal.slice(0, 3).map((m) => ({
          match: `${m.home.team.shortName} vs ${m.away.team.shortName}`,
          leagueName: m.leagueName,
          tip: String(m.prediction.tip).replace(/^TIP:\s*/i, ''),
          odd: m.prediction.odd,
          confidence: Number(m.prediction.confidence || 70),
          angle: `Model agreement ${m.prediction.modelAgreementPct ?? 75}% · xG ${m.prediction.expectedGoals ?? 2.4}`,
        })),
        riskWatch: [
          'Always verify confirmed starting lineups 60 minutes before kickoff.',
          'Fixtures with >= 29% draw probability carry extra variance for straight 1X2 tickets.',
        ],
        disclaimer: 'Analytical briefing derived from live model metrics; outcomes are probabilistic.',
      };

      if (!aiClient || topReal.length === 0) {
        return res.json(fallbackBriefing);
      }

      const briefingSchema = {
        type: 'object',
        properties: {
          headline: { type: 'string' },
          summary: { type: 'string' },
          riskWatch: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        required: ['headline', 'summary', 'riskWatch'],
      };

      const compactTop = topReal.map((m) => ({
        match: `${m.home.team.shortName} vs ${m.away.team.shortName}`,
        leagueName: m.leagueName,
        tip: m.prediction.tip,
        odd: m.prediction.odd,
        confidence: m.prediction.confidence,
        drawPct: m.prediction.probabilities?.draw,
        expectedGoals: m.prediction.expectedGoals,
      }));

      try {
        const interaction = await aiClient.interactions.create({
          model: 'gemini-4-hydrogen',
          store: false,
          system_instruction:
            'Write a crisp, grounded Kampala morning matchday briefing in plain everyday English using ONLY the provided real fixture list. Never invent teams, fixtures, or odds. Zero markdown symbols.',
          input: `Date (EAT): ${dateLabel}\nTop upcoming model fixtures:\n${JSON.stringify(compactTop)}`,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: briefingSchema,
          },
        });

        const rawText = (interaction as { output_text?: string }).output_text || '';
        const parsed = JSON.parse(rawText);
        return res.json({
          ...fallbackBriefing,
          headline: stripRawMarkdownSymbols(String(parsed?.headline || fallbackBriefing.headline)),
          summary: stripRawMarkdownSymbols(String(parsed?.summary || fallbackBriefing.summary)),
          riskWatch: Array.isArray(parsed?.riskWatch) && parsed.riskWatch.length > 0
            ? parsed.riskWatch.slice(0, 3).map((s: any) => stripRawMarkdownSymbols(String(s)))
            : fallbackBriefing.riskWatch,
        });
      } catch {
        return res.json(fallbackBriefing);
      }
    } catch (err: any) {
      return res.status(502).json({
        error: err?.message || 'Unable to generate morning briefing right now.',
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      appType: 'spa',
    });
    // Vite 8 @vite/client still invokes transport.connect() in middlewareMode
    // even when hmr: false and ws: false are set, causing spurious WebSocket errors.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) return next();
        const patched = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket disabled in middleware mode */',
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;',
          );
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        return res.send(patched);
      } catch (err) {
        return next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OVOBRIAN TECH FOOTBALL server running on http://0.0.0.0:${PORT}`);
    setTimeout(() => {
      warmCsvSnapshots([...ALL_LEAGUE_CODES]);
    }, 1500).unref();
    setTimeout(() => {
      void generateDailyPerformanceReports(true).catch((err) => {
        console.error('Initial daily performance notification check error:', err?.message);
      });
    }, 4500).unref();
    setInterval(() => {
      void generateDailyPerformanceReports(true).catch((err) => {
        console.error('Scheduled EAT daily performance notification check error:', err?.message);
      });
    }, 5 * 60_000).unref();
    goalAlertEngine.start();
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
