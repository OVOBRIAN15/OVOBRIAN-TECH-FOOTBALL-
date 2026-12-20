import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit3,
  ExternalLink,
  Layers,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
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
} from '../../config/ugandaBookmakers';
import { useBetSlip } from '../../context/BetSlipContext';
import {
  adminDeleteBookmakerCode,
  adminSaveBookmakerCode,
  loadAllBookmakerCodesForAdmin,
} from '../../services/cloudSyncService';
import { fetchFixtures } from '../../services/footballApi';
import type {
  BookmakerCodeRecord,
  FootballMatch,
  SlipSelection,
  UgandaBookmakerId,
} from '../../types/football';

const CATEGORY_OPTIONS = [
  { id: 'daily-free-tips', label: 'Daily Free Tips' },
  { id: 'sure-odds-vip', label: '10+ Sure Odds VIP' },
  { id: 'highstakers-vip', label: 'Highstakers VIP' },
  { id: 'fixed-draws-vip', label: 'Fixed Draws VIP' },
  { id: 'fixed-cs-vip', label: 'Fixed CS VIP' },
  { id: 'fixed-ht-ft-vip', label: 'Fixed Ht/Ft VIP' },
  { id: 'tycoons-vip', label: "Tycoon's VIP" },
];

const QUICK_TIP_PRESETS = [
  'TIP: Home Win',
  'TIP: Away Win',
  'TIP: Draw',
  'TIP: Home or Draw',
  'TIP: Away or Draw',
  'TIP: Both Score (Yes)',
  'TIP: Over 2.5 Goals',
  'TIP: Over 1.5 Goals',
  'TIP: Under 2.5 Goals',
];

function computeProductOdds(legs: SlipSelection[]): string {
  if (legs.length === 0) return '1.00';
  const prod = legs.reduce((acc, leg) => {
    const num = Number.parseFloat(leg.odd);
    return acc * (Number.isFinite(num) && num > 1 ? num : 1);
  }, 1);
  return prod.toFixed(2);
}

