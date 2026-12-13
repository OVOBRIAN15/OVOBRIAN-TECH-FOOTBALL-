import type {
  FootballMatch,
  MatchSummaryDetail,
  StandingEntry,
  TeamScheduleItem,
  TipCategory,
} from '../types/football';

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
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
  return payload as T;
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
