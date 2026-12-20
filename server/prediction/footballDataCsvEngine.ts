export interface CsvTeamStats {
  teamName: string;
  normalizedKey: string;
  elo: number;
  matches: number;
  ppg: number;
  goalsForAvg: number;
  goalsAgainstAvg: number;
  bttsRate: number;
  over25Rate: number;
  xgForAvg: number | null;
  xgAgainstAvg: number | null;
  cornersForAvg: number | null;
  shotsOnTargetForAvg: number | null;
}

export interface CsvLeagueSnapshot {
  leagueCode: string;
  csvDiv: string;
  season: string;
  matchesCount: number;
  leagueAvgGoals: number;
  leagueDrawRate: number;
  leagueBttsRate: number;
  leagueOver25Rate: number;
  teams: Map<string, CsvTeamStats>;
  fetchedAtMs: number;
}

export interface CsvMatchCalibration {
  season: string;
  csvDiv: string;
  matchesInLeague: number;
  homeElo: number;
  awayElo: number;
  homeTeamStats: CsvTeamStats;
  awayTeamStats: CsvTeamStats;
  leagueDrawRate: number;
  leagueBttsRate: number;
  leagueOver25Rate: number;
  leagueAvgGoals: number;
}

const ESPN_TO_CSV_DIV: Record<string, string> = {
  'eng.1': 'E0',
  'eng.2': 'E1',
  'esp.1': 'SP1',
  'ita.1': 'I1',
  'ger.1': 'D1',
  'fra.1': 'F1',
  'ned.1': 'N1',
  'por.1': 'P1',
  'bel.1': 'B1',
  'tur.1': 'T1',
  'sco.1': 'SC0',
  'gre.1': 'G1',
};

const LEAGUE_BASE_ELO: Record<string, number> = {
  'eng.1': 1560,
  'esp.1': 1545,
  'ger.1': 1530,
  'ita.1': 1530,
  'fra.1': 1510,
  'por.1': 1465,
  'tur.1': 1460,
  'ned.1': 1460,
  'bel.1': 1450,
  'eng.2': 1430,
  'sco.1': 1410,
  'gre.1': 1415,
};

const TEAM_ALIASES: Record<string, string> = {
  'man city': 'manchester city',
  'man united': 'manchester united',
  'man utd': 'manchester united',
  'nott m forest': 'nottingham forest',
  'nottm forest': 'nottingham forest',
  'spurs': 'tottenham',
  'tottenham hotspur': 'tottenham',
  'wolves': 'wolverhampton',
  'wolverhampton wanderers': 'wolverhampton',
  'brighton and hove albion': 'brighton',
  'west ham united': 'west ham',
  'newcastle united': 'newcastle',
  'leicester city': 'leicester',
  'ipswich town': 'ipswich',
  'leeds united': 'leeds',
  'sheffield wed': 'sheffield wednesday',
  'sheffield utd': 'sheffield united',
  'qpr': 'queens park rangers',
  'ath madrid': 'atletico madrid',
  'ath bilbao': 'athletic club',
  'athletic bilbao': 'athletic club',
  'betis': 'real betis',
  'sociedad': 'real sociedad',
  'espanol': 'espanyol',
  'vallecano': 'rayo vallecano',
  'celta': 'celta vigo',
  'inter': 'internazionale',
  'ac milan': 'milan',
  'ein frankfurt': 'eintracht frankfurt',
  'bayern munich': 'bayern',
  'm gladbach': 'borussia monchengladbach',
  'gladbach': 'borussia monchengladbach',
  'dortmund': 'borussia dortmund',
  'leverkusen': 'bayer leverkusen',
  'rb leipzig': 'leipzig',
  'st pauli': 'fc st pauli',
  'psg': 'paris saint germain',
  'paris sg': 'paris saint germain',
  'st etienne': 'saint etienne',
  'lyon': 'olympique lyonnais',
  'marseille': 'olympique marseille',
  'az alkmaar': 'az',
  'psv eindhoven': 'psv',
  'sp lisbon': 'sporting cp',
  'sporting': 'sporting cp',
  'porto': 'fc porto',
  'st gilloise': 'union saint gilloise',
  'celtic': 'celtic',
  'rangers': 'rangers',
  'galatasaray': 'galatasaray',
  'fenerbahce': 'fenerbahce',
  'besiktas': 'besiktas',
  'olympiakos': 'olympiacos',
  'panathinaikos': 'panathinaikos',
  'paok': 'paok',
};

