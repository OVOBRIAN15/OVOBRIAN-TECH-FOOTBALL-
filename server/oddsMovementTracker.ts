import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '..', '.data');
const SNAPSHOT_FILE = path.resolve(DATA_DIR, 'odds-snapshots.json');
const MAX_SNAPSHOTS = 1500;
const MAX_AGE_MS = 10 * 24 * 60 * 60 * 1000;

interface OddsSnapshotEntry {
  openingOdd: number;
  lastOdd: number;
  firstSeenMs: number;
  lastSeenMs: number;
  tip: string;
}

export interface OddsMovementSignal {
  openingOdd: string;
  currentOdd: string;
  delta: number;
  pctChange: number;
  direction: 'dropping' | 'drifting' | 'steady';
  valueEdgePct?: number;
  isValueDrop: boolean;
  label: string;
}

let loaded = false;
let dirty = false;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
const snapshots = new Map<string, OddsSnapshotEntry>();

function ensureLoaded(): void {
  if (loaded) return;
  loaded = true;
  try {
    if (!fs.existsSync(SNAPSHOT_FILE)) return;
    const raw = fs.readFileSync(SNAPSHOT_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, OddsSnapshotEntry>;
    const cutoff = Date.now() - MAX_AGE_MS;
    for (const [key, entry] of Object.entries(parsed)) {
      if (
        entry &&
        Number.isFinite(entry.openingOdd) &&
        entry.openingOdd > 1 &&
        Number.isFinite(entry.lastSeenMs) &&
        entry.lastSeenMs >= cutoff
      ) {
        snapshots.set(key, entry);
      }
    }
  } catch {
    // Start fresh if snapshot cache is unreadable
  }
}

function scheduleSave(): void {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    if (!dirty) return;
    dirty = false;
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      // Prune oldest if over limit
      if (snapshots.size > MAX_SNAPSHOTS) {
        const sorted = Array.from(snapshots.entries()).sort(
          (a, b) => a[1].lastSeenMs - b[1].lastSeenMs,
        );
        const dropCount = snapshots.size - MAX_SNAPSHOTS;
        for (let i = 0; i < dropCount; i += 1) {
          snapshots.delete(sorted[i][0]);
        }
      }
      const obj: Record<string, OddsSnapshotEntry> = {};
      for (const [k, v] of snapshots.entries()) {
        obj[k] = v;
      }
      fs.writeFileSync(SNAPSHOT_FILE, JSON.stringify(obj), 'utf8');
    } catch {
      // Ignore disk persistence failures
    }
  }, 4000);
}

function getTipProbabilityPct(match: any): number | null {
  const tip = String(match?.prediction?.tip || '').trim().toLowerCase();
  const probs = match?.prediction?.probabilities;
  if (!probs) return null;
  if (tip === 'tip: home win') return Number(probs.home) || null;
  if (tip === 'tip: away win') return Number(probs.away) || null;
  if (tip === 'tip: draw') return Number(probs.draw) || null;
  if (tip === 'tip: home or draw') {
    return (Number(probs.home) || 0) + (Number(probs.draw) || 0) || null;
  }
  if (tip === 'tip: away or draw') {
    return (Number(probs.away) || 0) + (Number(probs.draw) || 0) || null;
  }
  return null;
}

export function annotateOddsMovementForMatches(matches: any[]): any[] {
  ensureLoaded();
  const now = Date.now();

  for (const match of matches) {
    if (!match?.id || !match?.prediction) continue;
    const rawOdd = Number.parseFloat(String(match.prediction.odd || ''));
    if (!Number.isFinite(rawOdd) || rawOdd <= 1.01) continue;

    const tip = String(match.prediction.tip || '').trim();
    const key = `${match.leagueCode}:${match.id}:${tip}`;
    const existing = snapshots.get(key);

    let openingOdd = rawOdd;
    if (!existing) {
      snapshots.set(key, {
        openingOdd: rawOdd,
        lastOdd: rawOdd,
        firstSeenMs: now,
        lastSeenMs: now,
        tip,
      });
      dirty = true;
      scheduleSave();
    } else {
      openingOdd = existing.openingOdd;
      if (Math.abs(existing.lastOdd - rawOdd) >= 0.005 || now - existing.lastSeenMs > 30 * 60_000) {
        existing.lastOdd = rawOdd;
        existing.lastSeenMs = now;
        dirty = true;
        scheduleSave();
      }
    }

    const delta = Number((rawOdd - openingOdd).toFixed(2));
    const pctChange = openingOdd > 0 ? Math.round(((rawOdd - openingOdd) / openingOdd) * 100) : 0;

    let direction: 'dropping' | 'drifting' | 'steady' = 'steady';
    if (delta <= -0.04 || pctChange <= -3) direction = 'dropping';
    else if (delta >= 0.04 || pctChange >= 3) direction = 'drifting';

    const tipProbPct = getTipProbabilityPct(match);
    let valueEdgePct: number | undefined;
    if (tipProbPct && tipProbPct > 5 && tipProbPct < 98) {
      const fairOdd = 100 / tipProbPct;
      const edge = Math.round((rawOdd / fairOdd - 1) * 100);
      if (edge >= 4 && edge <= 60) {
        valueEdgePct = edge;
      }
    }

    const isValueDrop = direction === 'dropping' || Boolean(valueEdgePct && valueEdgePct >= 6);
    let label = '';
    if (direction === 'dropping' && valueEdgePct) {
      label = `Steam Drop ${pctChange}% · Value +${valueEdgePct}%`;
    } else if (direction === 'dropping') {
      label = `Odds Drop ${pctChange}% (${openingOdd.toFixed(2)}→${rawOdd.toFixed(2)})`;
    } else if (direction === 'drifting') {
      label = `Drifting +${pctChange}% (${openingOdd.toFixed(2)}→${rawOdd.toFixed(2)})`;
    } else if (valueEdgePct && valueEdgePct >= 5) {
      label = `Value Edge +${valueEdgePct}%`;
    }

    match.prediction.oddsMovement = {
      openingOdd: openingOdd.toFixed(2),
      currentOdd: rawOdd.toFixed(2),
      delta,
      pctChange,
      direction,
      valueEdgePct,
      isValueDrop,
      label,
    } satisfies OddsMovementSignal;
  }

  return matches;
}
