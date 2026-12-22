import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookmarkCheck,
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  Layers,
  Loader2,
  RefreshCw,
  Share2,
  ShieldCheck,
  Shuffle,
  ThumbsUp,
  Ticket,
  Trash2,
  X,
} from 'lucide-react';
import {
  UGANDA_BOOKMAKERS,
  buildUgandaTicketText,
  formatMarketForUgandaBookmaker,
  getUgandaBookmaker,
  isLikelyPlaceholderBookingCode,
} from '../config/ugandaBookmakers';
import { useAppAuth } from '../context/AppAuthContext';
import { useAppPublicConfig } from '../context/AppPublicConfigContext';
import { useBetSlip } from '../context/BetSlipContext';
import {
  createSharedSlipCode,
  loadActiveBookmakerCodes,
  loadPublicSlipLeaderboard,
  loadSavedSlips,
  loadSharedSlipByCode,
  saveUserSlipRecord,
  updateSavedSlipSettlement,
  upvoteSharedSlipCode,
} from '../services/cloudSyncService';
import { fetchFixtures, settleSlipSelections } from '../services/footballApi';
import {
  getLocalBankrollUgx,
  saveLocalBankrollUgx,
} from '../services/localGuestStore';
import { downloadBetSlipCardPng } from '../utils/slipCardExport';
import type {
  BookmakerCodeRecord,
  FootballMatch,
  SavedSlipRecord,
  SharedSlipRecord,
  SlipSelection,
  UgandaBookmakerId,
} from '../types/football';

const QUICK_STAKES = [1000, 2000, 5000, 10000, 25000];

type AccumulatorStrategy = '1x2-winners' | 'btts-o25' | 'draw-specials';

const STRATEGIES: Array<{ id: AccumulatorStrategy; label: string }> = [
  { id: '1x2-winners', label: '1X2 & Draws' },
  { id: 'btts-o25', label: 'BTTS & O2.5' },
  { id: 'draw-specials', label: 'Draw Value' },
];

function buildSmartSlipSelections(
  pool: FootballMatch[],
  strategy: AccumulatorStrategy,
  legCount: number,
): SlipSelection[] {
  const upcoming = pool.filter((m) => m.status?.state !== 'post' && !m.isCustom);
  const scored: Array<{ score: number; selection: SlipSelection }> = [];

  for (const m of upcoming) {
    const p = m.prediction;
    const probs = p?.probabilities;
    const conf = typeof p?.confidence === 'number' ? p.confidence : 70;

    if (strategy === '1x2-winners') {
      const tipStr = String(p?.tip || '');
      const is1X2 =
        tipStr === 'TIP: Home Win' ||
        tipStr === 'TIP: Away Win' ||
        tipStr === 'TIP: Draw';

      if (is1X2) {
        const edgeBoost = p?.drawAlert?.active ? 4 : 10;
        scored.push({
          score: conf + edgeBoost + (p?.modelAgreementPct ?? 65) * 0.2,
          selection: {
            key: `smart-1x2-${m.leagueCode}-${m.id}`,
            matchId: m.id,
            leagueCode: m.leagueCode,
            leagueName: m.leagueName,
            category: m.category || 'daily-free-tips',
            categoryLabel: 'Smart 1X2',
            homeName: m.home.team.shortName,
            awayName: m.away.team.shortName,
            date: m.date,
            tip: tipStr,
            odd: p.odd || '1.65',
            confidence: conf,
            marketKind: 'primary',
          },
        });
      } else if (probs) {
        const bestSide =
          probs.home >= probs.away && probs.home >= 43
            ? {
                tip: 'TIP: Home Win',
                prob: probs.home / 100,
                odd: Math.max(1.3, Math.min(2.4, (1 / Math.max(0.4, probs.home / 100)) * 0.94)).toFixed(2),
              }
            : probs.away > probs.home && probs.away >= 41
              ? {
                  tip: 'TIP: Away Win',
                  prob: probs.away / 100,
                  odd: Math.max(1.35, Math.min(2.5, (1 / Math.max(0.38, probs.away / 100)) * 0.94)).toFixed(2),
                }
              : null;
        if (bestSide) {
          scored.push({
            score: bestSide.prob * 100,
            selection: {
              key: `smart-1x2-${m.leagueCode}-${m.id}`,
              matchId: m.id,
              leagueCode: m.leagueCode,
              leagueName: m.leagueName,
              category: m.category || 'daily-free-tips',
              categoryLabel: 'Smart 1X2',
              homeName: m.home.team.shortName,
              awayName: m.away.team.shortName,
              date: m.date,
              tip: bestSide.tip,
              odd: bestSide.odd,
              confidence: Math.round(40 + bestSide.prob * 62),
              marketKind: 'primary',
            },
          });
        }
      }
    } else if (strategy === 'btts-o25') {
      const bttsPick = p?.secondaryMarkets?.btts;
      const ouPick = p?.secondaryMarkets?.overUnder25;
      const candidates = [
        bttsPick
          ? {
              kind: 'btts' as const,
              tip: bttsPick.label,
              prob: bttsPick.prob,
              odd: bttsPick.odd,
            }
          : null,
        ouPick
          ? {
              kind: 'over25' as const,
              tip: ouPick.label,
              prob: ouPick.prob,
              odd: ouPick.odd,
            }
          : null,
      ].filter((c): c is NonNullable<typeof c> => Boolean(c));

      if (candidates.length > 0) {
        candidates.sort((a, b) => b.prob - a.prob);
        const top = candidates[0];
        scored.push({
          score: top.prob + (p?.modelAgreementPct ?? 65) * 0.15,
          selection: {
            key: `smart-${top.kind}-${m.leagueCode}-${m.id}`,
            matchId: m.id,
            leagueCode: m.leagueCode,
            leagueName: m.leagueName,
            category: m.category || 'daily-free-tips',
            categoryLabel: 'Goals Combo',
            homeName: m.home.team.shortName,
            awayName: m.away.team.shortName,
            date: m.date,
            tip: top.tip,
            odd: top.odd,
            confidence: top.prob,
            marketKind: top.kind,
          },
        });
      }
    } else if (strategy === 'draw-specials') {
      const drawPct = probs?.draw ?? p?.drawAlert?.drawPct ?? 0;
      const gap = probs ? Math.abs(probs.home - probs.away) : 20;
      if (drawPct >= 27 || p?.drawAlert?.active || p?.tip === 'TIP: Draw') {
        const drawOdd =
          p?.tip === 'TIP: Draw'
            ? p.odd
            : Math.max(2.85, Math.min(3.65, (1 / Math.max(0.26, drawPct / 100)) * 0.93)).toFixed(2);
        scored.push({
          score: drawPct * 2 - gap * 0.4 + (p?.drawAlert?.active ? 10 : 0),
          selection: {
            key: `smart-draw-${m.leagueCode}-${m.id}`,
            matchId: m.id,
            leagueCode: m.leagueCode,
            leagueName: m.leagueName,
            category: m.category || 'fixed-draws-vip',
            categoryLabel: 'Draw Value',
            homeName: m.home.team.shortName,
            awayName: m.away.team.shortName,
            date: m.date,
            tip: 'TIP: Draw',
            odd: drawOdd,
            confidence: Math.min(75, Math.max(52, Math.round(35 + drawPct * 0.95))),
            marketKind: 'primary',
          },
        });
      }
    }
  }

  const seenMatches = new Set<string>();
  const finalSelections: SlipSelection[] = [];
  for (const item of scored.sort((a, b) => b.score - a.score)) {
    const idKey = `${item.selection.leagueCode}-${item.selection.matchId}`;
    if (seenMatches.has(idKey)) continue;
    seenMatches.add(idKey);
    finalSelections.push(item.selection);
    if (finalSelections.length >= legCount) break;
  }

  return finalSelections;
}

