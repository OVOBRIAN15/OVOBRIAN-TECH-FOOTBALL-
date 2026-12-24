import type { Express, Request, Response } from 'express';
import type { App as FirebaseAdminApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getMessaging } from 'firebase-admin/messaging';
import fs from 'node:fs';
import path from 'node:path';
import type webpush from 'web-push';

export interface StoredWebPushSub {
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
  subscribedAtIso: string;
  userAgent?: string;
}

export interface GoalAlertSubscriber {
  deviceId: string;
  uid?: string;
  goalAlertsEnabled: boolean;
  onlySelectedMatches: boolean;
  followedMatchKeys: string[];
  followedTeams: string[];
  webPushEndpoint?: string;
  fcmToken?: string;
  updatedAtIso: string;
}

export type GoalAlertKind = 'goal' | 'own_goal' | 'penalty' | 'var_cancelled';

export interface GoalAlertRecord {
  id: string;
  eventId: string;
  matchKey: string;
  matchId: string;
  leagueCode: string;
  leagueName: string;
  kind: GoalAlertKind;
  title: string;
  body: string;
  homeTeam: string;
  homeShort: string;
  awayTeam: string;
  awayShort: string;
  homeScore: number;
  awayScore: number;
  scoringSide: 'home' | 'away' | 'unknown';
  scoringTeamName: string;
  scorer: string;
  minute: string;
  isOwnGoal: boolean;
  isPenalty: boolean;
  isVarUpdate: boolean;
  wallclockIso: string;
  detectedAtIso: string;
  delivery: {
    matchedSubscribers: number;
    sseDelivered: number;
    webPushSent: number;
    webPushFailed: number;
    fcmSent: number;
    fcmFailed: number;
  };
}

interface TrackedMatchGoalState {
  matchKey: string;
  matchId: string;
  leagueCode: string;
  leagueName: string;
  homeTeam: string;
  homeShort: string;
  awayTeam: string;
  awayShort: string;
  homeScore: number;
  awayScore: number;
  baselineSeeded: boolean;
  confirmedGoals: Record<
    string,
    {
      eventId: string;
      scorer: string;
      minute: string;
      isOwnGoal: boolean;
      isPenalty: boolean;
      scoringSide: 'home' | 'away' | 'unknown';
      scoringTeamName: string;
      wallclockIso: string;
    }
  >;
  cancelledEventIds: string[];
  lastSeenIso: string;
}

interface GoalEngineMetrics {
  webPushSent: number;
  webPushFailed: number;
  webPushPruned: number;
  fcmSent: number;
  fcmFailed: number;
  fcmPruned: number;
  sseDelivered: number;
  totalGoalsDetected: number;
  totalVarCancelled: number;
  totalPolls: number;
  totalPollErrors: number;
  consecutiveErrors: number;
  lastPollAtIso: string;
  lastPollDurationMs: number;
  lastError: string;
  lastErrorAtIso: string;
  activeLiveMatchCount: number;
  pollIntervalMs: number;
}

interface GoalAlertsPersistedState {
  seenEventKeys: string[];
  history: GoalAlertRecord[];
  trackedMatches: Record<string, TrackedMatchGoalState>;
  metrics: GoalEngineMetrics;
}

interface SseClient {
  id: string;
  deviceId: string;
  res: Response;
}

export interface GoalAlertEngineDeps {
  app: Express;
  dataDir: string;
  adminApp: FirebaseAdminApp | null;
  leagueCodes: string[];
  leagueNames: Record<string, string>;
  getDisabledLeagues: () => string[];
  loadWebPushSubscriptions: () => StoredWebPushSub[];
  saveWebPushSubscriptions: (list: StoredWebPushSub[]) => void;
  webpushClient: typeof webpush;
}

const ACTIVE_POLL_MS = 15_000;
const IDLE_POLL_MS = 60_000;
const MAX_BACKOFF_MS = 5 * 60_000;
const SUMMARY_CONCURRENCY = 6;
const MAX_HISTORY_ITEMS = 120;
const MAX_SEEN_EVENT_KEYS = 2_000;
const MATCH_RETENTION_MS = 18 * 3_600_000;
const FETCH_TIMEOUT_MS = 10_000;

const DISALLOWED_PATTERN =
  /\b(disallowed|overturned|cancelled|canceled|no\s+goal|ruled\s+out|goal\s+chalked\s+off)\b/i;
const OWN_GOAL_PATTERN = /\bown\s*goal\b|\(og\)/i;
const PENALTY_PATTERN = /\bpenalty\b/i;

function defaultMetrics(): GoalEngineMetrics {
  return {
    webPushSent: 0,
    webPushFailed: 0,
    webPushPruned: 0,
    fcmSent: 0,
    fcmFailed: 0,
    fcmPruned: 0,
    sseDelivered: 0,
    totalGoalsDetected: 0,
    totalVarCancelled: 0,
    totalPolls: 0,
    totalPollErrors: 0,
    consecutiveErrors: 0,
    lastPollAtIso: '',
    lastPollDurationMs: 0,
    lastError: '',
    lastErrorAtIso: '',
    activeLiveMatchCount: 0,
    pollIntervalMs: IDLE_POLL_MS,
  };
}

