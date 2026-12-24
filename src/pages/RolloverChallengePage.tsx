import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Flame,
  Loader2,
  RotateCcw,
  Share2,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  X,
} from 'lucide-react';
import { CollapsibleSection } from '../components/CollapsibleSection';
import { SectionHeading } from '../components/SectionHeading';
import { fetchFixtures } from '../services/footballApi';
import type { FootballMatch } from '../types/football';

const STORAGE_KEY = 'ovobrian_rollover_challenge_v1';
const QUICK_START_STAKES = [5000, 10000, 20000, 50000];
const DURATION_OPTIONS = [5, 7, 10] as const;

type DayStatus = 'pending' | 'won' | 'lost';

interface RolloverDay {
  day: number;
  matchId?: string;
  leagueName?: string;
  matchLabel: string;
  tip: string;
  odd: number;
  stakeUgx: number;
  potentialReturnUgx: number;
  status: DayStatus;
  settledAtIso?: string;
}

interface RolloverChallengeState {
  startStakeUgx: number;
  targetUgx: number;
  totalDays: number;
  currentBankrollUgx: number;
  status: 'active' | 'completed' | 'busted';
  startedAtIso: string;
  days: RolloverDay[];
}

function createInitialChallenge(
  startStakeUgx: number,
  targetUgx: number,
  totalDays: number,
): RolloverChallengeState {
  const cleanStart = Math.max(1000, Math.round(startStakeUgx || 10000));
  const cleanTarget = Math.max(cleanStart * 2, Math.round(targetUgx || 100000));
  const cleanDays = Math.max(3, Math.min(14, Math.round(totalDays || 7)));
  return {
    startStakeUgx: cleanStart,
    targetUgx: cleanTarget,
    totalDays: cleanDays,
    currentBankrollUgx: cleanStart,
    status: 'active',
    startedAtIso: new Date().toISOString(),
    days: Array.from({ length: cleanDays }, (_, i) => ({
      day: i + 1,
      matchLabel: '',
      tip: '',
      odd: 1.4,
      stakeUgx: i === 0 ? cleanStart : 0,
      potentialReturnUgx: i === 0 ? Math.round(cleanStart * 1.4) : 0,
      status: 'pending',
    })),
  };
}

function loadChallenge(): RolloverChallengeState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialChallenge(10000, 100000, 7);
    const parsed = JSON.parse(raw) as Partial<RolloverChallengeState>;
    if (
      !parsed ||
      typeof parsed.startStakeUgx !== 'number' ||
      typeof parsed.targetUgx !== 'number' ||
      !Array.isArray(parsed.days) ||
      parsed.days.length === 0
    ) {
      return createInitialChallenge(10000, 100000, 7);
    }
    return parsed as RolloverChallengeState;
  } catch {
    return createInitialChallenge(10000, 100000, 7);
  }
}

function saveChallenge(state: RolloverChallengeState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues.
  }
}

function formatUgx(val: number): string {
  return `${Math.round(val).toLocaleString()} UGX`;
}