export function BetSlipDrawer({ hideFloatingBar }: { hideFloatingBar?: boolean }) {
  const { user } = useAppAuth();
  const { siteContent } = useAppPublicConfig();
  const {
    items,
    poolMatches,
    stake,
    isOpen,
    combinedOdds,
    potentialReturn,
    openSlip,
    closeSlip,
    replaceSlipWithGenerated,
    registerMatchPool,
    removeSelection,
    clearSlip,
    setStake,
  } = useBetSlip();

  const [drawerTab, setDrawerTab] = useState<'current' | 'saved' | 'leaderboard'>('current');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [strategy, setStrategy] = useState<AccumulatorStrategy>('1x2-winners');
  const [legCount, setLegCount] = useState<number>(3);
  const [generating, setGenerating] = useState(false);
  const [genMessage, setGenMessage] = useState<string | null>(null);

  const [selectedBookie, setSelectedBookie] = useState<UgandaBookmakerId>('betpawa');
  const [codesPanelOpen, setCodesPanelOpen] = useState(true);
  const [adminCodes, setAdminCodes] = useState<BookmakerCodeRecord[]>([]);
  const [loadingCodes, setLoadingCodes] = useState(false);
  const [expandedCodeId, setExpandedCodeId] = useState<string | null>(null);

  const [savingAppCode, setSavingAppCode] = useState(false);
  const [publishPublic, setPublishPublic] = useState(true);
  const [authorAlias, setAuthorAlias] = useState('');
  const [generatedAppSlip, setGeneratedAppSlip] = useState<SharedSlipRecord | null>(null);
  const [lookupInput, setLookupInput] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [previewedSharedSlip, setPreviewedSharedSlip] = useState<SharedSlipRecord | null>(null);
  const [codeMessage, setCodeMessage] = useState<string | null>(null);
  const [bookedKeys, setBookedKeys] = useState<Record<string, boolean>>({});

  const [bankrollUgx, setBankrollUgx] = useState<number>(() => getLocalBankrollUgx());
  const [kellyMode, setKellyMode] = useState<'quarter' | 'half' | 'fixed'>('quarter');

  const [savedSlips, setSavedSlips] = useState<SavedSlipRecord[]>([]);
  const [loadingSaved, setLoadingSaved] = useState(false);
  const [savingSlipRecord, setSavingSlipRecord] = useState(false);
  const [settlingSlipId, setSettlingSlipId] = useState<string | null>(null);

  const [leaderboard, setLeaderboard] = useState<SharedSlipRecord[]>([]);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(false);
  const [upvotedCodes, setUpvotedCodes] = useState<Record<string, boolean>>({});
  const [expandedLeaderboardCode, setExpandedLeaderboardCode] = useState<string | null>(null);

  const refreshSavedSlips = useCallback(async () => {
    setLoadingSaved(true);
    try {
      const list = await loadSavedSlips(user?.uid ?? null);
      setSavedSlips(list);
    } finally {
      setLoadingSaved(false);
    }
  }, [user?.uid]);

  const refreshLeaderboard = useCallback(async () => {
    setLoadingLeaderboard(true);
    try {
      const list = await loadPublicSlipLeaderboard();
      setLeaderboard(list);
    } finally {
      setLoadingLeaderboard(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setLoadingCodes(true);
    loadActiveBookmakerCodes()
      .then((list) => {
        if (active) setAdminCodes(list);
      })
      .finally(() => {
        if (active) setLoadingCodes(false);
      });
    void refreshSavedSlips();
    void refreshLeaderboard();
    return () => {
      active = false;
    };
  }, [isOpen, refreshSavedSlips, refreshLeaderboard]);

  const activeBookmaker = useMemo(
    () => getUgandaBookmaker(selectedBookie),
    [selectedBookie],
  );

  const filteredAdminCodes = useMemo(() => {
    const forSite = adminCodes.filter((c) => c.bookmakerId === selectedBookie);
    return forSite.length > 0 ? forSite : adminCodes;
  }, [adminCodes, selectedBookie]);

  if (!siteContent.betSlipEnabled) return null;

  const markCopied = (key: string) => {
    setCopiedKey(key);
    setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 2000);
  };

  const copyTextSafe = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      markCopied(key);
    } catch {
      // Clipboard blocked in restricted iframe
    }
  };

  const avgConfidence =
    items.length > 0
      ? Math.round(items.reduce((sum, it) => sum + (it.confidence || 70), 0) / items.length)
      : 0;

  const jointHitEstimatePct =
    items.length > 0
      ? Number(
          (
            items.reduce((prod, it) => {
              const oddNum = parseFloat(it.odd);
              const implied =
                Number.isFinite(oddNum) && oddNum > 1.05
                  ? Math.min(0.86, Math.max(0.18, 0.94 / oddNum))
                  : Math.min(0.86, Math.max(0.25, (it.confidence || 65) / 100));
              return prod * implied;
            }, 1) * 100
          ).toFixed(1),
        )
      : 0;

  const handleGenerateSmartSlip = async (
    nextStrategy: AccumulatorStrategy = strategy,
    nextLegs: number = legCount,
  ) => {
    setGenerating(true);
    setGenMessage(null);
    setGeneratedAppSlip(null);
    try {
      let sourcePool = poolMatches.filter((m) => m.status?.state !== 'post');
      if (sourcePool.length < nextLegs + 2) {
        const res = await fetchFixtures('all', 'tips', undefined, 'daily-free-tips');
        const fetched = Array.isArray(res?.matches) ? res.matches : [];
        if (fetched.length > 0) {
          registerMatchPool(fetched);
          sourcePool = fetched.filter((m) => m.status?.state !== 'post');
        }
      }
      const generated = buildSmartSlipSelections(sourcePool, nextStrategy, nextLegs);
      if (generated.length === 0) {
        setGenMessage('No qualifying upcoming matches found for this accumulator filter right now.');
      } else {
        replaceSlipWithGenerated(generated);
        setGenMessage(
          `Built ${generated.length}-leg ${STRATEGIES.find((s) => s.id === nextStrategy)?.label} slip automatically.`,
        );
      }
    } catch {
      setGenMessage('Unable to fetch live upcoming fixtures for slip generation.');
    } finally {
      setGenerating(false);
    }
  };

  const kellyCalc = useMemo(() => {
    if (items.length === 0 || combinedOdds <= 1.02) {
      return { recommendedUgx: 0, edgePct: 0, stakePct: 0 };
    }
    const p = Math.max(0.01, Math.min(0.95, jointHitEstimatePct / 100));
    const b = Math.max(0.05, combinedOdds - 1);
    const q = 1 - p;
    const rawKelly = (b * p - q) / b;
    const edgePct = Number(((p * combinedOdds - 1) * 100).toFixed(1));
    const fraction =
      kellyMode === 'quarter'
        ? Math.max(0.005, rawKelly * 0.25)
        : kellyMode === 'half'
          ? Math.max(0.005, rawKelly * 0.5)
          : 0.02;
    const cappedPct = Math.min(0.2, Math.max(0.005, fraction));
    const rounded = Math.max(1000, Math.round((bankrollUgx * cappedPct) / 500) * 500);
    return {
      recommendedUgx: rounded,
      edgePct,
      stakePct: Number((cappedPct * 100).toFixed(1)),
    };
  }, [items.length, combinedOdds, jointHitEstimatePct, kellyMode, bankrollUgx]);

  const handleBankrollChange = (nextVal: number) => {
    const clean = Math.max(1000, Math.min(500000000, Math.round(nextVal || 1000)));
    setBankrollUgx(clean);
    saveLocalBankrollUgx(clean);
  };

  const handleSaveSlipForTracking = async () => {
    if (items.length === 0) return;
    setSavingSlipRecord(true);
    setCodeMessage(null);
    try {
      const saved = await saveUserSlipRecord({
        uid: user?.uid ?? null,
        bookmakerId: selectedBookie,
        title: `${activeBookmaker.shortName} ${items.length}-Game Ticket`,
        stakeUgx: stake || 5000,
        combinedOdds: combinedOdds.toFixed(2),
        legs: items,
      });
      setSavedSlips((prev) => [saved, ...prev.filter((s) => s.id !== saved.id)]);
      setCodeMessage(`Saved "${saved.title}" for live Auto-Settle tracking.`);
      setDrawerTab('saved');
    } catch {
      setCodeMessage('Could not save slip right now.');
    } finally {
      setSavingSlipRecord(false);
    }
  };

  const handleAutoSettleSlip = async (slip: SavedSlipRecord) => {
    setSettlingSlipId(slip.id);
    try {
      const res = await settleSlipSelections(
        slip.legs.map((l) => ({
          matchId: l.matchId,
          leagueCode: l.leagueCode,
          tip: l.tip,
        })),
      );
      const settledLegs = slip.legs.map((leg, idx) => {
        const matched = res.legs[idx];
        return matched
          ? {
              ...leg,
              outcome: matched.outcome,
              finalScore: matched.finalScore || leg.finalScore,
            }
          : leg;
      });
      const updated: SavedSlipRecord = {
        ...slip,
        status: res.status,
        legs: settledLegs,
        settledAtIso: res.settledAtIso,
        updatedAtIso: res.settledAtIso,
      };
      await updateSavedSlipSettlement({ uid: user?.uid ?? null, slip: updated });
      setSavedSlips((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    } catch {
      // Keep existing state on transient network failure
    } finally {
      setSettlingSlipId(null);
    }
  };

  const handleGenerateAppCode = async () => {
    if (items.length === 0) return;
    setSavingAppCode(true);
    setCodeMessage(null);
    try {
      const cleanAuthor =
        authorAlias.trim() || user?.displayName || (user ? 'Verified Member' : 'Kampala Punter');
      const saved = await createSharedSlipCode({
        uid: user?.uid ?? null,
        authorLabel: cleanAuthor,
        bookmakerId: selectedBookie,
        title: `${activeBookmaker.shortName} ${items.length}-Game Slip`,
        combinedOdds: combinedOdds.toFixed(2),
        legs: items,
        isPublic: publishPublic,
      });
      setGeneratedAppSlip(saved);
      if (publishPublic) {
        setLeaderboard((prev) => [saved, ...prev]);
      }
      setCodeMessage(
        `App code ${saved.code} created (${saved.legsCount} games${publishPublic ? ' · Listed on Uganda Leaderboard' : ''}).`,
      );
    } catch (err: any) {
      setCodeMessage(err?.message || 'Could not save shareable app code right now.');
    } finally {
      setSavingAppCode(false);
    }
  };

  const handleLookupAppCode = async () => {
    const clean = lookupInput.trim().toUpperCase();
    if (!clean) return;
    setLookupBusy(true);
    setCodeMessage(null);
    setPreviewedSharedSlip(null);
    try {
      const found = await loadSharedSlipByCode(clean);
      if (!found) {
        setCodeMessage(`No app slip found for code "${clean}".`);
      } else {
        setPreviewedSharedSlip(found);
        if (found.bookmakerId !== 'all') {
          setSelectedBookie(found.bookmakerId);
        }
      }
    } catch {
      setCodeMessage('Could not look up that app slip code right now.');
    } finally {
      setLookupBusy(false);
    }
  };

  const handleLoadLegsIntoSlip = (
    legs: SlipSelection[],
    label: string,
    siteId?: UgandaBookmakerId | 'all',
  ) => {
    if (!legs || legs.length === 0) return;
    replaceSlipWithGenerated(legs);
    if (siteId && siteId !== 'all') {
      setSelectedBookie(siteId);
    }
    setGenMessage(`Loaded ${legs.length} games from ${label}.`);
    setPreviewedSharedSlip(null);
    setDrawerTab('current');
  };

  const handleUpvoteLeaderboard = async (code: string) => {
    if (upvotedCodes[code]) return;
    setUpvotedCodes((prev) => ({ ...prev, [code]: true }));
    setLeaderboard((prev) =>
      prev.map((item) =>
        item.code === code ? { ...item, upvotes: (item.upvotes ?? 0) + 1 } : item,
      ),
    );
    await upvoteSharedSlipCode(code);
  };

  const handleCopySlipForSite = async () => {
    if (items.length === 0) return;
    const text = buildUgandaTicketText({
      bookmaker: activeBookmaker,
      legs: items,
      totalOdds: combinedOdds.toFixed(2),
      stake,
      appSlipCode: generatedAppSlip?.code ?? null,
    });
    await copyTextSafe(text, 'slip-site');
  };

  const handleShareWhatsApp = (customSlip?: SharedSlipRecord) => {
    const legsToShare = customSlip ? customSlip.legs : items;
    if (legsToShare.length === 0) return;
    const bm =
      customSlip && customSlip.bookmakerId !== 'all'
        ? getUgandaBookmaker(customSlip.bookmakerId)
        : activeBookmaker;
    const text = buildUgandaTicketText({
      bookmaker: bm,
      legs: legsToShare,
      totalOdds: customSlip ? customSlip.combinedOdds : combinedOdds.toFixed(2),
      stake: customSlip ? undefined : stake,
      appSlipCode: customSlip ? customSlip.code : (generatedAppSlip?.code ?? null),
      title: customSlip?.title,
    });
    const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.click();
  };

  return (
    <>
      {!hideFloatingBar && items.length > 0 && !isOpen ? (
        <div className="hidden md:block fixed bottom-4 inset-x-0 z-40 px-4 pointer-events-none">
          <div className="max-w-md mx-auto pointer-events-auto">
            <button
              type="button"
              onClick={openSlip}
              className="w-full min-h-[48px] bg-[#080808] border-2 border-[#DDAA18] text-white rounded-full px-4 py-2 shadow-2xl flex items-center justify-between gap-3 hover:brightness-110 active:scale-[0.99] transition cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-7 h-7 rounded-full bg-[#DDAA18] text-[#080808] font-extrabold text-xs flex items-center justify-center shrink-0 tabular-nums">
                  {items.length}
                </span>
                <div className="text-left min-w-0">
                  <p className="text-xs font-extrabold text-[#DDAA18] uppercase tracking-wide truncate">
                    Accumulator Slip
                  </p>
                  <p className="text-[11px] text-white/75 truncate tabular-nums">
                    Avg {avgConfidence}% Conf · {activeBookmaker.shortName}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="px-3 py-1 rounded-full bg-[#FFA81D] text-white font-extrabold text-xs tabular-nums">
                  {combinedOdds.toFixed(2)}x
                </span>
                <span className="text-xs font-extrabold text-[#DDAA18] uppercase">
                  Open
                </span>
              </div>
            </button>
          </div>
        </div>
      ) : null}

      {isOpen ? (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Smart Accumulator Slip"
        >
          <div className="w-full max-w-xl bg-[#141414] border-t-2 sm:border-2 border-[#DDAA18] rounded-t-3xl sm:rounded-2xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-3 bg-[#080808] border-b border-[#DDAA18]/40 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Layers className="w-5 h-5 text-[#DDAA18]" />
                <div>
                  <h2 className="text-sm font-extrabold text-[#DDAA18] uppercase tracking-wider">
                    Smart Slip & Uganda Codes
                  </h2>
                  <p className="text-[11px] text-white/70 tabular-nums">
                    {items.length} {items.length === 1 ? 'game' : 'games'} · Avg {avgConfidence}% conf
                    {items.length > 0 ? ` · Joint ${jointHitEstimatePct}%` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeSlip}
                aria-label="Close slip"
                className="min-w-[44px] min-h-[44px] rounded-xl text-white/75 hover:text-white hover:bg-[#292929] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-4 py-2 bg-[#101010] border-b border-white/10 grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'current', label: `Current (${items.length})` },
                  { id: 'saved', label: `Saved (${savedSlips.length})` },
                  { id: 'leaderboard', label: 'UG Codes Board' },
                ] as const
              ).map((tabItem) => (
                <button
                  key={tabItem.id}
                  type="button"
                  onClick={() => setDrawerTab(tabItem.id)}
                  className={`min-h-[36px] px-2 rounded-lg text-[11px] font-extrabold uppercase transition cursor-pointer truncate ${
                    drawerTab === tabItem.id
                      ? 'bg-[#DDAA18] text-[#080808]'
                      : 'bg-[#1D1D1D] text-white/75 hover:text-white'
                  }`}
                >
                  {tabItem.label}
                </button>
              ))}
            </div>

            {drawerTab === 'saved' ? (
              <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-extrabold text-[#DDAA18] uppercase tracking-wider">
                    Saved Slips & Auto-Settle
                  </p>
                  <button
                    type="button"
                    onClick={() => void refreshSavedSlips()}
                    className="min-h-[32px] px-2.5 rounded-lg bg-[#292929] text-white/80 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingSaved ? 'animate-spin' : ''}`} />
                    <span>Sync</span>
                  </button>
                </div>

                {savedSlips.length === 0 ? (
                  <div className="bg-[#1F1F1F] border border-white/10 rounded-2xl p-6 text-center space-y-2">
                    <BookmarkCheck className="w-7 h-7 text-[#DDAA18] mx-auto" />
                    <p className="text-sm font-extrabold text-white">No Saved Slips Yet</p>
                    <p className="text-xs text-white/65">
                      Build a slip in Current Slip and tap Save Slip to track live scores and auto-settle finished legs.
                    </p>
                  </div>
                ) : (
                  savedSlips.map((slip) => {
                    const bm = getUgandaBookmaker(slip.bookmakerId);
                    const isSettling = settlingSlipId === slip.id;
                    return (
                      <div
                        key={slip.id}
                        className="bg-[#1B1B1B] border border-[#DDAA18]/40 rounded-2xl p-3 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className="px-2 py-0.5 rounded text-[10px] font-extrabold text-white uppercase"
                                style={{ backgroundColor: bm.tagColor }}
                              >
                                {bm.shortName}
                              </span>
                              <span className="text-xs font-extrabold text-white truncate">
                                {slip.title}
                              </span>
                            </div>
                            <p className="text-[11px] text-white/65 tabular-nums mt-0.5">
                              Stake {slip.stakeUgx.toLocaleString()} UGX · {slip.combinedOdds}x · Est. {slip.potentialPayoutUgx.toLocaleString()} UGX
                            </p>
                          </div>

                          <span
                            className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase ${
                              slip.status === 'won'
                                ? 'bg-[#43A842] text-white'
                                : slip.status === 'lost'
                                  ? 'bg-red-600 text-white'
                                  : 'bg-[#FFA81D] text-[#080808]'
                            }`}
                          >
                            {slip.status}
                          </span>
                        </div>

                        <div className="space-y-1">
                          {slip.legs.map((leg, idx) => (
                            <div
                              key={`${slip.id}-${idx}`}
                              className="bg-[#0E0E0E] rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                            >
                              <span className="text-white/90 truncate">
                                {idx + 1}. {leg.homeName} vs {leg.awayName}
                                {leg.finalScore ? ` (${leg.finalScore})` : ''}
                              </span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="text-[#DDAA18] font-bold tabular-nums">
                                  {formatMarketForUgandaBookmaker(slip.bookmakerId, leg.tip)} @{leg.odd}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                                    leg.outcome === 'won'
                                      ? 'bg-[#43A842]/25 text-[#6EE76D]'
                                      : leg.outcome === 'lost'
                                        ? 'bg-red-500/25 text-red-300'
                                        : 'bg-white/10 text-white/65'
                                  }`}
                                >
                                  {leg.outcome}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              handleLoadLegsIntoSlip(slip.legs, slip.title, slip.bookmakerId)
                            }
                            className="min-h-[34px] px-3 rounded-lg bg-[#292929] text-white/85 font-bold text-[11px] uppercase cursor-pointer"
                          >
                            Load Legs
                          </button>

                          <button
                            type="button"
                            disabled={isSettling}
                            onClick={() => void handleAutoSettleSlip(slip)}
                            className="min-h-[34px] px-3 rounded-lg bg-[#42B874] text-[#080808] font-extrabold text-[11px] uppercase inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                          >
                            {isSettling ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <RefreshCw className="w-3.5 h-3.5" />
                            )}
                            <span>{isSettling ? 'Settling...' : 'Auto-Settle Scores'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            ) : drawerTab === 'leaderboard' ? (
              <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-extrabold text-[#DDAA18] uppercase tracking-wider flex items-center gap-1.5">
                      <Award className="w-4 h-4" />
                      <span>Uganda Public Slip Codes Leaderboard</span>
                    </p>
                    <p className="text-[11px] text-white/60">
                      Top shared OVB- accumulator codes ranked by community upvotes.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void refreshLeaderboard()}
                    className="min-h-[32px] px-2.5 rounded-lg bg-[#292929] text-white/80 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingLeaderboard ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                {loadingLeaderboard && leaderboard.length === 0 ? (
                  <p className="text-xs text-white/60 text-center py-6">Loading public slip codes...</p>
                ) : leaderboard.length === 0 ? (
                  <div className="bg-[#1F1F1F] border border-white/10 rounded-2xl p-6 text-center space-y-2">
                    <p className="text-sm font-extrabold text-[#DDAA18]">No Public Codes Yet</p>
                    <p className="text-xs text-white/65">
                      Create an App Code in Current Slip with Publish to Leaderboard checked to share your accumulator here.
                    </p>
                  </div>
                ) : (
                  leaderboard.map((item, rank) => {
                    const bm =
                      item.bookmakerId === 'all'
                        ? activeBookmaker
                        : getUgandaBookmaker(item.bookmakerId);
                    const expanded = expandedLeaderboardCode === item.code;
                    const voted = Boolean(upvotedCodes[item.code]);

                    return (
                      <div
                        key={item.code}
                        className="bg-[#1B1B1B] border border-[#DDAA18]/45 rounded-2xl p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-extrabold text-[#DDAA18] tabular-nums">
                                #{rank + 1}
                              </span>
                              <span
                                className="px-2 py-0.5 rounded text-[10px] font-extrabold text-white uppercase"
                                style={{ backgroundColor: bm.tagColor }}
                              >
                                {bm.shortName}
                              </span>
                              <span className="font-mono text-xs font-extrabold text-white">
                                {item.code}
                              </span>
                              <span className="text-[11px] font-bold text-[#42B874] tabular-nums">
                                {item.legsCount}G · {item.combinedOdds}x
                              </span>
                            </div>
                            <p className="text-[11px] text-white/75 mt-0.5 truncate">
                              {item.title} · by {item.authorLabel || 'Uganda Punter'}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => void handleUpvoteLeaderboard(item.code)}
                            className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer tabular-nums ${
                              voted
                                ? 'bg-[#DDAA18] text-[#080808]'
                                : 'bg-[#0E0E0E] border border-white/15 text-white/80 hover:border-[#DDAA18]'
                            }`}
                          >
                            <ThumbsUp className="w-3 h-3" />
                            <span>{item.upvotes ?? 0}</span>
                          </button>
                        </div>

                        {expanded ? (
                          <div className="space-y-1 pt-1 border-t border-white/10">
                            {item.legs.map((leg, i) => (
                              <div
                                key={`${item.code}-${i}`}
                                className="flex items-center justify-between gap-2 text-[11px] bg-[#0B0B0B] px-2 py-1 rounded-lg"
                              >
                                <span className="text-white/90 truncate">
                                  {i + 1}. {leg.homeName} vs {leg.awayName}
                                </span>
                                <span className="text-[#DDAA18] font-bold shrink-0 tabular-nums">
                                  {formatMarketForUgandaBookmaker(
                                    item.bookmakerId === 'all' ? selectedBookie : item.bookmakerId,
                                    leg.tip,
                                  )}{' '}
                                  @{leg.odd}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : null}

                        <div className="flex items-center justify-between gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedLeaderboardCode(expanded ? null : item.code)
                            }
                            className="min-h-[32px] px-2.5 rounded-lg bg-[#292929] text-white/85 text-[10px] font-bold uppercase cursor-pointer"
                          >
                            {expanded ? 'Hide Games' : `Preview ${item.legsCount}`}
                          </button>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleShareWhatsApp(item)}
                              className="min-h-[32px] px-2.5 rounded-lg bg-[#0E0E0E] border border-[#42B874] text-[#42B874] text-[10px] font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Share2 className="w-3 h-3" />
                              <span>WhatsApp</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleLoadLegsIntoSlip(
                                  item.legs,
                                  `code ${item.code}`,
                                  item.bookmakerId,
                                )
                              }
                              className="min-h-[32px] px-3 rounded-lg bg-[#42B874] text-[#080808] text-[10px] font-extrabold uppercase cursor-pointer"
                            >
                              Load Slip
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            ) : (
            <div className="flex-1 overflow-y-auto divide-y divide-white/10">
              {/* Smart Multi-Match Generator */}
              <div className="px-4 py-3 bg-[#1B1B1B] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold text-[#DDAA18] uppercase tracking-wider">
                    Smart Multi-Match Generator
                  </span>
                  <div className="flex items-center gap-1 bg-[#080808] p-0.5 rounded-lg">
                    {[2, 3, 4, 5].map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => setLegCount(cnt)}
                        className={`min-w-[30px] min-h-[28px] px-2 rounded-md text-[11px] font-extrabold tabular-nums transition cursor-pointer ${
                          legCount === cnt
                            ? 'bg-[#DDAA18] text-[#080808]'
                            : 'text-white/75 hover:text-white'
                        }`}
                      >
                        {cnt}L
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {STRATEGIES.map((st) => {
                    const active = strategy === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setStrategy(st.id)}
                        className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-extrabold whitespace-nowrap transition cursor-pointer ${
                          active
                            ? 'bg-[#43A842] text-white'
                            : 'bg-[#292929] text-white/80 hover:text-white'
                        }`}
                      >
                        {st.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => void handleGenerateSmartSlip(strategy, legCount)}
                    className="ml-auto min-h-[36px] px-3.5 py-1.5 rounded-lg bg-[#DDAA18] text-[#080808] font-extrabold text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer hover:brightness-105 disabled:opacity-60"
                  >
                    {generating ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Shuffle className="w-3.5 h-3.5" />
                    )}
                    <span>Generate Slip</span>
                  </button>
                </div>

                {genMessage ? (
                  <p className="text-[11px] text-[#DDAA18] font-medium">{genMessage}</p>
                ) : null}
              </div>

              {/* Ugandan Bookmaker Switcher + Codes Hub */}
              <div className="px-4 py-3 bg-[#171717] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setCodesPanelOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-[#DDAA18] uppercase tracking-wider cursor-pointer"
                  >
                    <Ticket className="w-3.5 h-3.5" />
                    <span>Uganda Betting Sites & Booking Codes</span>
                    {codesPanelOpen ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <a
                    href={activeBookmaker.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-extrabold text-[#42B874] hover:underline inline-flex items-center gap-1"
                  >
                    <span>Open {activeBookmaker.shortName}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                {/* 6 Ugandan Bookmaker Tabs */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {UGANDA_BOOKMAKERS.map((site) => {
                    const selected = selectedBookie === site.id;
                    const countForSite = adminCodes.filter((c) => c.bookmakerId === site.id).length;
                    return (
                      <button
                        key={site.id}
                        type="button"
                        onClick={() => setSelectedBookie(site.id)}
                        className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-extrabold whitespace-nowrap inline-flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
                          selected
                            ? 'bg-[#DDAA18] text-[#080808]'
                            : 'bg-[#292929] text-white/80 hover:text-white border border-white/10'
                        }`}
                      >
                        <span>{site.shortName}</span>
                        {countForSite > 0 ? (
                          <span
                            className={`px-1.5 py-0.2 rounded-full text-[9px] tabular-nums ${
                              selected
                                ? 'bg-[#080808] text-[#DDAA18]'
                                : 'bg-[#43A842] text-white'
                            }`}
                          >
                            {countForSite}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                {codesPanelOpen ? (
                  <div className="space-y-2.5 pt-1">
                    <div className="bg-[#181818] border border-white/15 rounded-xl px-2.5 py-2 text-[10px] text-white/75 leading-snug space-y-1">
                      <p>
                        <strong className="text-[#DDAA18]">Official Site Code:</strong> Real booking codes published from {activeBookmaker.shortName} that load directly on{' '}
                        <strong className="text-white">{activeBookmaker.url.replace('https://', '')}</strong>.
                      </p>
                      <p>
                        <strong className="text-[#42B874]">App Code (OVB-):</strong> Shares your slip inside <em>this app only</em> — do not paste OVB codes into {activeBookmaker.shortName}.
                      </p>
                    </div>
                    {/* App Slip Code Lookup + Preview + Share Settings */}
                    <div className="bg-[#0E0E0E] border border-white/10 rounded-xl p-2.5 space-y-2">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={lookupInput}
                          onChange={(e) => setLookupInput(e.target.value.toUpperCase())}
                          placeholder="Enter App Code (e.g. OVB-7K4M92)"
                          aria-label="Enter App Slip Code"
                          className="flex-1 min-h-[36px] px-2.5 rounded-lg bg-[#1F1F1F] border border-[#DDAA18]/40 text-white text-xs font-bold tracking-wider placeholder:text-white/40 focus:outline-none focus:border-[#DDAA18]"
                        />
                        <button
                          type="button"
                          disabled={lookupBusy || !lookupInput.trim()}
                          onClick={() => void handleLookupAppCode()}
                          className="min-h-[36px] px-3 rounded-lg bg-[#292929] border border-[#DDAA18] text-[#DDAA18] font-extrabold text-[11px] uppercase cursor-pointer disabled:opacity-50"
                        >
                          {lookupBusy ? 'Finding...' : 'Preview Code'}
                        </button>
                      </div>

                      {items.length > 0 ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10 text-[11px]">
                          <label className="inline-flex items-center gap-1.5 text-white/80 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={publishPublic}
                              onChange={(e) => setPublishPublic(e.target.checked)}
                              className="w-3.5 h-3.5 accent-[#DDAA18]"
                            />
                            <span>Publish App Code to Uganda Leaderboard</span>
                          </label>
                          {publishPublic ? (
                            <input
                              type="text"
                              value={authorAlias}
                              onChange={(e) => setAuthorAlias(e.target.value)}
                              maxLength={40}
                              placeholder={user?.displayName || 'Your alias (optional)'}
                              className="min-h-[28px] px-2 rounded bg-[#1A1A1A] border border-white/15 text-white text-[11px] w-36"
                            />
                          ) : null}
                        </div>
                      ) : null}

                      {previewedSharedSlip ? (
                        <div className="bg-[#1B1B1B] border border-[#42B874] rounded-xl p-2.5 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <p className="text-xs font-extrabold text-[#42B874]">
                                {previewedSharedSlip.code} · {previewedSharedSlip.legsCount} Games
                              </p>
                              <p className="text-[11px] text-white/70">
                                {previewedSharedSlip.title} · Total {previewedSharedSlip.combinedOdds}x
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                handleLoadLegsIntoSlip(
                                  previewedSharedSlip.legs,
                                  `code ${previewedSharedSlip.code}`,
                                  previewedSharedSlip.bookmakerId,
                                )
                              }
                              className="min-h-[34px] px-3 rounded-lg bg-[#42B874] text-[#080808] font-extrabold text-[11px] uppercase inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Load Slip</span>
                            </button>
                          </div>
                          <div className="space-y-1 max-h-32 overflow-y-auto">
                            {previewedSharedSlip.legs.map((leg, idx) => (
                              <div
                                key={`${leg.key}-${idx}`}
                                className="flex items-center justify-between gap-2 text-[11px] text-white/85 bg-[#0B0B0B] px-2 py-1 rounded-lg"
                              >
                                <span className="truncate">
                                  {idx + 1}. {leg.homeName} vs {leg.awayName}
                                </span>
                                <span className="text-[#DDAA18] font-bold shrink-0 tabular-nums">
                                  {formatMarketForUgandaBookmaker(selectedBookie, leg.tip)} ({leg.odd})
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}

                      {generatedAppSlip ? (
                        <div className="bg-[#1B1B1B] border border-[#DDAA18] rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-[10px] font-extrabold text-[#DDAA18] uppercase">
                              Your Shareable App Slip Code ({generatedAppSlip.legsCount} Games)
                            </p>
                            <p className="text-sm font-extrabold text-white tracking-wider tabular-nums">
                              {generatedAppSlip.code}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void copyTextSafe(generatedAppSlip.code, 'app-code')}
                            className="min-h-[34px] px-3 rounded-lg bg-[#DDAA18] text-[#080808] font-extrabold text-[11px] uppercase inline-flex items-center gap-1 cursor-pointer"
                          >
                            {copiedKey === 'app-code' ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedKey === 'app-code' ? 'Copied' : 'Copy Code'}</span>
                          </button>
                        </div>
                      ) : null}

                      {codeMessage ? (
                        <p className="text-[11px] text-[#DDAA18] font-medium">{codeMessage}</p>
                      ) : null}
                    </div>

                    {/* Official Admin Bookmaker Codes (with their own bundled games) */}
                    {loadingCodes ? (
                      <p className="text-[11px] text-white/60">Loading official Uganda booking codes...</p>
                    ) : filteredAdminCodes.length > 0 ? (
                      <div className="space-y-2">
                        <p className="text-[10px] font-extrabold text-white/65 uppercase tracking-wider">
                          Admin Published Booking Codes ({filteredAdminCodes.length})
                        </p>
                        {filteredAdminCodes.map((bk) => {
                          const site = getUgandaBookmaker(bk.bookmakerId);
                          const expanded = expandedCodeId === bk.id;
                          return (
                            <div
                              key={bk.id}
                              className="bg-[#0E0E0E] border border-[#DDAA18]/45 rounded-xl p-2.5 space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span
                                      className="px-2 py-0.5 rounded-md text-[10px] font-extrabold text-white uppercase"
                                      style={{ backgroundColor: site.tagColor }}
                                    >
                                      {site.shortName}
                                    </span>
                                    <span className="text-xs font-extrabold text-[#DDAA18] tracking-wider tabular-nums">
                                      {bk.bookingCode}
                                    </span>
                                    {isLikelyPlaceholderBookingCode(bk.bookingCode) ? (
                                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[9px] font-extrabold uppercase">
                                        Verify on site
                                      </span>
                                    ) : null}
                                    <span className="text-[10px] font-bold text-white/75 tabular-nums">
                                      · {bk.legsCount} {bk.legsCount === 1 ? 'Game' : 'Games'} · {bk.totalOdds}x
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-white/85 font-semibold truncate mt-0.5">
                                    {bk.title}
                                  </p>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => void copyTextSafe(bk.bookingCode, `bk-${bk.id}`)}
                                    className="min-h-[32px] px-2.5 rounded-lg bg-[#292929] border border-[#DDAA18]/60 text-[#DDAA18] font-extrabold text-[10px] uppercase inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    {copiedKey === `bk-${bk.id}` ? (
                                      <Check className="w-3 h-3" />
                                    ) : (
                                      <Copy className="w-3 h-3" />
                                    )}
                                    <span>{copiedKey === `bk-${bk.id}` ? 'Copied' : 'Code'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setExpandedCodeId(expanded ? null : bk.id)}
                                    className="min-h-[32px] px-2.5 rounded-lg bg-[#292929] text-white/85 font-bold text-[10px] uppercase cursor-pointer"
                                  >
                                    {expanded ? 'Hide Games' : `Preview ${bk.legsCount}`}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleLoadLegsIntoSlip(
                                        bk.legs,
                                        `${site.shortName} ${bk.bookingCode}`,
                                        bk.bookmakerId,
                                      )
                                    }
                                    className="min-h-[32px] px-2.5 rounded-lg bg-[#42B874] text-[#080808] font-extrabold text-[10px] uppercase cursor-pointer"
                                  >
                                    Load
                                  </button>
                                </div>
                              </div>

                              {expanded ? (
                                <div className="space-y-1 pt-1 border-t border-white/10">
                                  {bk.notes ? (
                                    <p className="text-[11px] text-white/65 italic">{bk.notes}</p>
                                  ) : null}
                                  {bk.legs.map((leg, idx) => (
                                    <div
                                      key={`${bk.id}-leg-${idx}`}
                                      className="flex items-center justify-between gap-2 text-[11px] bg-[#181818] px-2 py-1 rounded-lg"
                                    >
                                      <span className="text-white/90 truncate">
                                        {idx + 1}. {leg.homeName} vs {leg.awayName}
                                      </span>
                                      <span className="text-[#DDAA18] font-bold shrink-0 tabular-nums">
                                        {formatMarketForUgandaBookmaker(bk.bookmakerId, leg.tip)} @ {leg.odd}
                                      </span>
                                    </div>
                                  ))}
                                  <div className="flex justify-end pt-1">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void copyTextSafe(
                                          buildUgandaTicketText({
                                            bookmaker: site,
                                            legs: bk.legs,
                                            totalOdds: bk.totalOdds,
                                            officialBookmakerCode: bk.bookingCode,
                                            title: bk.title,
                                          }),
                                          `bk-full-${bk.id}`,
                                        )
                                      }
                                      className="text-[10px] font-extrabold text-[#DDAA18] underline cursor-pointer"
                                    >
                                      {copiedKey === `bk-full-${bk.id}`
                                        ? 'Copied Full Ticket!'
                                        : `Copy All ${bk.legsCount} Games for ${site.shortName}`}
                                    </button>
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-[11px] text-white/60">
                        Use the site tabs above to format your slip for {activeBookmaker.name}, or generate an App Code below to share your games.
                      </p>
                    )}
                  </div>
                ) : null}
              </div>

              {/* Active Legs in User's Slip */}
              <div className="p-3.5 space-y-2.5">
                {items.length === 0 ? (
                  <div className="bg-[#292929] rounded-2xl p-6 text-center space-y-2">
                    <p className="text-sm font-extrabold text-[#DDAA18]">
                      Build or Auto-Generate Your Slip
                    </p>
                    <p className="text-xs text-white/75 leading-relaxed">
                      Choose a preset above and tap <strong className="text-white">Generate Slip</strong>, load an Admin or <strong className="text-white">OVB-</strong> booking code, or tap <strong className="text-white">+ Slip</strong> on any match card.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="bg-[#181818] border border-[#DDAA18]/40 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-white/85 tabular-nums">
                        Quick-Book Checklist ({items.filter((i) => bookedKeys[i.key]).length}/{items.length} added on {activeBookmaker.shortName})
                      </span>
                      <a
                        href={activeBookmaker.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[30px] px-2.5 py-1 rounded-lg bg-[#43A842] text-white font-extrabold text-[10px] uppercase inline-flex items-center gap-1"
                      >
                        <span>Open {activeBookmaker.shortName}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    {items.map((item) => {
                      const ticked = Boolean(bookedKeys[item.key]);
                      return (
                        <div
                          key={item.key}
                          className={`rounded-2xl p-3 space-y-2 shadow-xs border transition ${
                            ticked
                              ? 'bg-emerald-50 text-[#111827] border-[#43A842]'
                              : 'bg-white text-[#111827] border-transparent'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] text-gray-500 font-semibold">
                            <span className="truncate uppercase">
                              {item.leagueName} · {item.categoryLabel}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setBookedKeys((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                                }
                                className={`min-h-[28px] px-2 rounded-full text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition ${
                                  ticked
                                    ? 'bg-[#43A842] text-white'
                                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                                }`}
                              >
                                <Check className="w-3 h-3" />
                                <span>{ticked ? 'Added' : 'Tick'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => removeSelection(item.key)}
                                aria-label={`Remove ${item.homeName} vs ${item.awayName}`}
                                className="text-gray-400 hover:text-red-600 min-w-[30px] min-h-[30px] flex items-center justify-center rounded-lg cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <p className={`font-extrabold text-sm leading-tight ${ticked ? 'line-through opacity-70' : ''}`}>
                            {item.homeName} <span className="text-gray-400 font-semibold">vs</span>{' '}
                            {item.awayName}
                          </p>

                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="inline-flex items-center bg-[#43A842] text-white font-bold text-xs px-3 py-1 rounded-full">
                                {activeBookmaker.shortName}: {formatMarketForUgandaBookmaker(selectedBookie, item.tip)}
                              </span>
                              <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 border border-emerald-200 font-extrabold text-[11px] px-2.5 py-0.5 rounded-full tabular-nums">
                                <ShieldCheck className="w-3 h-3" />
                                {item.confidence}% Conf
                              </span>
                            </div>
                            <span className="inline-flex items-center bg-[#FFA81D] text-white font-extrabold text-xs px-3.5 py-1 rounded-full tabular-nums">
                              {item.odd}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </>
                )}
              </div>
            </div>
            )}

            {drawerTab === 'current' && items.length > 0 ? (
              <div className="p-3.5 bg-[#080808] border-t border-[#DDAA18]/40 space-y-2.5">
                {/* Bankroll & Kelly Stake Sizer */}
                <div className="bg-[#161616] border border-white/10 rounded-xl p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-extrabold text-[#DDAA18] uppercase inline-flex items-center gap-1">
                      <Calculator className="w-3.5 h-3.5" />
                      <span>Bankroll & Kelly Sizer ({activeBookmaker.currency})</span>
                    </span>
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] text-white/60">Bankroll:</span>
                      <input
                        type="number"
                        min={1000}
                        step={5000}
                        value={bankrollUgx}
                        onChange={(e) => handleBankrollChange(parseFloat(e.target.value))}
                        aria-label="Bankroll in UGX"
                        className="w-24 min-h-[28px] px-2 rounded bg-[#080808] border border-white/20 text-white text-[11px] font-extrabold text-right tabular-nums"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1">
                      {(
                        [
                          { id: 'quarter', label: '0.25x Kelly' },
                          { id: 'half', label: '0.5x Kelly' },
                          { id: 'fixed', label: '2% Fixed' },
                        ] as const
                      ).map((km) => (
                        <button
                          key={km.id}
                          type="button"
                          onClick={() => setKellyMode(km.id)}
                          className={`min-h-[28px] px-2 rounded text-[10px] font-extrabold cursor-pointer ${
                            kellyMode === km.id
                              ? 'bg-[#43A842] text-white'
                              : 'bg-[#292929] text-white/75'
                          }`}
                        >
                          {km.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setStake(kellyCalc.recommendedUgx)}
                      className="min-h-[28px] px-2.5 rounded bg-[#DDAA18]/15 border border-[#DDAA18] text-[#DDAA18] text-[10px] font-extrabold tabular-nums cursor-pointer hover:bg-[#DDAA18]/25"
                    >
                      Apply Kelly: {kellyCalc.recommendedUgx.toLocaleString()} UGX ({kellyCalc.stakePct}%)
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-bold text-white/75 uppercase">Stake ({activeBookmaker.currency})</span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {QUICK_STAKES.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setStake(preset)}
                        className={`min-h-[32px] px-2 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer transition tabular-nums ${
                          stake === preset
                            ? 'bg-[#DDAA18] text-[#080808]'
                            : 'bg-[#292929] text-white/80 hover:text-white'
                        }`}
                      >
                        {preset >= 1000 ? `${preset / 1000}K` : preset}
                      </button>
                    ))}
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={stake || ''}
                      onChange={(e) => setStake(parseFloat(e.target.value) || 0)}
                      aria-label="Custom stake amount"
                      className="w-24 min-h-[32px] px-2 py-1 rounded-lg bg-[#292929] border border-[#DDAA18]/50 text-white text-xs font-extrabold text-right focus:outline-none focus:border-[#DDAA18] tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-[#292929] rounded-xl p-2.5 tabular-nums">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-white/65 font-bold">
                      Total Odds
                    </p>
                    <p className="text-base font-extrabold text-[#FFA81D]">
                      {combinedOdds.toFixed(2)}x
                    </p>
                  </div>
                  <div className="text-right sm:text-center">
                    <p className="text-[10px] uppercase tracking-wider text-white/65 font-bold">
                      Joint Prob
                    </p>
                    <p className="text-base font-extrabold text-white">
                      {jointHitEstimatePct}%
                    </p>
                  </div>
                  <div className="sm:text-center">
                    <p className="text-[10px] uppercase tracking-wider text-white/65 font-bold">
                      Est. Return
                    </p>
                    <p className="text-base font-extrabold text-[#DDAA18]">
                      {Math.round(potentialReturn).toLocaleString()}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] uppercase tracking-wider text-white/65 font-bold">
                      Net Profit
                    </p>
                    <p className="text-base font-extrabold text-[#43A842]">
                      +{Math.max(0, Math.round(potentialReturn - (stake || 0))).toLocaleString()}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-6 gap-1.5">
                  <button
                    type="button"
                    disabled={savingAppCode}
                    onClick={() => void handleGenerateAppCode()}
                    className="min-h-[40px] px-2.5 py-2 rounded-xl bg-[#42B874] text-[#080808] font-extrabold text-[10px] uppercase inline-flex items-center justify-center gap-1 hover:brightness-110 transition cursor-pointer disabled:opacity-60"
                  >
                    {savingAppCode ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Ticket className="w-3.5 h-3.5" />
                    )}
                    <span>App Code</span>
                  </button>

                  <button
                    type="button"
                    disabled={savingSlipRecord}
                    onClick={() => void handleSaveSlipForTracking()}
                    className="min-h-[40px] px-2.5 py-2 rounded-xl bg-[#292929] border border-[#DDAA18] text-[#DDAA18] font-extrabold text-[10px] uppercase inline-flex items-center justify-center gap-1 hover:brightness-110 transition cursor-pointer disabled:opacity-60"
                  >
                    <BookmarkCheck className="w-3.5 h-3.5" />
                    <span>{savingSlipRecord ? 'Saving...' : 'Save Slip'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopySlipForSite()}
                    className="min-h-[40px] px-2.5 py-2 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-[10px] uppercase inline-flex items-center justify-center gap-1 hover:brightness-110 transition cursor-pointer"
                  >
                    {copiedKey === 'slip-site' ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedKey === 'slip-site' ? 'Copied' : activeBookmaker.shortName}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      downloadBetSlipCardPng({
                        title: `${activeBookmaker.shortName} ${items.length}-Game Slip`,
                        bookmakerName: activeBookmaker.name,
                        totalOdds: combinedOdds.toFixed(2),
                        stakeUgx: stake || undefined,
                        estReturnUgx: stake ? potentialReturn : undefined,
                        appCode: generatedAppSlip?.code ?? null,
                        legs: items,
                      })
                    }
                    className="min-h-[40px] px-2.5 py-2 rounded-xl bg-[#292929] border border-[#DDAA18]/70 text-[#DDAA18] font-extrabold text-[10px] uppercase inline-flex items-center justify-center gap-1 hover:brightness-110 transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PNG Card</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleShareWhatsApp()}
                    className="min-h-[40px] px-2.5 py-2 rounded-xl bg-[#292929] border border-[#42B874] text-[#42B874] font-extrabold text-[10px] uppercase inline-flex items-center justify-center gap-1 hover:bg-[#1E2E24] transition cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>WhatsApp</span>
                  </button>

                  <button
                    type="button"
                    onClick={clearSlip}
                    className="min-h-[40px] px-2.5 py-2 rounded-xl bg-[#292929] border border-white/15 text-white/85 font-bold text-[10px] uppercase hover:bg-red-950/60 hover:text-red-300 transition cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
