import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Pin,
  PinOff,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { SUPPORTED_LEAGUES } from '../../config/appConfig';
import { fetchFixtures } from '../../services/footballApi';
import type { FootballMatch, TipCategory } from '../../types/football';

interface AdminTipsPanelProps {
  user: User;
  adminToken: string;
}

const CATEGORY_OPTIONS: Array<{ id: TipCategory; label: string }> = [
  { id: 'daily-free-tips', label: 'Daily Free Tips' },
  { id: 'sure-odds-vip', label: '10+ Sure Odds VIP' },
  { id: 'highstakers-vip', label: 'Highstakers VIP' },
  { id: 'fixed-draws-vip', label: 'Fixed Draws VIP' },
  { id: 'fixed-cs-vip', label: 'Fixed CS VIP (Exact Score)' },
  { id: 'fixed-ht-ft-vip', label: 'Fixed Ht/Ft VIP (Half / Full)' },
  { id: 'tycoons-vip', label: "Tycoon's VIP" },
];

function toDatetimeLocalValue(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

interface TipDraft {
  tip: string;
  odd: string;
  confidence: string;
  outcome: 'pending' | 'won' | 'lost';
  state: 'pre' | 'in' | 'post';
  homeScore: string;
  awayScore: string;
  homeName: string;
  awayName: string;
  dateLocal: string;
  venue: string;
  overrideLeagueCode: string;
  overrideCategory: TipCategory;
}

export function AdminTipsPanel({ user, adminToken }: AdminTipsPanelProps) {
  const [items, setItems] = useState<FootballMatch[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncingFixtures, setSyncingFixtures] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [viewFilter, setViewFilter] = useState<'all' | 'active' | 'ended' | 'pinned' | 'hidden'>(
    'all',
  );

  // Custom Tip Creation Form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [cCategory, setCCategory] = useState<TipCategory>('sure-odds-vip');
  const [cLeague, setCLeague] = useState('eng.1');
  const [cHome, setCHome] = useState('');
  const [cAway, setCAway] = useState('');
  const [cDate, setCDate] = useState(() => {
    const dt = new Date(Date.now() + 2 * 60 * 60 * 1000);
    return toDatetimeLocalValue(dt.toISOString());
  });
  const [cTip, setCTip] = useState('TIP: Home Win');
  const [cOdd, setCOdd] = useState('2.15');
  const [cConf, setCConf] = useState('84');
  const [cPinned, setCPinned] = useState(true);
  const [cState, setCState] = useState<'pre' | 'in' | 'post'>('pre');
  const [cHomeScore, setCHomeScore] = useState('0');
  const [cAwayScore, setCAwayScore] = useState('0');
  const [cOutcome, setCOutcome] = useState<'pending' | 'won' | 'lost'>('pending');
  const [creating, setCreating] = useState(false);

  // Inline drafts & expanded details keyed by `${category}-${leagueCode}-${id}`
  const [drafts, setDrafts] = useState<Record<string, TipDraft>>({});
  const [expandedDetails, setExpandedDetails] = useState<Record<string, boolean>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const itemKey = (m: FootballMatch) =>
    `${String(m.category || 'daily-free-tips')}-${m.leagueCode}-${m.id}`;

  const loadTips = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const idToken = await user.getIdToken();
      const params = new URLSearchParams();
      if (categoryFilter !== 'all') params.set('category', categoryFilter);
      const res = await fetch(`/api/admin/tips?${params}`, {
        headers: {
          Authorization: `Bearer ${idToken}`,
          'X-Admin-Session': adminToken,
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not load tips.');
      const list: FootballMatch[] = Array.isArray(data?.items) ? data.items : [];
      setItems(list);

      const nextDrafts: Record<string, TipDraft> = {};
      for (const m of list) {
        nextDrafts[itemKey(m)] = {
          tip: m.prediction?.tip || 'TIP: Home Win',
          odd: m.prediction?.odd || '1.50',
          confidence: String(m.prediction?.confidence ?? 75),
          outcome: m.prediction?.outcome || 'pending',
          state: m.status?.state || 'pre',
          homeScore: String(m.home?.score ?? '0'),
          awayScore: String(m.away?.score ?? '0'),
          homeName: m.home?.team?.shortName || m.home?.team?.name || '',
          awayName: m.away?.team?.shortName || m.away?.team?.name || '',
          dateLocal: toDatetimeLocalValue(m.date),
          venue: m.venue || '',
          overrideLeagueCode: m.leagueCode || 'eng.1',
          overrideCategory: (m.category || 'daily-free-tips') as TipCategory,
        };
      }
      setDrafts(nextDrafts);
    } catch (err: any) {
      setError(err?.message || 'Failed to load admin tips.');
    } finally {
      setLoading(false);
    }
  }, [user, adminToken, categoryFilter]);

  useEffect(() => {
    void loadTips();
  }, [loadTips]);

  const handleSyncLiveCategory = async () => {
    setSyncingFixtures(true);
    setError(null);
    setNotice(null);
    try {
      const targetCat = (categoryFilter === 'all' ? 'daily-free-tips' : categoryFilter) as TipCategory;
      await fetchFixtures('all', 'tips', undefined, targetCat);
      await loadTips();
      setNotice(`Synced live upcoming matches for ${targetCat}.`);
    } catch (err: any) {
      setError(err?.message || 'Could not sync live fixtures.');
    } finally {
      setSyncingFixtures(false);
    }
  };

  const handleBulkAction = async (action: 'unhide_all' | 'unpin_all' | 'clear_overrides') => {
    setBulkBusy(true);
    setError(null);
    setNotice(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/tips/bulk-action', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          'X-Admin-Session': adminToken,
        },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Bulk action failed.');
      setNotice(String(data?.message || 'Bulk tip update applied.'));
      await loadTips();
    } catch (err: any) {
      setError(err?.message || 'Bulk action failed.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleCreateCustomTip = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/tips/custom', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          'X-Admin-Session': adminToken,
        },
        body: JSON.stringify({
          category: cCategory,
          leagueCode: cLeague,
          homeName: cHome.trim(),
          awayName: cAway.trim(),
          date: new Date(cDate).toISOString(),
          tip: cTip.trim(),
          odd: Number(cOdd),
          confidence: Number(cConf),
          pinned: cPinned,
          state: cState,
          homeScore: cHomeScore,
          awayScore: cAwayScore,
          outcome: cOutcome,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not create custom tip.');
      setCHome('');
      setCAway('');
      setShowCreateForm(false);
      setNotice('Custom match tip published.');
      await loadTips();
    } catch (err: any) {
      setError(err?.message || 'Could not publish custom tip.');
    } finally {
      setCreating(false);
    }
  };

  const handleOverride = async (
    m: FootballMatch,
    patch: Record<string, unknown>,
    successText: string,
  ) => {
    const key = itemKey(m);
    setBusyKey(key);
    setError(null);
    setNotice(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/tips/override', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          'X-Admin-Session': adminToken,
        },
        body: JSON.stringify({
          category: m.category || 'daily-free-tips',
          leagueCode: m.leagueCode,
          matchId: m.id,
          ...patch,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not update tip.');
      setNotice(successText);
      await loadTips();
    } catch (err: any) {
      setError(err?.message || 'Update failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDelete = async (m: FootballMatch) => {
    const key = itemKey(m);
    setBusyKey(key);
    setError(null);
    setNotice(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/tips/item', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          'X-Admin-Session': adminToken,
        },
        body: JSON.stringify({
          category: m.category || 'daily-free-tips',
          leagueCode: m.leagueCode,
          matchId: m.id,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not remove item.');
      setNotice('Match tip removed.');
      await loadTips();
    } catch (err: any) {
      setError(err?.message || 'Delete failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const filteredItems = useMemo(() => {
    return items.filter((m) => {
      if (viewFilter === 'active' && m.status?.state === 'post') return false;
      if (viewFilter === 'ended' && m.status?.state !== 'post') return false;
      if (viewFilter === 'pinned' && !m.pinned) return false;
      if (viewFilter === 'hidden' && !m.hidden) return false;
      return true;
    });
  }, [items, viewFilter]);

  return (
    <div className="space-y-4">
      <div className="bg-[#292929] border border-[#DDAA18]/70 rounded-2xl p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter tips by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="min-h-[38px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs font-bold"
            >
              <option value="all">All Tip Sections</option>
              {CATEGORY_OPTIONS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter tips by state"
              value={viewFilter}
              onChange={(e) => setViewFilter(e.target.value as any)}
              className="min-h-[38px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs font-bold"
            >
              <option value="all">All States</option>
              <option value="active">Coming / Live</option>
              <option value="ended">Ended / History</option>
              <option value="pinned">Pinned Featured</option>
              <option value="hidden">Hidden Tips</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncingFixtures}
              onClick={() => void handleSyncLiveCategory()}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#080808] border border-[#DDAA18]/60 text-[#DDAA18] text-xs font-extrabold uppercase inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingFixtures ? 'animate-spin' : ''}`} />
              <span>Sync Live Fixtures</span>
            </button>

            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#DDAA18] text-[#080808] text-xs font-extrabold uppercase inline-flex items-center gap-1.5 cursor-pointer"
            >
              <PlusCircle className="w-4 h-4" />
              <span>{showCreateForm ? 'Close Form' : 'Publish Custom Tip'}</span>
            </button>
          </div>
        </div>

        {/* Bulk Tip Actions */}
        <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-white/10">
          <span className="text-[11px] font-extrabold text-white/60 uppercase mr-1">
            Bulk Controls:
          </span>
          <button
            type="button"
            disabled={bulkBusy}
            onClick={() => void handleBulkAction('unhide_all')}
            className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#080808] border border-white/20 text-white/85 text-[11px] font-bold uppercase inline-flex items-center gap-1 hover:border-[#DDAA18] cursor-pointer disabled:opacity-60"
          >
            <Eye className="w-3 h-3 text-[#42B874]" />
            <span>Unhide All</span>
          </button>
          <button
            type="button"
            disabled={bulkBusy}
            onClick={() => void handleBulkAction('unpin_all')}
            className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#080808] border border-white/20 text-white/85 text-[11px] font-bold uppercase inline-flex items-center gap-1 hover:border-[#DDAA18] cursor-pointer disabled:opacity-60"
          >
            <PinOff className="w-3 h-3 text-[#FFA81D]" />
            <span>Unpin All</span>
          </button>
          <button
            type="button"
            disabled={bulkBusy}
            onClick={() => void handleBulkAction('clear_overrides')}
            className="min-h-[32px] px-2.5 py-1 rounded-lg bg-red-950/50 border border-red-500/40 text-red-200 text-[11px] font-bold uppercase inline-flex items-center gap-1 hover:border-red-400 cursor-pointer disabled:opacity-60"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset Overrides</span>
          </button>
        </div>
      </div>

      {error ? (
        <div className="bg-red-950/60 border border-red-500/60 rounded-xl p-3 text-xs text-red-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      ) : null}

      {notice ? (
        <div className="bg-[#080808] border border-[#42B874] rounded-xl p-3 text-xs text-[#42B874] flex items-center gap-2 font-bold">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      ) : null}

      {showCreateForm ? (
        <form
          onSubmit={handleCreateCustomTip}
          className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 space-y-3"
        >
          <h3 className="text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
            Create & Publish Custom Match Tip
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">Tip Section</label>
              <select
                value={cCategory}
                onChange={(e) => setCCategory(e.target.value as TipCategory)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs font-bold"
              >
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">League</label>
              <select
                value={cLeague}
                onChange={(e) => setCLeague(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs font-bold"
              >
                {SUPPORTED_LEAGUES.map((lg) => (
                  <option key={lg.code} value={lg.code}>
                    {lg.name} ({lg.country})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">Home Team</label>
              <input
                type="text"
                required
                maxLength={60}
                value={cHome}
                onChange={(e) => setCHome(e.target.value)}
                placeholder="e.g. Arsenal"
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">Away Team</label>
              <input
                type="text"
                required
                maxLength={60}
                value={cAway}
                onChange={(e) => setCAway(e.target.value)}
                placeholder="e.g. Chelsea"
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                Tip Label (Plain English)
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={cTip}
                onChange={(e) => setCTip(e.target.value)}
                placeholder="TIP: Home Win"
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">Odds</label>
                <input
                  type="number"
                  step="0.01"
                  min="1.01"
                  max="500"
                  required
                  value={cOdd}
                  onChange={(e) => setCOdd(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                  Confidence %
                </label>
                <input
                  type="number"
                  min="25"
                  max="99"
                  required
                  value={cConf}
                  onChange={(e) => setCConf(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                Kickoff Date & Time
              </label>
              <input
                type="datetime-local"
                required
                value={cDate}
                onChange={(e) => setCDate(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                  Match Status
                </label>
                <select
                  value={cState}
                  onChange={(e) => setCState(e.target.value as any)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs font-bold"
                >
                  <option value="pre">Coming</option>
                  <option value="in">Live</option>
                  <option value="post">Ended (History)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">Outcome</label>
                <select
                  value={cOutcome}
                  onChange={(e) => setCOutcome(e.target.value as any)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs font-bold"
                >
                  <option value="pending">Pending</option>
                  <option value="won">WOON</option>
                  <option value="lost">X (Missed)</option>
                </select>
              </div>
            </div>
          </div>

          {cState !== 'pre' ? (
            <div className="grid grid-cols-2 gap-2 max-w-xs">
              <div>
                <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                  Home Score
                </label>
                <input
                  type="number"
                  min="0"
                  max="30"
                  value={cHomeScore}
                  onChange={(e) => setCHomeScore(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                  Away Score
                </label>
                <input
                  type="number"
                  min="0"
                  max="30"
                  value={cAwayScore}
                  onChange={(e) => setCAwayScore(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs"
                />
              </div>
            </div>
          ) : null}

          <label className="inline-flex items-center gap-2 text-xs text-white/90 cursor-pointer">
            <input
              type="checkbox"
              checked={cPinned}
              onChange={(e) => setCPinned(e.target.checked)}
              className="w-4 h-4 accent-[#DDAA18]"
            />
            <span className="font-bold">Pin featured tip to top of section</span>
          </label>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creating}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase cursor-pointer disabled:opacity-60"
            >
              {creating ? 'Publishing...' : 'Publish Tip Now'}
            </button>
          </div>
        </form>
      ) : null}

      <div className="space-y-3">
        {loading ? (
          <div className="bg-[#292929] border border-[#DDAA18]/40 rounded-2xl p-5 text-center text-xs text-white/70">
            Loading tracked and custom tips...
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="bg-[#292929] border border-[#DDAA18]/40 rounded-2xl p-5 text-center text-xs text-white/75 space-y-2">
            <p>No matches found in this view yet.</p>
            <p className="text-white/55">
              Click "Sync Live Fixtures" to pull current ESPN fixtures or "Publish Custom Tip" to create one.
            </p>
          </div>
        ) : (
          filteredItems.map((m) => {
            const k = itemKey(m);
            const d: TipDraft = drafts[k] || {
              tip: m.prediction?.tip || '',
              odd: m.prediction?.odd || '1.50',
              confidence: String(m.prediction?.confidence ?? 75),
              outcome: m.prediction?.outcome || 'pending',
              state: m.status?.state || 'pre',
              homeScore: String(m.home?.score ?? '0'),
              awayScore: String(m.away?.score ?? '0'),
              homeName: m.home?.team?.shortName || '',
              awayName: m.away?.team?.shortName || '',
              dateLocal: toDatetimeLocalValue(m.date),
              venue: m.venue || '',
              overrideLeagueCode: m.leagueCode || 'eng.1',
              overrideCategory: (m.category || 'daily-free-tips') as TipCategory,
            };
            const isBusy = busyKey === k;
            const showDetails = Boolean(expandedDetails[k]);

            return (
              <div
                key={k}
                className={`bg-[#292929] border-[1.5px] rounded-2xl p-4 space-y-3 ${
                  m.hidden
                    ? 'border-white/25 opacity-70'
                    : m.pinned
                      ? 'border-[#FFA81D]'
                      : 'border-[#DDAA18]/75'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-full bg-[#DDAA18] text-[#080808] font-extrabold uppercase">
                      {m.category || 'daily-free-tips'}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[#080808] text-white/85 border border-white/15 font-bold">
                      {m.leagueName}
                    </span>
                    {m.isCustom ? (
                      <span className="px-2 py-0.5 rounded-full bg-[#43A842]/20 text-[#42B874] font-extrabold uppercase">
                        Custom
                      </span>
                    ) : null}
                    {m.pinned ? (
                      <span className="px-2 py-0.5 rounded-full bg-[#FFA81D] text-[#080808] font-extrabold uppercase inline-flex items-center gap-1">
                        <Pin className="w-3 h-3" />
                        Pinned
                      </span>
                    ) : null}
                    {m.hidden ? (
                      <span className="px-2 py-0.5 rounded-full bg-red-950 text-red-200 font-extrabold uppercase">
                        Hidden
                      </span>
                    ) : null}
                  </div>
                  <span className="text-white/65">{new Date(m.date).toLocaleString()}</span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-white font-extrabold text-sm">
                    {m.home.team.shortName} vs {m.away.team.shortName}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedDetails((prev) => ({ ...prev, [k]: !prev[k] }))
                      }
                      className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#080808] border border-[#DDAA18]/45 text-[#DDAA18] text-[11px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer"
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                      <span>Match Details</span>
                      {showDetails ? (
                        <ChevronUp className="w-3 h-3" />
                      ) : (
                        <ChevronDown className="w-3 h-3" />
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleOverride(
                          m,
                          { pinned: !m.pinned },
                          m.pinned ? 'Match unpinned.' : 'Match pinned to top.',
                        )
                      }
                      className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer ${
                        m.pinned
                          ? 'bg-[#FFA81D] text-[#080808]'
                          : 'bg-[#080808] border border-white/25 text-white/85'
                      }`}
                    >
                      <Pin className="w-3 h-3" />
                      <span>{m.pinned ? 'Unpin' : 'Pin'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleOverride(
                          m,
                          { hidden: !m.hidden },
                          m.hidden ? 'Tip visible again.' : 'Tip hidden from users.',
                        )
                      }
                      className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#080808] border border-white/25 text-white/85 text-[11px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer"
                    >
                      {m.hidden ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                      <span>{m.hidden ? 'Show' : 'Hide'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDelete(m)}
                      className="min-h-[32px] px-2.5 py-1 rounded-lg bg-red-950/60 border border-red-500/60 text-red-300 text-[11px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>

                {showDetails ? (
                  <div className="bg-[#080808] border border-[#DDAA18]/40 rounded-xl p-3 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-bold text-[#DDAA18] mb-0.5">
                        Home Team Name
                      </label>
                      <input
                        type="text"
                        maxLength={60}
                        value={d.homeName}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [k]: { ...d, homeName: e.target.value },
                          }))
                        }
                        className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#292929] border border-white/15 text-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-[#DDAA18] mb-0.5">
                        Away Team Name
                      </label>
                      <input
                        type="text"
                        maxLength={60}
                        value={d.awayName}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [k]: { ...d, awayName: e.target.value },
                          }))
                        }
                        className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#292929] border border-white/15 text-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-[#DDAA18] mb-0.5">
                        Kickoff Date & Time
                      </label>
                      <input
                        type="datetime-local"
                        value={d.dateLocal}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [k]: { ...d, dateLocal: e.target.value },
                          }))
                        }
                        className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#292929] border border-white/15 text-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-[#DDAA18] mb-0.5">
                        League Override
                      </label>
                      <select
                        value={d.overrideLeagueCode}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [k]: { ...d, overrideLeagueCode: e.target.value },
                          }))
                        }
                        className="w-full min-h-[34px] px-2 rounded-lg bg-[#292929] border border-white/15 text-white text-xs font-bold"
                      >
                        {SUPPORTED_LEAGUES.map((lg) => (
                          <option key={lg.code} value={lg.code}>
                            {lg.shortName}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-[#DDAA18] mb-0.5">
                        Move to Tip Section
                      </label>
                      <select
                        value={d.overrideCategory}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [k]: { ...d, overrideCategory: e.target.value as TipCategory },
                          }))
                        }
                        className="w-full min-h-[34px] px-2 rounded-lg bg-[#292929] border border-white/15 text-white text-xs font-bold"
                      >
                        {CATEGORY_OPTIONS.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-[#DDAA18] mb-0.5">
                        Venue / Stadium Note
                      </label>
                      <input
                        type="text"
                        maxLength={100}
                        value={d.venue}
                        onChange={(e) =>
                          setDrafts((prev) => ({ ...prev, [k]: { ...d, venue: e.target.value } }))
                        }
                        placeholder="Optional venue"
                        className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#292929] border border-white/15 text-white text-xs"
                      />
                    </div>
                  </div>
                ) : null}

                <div className="grid grid-cols-1 sm:grid-cols-6 gap-2">
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] font-bold text-[#DDAA18] mb-0.5">
                      Tip Override
                    </label>
                    <input
                      type="text"
                      value={d.tip}
                      onChange={(e) =>
                        setDrafts((prev) => ({ ...prev, [k]: { ...d, tip: e.target.value } }))
                      }
                      className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#080808] border border-[#DDAA18]/40 text-white text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#DDAA18] mb-0.5">Odd</label>
                    <input
                      type="number"
                      step="0.01"
                      value={d.odd}
                      onChange={(e) =>
                        setDrafts((prev) => ({ ...prev, [k]: { ...d, odd: e.target.value } }))
                      }
                      className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#080808] border border-[#DDAA18]/40 text-white text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#DDAA18] mb-0.5">
                      Conf %
                    </label>
                    <input
                      type="number"
                      min="20"
                      max="99"
                      value={d.confidence}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [k]: { ...d, confidence: e.target.value },
                        }))
                      }
                      className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#080808] border border-[#DDAA18]/40 text-white text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#DDAA18] mb-0.5">
                      Match State
                    </label>
                    <select
                      value={d.state}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [k]: { ...d, state: e.target.value as any },
                        }))
                      }
                      className="w-full min-h-[36px] px-2 rounded-lg bg-[#080808] border border-[#DDAA18]/40 text-white text-xs font-bold"
                    >
                      <option value="pre">Coming</option>
                      <option value="in">Live</option>
                      <option value="post">Ended</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#DDAA18] mb-0.5">
                      Outcome
                    </label>
                    <select
                      value={d.outcome}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [k]: { ...d, outcome: e.target.value as any },
                        }))
                      }
                      className="w-full min-h-[36px] px-2 rounded-lg bg-[#080808] border border-[#DDAA18]/40 text-white text-xs font-bold"
                    >
                      <option value="pending">Pending</option>
                      <option value="won">WOON</option>
                      <option value="lost">X</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-white/65 font-bold">Score:</span>
                    <input
                      type="text"
                      aria-label="Home score"
                      value={d.homeScore}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [k]: { ...d, homeScore: e.target.value },
                        }))
                      }
                      className="w-12 min-h-[32px] px-2 text-center rounded-lg bg-[#080808] border border-[#DDAA18]/40 text-white text-xs font-mono"
                    />
                    <span className="text-white/60">-</span>
                    <input
                      type="text"
                      aria-label="Away score"
                      value={d.awayScore}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [k]: { ...d, awayScore: e.target.value },
                        }))
                      }
                      className="w-12 min-h-[32px] px-2 text-center rounded-lg bg-[#080808] border border-[#DDAA18]/40 text-white text-xs font-mono"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      const isoDate =
                        d.dateLocal && !Number.isNaN(Date.parse(d.dateLocal))
                          ? new Date(d.dateLocal).toISOString()
                          : undefined;
                      void handleOverride(
                        m,
                        {
                          tip: d.tip,
                          odd: Number(d.odd),
                          confidence: Number(d.confidence),
                          state: d.state,
                          outcome: d.outcome,
                          homeScore: d.homeScore,
                          awayScore: d.awayScore,
                          homeName: d.homeName.trim() || undefined,
                          awayName: d.awayName.trim() || undefined,
                          date: isoDate,
                          venue: d.venue,
                          overrideLeagueCode: d.overrideLeagueCode,
                          overrideCategory: d.overrideCategory,
                        },
                        `Saved all updates for ${d.homeName || m.home.team.shortName} vs ${d.awayName || m.away.team.shortName}.`,
                      );
                    }}
                    className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-[11px] uppercase inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {isBusy ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    <span>Save Prediction / Match</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