export function RolloverChallengePage() {
  const [challenge, setChallenge] = useState<RolloverChallengeState>(() =>
    loadChallenge(),
  );
  const [showSetup, setShowSetup] = useState(false);
  const [draftStart, setDraftStart] = useState(challenge.startStakeUgx);
  const [draftTarget, setDraftTarget] = useState(challenge.targetUgx);
  const [draftDays, setDraftDays] = useState<number>(challenge.totalDays);

  const [autoPicking, setAutoPicking] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [manualMatch, setManualMatch] = useState('');
  const [manualTip, setManualTip] = useState('');
  const [manualOdd, setManualOdd] = useState('1.40');

  useEffect(() => {
    saveChallenge(challenge);
  }, [challenge]);

  const activeDayIndex = useMemo(() => {
    if (challenge.status !== 'active') return -1;
    return challenge.days.findIndex((d) => d.status === 'pending');
  }, [challenge]);

  const activeDay = activeDayIndex >= 0 ? challenge.days[activeDayIndex] : null;

  const stats = useMemo(() => {
    const wonDays = challenge.days.filter((d) => d.status === 'won').length;
    const lostDays = challenge.days.filter((d) => d.status === 'lost').length;
    const remainingDays = Math.max(
      1,
      challenge.days.filter((d) => d.status === 'pending').length,
    );
    const ratio =
      challenge.currentBankrollUgx > 0
        ? challenge.targetUgx / challenge.currentBankrollUgx
        : 10;
    const dailyTargetOdd =
      ratio <= 1
        ? 1.01
        : Math.max(1.15, Math.min(2.5, Math.pow(ratio, 1 / remainingDays)));
    const progressPct = Math.max(
      0,
      Math.min(
        100,
        Math.round(
          ((challenge.currentBankrollUgx - challenge.startStakeUgx) /
            Math.max(1, challenge.targetUgx - challenge.startStakeUgx)) *
            100,
        ),
      ),
    );
    return {
      wonDays,
      lostDays,
      remainingDays,
      dailyTargetOdd: Number(dailyTargetOdd.toFixed(2)),
      progressPct:
        challenge.status === 'completed'
          ? 100
          : challenge.status === 'busted'
            ? 0
            : Math.max(progressPct, wonDays > 0 ? 8 : 0),
    };
  }, [challenge]);

  const handleStartNewChallenge = () => {
    const next = createInitialChallenge(draftStart, draftTarget, draftDays);
    setChallenge(next);
    setShowSetup(false);
    setStatusMessage(
      `New ${next.totalDays}-day rollover started: ${formatUgx(next.startStakeUgx)} → ${formatUgx(next.targetUgx)}.`,
    );
  };

  const handleAutoPickBanker = useCallback(async () => {
    if (activeDayIndex < 0) return;
    setAutoPicking(true);
    setStatusMessage(null);
    try {
      const res = await fetchFixtures('all', 'tips', undefined, 'daily-free-tips');
      const pool: FootballMatch[] = Array.isArray(res?.matches)
        ? res.matches
        : [];
      const usedIds = new Set(
        challenge.days.map((d) => d.matchId).filter(Boolean),
      );
      const candidates = pool
        .filter((m) => m.status?.state !== 'post' && !usedIds.has(m.id))
        .map((m) => {
          const oddNum = parseFloat(m.prediction?.odd || '1.40') || 1.4;
          const conf =
            typeof m.prediction?.confidence === 'number'
              ? m.prediction.confidence
              : 65;
          const closeToTarget = Math.abs(oddNum - stats.dailyTargetOdd);
          return {
            match: m,
            odd: oddNum,
            score:
              conf -
              closeToTarget * 18 +
              (oddNum >= 1.22 && oddNum <= 1.75 ? 12 : -6),
          };
        })
        .sort((a, b) => b.score - a.score);

      if (candidates.length === 0) {
        setStatusMessage(
          'No fresh upcoming matches found right now — enter a pick manually below.',
        );
        return;
      }

      const best = candidates[0];
      const matchLabel = `${best.match.home.team.shortName} vs ${best.match.away.team.shortName}`;
      const tip = (best.match.prediction?.tip || 'TIP: Over 1.5 Goals').replace(
        'TIP: ',
        '',
      );
      const odd = Number(Math.max(1.05, best.odd).toFixed(2));

      setChallenge((prev) => {
        const nextDays = prev.days.map((d, idx) =>
          idx === activeDayIndex
            ? {
                ...d,
                matchId: best.match.id,
                leagueName: best.match.leagueName,
                matchLabel,
                tip,
                odd,
                stakeUgx: prev.currentBankrollUgx,
                potentialReturnUgx: Math.round(prev.currentBankrollUgx * odd),
              }
            : d,
        );
        return { ...prev, days: nextDays };
      });
      setStatusMessage(`Locked Day ${activeDayIndex + 1} Banker: ${matchLabel} (${tip} @ ${odd}).`);
    } catch {
      setStatusMessage('Unable to fetch live fixtures right now.');
    } finally {
      setAutoPicking(false);
    }
  }, [activeDayIndex, challenge.days, stats.dailyTargetOdd]);

  const handleSaveManualPick = () => {
    if (activeDayIndex < 0) return;
    const cleanMatch = manualMatch.trim();
    const cleanTip = manualTip.trim();
    const oddNum = Number((parseFloat(manualOdd) || 1.4).toFixed(2));
    if (!cleanMatch || !cleanTip || oddNum <= 1.01) {
      setStatusMessage('Enter match teams, tip market, and valid odd (> 1.01).');
      return;
    }
    setChallenge((prev) => {
      const nextDays = prev.days.map((d, idx) =>
        idx === activeDayIndex
          ? {
              ...d,
              matchId: undefined,
              leagueName: 'Custom Banker',
              matchLabel: cleanMatch,
              tip: cleanTip,
              odd: oddNum,
              stakeUgx: prev.currentBankrollUgx,
              potentialReturnUgx: Math.round(prev.currentBankrollUgx * oddNum),
            }
          : d,
      );
      return { ...prev, days: nextDays };
    });
    setManualMatch('');
    setManualTip('');
    setStatusMessage(`Saved Day ${activeDayIndex + 1} pick: ${cleanMatch} @ ${oddNum}.`);
  };

  const handleSettleActiveDay = (outcome: 'won' | 'lost') => {
    if (activeDayIndex < 0) return;
    setChallenge((prev) => {
      const day = prev.days[activeDayIndex];
      const nextBankroll =
        outcome === 'won'
          ? Math.round(prev.currentBankrollUgx * Math.max(1.01, day.odd))
          : 0;
      const nextDays = prev.days.map((d, idx) => {
        if (idx === activeDayIndex) {
          return {
            ...d,
            stakeUgx: prev.currentBankrollUgx,
            potentialReturnUgx: Math.round(prev.currentBankrollUgx * d.odd),
            status: outcome,
            settledAtIso: new Date().toISOString(),
          };
        }
        if (idx === activeDayIndex + 1 && outcome === 'won') {
          return {
            ...d,
            stakeUgx: nextBankroll,
            potentialReturnUgx: Math.round(nextBankroll * d.odd),
          };
        }
        return d;
      });
      const isLastDay = activeDayIndex === prev.days.length - 1;
      const hitTarget = outcome === 'won' && nextBankroll >= prev.targetUgx;
      return {
        ...prev,
        days: nextDays,
        currentBankrollUgx: outcome === 'won' ? nextBankroll : 0,
        status:
          outcome === 'lost'
            ? 'busted'
            : hitTarget || isLastDay
              ? 'completed'
              : 'active',
      };
    });
    setStatusMessage(
      outcome === 'won'
        ? `Day ${activeDayIndex + 1} WON! Winnings rolled into the next step.`
        : `Day ${activeDayIndex + 1} marked lost. Tap New Challenge to restart fresh.`,
    );
  };

  const handleShareProgress = () => {
    const divider = '━━━━━━━━━━━━━━━━';
    const bold = (val: string | number) => {
      const clean = String(val).replace(/\*/g, '').trim();
      return clean ? `*${clean}*` : '';
    };
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : '';

    const dayBlocks = challenge.days
      .filter((d) => d.matchLabel)
      .map((d) => {
        const statusIcon =
          d.status === 'won' ? '✅' : d.status === 'lost' ? '❌' : '⏳';
        return [
          `${statusIcon} ${bold(`Day ${d.day}: ${d.matchLabel}`)}`,
          `🎯 Pick: ${bold(d.tip)}  |  Odd: ${bold(d.odd)}  •  ${bold(d.status.toUpperCase())}`,
        ].join('\n');
      });

    const text = [
      `⚽ ${bold('OVOBRIAN TECH FOOTBALL')}`,
      `🔥 ${bold(`${challenge.totalDays}-DAY ROLLOVER CHALLENGE`)}`,
      `🎯 Goal: ${bold(formatUgx(challenge.startStakeUgx))} → ${bold(formatUgx(challenge.targetUgx))}`,
      `💰 Bankroll: ${bold(formatUgx(challenge.currentBankrollUgx))}  (${bold(`${stats.wonDays}W - ${stats.lostDays}L`)})`,
      divider,
      ...(dayBlocks.length > 0 ? ['', dayBlocks.join('\n\n'), '', divider] : []),
      origin ? `📲 Open App: ${origin}` : '',
    ]
      .filter((line) => line !== undefined)
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.click();
  };

  return (
    <div className="space-y-4">
      <SectionHeading title="ROLLOVER" />

      <section className="bg-[#181818] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#DDAA18] flex items-center gap-1">
              <Target className="w-3.5 h-3.5" />
              <span>{challenge.totalDays}-Day Challenge Progress</span>
            </p>
            <h2 className="text-lg sm:text-xl font-extrabold text-white tabular-nums mt-0.5">
              {formatUgx(challenge.startStakeUgx)}{' '}
              <span className="text-[#DDAA18]">→</span>{' '}
              {formatUgx(challenge.targetUgx)}
            </h2>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleShareProgress}
              className="min-h-[36px] px-3 rounded-xl bg-[#080808] border border-[#42B874] text-[#42B874] font-extrabold text-[11px] uppercase inline-flex items-center gap-1 cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDraftStart(challenge.startStakeUgx);
                setDraftTarget(challenge.targetUgx);
                setDraftDays(challenge.totalDays);
                setShowSetup((v) => !v);
              }}
              className="min-h-[36px] px-3 rounded-xl bg-[#292929] border border-[#DDAA18]/60 text-[#DDAA18] font-extrabold text-[11px] uppercase inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>New Goal</span>
            </button>
          </div>
        </div>

        <div className="w-full h-3 rounded-full bg-[#080808] border border-white/10 overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ${
              challenge.status === 'busted'
                ? 'bg-red-500'
                : 'bg-gradient-to-r from-[#42B874] to-[#DDAA18]'
            }`}
            style={{ width: `${stats.progressPct}%` }}
          />
        </div>

        <CollapsibleSection
          title="Challenge Stats"
          badge={`${stats.wonDays}W-${stats.lostDays}L`}
          tone="dark"
        >
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
            <div className="bg-[#141414] border border-white/10 rounded-xl p-2.5">
              <p className="text-[10px] font-bold uppercase text-white/55">Current Bankroll</p>
              <p className="text-sm font-extrabold text-[#42B874] mt-0.5">
                {formatUgx(challenge.currentBankrollUgx)}
              </p>
            </div>
            <div className="bg-[#141414] border border-white/10 rounded-xl p-2.5">
              <p className="text-[10px] font-bold uppercase text-white/55">Daily Target Odd</p>
              <p className="text-sm font-extrabold text-[#DDAA18] mt-0.5">
                {challenge.status === 'active' ? `${stats.dailyTargetOdd}x` : '—'}
              </p>
            </div>
            <div className="bg-[#141414] border border-white/10 rounded-xl p-2.5">
              <p className="text-[10px] font-bold uppercase text-white/55">Record</p>
              <p className="text-sm font-extrabold text-white mt-0.5">
                {stats.wonDays}W - {stats.lostDays}L
              </p>
            </div>
            <div className="bg-[#141414] border border-white/10 rounded-xl p-2.5">
              <p className="text-[10px] font-bold uppercase text-white/55">Status</p>
              <p
                className={`text-sm font-extrabold uppercase mt-0.5 ${
                  challenge.status === 'completed'
                    ? 'text-[#43A842]'
                    : challenge.status === 'busted'
                      ? 'text-red-400'
                      : 'text-[#DDAA18]'
                }`}
              >
                {challenge.status === 'completed'
                  ? 'Target Hit'
                  : challenge.status === 'busted'
                    ? 'Reset Needed'
                    : `Day ${activeDayIndex + 1}/${challenge.totalDays}`}
              </p>
            </div>
          </div>
        </CollapsibleSection>

        {showSetup ? (
          <div className="bg-[#101010] border border-[#DDAA18]/40 rounded-xl p-3.5 space-y-3">
            <p className="text-xs font-extrabold uppercase text-[#DDAA18]">
              Configure New Rollover Challenge
            </p>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_START_STAKES.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setDraftStart(preset);
                    setDraftTarget(preset * 10);
                  }}
                  className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-extrabold cursor-pointer tabular-nums ${
                    draftStart === preset
                      ? 'bg-[#DDAA18] text-[#080808]'
                      : 'bg-[#292929] text-white/80'
                  }`}
                >
                  {preset / 1000}K → {(preset * 10) / 1000}K
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="block space-y-1">
                <span className="text-[10px] font-bold uppercase text-white/65">Start (UGX)</span>
                <input
                  type="number"
                  min={1000}
                  step={1000}
                  value={draftStart}
                  onChange={(e) => setDraftStart(parseFloat(e.target.value) || 1000)}
                  className="w-full min-h-[38px] px-3 rounded-lg bg-[#1d1d1d] border border-white/15 text-white text-xs font-bold tabular-nums"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-bold uppercase text-white/65">Target (UGX)</span>
                <input
                  type="number"
                  min={2000}
                  step={5000}
                  value={draftTarget}
                  onChange={(e) => setDraftTarget(parseFloat(e.target.value) || 10000)}
                  className="w-full min-h-[38px] px-3 rounded-lg bg-[#1d1d1d] border border-white/15 text-white text-xs font-bold tabular-nums"
                />
              </label>
              <div className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-white/65 block">Duration</span>
                <div className="grid grid-cols-3 gap-1">
                  {DURATION_OPTIONS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDraftDays(d)}
                      className={`min-h-[38px] rounded-lg text-xs font-extrabold cursor-pointer ${
                        draftDays === d
                          ? 'bg-[#43A842] text-white'
                          : 'bg-[#1d1d1d] text-white/75 border border-white/15'
                      }`}
                    >
                      {d}d
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleStartNewChallenge}
              className="w-full min-h-[40px] rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase tracking-wider cursor-pointer"
            >
              Start Rollover Challenge
            </button>
          </div>
        ) : null}

        {statusMessage ? (
          <p className="text-xs font-semibold text-[#DDAA18] bg-[#DDAA18]/10 border border-[#DDAA18]/30 rounded-xl px-3 py-2">
            {statusMessage}
          </p>
        ) : null}
      </section>

      {challenge.status === 'completed' ? (
        <div className="bg-[#16291a] border-[1.5px] border-[#43A842] rounded-2xl p-5 text-center space-y-2">
          <Trophy className="w-8 h-8 text-[#DDAA18] mx-auto" />
          <p className="text-base font-extrabold text-white">
            Rollover Complete — {formatUgx(challenge.currentBankrollUgx)}!
          </p>
          <p className="text-xs text-white/75">
            Bank your profit and tap New Goal above whenever you want to start your next run.
          </p>
        </div>
      ) : null}

      {challenge.status === 'active' && activeDay ? (
        <section className="bg-[#292929] border-[1.5px] border-[#42B874] rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-extrabold uppercase text-[#42B874] flex items-center gap-1">
                <Flame className="w-3.5 h-3.5" />
                <span>Active Step · Day {activeDay.day}</span>
              </p>
              <p className="text-sm font-extrabold text-white tabular-nums">
                Stake Today: {formatUgx(challenge.currentBankrollUgx)}
              </p>
            </div>
            <button
              type="button"
              disabled={autoPicking}
              onClick={() => void handleAutoPickBanker()}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-[11px] uppercase inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {autoPicking ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{autoPicking ? 'Finding Banker...' : 'Auto-Pick Daily Banker'}</span>
            </button>
          </div>

          {activeDay.matchLabel ? (
            <div className="bg-[#111111] border border-[#DDAA18]/45 rounded-xl p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  {activeDay.leagueName ? (
                    <p className="text-[10px] font-bold uppercase text-[#DDAA18]">
                      {activeDay.leagueName}
                    </p>
                  ) : null}
                  <p className="text-sm font-extrabold text-white">{activeDay.matchLabel}</p>
                  <p className="text-xs text-[#42B874] font-bold">
                    {activeDay.tip} @ {activeDay.odd}
                  </p>
                </div>
                <div className="text-right tabular-nums">
                  <p className="text-[10px] text-white/55 uppercase font-bold">Est. Return</p>
                  <p className="text-sm font-extrabold text-[#DDAA18]">
                    {formatUgx(Math.round(challenge.currentBankrollUgx * activeDay.odd))}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleSettleActiveDay('won')}
                  className="min-h-[38px] rounded-xl bg-[#43A842] text-white font-extrabold text-xs uppercase inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>Mark Won</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSettleActiveDay('lost')}
                  className="min-h-[38px] rounded-xl bg-red-600/90 text-white font-extrabold text-xs uppercase inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <X className="w-4 h-4 stroke-[3]" />
                  <span>Mark Lost</span>
                </button>
              </div>
            </div>
          ) : (
            <p className="text-xs text-white/70">
              Tap <strong>Auto-Pick Daily Banker</strong> above to grab the highest-confidence upcoming game near <strong>{stats.dailyTargetOdd}x</strong>, or add your own below.
            </p>
          )}

          <div className="pt-2 border-t border-white/10 grid grid-cols-1 sm:grid-cols-[1.2fr_1fr_0.6fr_auto] gap-2">
            <input
              type="text"
              value={manualMatch}
              onChange={(e) => setManualMatch(e.target.value)}
              placeholder="e.g. Arsenal vs Chelsea"
              className="min-h-[36px] px-3 rounded-lg bg-[#141414] border border-white/15 text-white text-xs"
            />
            <input
              type="text"
              value={manualTip}
              onChange={(e) => setManualTip(e.target.value)}
              placeholder="e.g. Over 1.5 Goals"
              className="min-h-[36px] px-3 rounded-lg bg-[#141414] border border-white/15 text-white text-xs"
            />
            <input
              type="number"
              min={1.05}
              step={0.01}
              value={manualOdd}
              onChange={(e) => setManualOdd(e.target.value)}
              placeholder="1.40"
              className="min-h-[36px] px-3 rounded-lg bg-[#141414] border border-white/15 text-white text-xs tabular-nums"
            />
            <button
              type="button"
              onClick={handleSaveManualPick}
              className="min-h-[36px] px-3 rounded-lg bg-[#080808] border border-[#DDAA18] text-[#DDAA18] font-extrabold text-[11px] uppercase cursor-pointer"
            >
              Set Pick
            </button>
          </div>
        </section>
      ) : null}

      <section className="space-y-2">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#DDAA18] flex items-center gap-1.5 px-1">
          <TrendingUp className="w-4 h-4" />
          <span>Day-by-Day Tracker</span>
        </h3>
        <div className="space-y-2">
          {challenge.days.map((d) => {
            const isCurrent = d.day - 1 === activeDayIndex;
            return (
              <div
                key={d.day}
                className={`rounded-xl px-3.5 py-2.5 border flex flex-wrap items-center justify-between gap-2 ${
                  d.status === 'won'
                    ? 'bg-[#142616] border-[#43A842]/70'
                    : d.status === 'lost'
                      ? 'bg-[#2a1414] border-red-500/70'
                      : isCurrent
                        ? 'bg-[#292929] border-[#DDAA18]'
                        : 'bg-[#161616] border-white/10'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-extrabold text-[#DDAA18] uppercase">
                      Day {d.day}
                    </span>
                    <span className="text-xs font-bold text-white truncate">
                      {d.matchLabel || 'Pending selection'}
                    </span>
                  </div>
                  {d.tip ? (
                    <p className="text-[11px] text-white/65 tabular-nums">
                      {d.tip} @ {d.odd} · Stake {formatUgx(d.stakeUgx || challenge.currentBankrollUgx)}
                    </p>
                  ) : null}
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase shrink-0 ${
                    d.status === 'won'
                      ? 'bg-[#43A842] text-white'
                      : d.status === 'lost'
                        ? 'bg-red-600 text-white'
                        : isCurrent
                          ? 'bg-[#DDAA18] text-[#080808]'
                          : 'bg-white/10 text-white/60'
                  }`}
                >
                  {d.status === 'won'
                    ? `WON · ${formatUgx(d.potentialReturnUgx)}`
                    : d.status === 'lost'
                      ? 'LOST'
                      : isCurrent
                        ? 'ACTIVE'
                        : 'UPCOMING'}
                </span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
