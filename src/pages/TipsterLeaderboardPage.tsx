import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Crown,
  Flame,
  Medal,
  PlusCircle,
  RefreshCw,
  Share2,
  ShieldCheck,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import { CollapsibleSection } from '../components/CollapsibleSection';
import { SectionHeading } from '../components/SectionHeading';
import { useAppAuth } from '../context/AppAuthContext';
import {
  computeTipsterLeaderboard,
  loadTipsterPicks,
  publishTipsterPick,
  updateTipsterPickSettlement,
} from '../services/cloudSyncService';
import { fetchFixtures, settleSlipSelections } from '../services/footballApi';
import type { FootballMatch, TipsterPickRecord } from '../types/football';

const TIPSTER_ALIAS_KEY = 'ovobrian_tipster_alias_v1';

type BattlePeriod = 'week' | 'month' | 'all';

function getPeriodLabel(period: BattlePeriod): string {
  const now = new Date();
  if (period === 'week') return 'This Week (7-Day Battle)';
  if (period === 'month') {
    return `${now.toLocaleString(undefined, { month: 'long', year: 'numeric' })} Challenge`;
  }
  return 'All-Time Hall of Fame';
}

function computeBadgesForEntry(
  entry: { wonPicks: number; settledPicks: number; accuracyPct: number; streak: number; totalPicks: number },
  rank: number,
  period: BattlePeriod,
): Array<{ label: string; tone: string }> {
  const badges: Array<{ label: string; tone: string }> = [];
  if (rank === 0 && entry.settledPicks > 0) {
    badges.push({
      label: period === 'week' ? 'Weekly Champ' : period === 'month' ? 'Monthly Crown' : '#1 Legend',
      tone: 'bg-[#DDAA18] text-[#080808]',
    });
  }
  if (entry.streak >= 3) {
    badges.push({ label: `${entry.streak}W On Fire`, tone: 'bg-orange-500/20 text-orange-300 border border-orange-400/50' });
  }
  if (entry.settledPicks >= 3 && entry.accuracyPct >= 75) {
    badges.push({ label: 'Sniper 75%+', tone: 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/50' });
  }
  if (entry.totalPicks >= 5) {
    badges.push({ label: 'Volume Pro', tone: 'bg-sky-500/20 text-sky-300 border border-sky-400/50' });
  }
  return badges;
}

export function TipsterLeaderboardPage() {
  const { user, guestId } = useAppAuth();
  const [picks, setPicks] = useState<TipsterPickRecord[]>([]);
  const [fixtures, setFixtures] = useState<FootballMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [settling, setSettling] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const [selectedKey, setSelectedKey] = useState('');
  const [marketChoice, setMarketChoice] = useState<'primary' | 'btts' | 'over25'>('primary');
  const [alias, setAlias] = useState(() => {
    try {
      return localStorage.getItem(TIPSTER_ALIAS_KEY) || '';
    } catch {
      return '';
    }
  });
  const [battlePeriod, setBattlePeriod] = useState<BattlePeriod>('month');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const effectiveUid = user?.uid || guestId;
  const effectiveName = useMemo(() => {
    const clean = alias.trim();
    if (clean) return clean;
    if (user?.displayName) return user.displayName;
    if (user?.email) return user.email.split('@')[0];
    return `Kampala Tipster ${guestId.slice(-4)}`;
  }, [alias, user?.displayName, user?.email, guestId]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [pickList, fixRes] = await Promise.all([
        loadTipsterPicks(),
        fetchFixtures('all', 'tips', undefined, 'daily-free-tips').catch(() => ({ matches: [] })),
      ]);
      setPicks(pickList);
      const upcoming = (fixRes.matches || []).filter((m) => m.status?.state !== 'post');
      setFixtures(upcoming.slice(0, 30));
      if (!selectedKey && upcoming.length > 0) {
        setSelectedKey(`${upcoming[0].leagueCode}:${upcoming[0].id}`);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedKey]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const periodPicks = useMemo(() => {
    if (battlePeriod === 'all') return picks;
    const now = new Date();
    if (battlePeriod === 'week') {
      const cutoff = now.getTime() - 7 * 24 * 60 * 60 * 1000;
      return picks.filter((p) => {
        const ts = Date.parse(p.createdAtIso || p.matchDateIso);
        return Number.isFinite(ts) && ts >= cutoff;
      });
    }
    const y = now.getFullYear();
    const m = now.getMonth();
    return picks.filter((p) => {
      const dt = new Date(p.createdAtIso || p.matchDateIso);
      return !Number.isNaN(dt.getTime()) && dt.getFullYear() === y && dt.getMonth() === m;
    });
  }, [picks, battlePeriod]);

  const leaderboard = useMemo(() => computeTipsterLeaderboard(periodPicks), [periodPicks]);

  const myRankInfo = useMemo(() => {
    const idx = leaderboard.findIndex((entry) => entry.uid === effectiveUid);
    if (idx < 0) return null;
    return { rank: idx + 1, entry: leaderboard[idx] };
  }, [leaderboard, effectiveUid]);

  const selectedMatch = useMemo(
    () => fixtures.find((m) => `${m.leagueCode}:${m.id}` === selectedKey) ?? fixtures[0] ?? null,
    [fixtures, selectedKey],
  );

  const activeMarketPreview = useMemo(() => {
    if (!selectedMatch) return null;
    const sec = selectedMatch.prediction?.secondaryMarkets;
    if (marketChoice === 'btts' && sec?.btts) {
      return {
        tip: `TIP: ${sec.btts.label}`,
        odd: sec.btts.odd,
        confidence: sec.btts.prob,
      };
    }
    if (marketChoice === 'over25' && sec?.overUnder25) {
      return {
        tip: `TIP: ${sec.overUnder25.label}`,
        odd: sec.overUnder25.odd,
        confidence: sec.overUnder25.prob,
      };
    }
    return {
      tip: selectedMatch.prediction?.tip || 'TIP: Home Win',
      odd: selectedMatch.prediction?.odd || '1.65',
      confidence: selectedMatch.prediction?.confidence ?? 72,
    };
  }, [selectedMatch, marketChoice]);

  const handlePublishPick = async () => {
    if (!selectedMatch || !activeMarketPreview) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setPublishing(true);
    try {
      if (alias.trim()) {
        try {
          localStorage.setItem(TIPSTER_ALIAS_KEY, alias.trim());
        } catch {
          // Ignore storage write error
        }
      }
      const created = await publishTipsterPick({
        uid: effectiveUid,
        authorName: effectiveName,
        matchId: selectedMatch.id,
        leagueCode: selectedMatch.leagueCode,
        leagueName: selectedMatch.leagueName,
        homeName: selectedMatch.home.team.shortName,
        awayName: selectedMatch.away.team.shortName,
        matchDateIso: selectedMatch.date,
        tip: activeMarketPreview.tip,
        odd: activeMarketPreview.odd,
        confidence: activeMarketPreview.confidence,
      });
      setPicks((prev) => [created, ...prev]);
      setStatusMsg(
        `Submitted ${selectedMatch.home.team.shortName} vs ${selectedMatch.away.team.shortName} (${activeMarketPreview.tip.replace(/^TIP:\s*/i, '')} @ ${activeMarketPreview.odd})!`,
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not publish tipster pick.');
    } finally {
      setPublishing(false);
    }
  };

  const handleAutoSettlePicks = async () => {
    const pending = picks.filter((p) => p.outcome === 'pending');
    if (pending.length === 0) {
      setStatusMsg('All listed community picks are already settled.');
      return;
    }
    setSettling(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const targetSlice = pending.slice(0, 20);
      const res = await settleSlipSelections(
        targetSlice.map((p) => ({
          matchId: p.matchId,
          leagueCode: p.leagueCode,
          tip: p.tip,
        })),
      );
      let updatedCount = 0;
      const updatesByKey = new Map(
        res.legs.map((l) => [`${l.leagueCode}:${l.matchId}:${l.tip}`, l]),
      );
      const nextPicks = await Promise.all(
        picks.map(async (p) => {
          if (p.outcome !== 'pending') return p;
          const settled = updatesByKey.get(`${p.leagueCode}:${p.matchId}:${p.tip}`);
          if (settled && settled.outcome !== 'pending') {
            updatedCount += 1;
            const nextRec: TipsterPickRecord = {
              ...p,
              outcome: settled.outcome,
              finalScore: settled.finalScore,
            };
            await updateTipsterPickSettlement(nextRec);
            return nextRec;
          }
          return p;
        }),
      );
      setPicks(nextPicks);
      setStatusMsg(
        updatedCount > 0
          ? `Settled ${updatedCount} completed match pick(s) from live final scores.`
          : 'Checked final scores — remaining picks have not finished yet.',
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not settle pending tipster picks.');
    } finally {
      setSettling(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-[#DDAA18] flex items-center justify-center shrink-0">
              <Trophy className="w-5 h-5 text-[#080808]" />
            </span>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-[#DDAA18]">
                TIPSTER BOARD
              </h2>
              <p className="text-[11px] text-white/70">
                Daily accuracy rankings settled from real scores.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={settling}
              onClick={() => void handleAutoSettlePicks()}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#43A842] text-white font-extrabold text-[11px] uppercase inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${settling ? 'animate-spin' : ''}`} />
              <span>{settling ? 'Settling...' : 'Auto-Settle Picks'}</span>
            </button>
          </div>
        </div>

        {/* Battle Period Tabs */}
        <div className="grid grid-cols-3 gap-1.5 bg-[#080808] p-1 rounded-xl border border-white/10">
          {(
            [
              { id: 'week', label: 'Weekly Battle' },
              { id: 'month', label: 'Monthly Challenge' },
              { id: 'all', label: 'All-Time' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setBattlePeriod(t.id)}
              className={`min-h-[36px] px-2 py-1 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                battlePeriod === t.id
                  ? 'bg-[#DDAA18] text-[#080808]'
                  : 'text-white/75 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Active Challenge Highlight & Personal Standing */}
        <div className="bg-[#080808] border border-[#DDAA18]/45 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="space-y-0.5 min-w-0">
            <p className="text-[10px] font-extrabold uppercase text-[#DDAA18] inline-flex items-center gap-1">
              <Crown className="w-3.5 h-3.5" />
              <span>{getPeriodLabel(battlePeriod)}</span>
            </p>
            <p className="text-xs text-white/85 font-semibold">
              {myRankInfo
                ? `You are #${myRankInfo.rank} · ${myRankInfo.entry.wonPicks}/${myRankInfo.entry.settledPicks} Won (${myRankInfo.entry.accuracyPct}% Acc)`
                : 'Post a free verified pick below to enter this challenge and earn badges.'}
            </p>
          </div>
          {myRankInfo ? (
            <a
              href={`https://wa.me/?text=${encodeURIComponent(
                [
                  '⚽ *OVOBRIAN TECH FOOTBALL*',
                  `🏆 *${getPeriodLabel(battlePeriod).toUpperCase()}*`,
                  '━━━━━━━━━━━━━━━━',
                  '',
                  `I'm ranked *#${myRankInfo.rank}* on the leaderboard!`,
                  `✅ Record: *${myRankInfo.entry.wonPicks}/${myRankInfo.entry.settledPicks} Won* (*${myRankInfo.entry.accuracyPct}%* accuracy)`,
                  '',
                  '━━━━━━━━━━━━━━━━',
                  `📲 Join the battle: ${window.location.origin}`,
                ].join('\n'),
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[34px] px-3 py-1 rounded-lg bg-[#43A842] text-white font-extrabold text-[11px] uppercase inline-flex items-center gap-1.5 shrink-0"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share Rank</span>
            </a>
          ) : (
            <span className="text-[10px] font-bold text-[#DDAA18] inline-flex items-center gap-1 shrink-0">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Earn Crown &amp; Sniper Badges</span>
            </span>
          )}
        </div>

        {/* Submit 1-Pick Challenge */}
        <CollapsibleSection
          title="Post a Pick"
          icon={<PlusCircle className="w-4 h-4 text-[#DDAA18]" />}
          tone="surface"
        >

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <label className="block text-[10px] font-bold text-white/65 mb-1">
                Tipster Name / Handle
              </label>
              <input
                type="text"
                maxLength={40}
                value={alias}
                onChange={(e) => setAlias(e.target.value)}
                placeholder={effectiveName}
                className="w-full min-h-[38px] px-2.5 rounded-lg bg-[#080808] border border-white/15 text-white text-xs"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-white/65 mb-1">
                Upcoming Fixture
              </label>
              <select
                aria-label="Select upcoming fixture"
                value={selectedMatch ? `${selectedMatch.leagueCode}:${selectedMatch.id}` : ''}
                onChange={(e) => setSelectedKey(e.target.value)}
                className="w-full min-h-[38px] px-2.5 rounded-lg bg-[#080808] border border-white/15 text-white text-xs font-semibold"
              >
                {fixtures.length === 0 ? (
                  <option value="">No upcoming fixtures loaded</option>
                ) : (
                  fixtures.map((m) => (
                    <option key={`${m.leagueCode}:${m.id}`} value={`${m.leagueCode}:${m.id}`}>
                      {m.home.team.shortName} vs {m.away.team.shortName} ({m.leagueName})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-white/65 mb-1">
                Market Selection
              </label>
              <select
                aria-label="Select tipster market"
                value={marketChoice}
                onChange={(e) => setMarketChoice(e.target.value as 'primary' | 'btts' | 'over25')}
                className="w-full min-h-[38px] px-2.5 rounded-lg bg-[#080808] border border-white/15 text-white text-xs font-semibold"
              >
                <option value="primary">
                  Primary ({String(selectedMatch?.prediction?.tip || '1X2').replace(/^TIP:\s*/i, '')} @{' '}
                  {selectedMatch?.prediction?.odd || '1.65'})
                </option>
                {selectedMatch?.prediction?.secondaryMarkets?.btts ? (
                  <option value="btts">
                    {selectedMatch.prediction.secondaryMarkets.btts.label} @{' '}
                    {selectedMatch.prediction.secondaryMarkets.btts.odd}
                  </option>
                ) : null}
                {selectedMatch?.prediction?.secondaryMarkets?.overUnder25 ? (
                  <option value="over25">
                    {selectedMatch.prediction.secondaryMarkets.overUnder25.label} @{' '}
                    {selectedMatch.prediction.secondaryMarkets.overUnder25.odd}
                  </option>
                ) : null}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            {activeMarketPreview && selectedMatch ? (
              <p className="text-[11px] text-white/80">
                Selected:{' '}
                <strong className="text-[#DDAA18]">
                  {activeMarketPreview.tip.replace(/^TIP:\s*/i, '')}
                </strong>{' '}
                @ {activeMarketPreview.odd} ({activeMarketPreview.confidence}% model confidence)
              </p>
            ) : (
              <span className="text-[11px] text-white/60">Select an upcoming match above</span>
            )}

            <button
              type="button"
              disabled={!selectedMatch || publishing}
              onClick={() => void handlePublishPick()}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase cursor-pointer disabled:opacity-60"
            >
              {publishing ? 'Posting...' : 'Post Tipster Pick'}
            </button>
          </div>
        </CollapsibleSection>

        {statusMsg ? (
          <p className="text-xs text-[#42B874] bg-[#080808] border border-[#42B874]/50 rounded-xl px-3 py-2 font-bold">
            {statusMsg}
          </p>
        ) : null}
        {errorMsg ? (
          <p className="text-xs text-red-300 bg-red-950/60 border border-red-500/50 rounded-xl px-3 py-2">
            {errorMsg}
          </p>
        ) : null}
      </div>

      {/* Rankings Table */}
      <SectionHeading title={`${getPeriodLabel(battlePeriod)} (${leaderboard.length})`} />
      <div className="bg-[#292929] border border-[#DDAA18]/60 rounded-2xl p-3.5 sm:p-4 space-y-2">
        {loading ? (
          <p className="text-xs text-white/60 text-center py-4">Loading tipster leaderboard...</p>
        ) : leaderboard.length === 0 ? (
          <p className="text-xs text-white/70 text-center py-4">
            No picks posted in {getPeriodLabel(battlePeriod).toLowerCase()} yet. Be the first on the board!
          </p>
        ) : (
          leaderboard.map((entry, idx) => {
            const badges = computeBadgesForEntry(entry, idx, battlePeriod);
            return (
              <div
                key={entry.uid}
                className="bg-[#080808] border border-white/10 rounded-xl px-3 py-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-7 h-7 rounded-lg flex items-center justify-center font-black text-xs shrink-0 ${
                      idx === 0
                        ? 'bg-[#DDAA18] text-[#080808]'
                        : idx === 1
                          ? 'bg-slate-300 text-[#080808]'
                          : idx === 2
                            ? 'bg-amber-700 text-white'
                            : 'bg-[#1D1D1D] text-white/75'
                    }`}
                  >
                    {idx < 3 ? <Medal className="w-4 h-4" /> : `#${idx + 1}`}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="text-xs sm:text-sm font-extrabold text-white truncate">
                        {entry.authorName}
                      </p>
                      {badges.map((b) => (
                        <span
                          key={b.label}
                          className={`px-1.5 py-0.5 rounded-full text-[9px] font-extrabold uppercase whitespace-nowrap ${b.tone}`}
                        >
                          {b.label}
                        </span>
                      ))}
                    </div>
                    <p className="text-[10px] text-white/60 tabular-nums">
                      {entry.wonPicks}/{entry.settledPicks} Won · {entry.totalPicks} Total · Avg Odd{' '}
                      {entry.avgOdd}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 tabular-nums">
                  {entry.streak >= 2 ? (
                    <span className="px-2 py-0.5 rounded-full bg-orange-500/20 border border-orange-400/50 text-orange-300 text-[10px] font-extrabold inline-flex items-center gap-1">
                      <Flame className="w-3 h-3" />
                      <span>{entry.streak}W Streak</span>
                    </span>
                  ) : null}
                  <span className="px-2.5 py-1 rounded-full bg-[#43A842]/20 border border-[#43A842]/60 text-[#6EE76D] text-xs font-extrabold">
                    {entry.settledPicks > 0 ? `${entry.accuracyPct}% Acc` : 'Pending'}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Recent Picks Log */}
      <SectionHeading title={`Recent Picks (${periodPicks.length})`} />
      <div className="space-y-2">
        {periodPicks.slice(0, 20).map((pick) => (
          <div
            key={pick.id}
            className="bg-[#292929] border border-white/15 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="min-w-0 flex-1">
              <p className="text-[10px] text-[#DDAA18] font-bold truncate">
                {pick.authorName} · {pick.leagueName}
              </p>
              <p className="text-white font-extrabold truncate">
                {pick.homeName} vs {pick.awayName}
                {pick.finalScore ? ` (${pick.finalScore})` : ''}
              </p>
              <p className="text-[11px] text-white/75 flex items-center gap-1.5 mt-0.5">
                <ShieldCheck className="w-3 h-3 text-[#42B874]" />
                <span>
                  {pick.tip.replace(/^TIP:\s*/i, '')} @ {pick.odd} ({pick.confidence}%)
                </span>
              </p>
            </div>

            <span
              className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase inline-flex items-center gap-1 shrink-0 ${
                pick.outcome === 'won'
                  ? 'bg-[#43A842]/20 text-[#6EE76D] border border-[#43A842]/60'
                  : pick.outcome === 'lost'
                    ? 'bg-red-500/20 text-red-300 border border-red-400/50'
                    : 'bg-white/10 text-white/75 border border-white/15'
              }`}
            >
              {pick.outcome === 'won' ? (
                <CheckCircle2 className="w-3 h-3" />
              ) : pick.outcome === 'lost' ? (
                <XCircle className="w-3 h-3" />
              ) : null}
              <span>{pick.outcome}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
