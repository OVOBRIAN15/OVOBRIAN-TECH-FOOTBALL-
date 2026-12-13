import { GoogleGenAI } from '@google/genai';
import express from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TRACKED_DIR = path.resolve(__dirname, '.data');
const TRACKED_FILE = path.resolve(TRACKED_DIR, 'tracked-predictions.json');
const ADMIN_AUTH_FILE = path.resolve(TRACKED_DIR, 'admin-auth.json');
const ADMIN_COADMINS_FILE = path.resolve(TRACKED_DIR, 'admin-roles.json');
const ADMIN_CUSTOM_TIPS_FILE = path.resolve(TRACKED_DIR, 'admin-custom-tips.json');
const ADMIN_OVERRIDES_FILE = path.resolve(TRACKED_DIR, 'admin-tip-overrides.json');
const ADMIN_RUNTIME_CONFIG_FILE = path.resolve(TRACKED_DIR, 'admin-site-config.json');
const WELCOME_IMAGE_FILE = path.resolve(TRACKED_DIR, 'welcome-avatar.bin');
const WELCOME_IMAGE_META_FILE = path.resolve(TRACKED_DIR, 'welcome-avatar-meta.json');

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

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      'Content-Type': 'application/json',
    },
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
    throw new Error(`Resend API error (${res.status}): ${errBody.slice(0, 180)}`);
  }
}

async function sendEmailWithRetry(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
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

const ALL_LEAGUE_CODES = [
  'eng.1',
  'esp.1',
  'ita.1',
  'ger.1',
  'fra.1',
  'uefa.champions',
  'uefa.europa',
  'ksa.1',
  'eng.2',
  'ned.1',
  'por.1',
  'usa.1',
] as const;

const ALLOWED_LEAGUES = new Set<string>(ALL_LEAGUE_CODES);

const LEAGUE_NAMES: Record<string, string> = {
  'eng.1': 'English Premier League',
  'esp.1': 'Spanish La Liga',
  'ita.1': 'Italian Serie A',
  'ger.1': 'German Bundesliga',
  'fra.1': 'French Ligue 1',
  'uefa.champions': 'UEFA Champions League',
  'uefa.europa': 'UEFA Europa League',
  'ksa.1': 'Saudi Pro League',
  'eng.2': 'English League Championship',
  'ned.1': 'Dutch Eredivisie',
  'por.1': 'Portuguese Primeira Liga',
  'usa.1': 'MLS',
};

const LEAGUE_COUNTRIES: Record<
  string,
  { country: string; countryCode: 'GB' | 'ES' | 'IT' | 'DE' | 'FR' | 'EU' | 'SA' | 'NL' | 'PT' | 'US' }
> = {
  'eng.1': { country: 'ENGLAND', countryCode: 'GB' },
  'esp.1': { country: 'SPAIN', countryCode: 'ES' },
  'ita.1': { country: 'ITALY', countryCode: 'IT' },
  'ger.1': { country: 'GERMANY', countryCode: 'DE' },
  'fra.1': { country: 'FRANCE', countryCode: 'FR' },
  'uefa.champions': { country: 'EUROPE', countryCode: 'EU' },
  'uefa.europa': { country: 'EUROPE', countryCode: 'EU' },
  'ksa.1': { country: 'SAUDI ARABIA', countryCode: 'SA' },
  'eng.2': { country: 'ENGLAND', countryCode: 'GB' },
  'ned.1': { country: 'NETHERLANDS', countryCode: 'NL' },
  'por.1': { country: 'PORTUGAL', countryCode: 'PT' },
  'usa.1': { country: 'USA', countryCode: 'US' },
};

interface CacheEntry {
  expiresAt: number;
  data: unknown;
}

interface TeamStrength {
  ppg: number;
  gfPerGame: number;
  gaPerGame: number;
}

const apiCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 90_000;

async function fetchJsonCached(url: string): Promise<any> {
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
    apiCache.set(url, { expiresAt: now + CACHE_TTL_MS, data: json });
    return json;
  } finally {
    clearTimeout(timer);
  }
}