const CSV_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const snapshotCache = new Map<string, CsvLeagueSnapshot>();
const inflightMap = new Map<string, Promise<CsvLeagueSnapshot | null>>();

function normalizeTeamKey(raw: string): string {
  const base = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(fc|cf|sc|ac|afc|bc|fk|sk|sv|vfb|vfl|tsg|as|us|ss|rc|rcd|cd|ud|sd|cp|sl|if|bk)\b/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return TEAM_ALIASES[base] || base;
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function parseSnapshotFromCsv(
  leagueCode: string,
  csvDiv: string,
  season: string,
  csvText: string,
): CsvLeagueSnapshot | null {
  const rawLines = csvText.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (rawLines.length < 6) return null;

  const headers = parseCsvLine(rawLines[0]).map((h) => h.trim());
  const idx = (name: string) => headers.indexOf(name);

  const iHome = idx('HomeTeam');
  const iAway = idx('AwayTeam');
  const iFTHG = idx('FTHG');
  const iFTAG = idx('FTAG');
  const iHxG = idx('HxG');
  const iAxG = idx('AxG');
  const iHC = idx('HC');
  const iAC = idx('AC');
  const iHST = idx('HST');
  const iAST = idx('AST');

  if (iHome < 0 || iAway < 0 || iFTHG < 0 || iFTAG < 0) return null;

  interface Acc {
    teamName: string;
    elo: number;
    matches: number;
    pts: number;
    gf: number;
    ga: number;
    btts: number;
    o25: number;
    xgF: number;
    xgA: number;
    xgCount: number;
    corF: number;
    corCount: number;
    sotF: number;
    sotCount: number;
  }

  const baseElo = LEAGUE_BASE_ELO[leagueCode] ?? 1500;
  const accMap = new Map<string, Acc>();

  const getAcc = (name: string): Acc => {
    const key = normalizeTeamKey(name);
    let a = accMap.get(key);
    if (!a) {
      a = {
        teamName: name,
        elo: baseElo,
        matches: 0,
        pts: 0,
        gf: 0,
        ga: 0,
        btts: 0,
        o25: 0,
        xgF: 0,
        xgA: 0,
        xgCount: 0,
        corF: 0,
        corCount: 0,
        sotF: 0,
        sotCount: 0,
      };
      accMap.set(key, a);
    }
    return a;
  };

  let matchesCount = 0;
  let totalGoals = 0;
  let totalDraws = 0;
  let totalBtts = 0;
  let totalO25 = 0;

  for (let i = 1; i < rawLines.length; i += 1) {
    const line = rawLines[i].trim();
    if (!line) continue;
    const cols = parseCsvLine(line);
    const homeRaw = (cols[iHome] || '').trim();
    const awayRaw = (cols[iAway] || '').trim();
    const hg = Number(cols[iFTHG]);
    const ag = Number(cols[iFTAG]);
    if (!homeRaw || !awayRaw || !Number.isFinite(hg) || !Number.isFinite(ag)) continue;

    const h = getAcc(homeRaw);
    const a = getAcc(awayRaw);

    // Chronological Elo update with home advantage (+55) and margin multiplier
    const expH = 1 / (1 + Math.pow(10, -(h.elo + 55 - a.elo) / 400));
    const actH = hg > ag ? 1 : hg === ag ? 0.5 : 0;
    const gd = Math.abs(hg - ag);
    const mult = gd <= 1 ? 1 : Math.min(1.7, 1 + 0.32 * Math.log(gd + 1));
    const delta = 22 * mult * (actH - expH);
    h.elo += delta;
    a.elo -= delta;

    h.matches += 1;
    a.matches += 1;
    h.gf += hg;
    h.ga += ag;
    a.gf += ag;
    a.ga += hg;

    if (hg > ag) h.pts += 3;
    else if (hg < ag) a.pts += 3;
    else {
      h.pts += 1;
      a.pts += 1;
      totalDraws += 1;
    }

    const bothScored = hg > 0 && ag > 0 ? 1 : 0;
    const over25 = hg + ag >= 3 ? 1 : 0;
    h.btts += bothScored;
    a.btts += bothScored;
    h.o25 += over25;
    a.o25 += over25;

    totalGoals += hg + ag;
    totalBtts += bothScored;
    totalO25 += over25;
    matchesCount += 1;

    if (iHxG >= 0 && iAxG >= 0) {
      const hxg = Number(cols[iHxG]);
      const axg = Number(cols[iAxG]);
      if (Number.isFinite(hxg) && Number.isFinite(axg) && (hxg > 0 || axg > 0)) {
        h.xgF += hxg;
        h.xgA += axg;
        h.xgCount += 1;
        a.xgF += axg;
        a.xgA += hxg;
        a.xgCount += 1;
      }
    }
    if (iHC >= 0 && iAC >= 0) {
      const hc = Number(cols[iHC]);
      const ac = Number(cols[iAC]);
      if (Number.isFinite(hc) && Number.isFinite(ac)) {
        h.corF += hc;
        h.corCount += 1;
        a.corF += ac;
        a.corCount += 1;
      }
    }
    if (iHST >= 0 && iAST >= 0) {
      const hs = Number(cols[iHST]);
      const as = Number(cols[iAST]);
      if (Number.isFinite(hs) && Number.isFinite(as)) {
        h.sotF += hs;
        h.sotCount += 1;
        a.sotF += as;
        a.sotCount += 1;
      }
    }
  }

  if (matchesCount < 5) return null;

  const teams = new Map<string, CsvTeamStats>();
  for (const [key, acc] of accMap.entries()) {
    if (acc.matches === 0) continue;
    teams.set(key, {
      teamName: acc.teamName,
      normalizedKey: key,
      elo: Math.round(acc.elo),
      matches: acc.matches,
      ppg: Number((acc.pts / acc.matches).toFixed(2)),
      goalsForAvg: Number((acc.gf / acc.matches).toFixed(2)),
      goalsAgainstAvg: Number((acc.ga / acc.matches).toFixed(2)),
      bttsRate: Number((acc.btts / acc.matches).toFixed(3)),
      over25Rate: Number((acc.o25 / acc.matches).toFixed(3)),
      xgForAvg: acc.xgCount >= 3 ? Number((acc.xgF / acc.xgCount).toFixed(2)) : null,
      xgAgainstAvg: acc.xgCount >= 3 ? Number((acc.xgA / acc.xgCount).toFixed(2)) : null,
      cornersForAvg: acc.corCount >= 3 ? Number((acc.corF / acc.corCount).toFixed(2)) : null,
      shotsOnTargetForAvg:
        acc.sotCount >= 3 ? Number((acc.sotF / acc.sotCount).toFixed(2)) : null,
    });
  }

  return {
    leagueCode,
    csvDiv,
    season,
    matchesCount,
    leagueAvgGoals: Number((totalGoals / matchesCount).toFixed(2)),
    leagueDrawRate: Number((totalDraws / matchesCount).toFixed(3)),
    leagueBttsRate: Number((totalBtts / matchesCount).toFixed(3)),
    leagueOver25Rate: Number((totalO25 / matchesCount).toFixed(3)),
    teams,
    fetchedAtMs: Date.now(),
  };
}

async function fetchLeagueCsvSnapshot(leagueCode: string): Promise<CsvLeagueSnapshot | null> {
  const csvDiv = ESPN_TO_CSV_DIV[leagueCode];
  if (!csvDiv) return null;

  const existing = snapshotCache.get(leagueCode);
  if (existing && Date.now() - existing.fetchedAtMs < CSV_CACHE_TTL_MS) {
    return existing;
  }

  const inflight = inflightMap.get(leagueCode);
  if (inflight) return inflight;

  const promise = (async () => {
    try {
      for (const season of ['2627', '2526']) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 7000);
        try {
          const res = await fetch(
            `https://www.football-data.co.uk/mmz4281/${season}/${csvDiv}.csv`,
            {
              headers: { 'User-Agent': 'Mozilla/5.0' },
              signal: controller.signal,
            },
          );
          if (!res.ok) continue;
          const text = await res.text();
          const parsed = parseSnapshotFromCsv(leagueCode, csvDiv, season, text);
          if (parsed && parsed.matchesCount >= 10) {
            snapshotCache.set(leagueCode, parsed);
            return parsed;
          }
        } catch {
          // Try previous season fallback
        } finally {
          clearTimeout(timer);
        }
      }
      return existing ?? null;
    } finally {
      inflightMap.delete(leagueCode);
    }
  })();

  inflightMap.set(leagueCode, promise);
  return promise;
}

