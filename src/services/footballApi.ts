import type {
  BacktestPerformanceSummary,
  BestAnalysedMatchesPayload,
  BuiltAiSlipResponse,
  CsResultsPayload,
  DailyPerformanceReport,
  DeepMatchAnalysisPayload,
  FootballMatch,
  LiveTrackerPayload,
  MatchCenterPayload,
  MatchSummaryDetail,
  MorningBriefingResponse,
  ProviderConfigurationStatus,
  StandingEntry,
  TeamScheduleItem,
  TipCategory,
} from '../types/football';

const API_CACHE_PREFIX = 'ovobrian_api_cache_v1:';

function readCachedJson<T>(url: string): T | null {
  try {
    const raw = localStorage.getItem(`${API_CACHE_PREFIX}${url}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.data ?? null;
  } catch {
    return null;
  }
}

function writeCachedJson(url: string, data: unknown): void {
  try {
    localStorage.setItem(
      `${API_CACHE_PREFIX}${url}`,
      JSON.stringify({ savedAt: Date.now(), data }),
    );
  } catch {
    // Ignore quota exceeded
  }
}

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  try {
    const response = await fetch(url, { signal });
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error('Football data service returned an unexpected response. Please try again.');
    }
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(
        typeof payload?.error === 'string'
          ? payload.error
          : `Request failed with status ${response.status}`,
      );
    }
    if (!payload || typeof payload !== 'object') {
      throw new Error('Invalid response received from football data service.');
    }
    writeCachedJson(url, payload);
    return payload as T;
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
    const cached = readCachedJson<T>(url);
    if (cached) {
      return cached;
    }
    throw err;
  }
}

export async function fetchFixtures(
  league: string,
  mode: 'upcoming' | 'results' | 'live' | 'tips' | 'boxscores',
  signal?: AbortSignal,
  category?: TipCategory | 'all',
): Promise<{ matches: FootballMatch[] }> {
  const params = new URLSearchParams({ league, mode });
  if (category) {
    params.set('category', category);
  }
  const data = await fetchJson<{ matches?: FootballMatch[] }>(
    `/api/football/fixtures?${params}`,
    signal,
  );
  return {
    matches: Array.isArray(data.matches) ? data.matches : [],
  };
}

export async function fetchLiveTracker(
  league: string = 'all',
  signal?: AbortSignal,
): Promise<LiveTrackerPayload> {
  const params = new URLSearchParams({ league });
  const data = await fetchJson<Partial<LiveTrackerPayload>>(
    `/api/football/live-tracker?${params}`,
    signal,
  );
  return {
    liveMatches: Array.isArray(data.liveMatches) ? data.liveMatches : [],
    upcomingToday: Array.isArray(data.upcomingToday) ? data.upcomingToday : [],
    recentlyFinished: Array.isArray(data.recentlyFinished) ? data.recentlyFinished : [],
    totalLiveCount: Number(data.totalLiveCount ?? 0),
    updatedAt: String(data.updatedAt || new Date().toISOString()),
  };
}

export async function fetchMatchCenter(
  league: string,
  eventId: string,
  signal?: AbortSignal,
): Promise<MatchCenterPayload> {
  const params = new URLSearchParams({ league, eventId });
  return fetchJson<MatchCenterPayload>(`/api/football/match-center?${params}`, signal);
}

export async function fetchCsResults(
  league: string = 'all',
  signal?: AbortSignal,
): Promise<CsResultsPayload> {
  const params = new URLSearchParams({ league });
  const data = await fetchJson<Partial<CsResultsPayload>>(
    `/api/football/cs-results?${params}`,
    signal,
  );
  return {
    trackedResults: Array.isArray(data.trackedResults) ? data.trackedResults : [],
    recentFinalScores: Array.isArray(data.recentFinalScores) ? data.recentFinalScores : [],
    summary: data.summary ?? {
      totalSettled: 0,
      trackedCount: 0,
      exactHits: 0,
      backupHits: 0,
      outcomeHits: 0,
      closeCalls: 0,
      hitRatePct: 0,
      outcomeRatePct: 0,
      avgExpectedGoals: 0,
      avgActualGoals: 0,
      topScorelines: [],
    },
  };
}

export async function fetchMatchSummary(
  league: string,
  eventId: string,
  signal?: AbortSignal,
): Promise<MatchSummaryDetail> {
  const params = new URLSearchParams({ league, eventId });
  const data = await fetchJson<Partial<MatchSummaryDetail>>(
    `/api/football/summary?${params}`,
    signal,
  );
  return {
    match: data.match!,
    stats: Array.isArray(data.stats) ? data.stats : [],
    keyEvents: Array.isArray(data.keyEvents) ? data.keyEvents : [],
    homeLastFive: Array.isArray(data.homeLastFive) ? data.homeLastFive : [],
    awayLastFive: Array.isArray(data.awayLastFive) ? data.awayLastFive : [],
  };
}

export async function fetchMatchAnalysis(
  league: string,
  eventId: string,
  signal?: AbortSignal,
): Promise<{ match: FootballMatch; analysis: DeepMatchAnalysisPayload }> {
  const params = new URLSearchParams({ league, eventId });
  return fetchJson<{ match: FootballMatch; analysis: DeepMatchAnalysisPayload }>(
    `/api/football/analysis?${params}`,
    signal,
  );
}

export async function fetchBestAnalysedMatches(
  league: string = 'all',
  signal?: AbortSignal,
): Promise<BestAnalysedMatchesPayload> {
  const params = new URLSearchParams({ league });
  const data = await fetchJson<Partial<BestAnalysedMatchesPayload>>(
    `/api/football/best-matches?${params}`,
    signal,
  );
  return {
    bestMatches: Array.isArray(data.bestMatches) ? data.bestMatches : [],
    totalAnalysed: Number(data.totalAnalysed ?? 0),
    insufficientCount: Number(data.insufficientCount ?? 0),
    disclaimer:
      data.disclaimer ||
      'Model assessments are probabilistic and based on verified evidence; outcomes are never guaranteed.',
    generatedAt: data.generatedAt || new Date().toISOString(),
  };
}

export async function fetchModelPerformance(
  signal?: AbortSignal,
): Promise<{
  performance: BacktestPerformanceSummary;
  providers: ProviderConfigurationStatus[];
}> {
  return fetchJson<{
    performance: BacktestPerformanceSummary;
    providers: ProviderConfigurationStatus[];
  }>('/api/football/model-performance', signal);
}

export async function fetchStandings(
  league: string,
  signal?: AbortSignal,
): Promise<{ league: string; standings: StandingEntry[] }> {
  const params = new URLSearchParams({ league });
  const data = await fetchJson<{ league?: string; standings?: StandingEntry[] }>(
    `/api/football/standings?${params}`,
    signal,
  );
  return {
    league: data.league ?? league,
    standings: Array.isArray(data.standings) ? data.standings : [],
  };
}

export async function fetchTeamSchedule(
  league: string,
  teamId: string,
  signal?: AbortSignal,
): Promise<{
  team: {
    id: string;
    name: string;
    recordSummary: string;
    standingSummary: string;
    logo: string;
  };
  schedule: TeamScheduleItem[];
}> {
  const params = new URLSearchParams({ league, teamId });
  const data = await fetchJson<{
    team?: {
      id: string;
      name: string;
      recordSummary: string;
      standingSummary: string;
      logo: string;
    };
    schedule?: TeamScheduleItem[];
  }>(`/api/football/team-schedule?${params}`, signal);
  return {
    team: data.team ?? {
      id: teamId,
      name: '',
      recordSummary: '',
      standingSummary: '',
      logo: '',
    },
    schedule: Array.isArray(data.schedule) ? data.schedule : [],
  };
}

export async function fetchDailyPerformanceNotifications(
  signal?: AbortSignal,
): Promise<{
  reports: DailyPerformanceReport[];
  latest: DailyPerformanceReport | null;
  nextAutoCheckIso: string;
}> {
  const data = await fetchJson<{
    reports?: DailyPerformanceReport[];
    latest?: DailyPerformanceReport | null;
    nextAutoCheckIso?: string;
  }>('/api/notifications/daily-performance', signal);
  const reports = Array.isArray(data.reports) ? data.reports : [];
  return {
    reports,
    latest: data.latest ?? reports[0] ?? null,
    nextAutoCheckIso: String(data.nextAutoCheckIso || ''),
  };
}

export async function generateDailyPerformanceNotificationNow(): Promise<{
  generated: boolean;
  report: DailyPerformanceReport | null;
  reports: DailyPerformanceReport[];
}> {
  const res = await fetch('/api/notifications/daily-performance/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(payload?.error || 'Could not generate daily performance report.');
  }
  const reports = Array.isArray(payload?.reports) ? payload.reports : [];
  writeCachedJson('/api/notifications/daily-performance', {
    reports,
    latest: payload?.report ?? reports[0] ?? null,
    nextAutoCheckIso: new Date(Date.now() + 60 * 60_000).toISOString(),
  });
  return {
    generated: Boolean(payload?.generated),
    report: payload?.report ?? reports[0] ?? null,
    reports,
  };
}

export async function settleSlipSelections(
  legs: Array<{ matchId: string; leagueCode: string; tip: string }>,
): Promise<{
  status: 'pending' | 'won' | 'lost';
  legs: Array<{
    matchId: string;
    leagueCode: string;
    tip: string;
    outcome: 'pending' | 'won' | 'lost';
    finalScore?: string;
  }>;
  settledAtIso: string;
}> {
  const res = await fetch('/api/slips/settle', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ legs }),
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload) {
    throw new Error(payload?.error || 'Could not settle slip selections.');
  }
  return payload;
}

export async function buildAiCustomSlip(params: {
  bankrollUgx: number;
  targetOdds: number;
  legsCount: number;
  bookmaker: string;
  preference: string;
}): Promise<BuiltAiSlipResponse> {
  const res = await fetch('/api/assistant/build-slip', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload) {
    throw new Error(payload?.error || 'Could not build custom UGX slip.');
  }
  return payload as BuiltAiSlipResponse;
}

export async function fetchMorningBriefing(
  signal?: AbortSignal,
): Promise<MorningBriefingResponse> {
  return fetchJson<MorningBriefingResponse>('/api/assistant/morning-briefing', signal);
}

export async function fetchVapidPublicKey(): Promise<{
  publicKey: string;
  subscriberCount: number;
}> {
  return fetchJson<{ publicKey: string; subscriberCount: number }>('/api/push/vapid-public-key');
}

export async function registerPushSubscription(
  subscription: PushSubscriptionJSON,
  sendWelcome = false,
): Promise<{ subscribed: boolean; subscriberCount: number }> {
  const res = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subscription, sendWelcome }),
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload) {
    throw new Error(payload?.error || 'Could not enable background notifications.');
  }
  return payload;
}

export async function unregisterPushSubscription(
  endpoint: string,
): Promise<{ subscribed: boolean; subscriberCount: number }> {
  const res = await fetch('/api/push/unsubscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint }),
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload) {
    throw new Error(payload?.error || 'Could not disable background notifications.');
  }
  return payload;
}

export async function triggerDailyPushBroadcast(): Promise<{
  ok: boolean;
  sentCount: number;
  removedCount: number;
  totalSubscribers: number;
  report: DailyPerformanceReport | null;
  reports?: DailyPerformanceReport[];
  slotLabel?: string;
}> {
  const res = await fetch('/api/push/send-daily', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload) {
    throw new Error(payload?.error || 'Could not send daily push alert.');
  }
  return payload;
}