function normalizeTeamToken(raw: string | undefined | null): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function sanitizeDeviceId(raw: unknown): string {
  const clean = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-:.]/g, '')
    .slice(0, 96);
  return clean;
}

function sanitizeStringArray(raw: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const clean = String(item || '').trim().slice(0, maxLen);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

function extractScorerFromEvent(ev: any): string {
  const participant = Array.isArray(ev?.participants) ? ev.participants[0] : null;
  const athleteName = String(participant?.athlete?.displayName || '').trim();
  if (athleteName) return athleteName;

  const shortText = String(ev?.shortText || '').trim();
  if (shortText) {
    const stripped = shortText
      .replace(/^(own\s+goal|goal|penalty\s*-?\s*scored)\s*[:-]?\s*/i, '')
      .replace(/\s*\((?:og|pen|p|own\s*goal)\)\s*$/i, '')
      .replace(/\s+(?:goal|own\s+goal|penalty\s+goal|scores?)$/i, '')
      .trim();
    if (stripped && stripped.length <= 60 && !/^(goal|unknown)$/i.test(stripped)) {
      return stripped;
    }
  }

  const text = String(ev?.text || '').trim();
  if (text) {
    // ESPN format: "Goal! Arsenal 1, Chelsea 0. Bukayo Saka (Arsenal) ..."
    // or "Own Goal by William Saliba, Arsenal. ..."
    const ogMatch = /own\s+goal\s+by\s+([^,(.]+)/i.exec(text);
    if (ogMatch?.[1]) return ogMatch[1].trim();
    const afterScore = /\.\s+([A-Z][^.(,]{1,50}?)\s*\(/.exec(text);
    if (afterScore?.[1]) return afterScore[1].trim();
  }

  return 'Unconfirmed Scorer';
}

function formatMinute(raw: string | undefined | null): string {
  const clean = String(raw || '').trim();
  if (!clean) return 'Live';
  return clean.includes("'") ? clean : `${clean}'`;
}

function buildFormattedGoalMessage(params: {
  homeShort: string;
  awayShort: string;
  homeScore: number;
  awayScore: number;
  scorerDisplay: string;
  minute: string;
  isVarCancelled: boolean;
}): { title: string; body: string } {
  const scoreline = `${params.homeShort.toUpperCase()} ${params.homeScore}–${params.awayScore} ${params.awayShort.toUpperCase()}`;
  if (params.isVarCancelled) {
    return {
      title: 'GOAL CANCELLED (VAR)',
      body: `${scoreline}\n\nPrevious goal overturned by VAR\nMatch minute: ${params.minute}`,
    };
  }
  return {
    title: 'GOAL! ⚽',
    body: `${scoreline}\n\nScorer: ${params.scorerDisplay}\nMatch minute: ${params.minute}`,
  };
}

function doesSubscriberMatchAlert(sub: GoalAlertSubscriber, alert: GoalAlertRecord): boolean {
  if (!sub.goalAlertsEnabled) return false;
  const matchKeyLower = alert.matchKey.toLowerCase();
  const followsMatch = sub.followedMatchKeys.some((k) => k.toLowerCase() === matchKeyLower);
  if (followsMatch) return true;
  if (sub.onlySelectedMatches) return false;
  if (sub.followedTeams.length === 0) return false;

  const teamCandidates = [
    normalizeTeamToken(alert.homeTeam),
    normalizeTeamToken(alert.homeShort),
    normalizeTeamToken(alert.awayTeam),
    normalizeTeamToken(alert.awayShort),
  ].filter(Boolean);

  return sub.followedTeams.some((raw) => {
    const token = normalizeTeamToken(raw);
    if (!token) return false;
    return teamCandidates.some((cand) => cand === token || cand.includes(token) || token.includes(cand));
  });
}

async function fetchJsonWithTimeout(url: string): Promise<{ status: number; json: any | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; OvobrianTechFootball/1.0)',
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      return { status: res.status, json: null };
    }
    const json = await res.json();
    return { status: res.status, json };
  } finally {
    clearTimeout(timer);
  }
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  if (items.length === 0) return;
  let index = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const current = items[index++];
      await worker(current);
    }
  });
  await Promise.all(runners);
}