export function warmCsvSnapshots(leagueCodes: string[]): void {
  for (const code of leagueCodes) {
    if (ESPN_TO_CSV_DIV[code]) {
      void fetchLeagueCsvSnapshot(code);
    }
  }
}

export async function ensureCsvSnapshot(leagueCode: string): Promise<CsvLeagueSnapshot | null> {
  return fetchLeagueCsvSnapshot(leagueCode);
}

function findTeamInSnapshot(
  snap: CsvLeagueSnapshot,
  teamName: string,
): CsvTeamStats | null {
  const key = normalizeTeamKey(teamName);
  if (!key) return null;
  const direct = snap.teams.get(key);
  if (direct) return direct;

  // Substring fuzzy fallback (e.g. "barcelona" in "fc barcelona")
  for (const [k, stats] of snap.teams.entries()) {
    if (k.length >= 4 && key.length >= 4 && (k.includes(key) || key.includes(k))) {
      return stats;
    }
  }
  return null;
}

export function getCsvCalibrationForMatch(
  leagueCode: string,
  homeName: string,
  awayName: string,
): CsvMatchCalibration | null {
  const snap = snapshotCache.get(leagueCode);
  if (!snap) {
    if (ESPN_TO_CSV_DIV[leagueCode]) {
      void fetchLeagueCsvSnapshot(leagueCode);
    }
    return null;
  }
  const homeTeamStats = findTeamInSnapshot(snap, homeName);
  const awayTeamStats = findTeamInSnapshot(snap, awayName);
  if (!homeTeamStats || !awayTeamStats) return null;

  return {
    season: snap.season,
    csvDiv: snap.csvDiv,
    matchesInLeague: snap.matchesCount,
    homeElo: homeTeamStats.elo,
    awayElo: awayTeamStats.elo,
    homeTeamStats,
    awayTeamStats,
    leagueDrawRate: snap.leagueDrawRate,
    leagueBttsRate: snap.leagueBttsRate,
    leagueOver25Rate: snap.leagueOver25Rate,
    leagueAvgGoals: snap.leagueAvgGoals,
  };
}

export function getCsvCalibrationSummary(): Array<{
  leagueCode: string;
  csvDiv: string;
  season: string;
  matchesCount: number;
  teamsCount: number;
  leagueAvgGoals: number;
  leagueDrawRate: number;
}> {
  return Array.from(snapshotCache.values()).map((s) => ({
    leagueCode: s.leagueCode,
    csvDiv: s.csvDiv,
    season: s.season,
    matchesCount: s.matchesCount,
    teamsCount: s.teams.size,
    leagueAvgGoals: s.leagueAvgGoals,
    leagueDrawRate: s.leagueDrawRate,
  }));
}