async function getLeagueStrengthMap(leagueCode: string): Promise<Map<string, TeamStrength>> {
  const map = new Map<string, TeamStrength>();
  try {
    const url = `https://site.api.espn.com/apis/v2/sports/soccer/${leagueCode}/standings`;
    const json = await fetchJsonCached(url);
    const entries = json?.children?.[0]?.standings?.entries ?? [];
    for (const entry of entries) {
      const teamId = String(entry?.team?.id ?? '');
      if (!teamId) continue;
      const statMap = new Map<string, number>();
      for (const s of entry?.stats ?? []) {
        statMap.set(String(s.name), Number(s.value ?? 0));
      }
      const gp = Math.max(1, statMap.get('gamesPlayed') ?? 1);
      const pts = statMap.get('points') ?? 0;
      const gf = statMap.get('pointsFor') ?? 0;
      const ga = statMap.get('pointsAgainst') ?? 0;
      map.set(teamId, {
        ppg: pts / gp,
        gfPerGame: gf / gp,
        gaPerGame: ga / gp,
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
    case 'TIP: Over 2.5 Goals':
      return total >= 3 ? 'won' : 'lost';
    case 'TIP: Over 1.5 Goals':
      return total >= 2 ? 'won' : 'lost';
    case 'TIP: Home or Draw':
      return homeScore >= awayScore ? 'won' : 'lost';
    case 'TIP: Away or Draw':
      return awayScore >= homeScore ? 'won' : 'lost';
    case 'TIP: Both Score & Over 2.5':
      return bothScored && total >= 3 ? 'won' : 'lost';
    case 'TIP: Home & Over 1.5':
      return homeScore > awayScore && total >= 2 ? 'won' : 'lost';
    case 'TIP: Away & Over 1.5':
      return awayScore > homeScore && total >= 2 ? 'won' : 'lost';
    case 'TIP: Home & Over 2.5':
      return homeScore > awayScore && total >= 3 ? 'won' : 'lost';
    case 'TIP: Away & Over 2.5':
      return awayScore > homeScore && total >= 3 ? 'won' : 'lost';
    case 'TIP: Home & Both Score':
      return homeScore > awayScore && bothScored ? 'won' : 'lost';
    case 'TIP: Away & Both Score':
      return awayScore > homeScore && bothScored ? 'won' : 'lost';
    case 'TIP: Draw & Both Score':
      return homeScore === awayScore && bothScored ? 'won' : 'lost';
    case 'TIP: Draw & Under 2.5':
      return homeScore === awayScore && total <= 2 ? 'won' : 'lost';
    default:
      break;
  }

  if (typeof htHome === 'number' && typeof htAway === 'number') {
    const htRes = htHome > htAway ? 'Home' : htAway > htHome ? 'Away' : 'Draw';
    const ftRes = homeScore > awayScore ? 'Home' : awayScore > homeScore ? 'Away' : 'Draw';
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

function parseFormPpg(form: unknown): number | null {
  const letters = String(form || '')
    .toUpperCase()
    .replace(/[^WDL]/g, '');
  if (!letters) return null;
  let pts = 0;
  for (const ch of letters) {
    if (ch === 'W') pts += 3;
    else if (ch === 'D') pts += 1;
  }
  return pts / letters.length;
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

function computePredictionForCategory(
  match: any,
  strengthMap?: Map<string, TeamStrength>,
  category: TipCategory = 'daily-free-tips',
): { tip: string; odd: string; confidence: number; outcome: 'pending' | 'won' | 'lost' } {
  const homeStr = strengthMap?.get(match.home.team.id);
  const awayStr = strengthMap?.get(match.away.team.id);

  const homeBasePpg = homeStr?.ppg ?? 1.4;
  const awayBasePpg = awayStr?.ppg ?? 1.35;
  const homeFormPpg = parseFormPpg(match?.home?.form);
  const awayFormPpg = parseFormPpg(match?.away?.form);

  const homePpg = homeFormPpg !== null ? homeBasePpg * 0.72 + homeFormPpg * 0.28 : homeBasePpg;
  const awayPpg = awayFormPpg !== null ? awayBasePpg * 0.72 + awayFormPpg * 0.28 : awayBasePpg;

  const homeGf = homeStr?.gfPerGame ?? 1.35;
  const awayGf = awayStr?.gfPerGame ?? 1.25;
  const homeGa = homeStr?.gaPerGame ?? 1.2;
  const awayGa = awayStr?.gaPerGame ?? 1.25;

  const lambdaHome = Math.min(3.2, Math.max(0.55, (homeGf + awayGa) / 2 + 0.16));
  const lambdaAway = Math.min(2.9, Math.max(0.45, (awayGf + homeGa) / 2 - 0.08));
  const expectedGoals = lambdaHome + lambdaAway;
  const ppgDiff = homePpg + 0.25 - awayPpg;
  const seed = hashMatchSeed(String(match.id || '0'), category);

  // Compute Poisson outcome matrix up to 5 goals per side
  let pHomeWin = 0;
  let pDraw = 0;
  let pAwayWin = 0;
  let pOver15 = 0;
  let pOver25 = 0;
  let pBts = 0;
  for (let h = 0; h <= 5; h += 1) {
    const ph = poissonPmf(lambdaHome, h);
    for (let a = 0; a <= 5; a += 1) {
      const p = ph * poissonPmf(lambdaAway, a);
      if (h > a) pHomeWin += p;
      else if (a > h) pAwayWin += p;
      else pDraw += p;
      if (h + a >= 2) pOver15 += p;
      if (h + a >= 3) pOver25 += p;
      if (h > 0 && a > 0) pBts += p;
    }
  }

  let tip: string;
  let odd: string;
  let confidence: number;

  switch (category) {
    case 'sure-odds-vip': {
      // 10+ Sure Odds VIP (3 picks * ~2.16-2.42 = ~10.0 - 14.2 Total)
      if (ppgDiff >= 0.45) {
        tip = expectedGoals >= 2.6 && seed % 2 === 0 ? 'TIP: Home & Over 1.5' : 'TIP: Home Win';
        odd = clampOdd(2.16, 2.42, 2.38 - Math.min(0.2, (ppgDiff - 0.45) * 0.15));
        confidence = clampConfidence(66, 86, 62 + pHomeWin * 30 + Math.min(10, ppgDiff * 8));
      } else if (ppgDiff <= -0.45) {
        tip = expectedGoals >= 2.6 && seed % 2 === 0 ? 'TIP: Away & Over 1.5' : 'TIP: Away Win';
        odd = clampOdd(2.18, 2.46, 2.40 - Math.min(0.2, (Math.abs(ppgDiff) - 0.45) * 0.15));
        confidence = clampConfidence(65, 85, 61 + pAwayWin * 30 + Math.min(10, Math.abs(ppgDiff) * 8));
      } else {
        tip = 'TIP: Both Score & Over 2.5';
        odd = clampOdd(2.18, 2.48, 2.42 - Math.max(0, expectedGoals - 2.3) * 0.16);
        confidence = clampConfidence(64, 83, 55 + pBts * 24 + pOver25 * 14);
      }
      break;
    }

    case 'highstakers-vip': {
      // Highstakers VIP (advances further: 2.55 - 3.35 per match -> ~17 - 35 Total)
      if (ppgDiff >= 0.4) {
        tip = expectedGoals >= 2.65 ? 'TIP: Home & Both Score' : 'TIP: Home & Over 2.5';
        odd = clampOdd(2.55, 3.25, 3.05 - Math.min(0.4, ppgDiff * 0.22));
        confidence = clampConfidence(58, 79, 52 + pHomeWin * 26 + pOver25 * 15);
      } else if (ppgDiff <= -0.4) {
        tip = expectedGoals >= 2.65 ? 'TIP: Away & Both Score' : 'TIP: Away & Over 2.5';
        odd = clampOdd(2.65, 3.35, 3.15 - Math.min(0.4, Math.abs(ppgDiff) * 0.22));
        confidence = clampConfidence(56, 77, 50 + pAwayWin * 26 + pOver25 * 15);
      } else {
        tip = 'TIP: Both Score & Over 2.5';
        odd = clampOdd(2.55, 3.10, 2.95 - Math.max(0, expectedGoals - 2.4) * 0.2);
        confidence = clampConfidence(55, 76, 48 + pBts * 25 + pOver25 * 15);
      }
      break;
    }

    case 'fixed-draws-vip': {
      // Fixed Draws VIP (3.10 - 3.90 per match -> ~30 - 59 Total)
      if (expectedGoals >= 2.55) {
        tip = 'TIP: Draw & Both Score';
        odd = clampOdd(3.45, 3.95, 3.85 - Math.min(0.3, Math.abs(ppgDiff) * 0.15));
        confidence = clampConfidence(46, 68, 42 + pDraw * 50 + pBts * 12);
      } else if (expectedGoals <= 2.1) {
        tip = 'TIP: Draw & Under 2.5';
        odd = clampOdd(3.25, 3.75, 3.60 - Math.min(0.25, (2.2 - expectedGoals) * 0.25));
        confidence = clampConfidence(50, 72, 46 + pDraw * 52);
      } else {
        tip = 'TIP: Draw';
        odd = clampOdd(3.10, 3.55, 3.22 + Math.min(0.3, Math.abs(ppgDiff) * 0.2));
        confidence = clampConfidence(49, 71, 45 + pDraw * 54 - Math.abs(ppgDiff) * 6);
      }
      break;
    }

    case 'fixed-cs-vip': {
      // Fixed Exact Score VIP (5.80 - 8.60 per match -> ~195 - 630 Total)
      if (ppgDiff >= 0.5) {
        tip = expectedGoals >= 2.6 ? 'TIP: Score 2-1' : 'TIP: Score 2-0';
        odd = clampOdd(6.20, 8.20, 7.40 - Math.min(0.8, ppgDiff * 0.4));
        const pScore =
          tip === 'TIP: Score 2-1'
            ? poissonPmf(lambdaHome, 2) * poissonPmf(lambdaAway, 1)
            : poissonPmf(lambdaHome, 2) * poissonPmf(lambdaAway, 0);
        confidence = clampConfidence(34, 56, 30 + pScore * 190 + Math.min(8, ppgDiff * 5));
      } else if (ppgDiff <= -0.5) {
        tip = expectedGoals >= 2.6 ? 'TIP: Score 1-2' : 'TIP: Score 0-1';
        odd = clampOdd(6.50, 8.60, 7.80 - Math.min(0.8, Math.abs(ppgDiff) * 0.4));
        const pScore =
          tip === 'TIP: Score 1-2'
            ? poissonPmf(lambdaHome, 1) * poissonPmf(lambdaAway, 2)
            : poissonPmf(lambdaHome, 0) * poissonPmf(lambdaAway, 1);
        confidence = clampConfidence(32, 54, 28 + pScore * 190 + Math.min(8, Math.abs(ppgDiff) * 5));
      } else {
        tip =
          expectedGoals >= 2.7
            ? 'TIP: Score 2-2'
            : expectedGoals >= 2.1
              ? 'TIP: Score 1-1'
              : 'TIP: Score 1-0';
        odd = clampOdd(5.80, 8.50, tip === 'TIP: Score 1-1' ? 6.20 : 7.85);
        confidence = clampConfidence(33, 55, 33 + pDraw * 42);
      }
      break;
    }

    case 'fixed-ht-ft-vip': {
      // Fixed Half-Time / Full-Time VIP (3.90 - 6.20 per match -> ~59 - 238 Total)
      if (ppgDiff >= 0.75) {
        tip = seed % 2 === 0 ? 'TIP: Half Home / Full Home' : 'TIP: Half Draw / Full Home';
        odd =
          tip === 'TIP: Half Home / Full Home'
            ? clampOdd(3.90, 4.65, 4.35 - ppgDiff * 0.2)
            : clampOdd(4.40, 5.40, 4.90);
        confidence = clampConfidence(44, 66, 40 + pHomeWin * 34);
      } else if (ppgDiff <= -0.75) {
        tip = seed % 2 === 0 ? 'TIP: Half Away / Full Away' : 'TIP: Half Draw / Full Away';
        odd =
          tip === 'TIP: Half Away / Full Away'
            ? clampOdd(4.10, 4.95, 4.55)
            : clampOdd(4.70, 5.80, 5.20);
        confidence = clampConfidence(42, 64, 38 + pAwayWin * 34);
      } else if (Math.abs(ppgDiff) <= 0.25) {
        tip = 'TIP: Half Draw / Full Draw';
        odd = clampOdd(4.80, 6.20, 5.35 + Math.abs(ppgDiff) * 0.8);
        confidence = clampConfidence(38, 60, 34 + pDraw * 52);
      } else {
        tip = ppgDiff > 0 ? 'TIP: Half Draw / Full Home' : 'TIP: Half Draw / Full Away';
        odd = clampOdd(4.40, 5.80, 5.05);
        confidence = clampConfidence(40, 62, 36 + Math.max(pHomeWin, pAwayWin) * 32);
      }
      break;
    }

    case 'tycoons-vip': {
      // Tycoon's VIP (highest tier: 4.80 - 8.20 per match -> ~110 - 550 Total)
      if (ppgDiff >= 0.5) {
        tip = seed % 2 === 0 ? 'TIP: Half Draw / Home & Over 1.5' : 'TIP: Score 2-1';
        odd = clampOdd(4.90, 7.60, tip.startsWith('TIP: Score') ? 7.20 : 5.45);
        confidence = clampConfidence(38, 62, 34 + pHomeWin * 32 + pOver15 * 10);
      } else if (ppgDiff <= -0.5) {
        tip = seed % 2 === 0 ? 'TIP: Half Draw / Away & Over 1.5' : 'TIP: Score 1-2';
        odd = clampOdd(5.10, 8.20, tip.startsWith('TIP: Score') ? 7.65 : 5.85);
        confidence = clampConfidence(36, 60, 32 + pAwayWin * 32 + pOver15 * 10);
      } else {
        tip = expectedGoals >= 2.5 ? 'TIP: Draw & Both Score' : 'TIP: Score 1-1';
        odd = clampOdd(4.80, 6.90, tip === 'TIP: Score 1-1' ? 6.25 : 4.95);
        confidence = clampConfidence(37, 59, 34 + pDraw * 45);
      }
      break;
    }

    case 'daily-free-tips':
    default: {
      if (ppgDiff >= 0.55) {
        tip = 'TIP: Home Win';
        odd = clampOdd(1.30, 1.75, 1.82 - ppgDiff * 0.3);
        confidence = clampConfidence(76, 93, 66 + pHomeWin * 36 + Math.min(8, ppgDiff * 6));
      } else if (ppgDiff <= -0.55) {
        tip = 'TIP: Away Win';
        odd = clampOdd(1.35, 1.85, 1.88 - Math.abs(ppgDiff) * 0.3);
        confidence = clampConfidence(74, 91, 64 + pAwayWin * 36 + Math.min(8, Math.abs(ppgDiff) * 6));
      } else if (expectedGoals >= 2.85) {
        tip = 'TIP: Over 2.5 Goals';
        odd = clampOdd(1.45, 1.85, 2.05 - (expectedGoals - 2.5) * 0.35);
        confidence = clampConfidence(73, 89, 58 + pOver25 * 42);
      } else if (expectedGoals >= 2.15) {
        tip = 'TIP: Over 1.5 Goals';
        odd = clampOdd(1.25, 1.55, 1.68 - (expectedGoals - 2.0) * 0.28);
        confidence = clampConfidence(78, 94, 52 + pOver15 * 48);
      } else if (ppgDiff >= 0) {
        tip = 'TIP: Home or Draw';
        odd = '1.35';
        confidence = clampConfidence(75, 90, 50 + (pHomeWin + pDraw) * 48);
      } else {
        tip = 'TIP: Away or Draw';
        odd = '1.38';
        confidence = clampConfidence(74, 89, 50 + (pAwayWin + pDraw) * 48);
      }
      break;
    }
  }

  return { tip, odd, confidence, outcome: 'pending' };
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
      for (const ev of events) {
        if (!ev?.scoringPlay) continue;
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

        const historyMatches = [...trackedEnded, ...customEnded]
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
        return res.json({ matches: historyMatches });
      }

      let dateParams: string[] = [''];
      if (mode === 'upcoming') {
        dateParams = ['', ...getSingleDates(0, 3)];
      } else if (mode === 'boxscores') {
        dateParams = getSingleDates(-5, 0);
      } else if (mode === 'live') {
        dateParams = ['', ...getSingleDates(0, 0)];
      } else if (mode === 'tips') {
        dateParams = ['', ...getSingleDates(0, 3)];
      }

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
            normalizeEvent(ev, code, lName, strengthMap, category),
          );
        }),
      );

      if (settled.every((r) => r.status === 'rejected')) {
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

        const combinedScope = [...customForScope, ...trackedForScope].filter((m) => !m.hidden);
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
            applyAdminOverridesToMatch(
              trackedPredictionsMap.get(trackedKey(category, m.leagueCode, m.id)) ?? m,
              category,
            ),
          )
          .filter((m) => !m.hidden)
          .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
      } else if (mode === 'boxscores') {
        matches = matches
          .filter((m) => m.status.state === 'post')
          .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
      } else if (mode === 'live') {
        const rankOrder: Record<string, number> = { in: 0, pre: 1, post: 2 };
        matches = matches
          .map((m) =>
            applyAdminOverridesToMatch(
              trackedPredictionsMap.get(trackedKey(category, m.leagueCode, m.id)) ?? m,
              category,
            ),
          )
          .filter((m) => !m.hidden)
          .sort((a, b) => {
            const diff = (rankOrder[a.status.state] ?? 1) - (rankOrder[b.status.state] ?? 1);
            return diff !== 0 ? diff : Date.parse(a.date) - Date.parse(b.date);
          });
      }

      return res.json({ matches });
    } catch (err: any) {
      return res.status(500).json({
        error: err?.message || 'Failed to load football fixtures.',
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
      const sum = await fetchJsonCached(url);

      const headerComp = sum?.header?.competitions?.[0];
      const headerEvent = {
        id: eventId,
        name: headerComp?.competitors?.map((c: any) => c?.team?.displayName).join(' vs ') || '',
        date: headerComp?.date || '',
        competitions: headerComp ? [headerComp] : [],
        status: headerComp?.status,
      };
      const match = normalizeEvent(headerEvent, league, sum?.header?.league?.name);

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

  app.get('/api/football/standings', async (req, res) => {
    try {
      const league = sanitizeLeague(req.query.league);
      const url = `https://site.api.espn.com/apis/v2/sports/soccer/${league}/standings`;
      const json = await fetchJsonCached(url);
      const rawEntries = json?.children?.[0]?.standings?.entries ?? [];

      const standings = rawEntries.map((entry: any, idx: number) => {
        const statMap = new Map<string, any>();
        for (const s of entry?.stats ?? []) {
          statMap.set(String(s.name), s);
        }
        const getNum = (key: string) => Number(statMap.get(key)?.value ?? 0);
        const team = entry?.team ?? {};
        return {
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
          points: getNum('points'),
          overallRecord: String(statMap.get('overall')?.displayValue ?? ''),
        };
      });

      standings.sort((a: any, b: any) => a.rank - b.rank);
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

      const response = await aiClient.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: promptText,
        config: {
          systemInstruction:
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
            '- Tips include calibrated confidence percentages, 12 supported football leagues (including Premier League, La Liga, Serie A, Bundesliga, Ligue 1, Champions League, Europa League, Saudi Pro League, Championship, Eredivisie, Primeira Liga, MLS), and a Custom Slip builder for combined accumulator odds.\n' +
            '- Winning History only records tracked pre-match tips once those real matches finish, showing final scores and WOON or X.\n' +
            '- Users can browse freely as guests with local storage or optionally sign in with Google or Email/Password for cloud sync and human support escalation.' +
            extraAdminNotes,
        },
      });

      const reply = stripRawMarkdownSymbols(response.text || '');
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

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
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
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
