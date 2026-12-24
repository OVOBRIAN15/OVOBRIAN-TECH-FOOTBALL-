import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Crown, Download, Flame, Send, Share2, Trophy } from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { useLanguage } from '../context/LanguageContext';
import { fetchFixtures } from '../services/footballApi';
import type { FootballMatch } from '../types/football';
import {
  downloadWinningPickCardPng,
  formatWinningPickWhatsAppText,
} from '../utils/slipCardExport';
import {
  generateSingleWinStatusCard,
  type StatusCardBundle,
} from '../utils/statusShareCards';
import { StatusShareCardModal } from './StatusShareCardModal';
import { TeamLogo } from './TeamLogo';

interface VipRecapTeaserCardProps {
  compact?: boolean;
  onUpgradeClick?: () => void;
}

const CATEGORY_LABELS: Record<string, string> = {
  'daily-free-tips': 'Daily Free',
  'sure-odds-vip': 'Sure Odds VIP',
  'highstakers-vip': 'Highstakers VIP',
  'fixed-draws-vip': 'Fixed Draws VIP',
  'fixed-cs-vip': 'Fixed CS VIP',
  'fixed-ht-ft-vip': 'HT/FT VIP',
  'tycoons-vip': "Tycoon's VIP",
};

function formatDateShort(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function VipRecapTeaserCard({
  compact = false,
  onUpgradeClick,
}: VipRecapTeaserCardProps) {
  const { t } = useLanguage();
  const [settled, setSettled] = useState<FootballMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [shareCardBundle, setShareCardBundle] = useState<StatusCardBundle | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    fetchFixtures('all', 'results', controller.signal, 'all')
      .then((res) => {
        setSettled(Array.isArray(res?.matches) ? res.matches : []);
      })
      .catch(() => {
        setSettled([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const recap = useMemo(() => {
    const vipSettled = settled.filter(
      (m) =>
        m.category &&
        m.category !== 'daily-free-tips' &&
        (m.prediction?.outcome === 'won' || m.prediction?.outcome === 'lost'),
    );
    const pool =
      vipSettled.length >= 2
        ? vipSettled
        : settled.filter(
            (m) => m.prediction?.outcome === 'won' || m.prediction?.outcome === 'lost',
          );
    const isVipOnly = vipSettled.length >= 2;
    const total = pool.length;
    const wins = pool.filter((m) => m.prediction?.outcome === 'won');
    const winRate = total > 0 ? Math.round((wins.length / total) * 100) : 0;
    const topWins = wins.slice(0, compact ? 3 : 4);
    return {
      isVipOnly,
      total,
      wonCount: wins.length,
      lostCount: total - wins.length,
      winRate,
      topWins,
    };
  }, [settled, compact]);

  if (loading) {
    return null;
  }

  if (recap.total === 0 || recap.topWins.length === 0) {
    return null;
  }

  const handleCopyWin = async (match: FootballMatch) => {
    try {
      const catLabel =
        (match.category && CATEGORY_LABELS[match.category]) || 'Verified Pick';
      await navigator.clipboard.writeText(formatWinningPickWhatsAppText(match, catLabel));
      setCopiedId(match.id);
      window.setTimeout(() => setCopiedId((p) => (p === match.id ? null : p)), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <section className="bg-[#1b1b1b] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-[#DDAA18]/20 border border-[#DDAA18]/60 flex items-center justify-center shrink-0">
            <Trophy className="w-4 h-4 text-[#DDAA18]" />
          </div>
          <div>
            <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[#DDAA18]">
              {t('recentWinsTitle')}
            </h3>
            <p className="text-[11px] text-white/60">
              {recap.isVipOnly
                ? 'Verified settled VIP room outcomes'
                : 'Verified settled prediction outcomes'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 rounded-full bg-[#43A842]/20 border border-[#43A842]/60 text-[#72E171] text-[11px] font-extrabold tabular-nums inline-flex items-center gap-1">
            <Flame className="w-3 h-3" />
            {recap.wonCount}W-{recap.lostCount}L ({recap.winRate}%)
          </span>
        </div>
      </div>

      <div className="space-y-2">
        {recap.topWins.map((m) => {
          const catLabel =
            (m.category && CATEGORY_LABELS[m.category]) || 'Verified Pick';
          const waText = encodeURIComponent(formatWinningPickWhatsAppText(m, catLabel));
          return (
            <div
              key={`${m.leagueCode}-${m.category ?? 'tip'}-${m.id}`}
              className="bg-[#101010] border border-white/10 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-1.5 text-[10px] font-bold">
                  <span className="px-1.5 py-0.5 rounded bg-[#DDAA18]/15 text-[#DDAA18] uppercase">
                    {catLabel}
                  </span>
                  <span className="text-white/50 truncate">
                    {m.leagueName} · {formatDateShort(m.date)}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs font-extrabold text-white">
                  <TeamLogo
                    src={m.home.team.logo}
                    alt={m.home.team.name}
                    sizeClass="w-4 h-4"
                  />
                  <span className="truncate">{m.home.team.shortName || m.home.team.name}</span>
                  <span className="text-[#43A842] tabular-nums px-1">
                    {m.home.score}-{m.away.score}
                  </span>
                  <TeamLogo
                    src={m.away.team.logo}
                    alt={m.away.team.name}
                    sizeClass="w-4 h-4"
                  />
                  <span className="truncate">{m.away.team.shortName || m.away.team.name}</span>
                </div>
                <p className="text-[11px] font-bold text-[#72E171]">
                  {m.prediction?.tip} @ {m.prediction?.odd} · WOON
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShareCardBundle(generateSingleWinStatusCard(m, catLabel))}
                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#25D366]/15 border border-[#25D366]/55 text-[#25D366] text-[10px] font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer hover:bg-[#25D366]/25"
                >
                  <Share2 className="w-3 h-3" />
                  Status
                </button>
                <button
                  type="button"
                  onClick={() => downloadWinningPickCardPng(m, catLabel)}
                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#292929] border border-[#DDAA18]/50 text-[#DDAA18] text-[10px] font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer hover:bg-[#333333]"
                >
                  <Download className="w-3 h-3" />
                  PNG
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyWin(m)}
                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#292929] border border-white/15 text-white/85 text-[10px] font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer hover:border-[#DDAA18]/50"
                >
                  {copiedId === m.id ? (
                    <Check className="w-3 h-3 text-[#43A842]" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  {copiedId === m.id ? t('copied') : t('copy')}
                </button>
                <a
                  href={`https://wa.me/?text=${waText}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Share winning card on WhatsApp"
                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#1f5c2d] text-white text-[10px] font-extrabold uppercase inline-flex items-center gap-1"
                >
                  <Send className="w-3 h-3" />
                  WA
                </a>
              </div>
            </div>
          );
        })}
      </div>

      {!APP_CONFIG.freeAccessMode && onUpgradeClick ? (
        <button
          type="button"
          onClick={onUpgradeClick}
          className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase inline-flex items-center justify-center gap-2 hover:bg-[#eab92e] transition cursor-pointer"
        >
          <Crown className="w-4 h-4" />
          {t('upgradeToVip')}
        </button>
      ) : null}
      <StatusShareCardModal
        bundle={shareCardBundle}
        onClose={() => setShareCardBundle(null)}
      />
    </section>
  );
}