export function AdminBookmakerCodesPanel() {
  const { items: drawerSlipItems, replaceSlipWithGenerated, openSlip } = useBetSlip();

  const [codes, setCodes] = useState<BookmakerCodeRecord[]>([]);
  const [loadingCodes, setLoadingCodes] = useState(true);
  const [fixtures, setFixtures] = useState<FootballMatch[]>([]);
  const [loadingFixtures, setLoadingFixtures] = useState(false);
  const [fixtureSearch, setFixtureSearch] = useState('');
  const [showFixturePicker, setShowFixturePicker] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [bookmakerId, setBookmakerId] = useState<UgandaBookmakerId>('betpawa');
  const [bookingCode, setBookingCode] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('daily-free-tips');
  const [totalOddsOverride, setTotalOddsOverride] = useState('');
  const [notes, setNotes] = useState('');
  const [active, setActive] = useState(true);
  const [attachedLegs, setAttachedLegs] = useState<SlipSelection[]>([]);

  const [customHome, setCustomHome] = useState('');
  const [customAway, setCustomAway] = useState('');
  const [customLeague, setCustomLeague] = useState('Premier League');
  const [customTip, setCustomTip] = useState('TIP: Home Win');
  const [customOdd, setCustomOdd] = useState('1.85');

  const [autoLegsCount, setAutoLegsCount] = useState<3 | 4 | 5>(4);
  const [autoStrategy, setAutoStrategy] = useState<'high-confidence' | 'goals' | 'balanced'>('balanced');
  const [autoGenerating, setAutoGenerating] = useState(false);

  const [expandedCodeId, setExpandedCodeId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selectedBookmaker = useMemo(() => getUgandaBookmaker(bookmakerId), [bookmakerId]);
  const calculatedOdds = useMemo(() => computeProductOdds(attachedLegs), [attachedLegs]);

  const loadCodes = useCallback(async () => {
    setLoadingCodes(true);
    try {
      const list = await loadAllBookmakerCodesForAdmin();
      setCodes(list);
    } catch (err: any) {
      setError(err?.message || 'Could not load booking codes.');
    } finally {
      setLoadingCodes(false);
    }
  }, []);

  const loadUpcomingFixtures = useCallback(async () => {
    setLoadingFixtures(true);
    try {
      const res = await fetchFixtures('all', 'tips', undefined, 'all');
      const upcoming = (res.matches || []).filter((m) => m.status?.state !== 'post');
      setFixtures(upcoming);
    } catch {
      setFixtures([]);
    } finally {
      setLoadingFixtures(false);
    }
  }, []);

  useEffect(() => {
    void loadCodes();
  }, [loadCodes]);

  const filteredFixtures = useMemo(() => {
    const q = fixtureSearch.trim().toLowerCase();
    const list = q
      ? fixtures.filter(
          (m) =>
            m.home.team.shortName.toLowerCase().includes(q) ||
            m.away.team.shortName.toLowerCase().includes(q) ||
            m.leagueName.toLowerCase().includes(q),
        )
      : fixtures;
    return list.slice(0, 24);
  }, [fixtures, fixtureSearch]);

  const resetForm = () => {
    setEditingId(null);
    setBookingCode('');
    setTitle('');
    setTotalOddsOverride('');
    setNotes('');
    setActive(true);
    setAttachedLegs([]);
  };

  const handleImportFromDrawer = () => {
    if (drawerSlipItems.length === 0) {
      setError('Your Smart Slip Drawer is empty. Add games to the Slip Drawer or pick matches below.');
      return;
    }
    setError(null);
    setAttachedLegs(drawerSlipItems.slice(0, 20));
    setNotice(`Imported ${Math.min(20, drawerSlipItems.length)} games from your Slip Drawer.`);
  };

  const addMatchLeg = (
    match: FootballMatch,
    marketKind: 'primary' | 'btts' | 'over25',
  ) => {
    const sec = match.prediction?.secondaryMarkets;
    let tip = match.prediction?.tip || 'TIP: Home Win';
    let odd = match.prediction?.odd || '1.65';
    let keySuffix = 'primary';

    if (marketKind === 'btts' && sec?.btts) {
      tip = `TIP: ${sec.btts.label}`;
      odd = sec.btts.odd;
      keySuffix = 'btts';
    } else if (marketKind === 'over25' && sec?.overUnder25) {
      tip = `TIP: ${sec.overUnder25.label}`;
      odd = sec.overUnder25.odd;
      keySuffix = 'o25';
    }

    const key = `adm-${keySuffix}-${match.leagueCode}-${match.id}`;
    const nextLeg: SlipSelection = {
      key,
      matchId: match.id,
      leagueCode: match.leagueCode,
      leagueName: match.leagueName,
      category: match.category || category,
      categoryLabel: CATEGORY_OPTIONS.find((c) => c.id === category)?.label || 'Admin Pick',
      homeName: match.home.team.shortName,
      awayName: match.away.team.shortName,
      date: match.date,
      tip,
      odd,
      confidence: match.prediction?.confidence ?? 72,
      marketKind,
    };

    setAttachedLegs((prev) => {
      const exists = prev.some((it) => it.key === key);
      if (exists) {
        return prev.filter((it) => it.key !== key);
      }
      if (prev.length >= 20) return prev;
      return [...prev, nextLeg];
    });
  };

  const handleAutoGenerateUgandaCode = async () => {
    setError(null);
    setNotice(null);
    setAutoGenerating(true);
    try {
      let pool = fixtures;
      if (pool.length === 0) {
        const res = await fetchFixtures('all', 'tips', undefined, 'all');
        pool = (res.matches || []).filter((m) => m.status?.state !== 'post');
        setFixtures(pool);
      }
      if (pool.length === 0) {
        setError('No upcoming fixtures available to auto-generate a booking code.');
        return;
      }

      const ranked = [...pool].sort((a, b) => {
        if (autoStrategy === 'goals') {
          const ag = Math.max(
            a.prediction?.secondaryMarkets?.btts?.prob ?? 0,
            a.prediction?.secondaryMarkets?.overUnder25?.prob ?? 0,
          );
          const bg = Math.max(
            b.prediction?.secondaryMarkets?.btts?.prob ?? 0,
            b.prediction?.secondaryMarkets?.overUnder25?.prob ?? 0,
          );
          return bg - ag;
        }
        return (b.prediction?.confidence ?? 0) - (a.prediction?.confidence ?? 0);
      });

      const generatedLegs: SlipSelection[] = [];
      for (const m of ranked) {
        if (generatedLegs.length >= autoLegsCount) break;
        const sec = m.prediction?.secondaryMarkets;
        let tip = m.prediction?.tip || 'TIP: Home Win';
        let odd = m.prediction?.odd || '1.60';
        let conf = m.prediction?.confidence ?? 72;
        let marketKind: 'primary' | 'btts' | 'over25' = 'primary';

        if (autoStrategy === 'goals' && sec?.overUnder25 && sec.overUnder25.prob >= (sec.btts?.prob ?? 0)) {
          tip = `TIP: ${sec.overUnder25.label}`;
          odd = sec.overUnder25.odd;
          conf = sec.overUnder25.prob;
          marketKind = 'over25';
        } else if (autoStrategy === 'goals' && sec?.btts) {
          tip = `TIP: ${sec.btts.label}`;
          odd = sec.btts.odd;
          conf = sec.btts.prob;
          marketKind = 'btts';
        }

        generatedLegs.push({
          key: `auto-${marketKind}-${m.leagueCode}-${m.id}`,
          matchId: m.id,
          leagueCode: m.leagueCode,
          leagueName: m.leagueName,
          category,
          categoryLabel: CATEGORY_OPTIONS.find((c) => c.id === category)?.label || 'Auto Ticket',
          homeName: m.home.team.shortName,
          awayName: m.away.team.shortName,
          date: m.date,
          tip,
          odd,
          confidence: conf,
          marketKind,
        });
      }

      const prodOdds = computeProductOdds(generatedLegs);

      setAttachedLegs(generatedLegs);
      setBookingCode('');
      setTitle(`${selectedBookmaker.shortName} ${generatedLegs.length}-Game Smart Multi`);
      setTotalOddsOverride('');
      setNotes(`Curated ${autoLegsCount}-leg ${autoStrategy} ticket (${prodOdds}x) for ${selectedBookmaker.name}.`);
      setNotice(
        `Picked ${generatedLegs.length} games (${prodOdds}x). Now copy the checklist, open ${selectedBookmaker.shortName}, select them to get the REAL booking code, and paste it below before publishing.`,
      );
    } catch (err: any) {
      setError(err?.message || 'Could not auto-generate booking code.');
    } finally {
      setAutoGenerating(false);
    }
  };

  const handleAddCustomLeg = () => {
    const h = customHome.trim();
    const a = customAway.trim();
    if (!h || !a) {
      setError('Enter both Home and Away team names to add a custom game.');
      return;
    }
    if (attachedLegs.length >= 20) {
      setError('Maximum 20 games allowed inside one booking code.');
      return;
    }
    const cleanOddNum = Number.parseFloat(customOdd);
    const cleanOdd = Number.isFinite(cleanOddNum) && cleanOddNum > 1 ? cleanOddNum.toFixed(2) : '1.75';

    const newLeg: SlipSelection = {
      key: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      matchId: `custom-${Date.now()}`,
      leagueCode: 'custom',
      leagueName: customLeague.trim() || 'Club Football',
      category,
      categoryLabel: CATEGORY_OPTIONS.find((c) => c.id === category)?.label || 'Ticket Pick',
      homeName: h,
      awayName: a,
      date: new Date().toISOString(),
      tip: customTip.trim() || 'TIP: Home Win',
      odd: cleanOdd,
      confidence: 75,
      marketKind: 'primary',
    };

    setError(null);
    setAttachedLegs((prev) => [...prev, newLeg]);
    setCustomHome('');
    setCustomAway('');
  };

  const handleSaveCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!bookingCode.trim()) {
      setError('Enter the bookmaker booking code (e.g. PAWA-83910).');
      return;
    }
    if (attachedLegs.length === 0) {
      setError('Attach at least 1 match inside this booking code so users can preview and load its games.');
      return;
    }

    setSaving(true);
    try {
      await adminSaveBookmakerCode({
        id: editingId ?? undefined,
        bookmakerId,
        bookmakerName: selectedBookmaker.name,
        bookingCode: bookingCode.trim().toUpperCase(),
        category,
        title: title.trim() || `${selectedBookmaker.shortName} ${attachedLegs.length}-Game Ticket`,
        totalOdds: totalOddsOverride.trim() || calculatedOdds,
        legs: attachedLegs,
        notes: notes.trim(),
        active,
        authorLabel: 'Administrator',
      });
      setNotice(
        editingId
          ? `Updated ${selectedBookmaker.shortName} code with ${attachedLegs.length} games.`
          : `Published ${selectedBookmaker.shortName} code (${bookingCode.trim().toUpperCase()}) with ${attachedLegs.length} games!`,
      );
      resetForm();
      await loadCodes();
    } catch (err: any) {
      setError(err?.message || 'Could not save booking code.');
    } finally {
      setSaving(false);
    }
  };

  const handleEditRecord = (rec: BookmakerCodeRecord) => {
    setEditingId(rec.id);
    setBookmakerId(rec.bookmakerId);
    setBookingCode(rec.bookingCode);
    setTitle(rec.title);
    setCategory(rec.category || 'daily-free-tips');
    setTotalOddsOverride(rec.totalOdds);
    setNotes(rec.notes);
    setActive(rec.active);
    setAttachedLegs(rec.legs || []);
    setError(null);
    setNotice(`Editing ${rec.bookingCode} (${rec.legs.length} games loaded into editor).`);
  };

  const handleToggleActive = async (rec: BookmakerCodeRecord) => {
    setError(null);
    try {
      await adminSaveBookmakerCode({
        id: rec.id,
        bookmakerId: rec.bookmakerId,
        bookmakerName: rec.bookmakerName,
        bookingCode: rec.bookingCode,
        category: rec.category,
        title: rec.title,
        totalOdds: rec.totalOdds,
        legs: rec.legs,
        notes: rec.notes,
        active: !rec.active,
        authorLabel: rec.authorLabel,
      });
      setNotice(rec.active ? `${rec.bookingCode} paused.` : `${rec.bookingCode} activated.`);
      await loadCodes();
    } catch (err: any) {
      setError(err?.message || 'Failed to update status.');
    }
  };

  const handleDeleteRecord = async (id: string) => {
    setError(null);
    try {
      await adminDeleteBookmakerCode(id);
      if (editingId === id) resetForm();
      setNotice('Booking code deleted.');
      await loadCodes();
    } catch (err: any) {
      setError(err?.message || 'Could not delete booking code.');
    }
  };

  const copyTicket = async (rec: BookmakerCodeRecord) => {
    const bm = getUgandaBookmaker(rec.bookmakerId);
    const text = buildUgandaTicketText({
      bookmaker: bm,
      legs: rec.legs,
      totalOdds: rec.totalOdds,
      officialBookmakerCode: rec.bookingCode,
      title: rec.title,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(rec.id);
      setTimeout(() => setCopiedId((prev) => (prev === rec.id ? null : prev)), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
            <Ticket className="w-4 h-4" />
            <span>
              {editingId ? 'Edit Uganda Booking Code' : 'Publish Uganda Booking Code & Games'}
            </span>
          </div>
          {editingId ? (
            <button
              type="button"
              onClick={resetForm}
              className="px-2.5 py-1 rounded-lg bg-[#080808] border border-white/20 text-white/75 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3 h-3" />
              <span>Cancel Edit</span>
            </button>
          ) : null}
        </div>

        <p className="text-[11px] text-white/75 leading-snug">
          <strong className="text-[#DDAA18]">Important:</strong> Betting sites only accept booking codes minted on their own servers. Build or auto-pick the games below, open{' '}
          <strong className="text-white">{selectedBookmaker.shortName}</strong> to create the <strong className="text-white">real booking code</strong>, then paste it here so users never see &quot;Invalid booking code&quot;.
        </p>

        <div className="bg-[#181818] border border-[#DDAA18]/50 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-extrabold text-[#DDAA18] uppercase inline-flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Auto-Pick Games:</span>
            </span>
            <select
              aria-label="Number of legs to auto-pick"
              value={autoLegsCount}
              onChange={(e) => setAutoLegsCount(Number(e.target.value) as 3 | 4 | 5)}
              className="min-h-[32px] px-2 rounded-lg bg-[#080808] border border-white/20 text-white text-[11px] font-bold"
            >
              <option value={3}>3 Games</option>
              <option value={4}>4 Games</option>
              <option value={5}>5 Games</option>
            </select>
            <select
              aria-label="Auto-pick strategy"
              value={autoStrategy}
              onChange={(e) =>
                setAutoStrategy(e.target.value as 'high-confidence' | 'goals' | 'balanced')
              }
              className="min-h-[32px] px-2 rounded-lg bg-[#080808] border border-white/20 text-white text-[11px] font-bold"
            >
              <option value="balanced">Balanced Model Value</option>
              <option value="high-confidence">Highest Confidence</option>
              <option value="goals">Goals & BTTS Focus</option>
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={autoGenerating}
              onClick={() => void handleAutoGenerateUgandaCode()}
              className="min-h-[34px] px-3 py-1 rounded-lg bg-[#DDAA18] text-[#080808] font-extrabold text-[11px] uppercase inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{autoGenerating ? 'Picking...' : 'Auto-Pick Best Games'}</span>
            </button>
            {attachedLegs.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  const txt = buildUgandaTicketText({
                    bookmaker: selectedBookmaker,
                    legs: attachedLegs,
                    totalOdds: totalOddsOverride.trim() || calculatedOdds,
                    title: title.trim() || `${selectedBookmaker.shortName} Ticket`,
                  });
                  void navigator.clipboard.writeText(txt).catch(() => {});
                  setNotice(`Copied ${attachedLegs.length}-game checklist. Open ${selectedBookmaker.shortName} to mint the real booking code.`);
                }}
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#080808] border border-[#DDAA18]/60 text-[#DDAA18] font-extrabold text-[11px] uppercase inline-flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Checklist</span>
              </button>
            ) : null}
            <a
              href={selectedBookmaker.url}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#43A842] text-white font-extrabold text-[11px] uppercase inline-flex items-center gap-1"
            >
              <span>Open {selectedBookmaker.shortName}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        {error ? (
          <div className="bg-red-950/60 border border-red-500/60 rounded-xl p-2.5 text-xs text-red-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        ) : null}

        {notice ? (
          <div className="bg-[#080808] border border-[#42B874] rounded-xl p-2.5 text-xs text-[#42B874] flex items-center gap-2 font-bold">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        ) : null}

        <form onSubmit={handleSaveCode} className="space-y-3">
          {/* Site selector */}
          <div>
            <label className="block text-[11px] font-bold text-[#DDAA18] mb-1.5 uppercase">
              1. Select Ugandan Betting Site
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {UGANDA_BOOKMAKERS.map((bm) => {
                const selected = bookmakerId === bm.id;
                return (
                  <button
                    key={bm.id}
                    type="button"
                    onClick={() => setBookmakerId(bm.id)}
                    className={`min-h-[36px] px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold transition cursor-pointer text-left flex items-center justify-between ${
                      selected
                        ? 'bg-[#DDAA18] text-[#080808]'
                        : 'bg-[#080808] text-white/85 border border-white/15 hover:border-[#DDAA18]'
                    }`}
                  >
                    <span className="truncate">{bm.name}</span>
                    {selected ? <Check className="w-3.5 h-3.5 shrink-0" /> : null}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                Real {selectedBookmaker.shortName} Booking Code *
              </label>
              <input
                type="text"
                required
                maxLength={40}
                value={bookingCode}
                onChange={(e) => setBookingCode(e.target.value)}
                placeholder={`Paste real code copied from ${selectedBookmaker.shortName}`}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white font-mono text-xs uppercase"
              />
              {isLikelyPlaceholderBookingCode(bookingCode) ? (
                <p className="text-[10px] text-amber-300 font-semibold mt-1">
                  This looks like an app-generated placeholder code. Paste the real code copied from {selectedBookmaker.shortName} so it loads without an error.
                </p>
              ) : (
                <p className="text-[10px] text-white/55 mt-1">{selectedBookmaker.shareHint}</p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                Ticket Title
              </label>
              <input
                type="text"
                maxLength={100}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={`e.g. ${selectedBookmaker.shortName} Weekend Multi`}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                Tip Category
              </label>
              <select
                aria-label="Tip category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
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
              <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                Total Odds (Auto: {calculatedOdds}x)
              </label>
              <input
                type="text"
                maxLength={20}
                value={totalOddsOverride}
                onChange={(e) => setTotalOddsOverride(e.target.value)}
                placeholder={`Leave blank for ${calculatedOdds}`}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
              Optional Notes / Staking Guide
            </label>
            <input
              type="text"
              maxLength={240}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Verified 1X2 accumulator — play on betPawa UGX ticket"
              className="w-full min-h-[38px] px-3 rounded-xl bg-[#080808] border border-white/20 text-white text-xs"
            />
          </div>

          {/* Step 2: Attach Games Inside This Code */}
          <div className="bg-[#181818] border border-[#DDAA18]/40 rounded-xl p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-extrabold uppercase text-[#DDAA18]">
                  2. Games Inside This Code ({attachedLegs.length}/20)
                </p>
                <p className="text-[10px] text-white/60">
                  Users will see these exact games inside the booking code before copying or loading.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleImportFromDrawer}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#DDAA18]/15 border border-[#DDAA18]/60 text-[#DDAA18] text-[10px] font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer"
                >
                  <Layers className="w-3 h-3" />
                  <span>Import Slip Drawer ({drawerSlipItems.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !showFixturePicker;
                    setShowFixturePicker(next);
                    if (next && fixtures.length === 0) {
                      void loadUpcomingFixtures();
                    }
                  }}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#43A842] text-white text-[10px] font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer"
                >
                  <Search className="w-3 h-3" />
                  <span>{showFixturePicker ? 'Hide Match Picker' : 'Pick Live Fixtures'}</span>
                </button>
              </div>
            </div>

            {showFixturePicker ? (
              <div className="bg-[#080808] border border-white/15 rounded-xl p-2.5 space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={fixtureSearch}
                    onChange={(e) => setFixtureSearch(e.target.value)}
                    placeholder="Search team or league..."
                    className="flex-1 min-h-[34px] px-2.5 rounded-lg bg-[#1C1C1C] border border-white/15 text-white text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => void loadUpcomingFixtures()}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[#292929] border border-white/15 text-[#DDAA18] text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingFixtures ? 'animate-spin' : ''}`} />
                    <span>Reload</span>
                  </button>
                </div>

                {loadingFixtures ? (
                  <p className="text-[11px] text-white/60 py-2 text-center">Loading upcoming fixtures...</p>
                ) : filteredFixtures.length === 0 ? (
                  <p className="text-[11px] text-white/60 py-2 text-center">
                    No matching upcoming fixtures found. Add a custom game below anytime.
                  </p>
                ) : (
                  <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                    {filteredFixtures.map((m) => {
                      const primaryAdded = attachedLegs.some(
                        (l) => l.key === `adm-primary-${m.leagueCode}-${m.id}`,
                      );
                      const bttsAdded = attachedLegs.some(
                        (l) => l.key === `adm-btts-${m.leagueCode}-${m.id}`,
                      );
                      const o25Added = attachedLegs.some(
                        (l) => l.key === `adm-o25-${m.leagueCode}-${m.id}`,
                      );
                      const sec = m.prediction?.secondaryMarkets;

                      return (
                        <div
                          key={`${m.leagueCode}-${m.id}`}
                          className="bg-[#161616] border border-white/10 rounded-lg p-2 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-[10px] text-[#DDAA18] font-bold truncate">
                              {m.leagueName}
                            </p>
                            <p className="text-xs font-extrabold text-white truncate">
                              {m.home.team.shortName} vs {m.away.team.shortName}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => addMatchLeg(m, 'primary')}
                              className={`px-2 py-1 rounded text-[10px] font-extrabold cursor-pointer ${
                                primaryAdded
                                  ? 'bg-[#43A842] text-white'
                                  : 'bg-[#292929] border border-[#DDAA18]/50 text-[#DDAA18]'
                              }`}
                            >
                              {primaryAdded ? '✓ ' : '+ '}
                              {String(m.prediction?.tip || 'Pick').replace(/^TIP:\s*/i, '')} @{' '}
                              {m.prediction?.odd || '1.65'}
                            </button>
                            {sec?.btts ? (
                              <button
                                type="button"
                                onClick={() => addMatchLeg(m, 'btts')}
                                className={`px-2 py-1 rounded text-[10px] font-bold cursor-pointer ${
                                  bttsAdded
                                    ? 'bg-[#43A842] text-white'
                                    : 'bg-[#292929] border border-white/20 text-white/80'
                                }`}
                              >
                                {bttsAdded ? '✓ ' : '+ '}
                                {sec.btts.label} @ {sec.btts.odd}
                              </button>
                            ) : null}
                            {sec?.overUnder25 ? (
                              <button
                                type="button"
                                onClick={() => addMatchLeg(m, 'over25')}
                                className={`px-2 py-1 rounded text-[10px] font-bold cursor-pointer ${
                                  o25Added
                                    ? 'bg-[#43A842] text-white'
                                    : 'bg-[#292929] border border-white/20 text-white/80'
                                }`}
                              >
                                {o25Added ? '✓ ' : '+ '}
                                {sec.overUnder25.label} @ {sec.overUnder25.odd}
                              </button>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : null}

            {/* Add custom leg manually */}
            <div className="bg-[#080808] border border-white/10 rounded-xl p-2.5 space-y-2">
              <p className="text-[10px] font-extrabold uppercase text-white/65">
                Quick Add Custom Game
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-1.5">
                <input
                  type="text"
                  value={customHome}
                  onChange={(e) => setCustomHome(e.target.value)}
                  placeholder="Home Team"
                  className="min-h-[34px] px-2.5 rounded-lg bg-[#1A1A1A] border border-white/15 text-white text-xs"
                />
                <input
                  type="text"
                  value={customAway}
                  onChange={(e) => setCustomAway(e.target.value)}
                  placeholder="Away Team"
                  className="min-h-[34px] px-2.5 rounded-lg bg-[#1A1A1A] border border-white/15 text-white text-xs"
                />
                <input
                  type="text"
                  value={customLeague}
                  onChange={(e) => setCustomLeague(e.target.value)}
                  placeholder="League"
                  className="min-h-[34px] px-2.5 rounded-lg bg-[#1A1A1A] border border-white/15 text-white text-xs"
                />
                <select
                  aria-label="Custom game pick"
                  value={customTip}
                  onChange={(e) => setCustomTip(e.target.value)}
                  className="min-h-[34px] px-2 rounded-lg bg-[#1A1A1A] border border-white/15 text-white text-xs"
                >
                  {QUICK_TIP_PRESETS.map((preset) => (
                    <option key={preset} value={preset}>
                      {preset.replace('TIP: ', '')}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={customOdd}
                    onChange={(e) => setCustomOdd(e.target.value)}
                    placeholder="Odds"
                    className="w-16 min-h-[34px] px-2 rounded-lg bg-[#1A1A1A] border border-white/15 text-white text-xs tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomLeg}
                    className="flex-1 min-h-[34px] px-2.5 rounded-lg bg-[#DDAA18] text-[#080808] font-extrabold text-[11px] uppercase inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Attached legs preview */}
            {attachedLegs.length > 0 ? (
              <div className="space-y-1.5">
                {attachedLegs.map((leg, index) => (
                  <div
                    key={leg.key}
                    className="bg-[#080808] border border-white/10 rounded-lg px-2.5 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] text-white/55 truncate">
                        {index + 1}. {leg.leagueName}
                      </p>
                      <p className="text-white font-bold truncate">
                        {leg.homeName} vs {leg.awayName}
                      </p>
                      <p className="text-[11px] text-[#DDAA18] font-extrabold">
                        {formatMarketForUgandaBookmaker(bookmakerId, leg.tip)} · @ {leg.odd}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setAttachedLegs((prev) => prev.filter((item) => item.key !== leg.key))
                      }
                      aria-label="Remove game from code"
                      className="min-w-[30px] min-h-[30px] rounded-lg bg-red-950/60 text-red-300 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-amber-300/80 text-center py-2">
                No games attached yet. Import from your Smart Slip Drawer, pick live fixtures, or add a custom game above.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-white/85 cursor-pointer">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="w-4 h-4 accent-[#DDAA18]"
              />
              <span>Visible to users immediately</span>
            </label>

            <button
              type="submit"
              disabled={saving}
              className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              <span>
                {saving
                  ? 'Saving...'
                  : editingId
                    ? `Update Code (${attachedLegs.length} Games)`
                    : `Publish Code (${attachedLegs.length} Games)`}
              </span>
            </button>
          </div>
        </form>
      </div>

      {/* Published Booking Codes List */}
      <div className="bg-[#292929] border border-[#DDAA18]/50 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
            Published Ugandan Booking Codes ({codes.length})
          </span>
          <button
            type="button"
            onClick={() => void loadCodes()}
            className="min-h-[32px] px-2.5 rounded-lg bg-[#080808] border border-white/15 text-[#DDAA18] text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${loadingCodes ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {loadingCodes ? (
          <p className="text-xs text-white/60 py-3 text-center">Loading booking codes...</p>
        ) : codes.length === 0 ? (
          <p className="text-xs text-white/60 py-3 text-center">
            No Ugandan booking codes published yet. Create your first code above!
          </p>
        ) : (
          <div className="space-y-2.5">
            {codes.map((rec) => {
              const bm = getUgandaBookmaker(rec.bookmakerId);
              const isExpanded = expandedCodeId === rec.id;
              return (
                <div
                  key={rec.id}
                  className="bg-[#080808] border border-white/15 rounded-xl p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase text-white"
                          style={{ backgroundColor: bm.tagColor }}
                        >
                          {bm.shortName}
                        </span>
                        <span className="font-mono font-extrabold text-xs text-[#DDAA18]">
                          {rec.bookingCode}
                        </span>
                        {isLikelyPlaceholderBookingCode(rec.bookingCode) ? (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/60 text-amber-300 text-[9px] font-extrabold uppercase">
                            Legacy Code — Replace with Real Site Code
                          </span>
                        ) : null}
                        <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-white/85">
                          {rec.legsCount} {rec.legsCount === 1 ? 'Game' : 'Games'} · {rec.totalOdds}x
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                            rec.active
                              ? 'bg-[#43A842]/20 text-[#42B874]'
                              : 'bg-white/10 text-white/55'
                          }`}
                        >
                          {rec.active ? 'Active' : 'Paused'}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-white mt-1 truncate">{rec.title}</p>
                      {rec.notes ? (
                        <p className="text-[11px] text-white/60 truncate">{rec.notes}</p>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setExpandedCodeId(isExpanded ? null : rec.id)}
                        className="px-2 py-1 rounded-lg bg-[#1D1D1D] border border-white/15 text-white/85 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>Games ({rec.legs.length})</span>
                        {isExpanded ? (
                          <ChevronUp className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          replaceSlipWithGenerated(rec.legs);
                          openSlip();
                        }}
                        className="px-2 py-1 rounded-lg bg-[#43A842]/20 border border-[#43A842]/60 text-[#6EE76D] text-[10px] font-extrabold uppercase cursor-pointer"
                      >
                        Load Slip
                      </button>

                      <button
                        type="button"
                        onClick={() => void copyTicket(rec)}
                        className="px-2 py-1 rounded-lg bg-[#1D1D1D] border border-white/15 text-white/85 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedId === rec.id ? (
                          <Check className="w-3 h-3 text-[#42B874]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedId === rec.id ? 'Copied' : 'Ticket'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleEditRecord(rec)}
                        className="px-2 py-1 rounded-lg bg-[#292929] border border-[#DDAA18]/50 text-[#DDAA18] text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleToggleActive(rec)}
                        className="px-2 py-1 rounded-lg bg-[#292929] border border-white/20 text-white/80 text-[10px] font-bold cursor-pointer"
                      >
                        {rec.active ? 'Pause' : 'Activate'}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDeleteRecord(rec.id)}
                        aria-label="Delete booking code"
                        className="px-2 py-1 rounded-lg bg-red-950/60 border border-red-500/60 text-red-300 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {isExpanded ? (
                    <div className="pt-2 border-t border-white/10 space-y-1">
                      {rec.legs.map((leg, idx) => (
                        <div
                          key={leg.key}
                          className="flex items-center justify-between gap-2 text-[11px] bg-[#141414] rounded-lg px-2.5 py-1.5"
                        >
                          <span className="text-white/85 truncate">
                            {idx + 1}. {leg.homeName} vs {leg.awayName}
                          </span>
                          <span className="text-[#DDAA18] font-bold shrink-0">
                            {formatMarketForUgandaBookmaker(rec.bookmakerId, leg.tip)} @ {leg.odd}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