export function mountGoalAlertEngine(deps: GoalAlertEngineDeps) {
  const stateFile = path.resolve(deps.dataDir, 'goal-alerts-state.json');
  const subscribersFile = path.resolve(deps.dataDir, 'goal-alert-subscribers.json');

  const ensureDir = () => {
    if (!fs.existsSync(deps.dataDir)) {
      fs.mkdirSync(deps.dataDir, { recursive: true });
    }
  };

  const loadState = (): GoalAlertsPersistedState => {
    try {
      if (fs.existsSync(stateFile)) {
        const parsed = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
        return {
          seenEventKeys: Array.isArray(parsed?.seenEventKeys) ? parsed.seenEventKeys : [],
          history: Array.isArray(parsed?.history) ? parsed.history : [],
          trackedMatches:
            parsed?.trackedMatches && typeof parsed.trackedMatches === 'object'
              ? parsed.trackedMatches
              : {},
          metrics: { ...defaultMetrics(), ...(parsed?.metrics || {}) },
        };
      }
    } catch {
      // Fall back to fresh empty state
    }
    return {
      seenEventKeys: [],
      history: [],
      trackedMatches: {},
      metrics: defaultMetrics(),
    };
  };

  const saveState = () => {
    try {
      ensureDir();
      // Prune stale tracked matches
      const cutoffMs = Date.now() - MATCH_RETENTION_MS;
      for (const [k, m] of Object.entries(state.trackedMatches)) {
        const ts = Date.parse(m?.lastSeenIso || '');
        if (Number.isFinite(ts) && ts < cutoffMs) {
          delete state.trackedMatches[k];
        }
      }
      state.seenEventKeys = Array.from(seenEventSet).slice(-MAX_SEEN_EVENT_KEYS);
      state.history = state.history.slice(0, MAX_HISTORY_ITEMS);
      fs.writeFileSync(stateFile, JSON.stringify(state, null, 2), 'utf8');
    } catch (err: any) {
      console.error('GoalAlertEngine saveState error:', err?.message);
    }
  };

  const loadSubscribers = (): GoalAlertSubscriber[] => {
    try {
      if (!fs.existsSync(subscribersFile)) return [];
      const parsed = JSON.parse(fs.readFileSync(subscribersFile, 'utf8'));
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((s: any) => s && typeof s.deviceId === 'string' && s.deviceId.length > 0);
    } catch {
      return [];
    }
  };

  const saveSubscribers = () => {
    try {
      ensureDir();
      fs.writeFileSync(subscribersFile, JSON.stringify(subscribers, null, 2), 'utf8');
    } catch (err: any) {
      console.error('GoalAlertEngine saveSubscribers error:', err?.message);
    }
  };

  const state = loadState();
  const seenEventSet = new Set<string>(state.seenEventKeys);
  let subscribers = loadSubscribers();
  const sseClients = new Map<string, SseClient>();
  let pollTimer: NodeJS.Timeout | null = null;
  let pollRunning = false;

  const hasFcmCredentials = Boolean(
    deps.adminApp &&
      ((process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim() ||
        (process.env.FIREBASE_CONFIG || '').trim() ||
        (process.env.K_SERVICE || '').trim()),
  );

  const upsertSubscriber = (
    deviceId: string,
    patch: Partial<GoalAlertSubscriber>,
  ): GoalAlertSubscriber => {
    const idx = subscribers.findIndex((s) => s.deviceId === deviceId);
    const existing: GoalAlertSubscriber =
      idx >= 0
        ? subscribers[idx]
        : {
            deviceId,
            goalAlertsEnabled: true,
            onlySelectedMatches: false,
            followedMatchKeys: [],
            followedTeams: [],
            updatedAtIso: new Date().toISOString(),
          };

    const next: GoalAlertSubscriber = {
      ...existing,
      ...patch,
      deviceId,
      updatedAtIso: new Date().toISOString(),
    };
    if (idx >= 0) {
      subscribers[idx] = next;
    } else {
      subscribers.push(next);
      if (subscribers.length > 2000) {
        subscribers = subscribers.slice(-2000);
      }
    }
    saveSubscribers();
    return next;
  };

  const dispatchGoalAlert = async (alert: GoalAlertRecord): Promise<void> => {
    const matchingSubs = subscribers.filter((sub) => doesSubscriberMatchAlert(sub, alert));
    const matchingDeviceIds = new Set(matchingSubs.map((s) => s.deviceId));
    alert.delivery.matchedSubscribers = matchingSubs.length;

    // 1. Real-time In-App delivery via SSE (only to matched devices!)
    const ssePayload = `event: goal\ndata: ${JSON.stringify(alert)}\n\n`;
    let sseSent = 0;
    for (const [clientId, client] of sseClients.entries()) {
      if (!matchingDeviceIds.has(client.deviceId)) continue;
      try {
        client.res.write(ssePayload);
        sseSent += 1;
      } catch {
        sseClients.delete(clientId);
      }
    }
    alert.delivery.sseDelivered = sseSent;
    state.metrics.sseDelivered += sseSent;

    // 2. Browser / Android PWA Push delivery via Web Push (VAPID)
    const targetEndpoints = new Set(
      matchingSubs.map((s) => s.webPushEndpoint).filter((e): e is string => Boolean(e)),
    );
    if (targetEndpoints.size > 0) {
      const allPushSubs = deps.loadWebPushSubscriptions();
      const targetPushSubs = allPushSubs.filter((ps) => targetEndpoints.has(ps.endpoint));
      const serialized = JSON.stringify({
        title: alert.title,
        body: alert.body,
        tag: `ovobrian-goal-${alert.id}`,
        url: '/',
        actionRoute: 'live-tracker',
        matchKey: alert.matchKey,
        eventId: alert.eventId,
        kind: alert.kind,
        timestamp: Date.now(),
      });

      const expiredEndpoints = new Set<string>();
      await Promise.all(
        targetPushSubs.map(async (sub) => {
          try {
            await deps.webpushClient.sendNotification(
              {
                endpoint: sub.endpoint,
                expirationTime: sub.expirationTime ?? null,
                keys: sub.keys,
              },
              serialized,
              { TTL: 180, urgency: 'high' },
            );
            alert.delivery.webPushSent += 1;
            state.metrics.webPushSent += 1;
          } catch (err: any) {
            const status = Number(err?.statusCode || 0);
            alert.delivery.webPushFailed += 1;
            state.metrics.webPushFailed += 1;
            if (status === 404 || status === 410) {
              expiredEndpoints.add(sub.endpoint);
            }
          }
        }),
      );

      if (expiredEndpoints.size > 0) {
        const cleaned = allPushSubs.filter((s) => !expiredEndpoints.has(s.endpoint));
        deps.saveWebPushSubscriptions(cleaned);
        state.metrics.webPushPruned += expiredEndpoints.size;
        for (const sub of subscribers) {
          if (sub.webPushEndpoint && expiredEndpoints.has(sub.webPushEndpoint)) {
            sub.webPushEndpoint = undefined;
          }
        }
        saveSubscribers();
      }
    }

    // 3. Native Android Push delivery via Firebase Cloud Messaging (when configured)
    const fcmTokens = Array.from(
      new Set(matchingSubs.map((s) => s.fcmToken).filter((t): t is string => Boolean(t))),
    );
    if (fcmTokens.length > 0 && deps.adminApp && hasFcmCredentials) {
      try {
        const messaging = getMessaging(deps.adminApp);
        const batchRes = await messaging.sendEachForMulticast({
          tokens: fcmTokens.slice(0, 500),
          notification: {
            title: alert.title,
            body: alert.body,
          },
          android: {
            priority: 'high',
            notification: {
              channelId: 'goal_alerts',
              tag: `ovobrian-goal-${alert.id}`,
              sound: 'default',
            },
          },
          data: {
            kind: alert.kind,
            matchKey: alert.matchKey,
            matchId: alert.matchId,
            leagueCode: alert.leagueCode,
            eventId: alert.eventId,
            actionRoute: 'live-tracker',
            homeScore: String(alert.homeScore),
            awayScore: String(alert.awayScore),
          },
        });

        alert.delivery.fcmSent += batchRes.successCount;
        alert.delivery.fcmFailed += batchRes.failureCount;
        state.metrics.fcmSent += batchRes.successCount;
        state.metrics.fcmFailed += batchRes.failureCount;

        const invalidTokens = new Set<string>();
        batchRes.responses.forEach((resp, idx) => {
          const code = resp.error?.code || '';
          if (
            code === 'messaging/registration-token-not-registered' ||
            code === 'messaging/invalid-registration-token'
          ) {
            invalidTokens.add(fcmTokens[idx]);
          }
        });
        if (invalidTokens.size > 0) {
          for (const sub of subscribers) {
            if (sub.fcmToken && invalidTokens.has(sub.fcmToken)) {
              sub.fcmToken = undefined;
            }
          }
          state.metrics.fcmPruned += invalidTokens.size;
          saveSubscribers();
        }
      } catch (err: any) {
        alert.delivery.fcmFailed += fcmTokens.length;
        state.metrics.fcmFailed += fcmTokens.length;
        state.metrics.lastError = `FCM send error: ${err?.message || 'Unavailable'}`;
        state.metrics.lastErrorAtIso = new Date().toISOString();
      }
    }
  };

  const processLiveMatchSummary = async (candidate: {
    matchId: string;
    leagueCode: string;
    leagueName: string;
    homeId: string;
    homeTeam: string;
    homeShort: string;
    awayId: string;
    awayTeam: string;
    awayShort: string;
    homeScore: number;
    awayScore: number;
  }): Promise<void> => {
    const matchKey = `${candidate.leagueCode}:${candidate.matchId}`;
    const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${candidate.leagueCode}/summary?event=${candidate.matchId}`;
    const { status, json } = await fetchJsonWithTimeout(url);
    if (!json || status !== 200) {
      if (status === 429) {
        throw new Error(`ESPN rate limited (HTTP 429) on ${matchKey}`);
      }
      return;
    }

    const headerComp = json?.header?.competitions?.[0];
    const comps = Array.isArray(headerComp?.competitors) ? headerComp.competitors : [];
    const hComp = comps.find((c: any) => c?.homeAway === 'home') ?? comps[0];
    const aComp = comps.find((c: any) => c?.homeAway === 'away') ?? comps[1];

    const homeId = String(hComp?.team?.id || candidate.homeId || '');
    const awayId = String(aComp?.team?.id || candidate.awayId || '');
    const homeTeam = String(hComp?.team?.displayName || candidate.homeTeam || 'Home');
    const homeShort = String(hComp?.team?.shortDisplayName || hComp?.team?.abbreviation || candidate.homeShort || homeTeam);
    const awayTeam = String(aComp?.team?.displayName || candidate.awayTeam || 'Away');
    const awayShort = String(aComp?.team?.shortDisplayName || aComp?.team?.abbreviation || candidate.awayShort || awayTeam);

    const parsedHomeScore = Number(hComp?.score ?? candidate.homeScore);
    const parsedAwayScore = Number(aComp?.score ?? candidate.awayScore);
    const homeScore = Number.isFinite(parsedHomeScore) ? parsedHomeScore : candidate.homeScore;
    const awayScore = Number.isFinite(parsedAwayScore) ? parsedAwayScore : candidate.awayScore;

    const existing = state.trackedMatches[matchKey];
    const isColdBaseline = !existing || !existing.baselineSeeded;

    const tracked: TrackedMatchGoalState = existing || {
      matchKey,
      matchId: candidate.matchId,
      leagueCode: candidate.leagueCode,
      leagueName: candidate.leagueName,
      homeTeam,
      homeShort,
      awayTeam,
      awayShort,
      homeScore,
      awayScore,
      baselineSeeded: false,
      confirmedGoals: {},
      cancelledEventIds: [],
      lastSeenIso: new Date().toISOString(),
    };

    const rawEvents = Array.isArray(json?.keyEvents) ? json.keyEvents : [];
    const currentScoringEvents = rawEvents.filter((ev: any) => {
      if (!ev || !ev.id) return false;
      if (!ev.scoringPlay) return false;
      const blob = `${ev?.type?.type || ''} ${ev?.type?.text || ''} ${ev?.shortText || ''} ${ev?.text || ''}`;
      if (DISALLOWED_PATTERN.test(blob)) return false;
      return true;
    });

    const currentIds = new Set<string>(currentScoringEvents.map((e: any) => String(e.id)));
    const alertsToDispatch: GoalAlertRecord[] = [];

    // 1. Detect newly confirmed goals (and silently update delayed scorer/minute corrections)
    for (const ev of currentScoringEvents) {
      const eventId = String(ev.id);
      const uniqueKey = `${matchKey}:${eventId}`;
      const typeBlob = `${ev?.type?.type || ''} ${ev?.type?.text || ''} ${ev?.shortText || ''} ${ev?.text || ''}`;
      const isOwnGoal = OWN_GOAL_PATTERN.test(typeBlob);
      const isPenalty = !isOwnGoal && PENALTY_PATTERN.test(typeBlob);
      const rawScorer = extractScorerFromEvent(ev);
      const scorerDisplay = isOwnGoal
        ? `${rawScorer} (OG)`
        : isPenalty
          ? `${rawScorer} (P)`
          : rawScorer;
      const minute = formatMinute(ev?.clock?.displayValue);
      const teamId = String(ev?.team?.id || '');
      const scoringSide: 'home' | 'away' | 'unknown' =
        teamId && teamId === homeId
          ? 'home'
          : teamId && teamId === awayId
            ? 'away'
            : 'unknown';
      const scoringTeamName = String(
        ev?.team?.displayName ||
          (scoringSide === 'home' ? homeTeam : scoringSide === 'away' ? awayTeam : ''),
      );
      const wallclockIso = String(ev?.wallclock || new Date().toISOString());

      // Record on tracked match state
      const priorGoal = tracked.confirmedGoals[eventId];
      tracked.confirmedGoals[eventId] = {
        eventId,
        scorer: scorerDisplay,
        minute,
        isOwnGoal,
        isPenalty,
        scoringSide,
        scoringTeamName,
        wallclockIso,
      };

      // Update previously stored alert silently if ESPN corrected scorer/minute later
      if (priorGoal && seenEventSet.has(uniqueKey)) {
        if (priorGoal.scorer !== scorerDisplay || priorGoal.minute !== minute) {
          const histItem = state.history.find(
            (h) => h.matchKey === matchKey && h.eventId === eventId && !h.isVarUpdate,
          );
          if (histItem) {
            histItem.scorer = scorerDisplay;
            histItem.minute = minute;
            histItem.isOwnGoal = isOwnGoal;
            histItem.isPenalty = isPenalty;
            const formatted = buildFormattedGoalMessage({
              homeShort: histItem.homeShort,
              awayShort: histItem.awayShort,
              homeScore: histItem.homeScore,
              awayScore: histItem.awayScore,
              scorerDisplay,
              minute,
              isVarCancelled: false,
            });
            histItem.title = formatted.title;
            histItem.body = formatted.body;
          }
        }
        continue;
      }

      seenEventSet.add(uniqueKey);

      // Seed baseline silently on first sight of an already-in-progress match
      if (isColdBaseline) {
        continue;
      }

      // Guard against transient ESPN event/score desync — only notify when scoreline confirms >= 1 goal
      if (homeScore + awayScore <= 0) {
        continue;
      }

      const formatted = buildFormattedGoalMessage({
        homeShort,
        awayShort,
        homeScore,
        awayScore,
        scorerDisplay,
        minute,
        isVarCancelled: false,
      });

      const alert: GoalAlertRecord = {
        id: `${matchKey.replace(/[^a-zA-Z0-9_-]/g, '_')}-${eventId}`,
        eventId,
        matchKey,
        matchId: candidate.matchId,
        leagueCode: candidate.leagueCode,
        leagueName: candidate.leagueName,
        kind: isOwnGoal ? 'own_goal' : isPenalty ? 'penalty' : 'goal',
        title: formatted.title,
        body: formatted.body,
        homeTeam,
        homeShort,
        awayTeam,
        awayShort,
        homeScore,
        awayScore,
        scoringSide,
        scoringTeamName,
        scorer: scorerDisplay,
        minute,
        isOwnGoal,
        isPenalty,
        isVarUpdate: false,
        wallclockIso,
        detectedAtIso: new Date().toISOString(),
        delivery: {
          matchedSubscribers: 0,
          sseDelivered: 0,
          webPushSent: 0,
          webPushFailed: 0,
          fcmSent: 0,
          fcmFailed: 0,
        },
      };
      alertsToDispatch.push(alert);
    }

    // 2. Detect VAR-disallowed / cancelled goals (previously confirmed event removed & score dropped or flagged)
    if (!isColdBaseline) {
      const prevTotal = tracked.homeScore + tracked.awayScore;
      const newTotal = homeScore + awayScore;
      const cancelledSet = new Set(tracked.cancelledEventIds);
      for (const [prevId, prevGoal] of Object.entries(tracked.confirmedGoals)) {
        if (currentIds.has(prevId) || cancelledSet.has(prevId)) continue;
        // Confirm removal reflects a real cancellation (score dropped OR event explicitly flipped to disallowed)
        const explicitlyFlagged = rawEvents.some((ev: any) => {
          if (String(ev?.id || '') !== prevId) return false;
          const blob = `${ev?.type?.type || ''} ${ev?.type?.text || ''} ${ev?.shortText || ''} ${ev?.text || ''}`;
          return !ev?.scoringPlay || DISALLOWED_PATTERN.test(blob);
        });
        if (newTotal < prevTotal || explicitlyFlagged) {
          cancelledSet.add(prevId);
          delete tracked.confirmedGoals[prevId];
          const formatted = buildFormattedGoalMessage({
            homeShort,
            awayShort,
            homeScore,
            awayScore,
            scorerDisplay: prevGoal.scorer,
            minute: prevGoal.minute,
            isVarCancelled: true,
          });
          const cancelAlert: GoalAlertRecord = {
            id: `${matchKey.replace(/[^a-zA-Z0-9_-]/g, '_')}-${prevId}-var`,
            eventId: `${prevId}-var`,
            matchKey,
            matchId: candidate.matchId,
            leagueCode: candidate.leagueCode,
            leagueName: candidate.leagueName,
            kind: 'var_cancelled',
            title: formatted.title,
            body: formatted.body,
            homeTeam,
            homeShort,
            awayTeam,
            awayShort,
            homeScore,
            awayScore,
            scoringSide: prevGoal.scoringSide,
            scoringTeamName: prevGoal.scoringTeamName,
            scorer: prevGoal.scorer,
            minute: prevGoal.minute,
            isOwnGoal: prevGoal.isOwnGoal,
            isPenalty: prevGoal.isPenalty,
            isVarUpdate: true,
            wallclockIso: new Date().toISOString(),
            detectedAtIso: new Date().toISOString(),
            delivery: {
              matchedSubscribers: 0,
              sseDelivered: 0,
              webPushSent: 0,
              webPushFailed: 0,
              fcmSent: 0,
              fcmFailed: 0,
            },
          };
          alertsToDispatch.push(cancelAlert);
        }
      }
      tracked.cancelledEventIds = Array.from(cancelledSet).slice(-20);
    }

    tracked.homeScore = homeScore;
    tracked.awayScore = awayScore;
    tracked.homeTeam = homeTeam;
    tracked.homeShort = homeShort;
    tracked.awayTeam = awayTeam;
    tracked.awayShort = awayShort;
    tracked.baselineSeeded = true;
    tracked.lastSeenIso = new Date().toISOString();
    state.trackedMatches[matchKey] = tracked;

    for (const alert of alertsToDispatch) {
      await dispatchGoalAlert(alert);
      state.history.unshift(alert);
      if (alert.isVarUpdate) {
        state.metrics.totalVarCancelled += 1;
      } else {
        state.metrics.totalGoalsDetected += 1;
      }
    }
  };

  const runPollCycle = async (): Promise<void> => {
    if (pollRunning) return;
    pollRunning = true;
    const startedMs = Date.now();
    let liveCount = 0;

    try {
      const disabled = new Set(deps.getDisabledLeagues());
      const activeLeagues = deps.leagueCodes.filter((code) => !disabled.has(code));
      const liveCandidates: Array<{
        matchId: string;
        leagueCode: string;
        leagueName: string;
        homeId: string;
        homeTeam: string;
        homeShort: string;
        awayId: string;
        awayTeam: string;
        awayShort: string;
        homeScore: number;
        awayScore: number;
      }> = [];

      // Prioritize leagues that have active followers OR top major leagues, still scanning all enabled leagues gently
      await runWithConcurrency(activeLeagues, 6, async (code) => {
        const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${code}/scoreboard`;
        const { status, json } = await fetchJsonWithTimeout(url);
        if (status === 429) {
          throw new Error(`ESPN scoreboard rate limit (429) for ${code}`);
        }
        if (!json) return;
        const leagueName = String(json?.leagues?.[0]?.name || deps.leagueNames[code] || code);
        const events = Array.isArray(json?.events) ? json.events : [];
        for (const ev of events) {
          const stateCode = ev?.status?.type?.state;
          if (stateCode !== 'in') continue;
          const comp = ev?.competitions?.[0];
          const comps = Array.isArray(comp?.competitors) ? comp.competitors : [];
          const h = comps.find((c: any) => c?.homeAway === 'home') ?? comps[0];
          const a = comps.find((c: any) => c?.homeAway === 'away') ?? comps[1];
          const matchId = String(ev?.id || '').trim();
          if (!matchId) continue;
          liveCandidates.push({
            matchId,
            leagueCode: code,
            leagueName,
            homeId: String(h?.team?.id || ''),
            homeTeam: String(h?.team?.displayName || 'Home'),
            homeShort: String(h?.team?.shortDisplayName || h?.team?.abbreviation || h?.team?.displayName || 'Home'),
            awayId: String(a?.team?.id || ''),
            awayTeam: String(a?.team?.displayName || 'Away'),
            awayShort: String(a?.team?.shortDisplayName || a?.team?.abbreviation || a?.team?.displayName || 'Away'),
            homeScore: Number.isFinite(Number(h?.score)) ? Number(h?.score) : 0,
            awayScore: Number.isFinite(Number(a?.score)) ? Number(a?.score) : 0,
          });
        }
      });

      liveCount = liveCandidates.length;
      state.metrics.activeLiveMatchCount = liveCount;

      if (liveCandidates.length > 0) {
        await runWithConcurrency(liveCandidates.slice(0, 32), SUMMARY_CONCURRENCY, async (cand) => {
          try {
            await processLiveMatchSummary(cand);
          } catch (err: any) {
            state.metrics.totalPollErrors += 1;
            state.metrics.lastError = String(err?.message || 'Match summary poll error').slice(0, 200);
            state.metrics.lastErrorAtIso = new Date().toISOString();
          }
        });
      }

      state.metrics.totalPolls += 1;
      state.metrics.consecutiveErrors = 0;
      state.metrics.lastPollAtIso = new Date().toISOString();
      state.metrics.lastPollDurationMs = Date.now() - startedMs;
      state.metrics.pollIntervalMs = liveCount > 0 ? ACTIVE_POLL_MS : IDLE_POLL_MS;
      saveState();
    } catch (err: any) {
      state.metrics.totalPollErrors += 1;
      state.metrics.consecutiveErrors += 1;
      state.metrics.lastError = String(err?.message || 'Live goal poller error').slice(0, 200);
      state.metrics.lastErrorAtIso = new Date().toISOString();
      const backoff = Math.min(
        MAX_BACKOFF_MS,
        IDLE_POLL_MS * Math.pow(2, Math.min(4, state.metrics.consecutiveErrors - 1)),
      );
      state.metrics.pollIntervalMs = backoff;
      saveState();
    } finally {
      pollRunning = false;
      scheduleNextPoll(state.metrics.pollIntervalMs);
    }
  };

  const scheduleNextPoll = (delayMs: number) => {
    if (pollTimer) clearTimeout(pollTimer);
    pollTimer = setTimeout(() => {
      void runPollCycle();
    }, delayMs);
    pollTimer.unref?.();
  };

  // Optional Firebase ID token verification (no IAM needed per Firebase docs)
  const resolveOptionalUid = async (req: Request): Promise<string | undefined> => {
    const authHeader = String(req.headers.authorization || '');
    if (!authHeader.startsWith('Bearer ') || !deps.adminApp) return undefined;
    const token = authHeader.slice(7).trim();
    if (!token) return undefined;
    try {
      const decoded = await getAuth(deps.adminApp).verifyIdToken(token);
      return decoded.uid;
    } catch {
      return undefined;
    }
  };

  // ---------------- REST + SSE ROUTES ----------------

  deps.app.post('/api/goals/preferences', async (req: Request, res: Response) => {
    try {
      const deviceId = sanitizeDeviceId(req.body?.deviceId);
      if (!deviceId) {
        return res.status(400).json({ error: 'Valid deviceId is required.' });
      }
      const uid = await resolveOptionalUid(req);
      const goalAlertsEnabled =
        typeof req.body?.goalAlertsEnabled === 'boolean' ? req.body.goalAlertsEnabled : true;
      const onlySelectedMatches = Boolean(req.body?.onlySelectedMatches);
      const followedMatchKeys = sanitizeStringArray(req.body?.followedMatchKeys, 40, 80);
      const followedTeams = sanitizeStringArray(req.body?.followedTeams, 20, 64);
      const webPushEndpoint =
        typeof req.body?.webPushEndpoint === 'string' && req.body.webPushEndpoint.startsWith('http')
          ? req.body.webPushEndpoint.trim().slice(0, 600)
          : undefined;

      const patch: Partial<GoalAlertSubscriber> = {
        goalAlertsEnabled,
        onlySelectedMatches,
        followedMatchKeys,
        followedTeams,
      };
      if (uid) patch.uid = uid;
      if (req.body?.webPushEndpoint === null) {
        patch.webPushEndpoint = undefined;
      } else if (webPushEndpoint) {
        patch.webPushEndpoint = webPushEndpoint;
      }

      const saved = upsertSubscriber(deviceId, patch);
      return res.json({
        ok: true,
        subscriber: {
          deviceId: saved.deviceId,
          goalAlertsEnabled: saved.goalAlertsEnabled,
          onlySelectedMatches: saved.onlySelectedMatches,
          followedMatchKeys: saved.followedMatchKeys,
          followedTeams: saved.followedTeams,
          hasWebPush: Boolean(saved.webPushEndpoint),
          hasFcmToken: Boolean(saved.fcmToken),
          updatedAtIso: saved.updatedAtIso,
        },
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Could not save goal alert preferences.' });
    }
  });

  deps.app.post('/api/goals/fcm-token', async (req: Request, res: Response) => {
    try {
      const deviceId = sanitizeDeviceId(req.body?.deviceId);
      if (!deviceId) {
        return res.status(400).json({ error: 'Valid deviceId is required.' });
      }
      const fcmToken =
        typeof req.body?.token === 'string' ? req.body.token.trim().slice(0, 512) : '';
      const uid = await resolveOptionalUid(req);
      const patch: Partial<GoalAlertSubscriber> = {
        fcmToken: fcmToken || undefined,
      };
      if (uid) patch.uid = uid;
      const saved = upsertSubscriber(deviceId, patch);
      return res.json({
        ok: true,
        hasFcmToken: Boolean(saved.fcmToken),
        fcmDeliveryReady: hasFcmCredentials,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Could not register FCM token.' });
    }
  });

  deps.app.get('/api/goals/stream', (req: Request, res: Response) => {
    const deviceId = sanitizeDeviceId(req.query.deviceId);
    if (!deviceId) {
      return res.status(400).json({ error: 'deviceId query param is required.' });
    }
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const clientId = `${deviceId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    sseClients.set(clientId, { id: clientId, deviceId, res });

    res.write(
      `event: connected\ndata: ${JSON.stringify({
        ok: true,
        activeLiveMatchCount: state.metrics.activeLiveMatchCount,
        pollIntervalMs: state.metrics.pollIntervalMs,
      })}\n\n`,
    );

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
        sseClients.delete(clientId);
      }
    }, 25_000);
    heartbeat.unref?.();

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(clientId);
    });
  });

  deps.app.get('/api/goals/history', (req: Request, res: Response) => {
    const deviceId = sanitizeDeviceId(req.query.deviceId);
    const onlyMine = req.query.onlyMine === '1';
    const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 40));

    let items = state.history;
    if (onlyMine && deviceId) {
      const sub = subscribers.find((s) => s.deviceId === deviceId);
      if (sub) {
        items = items.filter((a) => doesSubscriberMatchAlert(sub, a));
      } else {
        items = [];
      }
    }

    return res.json({
      alerts: items.slice(0, limit),
      totalCount: items.length,
    });
  });

  deps.app.get('/api/goals/status', (_req: Request, res: Response) => {
    const registeredFcmTokens = subscribers.filter((s) => Boolean(s.fcmToken)).length;
    const fcmExplicitlyConfigured = Boolean(
      (process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim() ||
        (process.env.FIREBASE_CONFIG || '').trim(),
    );
    const fcmActive = hasFcmCredentials && fcmExplicitlyConfigured && registeredFcmTokens > 0;
    return res.json({
      channels: {
        inAppSse: true,
        webPush: true,
        fcmAndroidNative: fcmActive,
        fcmNote: fcmActive
          ? `Firebase Cloud Messaging active for ${registeredFcmTokens} Android device(s).`
          : 'Android browsers/PWAs receive real push via Web Push now. Native APK FCM needs google-services.json + @capacitor/push-notifications in the Android build and Firebase Messaging server credentials.',
      },
      connectedSseClients: sseClients.size,
      totalSubscribers: subscribers.length,
      activeGoalAlertSubscribers: subscribers.filter((s) => s.goalAlertsEnabled).length,
      registeredFcmTokens,
      trackedLiveMatches: Object.keys(state.trackedMatches).length,
      metrics: state.metrics,
    });
  });

  return {
    start() {
      scheduleNextPoll(3_500);
    },
    triggerPollNow() {
      return runPollCycle();
    },
  };
}
