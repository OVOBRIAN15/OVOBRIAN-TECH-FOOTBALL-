import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Megaphone,
  RefreshCw,
  Send,
  Sparkles,
} from 'lucide-react';
import { useAppPublicConfig } from '../../context/AppPublicConfigContext';
import { fetchFixtures } from '../../services/footballApi';
import type { FootballMatch } from '../../types/football';

type PostMode = 'daily-free' | 'vip-recap' | 'promo-checkout' | 'combo';
type PlatformFormat = 'whatsapp' | 'telegram';

export function AdminPostGeneratorPanel() {
  const { settings, siteContent } = useAppPublicConfig();

  const [mode, setMode] = useState<PostMode>('daily-free');
  const [platform, setPlatform] = useState<PlatformFormat>('whatsapp');
  const [promoCode, setPromoCode] = useState('');
  const [promoDiscount, setPromoDiscount] = useState('20');
  const [customText, setCustomText] = useState('');
  const [hasManualEdit, setHasManualEdit] = useState(false);

  const [upcoming, setUpcoming] = useState<FootballMatch[]>([]);
  const [settled, setSettled] = useState<FootballMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  const loadData = useCallback(() => {
    setLoading(true);
    Promise.all([
      fetchFixtures('all', 'tips', undefined, 'daily-free-tips').catch(() => ({ matches: [] })),
      fetchFixtures('all', 'results', undefined, 'all').catch(() => ({ matches: [] })),
    ])
      .then(([upRes, resRes]) => {
        setUpcoming(
          Array.isArray(upRes?.matches)
            ? upRes.matches.filter((m) => m.status?.state !== 'post')
            : [],
        );
        setSettled(Array.isArray(resRes?.matches) ? resRes.matches : []);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const generatedPost = useMemo(() => {
    const b = (s: string) => (platform === 'whatsapp' ? `*${s}*` : s);
    const todayStr = new Date().toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    });

    const topUpcoming = [...upcoming]
      .sort((a, bMatch) => (bMatch.prediction?.confidence ?? 0) - (a.prediction?.confidence ?? 0))
      .slice(0, 5);

    const wins = settled.filter((m) => m.prediction?.outcome === 'won');
    const losses = settled.filter((m) => m.prediction?.outcome === 'lost');
    const winRate =
      wins.length + losses.length > 0
        ? Math.round((wins.length / (wins.length + losses.length)) * 100)
        : 0;

    const header = `${b(siteContent.brandName)}\n${todayStr}`;
    const footer = [
      '',
      `VIP Upgrade: Open the app -> Upgrade & Checkout`,
      `MTN MoMo: ${settings.mtnMomoNumber} (${settings.mtnAccountName})`,
      `Airtel Money: ${settings.airtelMoneyNumber} (${settings.airtelAccountName})`,
      settings.telegramHandle ? `Telegram: ${settings.telegramHandle}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    if (mode === 'daily-free') {
      const lines =
        topUpcoming.length > 0
          ? topUpcoming.map(
              (m, i) =>
                `${i + 1}. ${m.home.team.shortName || m.home.team.name} vs ${m.away.team.shortName || m.away.team.name} (${m.leagueName})\n   Pick: ${b(m.prediction?.tip || '1X')} @ ${m.prediction?.odd || '1.50'} (${Math.round(m.prediction?.confidence ?? 60)}%)`,
            )
          : ['No upcoming matches loaded right now. Check the app for fresh fixtures.'];

      return `${header}\n${b("TODAY'S FREE TOP PICKS")}\n\n${lines.join('\n\n')}\n${footer}`;
    }

    if (mode === 'vip-recap') {
      const winLines =
        wins.slice(0, 5).length > 0
          ? wins
              .slice(0, 5)
              .map(
                (m) =>
                  `- ${m.home.team.shortName || m.home.team.name} ${m.home.score}-${m.away.score} ${m.away.team.shortName || m.away.team.name}: ${m.prediction?.tip} @ ${m.prediction?.odd} [WON]`,
              )
          : ['- Recent settled matches will appear here once finished.'];

      return [
        header,
        b('VERIFIED RESULTS RECAP'),
        `Record: ${wins.length}W - ${losses.length}L (${winRate}% win rate)`,
        '',
        ...winLines,
        footer,
      ].join('\n');
    }

    if (mode === 'promo-checkout') {
      const cleanCode = promoCode.trim().toUpperCase();
      const promoLine = cleanCode
        ? `\nUse promo code ${b(cleanCode)} for ${promoDiscount || '10'}% OFF your VIP pass!`
        : '';
      return [
        header,
        b('ALL-ACCESS VIP PASS — 6 ROOMS UNLOCKED'),
        '10+ Sure Odds | Highstakers | Fixed Draws | Exact Score | HT/FT | Tycoons VIP',
        '',
        `Daily: UGX ${Math.round(settings.vipDailyUgx).toLocaleString()}`,
        `Weekly: UGX ${Math.round(settings.vipWeeklyUgx).toLocaleString()}`,
        `Monthly: UGX ${Math.round(settings.vipMonthlyUgx).toLocaleString()}`,
        `Lifetime: UGX ${Math.round(settings.vipLifetimeUgx).toLocaleString()}`,
        promoLine,
        footer,
      ]
        .filter(Boolean)
        .join('\n');
    }

    // combo mode
    const shortFree = topUpcoming.slice(0, 3).map(
      (m, i) =>
        `${i + 1}. ${m.home.team.shortName || m.home.team.name} vs ${m.away.team.shortName || m.away.team.name} — ${m.prediction?.tip} @ ${m.prediction?.odd}`,
    );
    const shortWins = wins.slice(0, 3).map(
      (m) =>
        `WON: ${m.home.team.shortName || m.home.team.name} ${m.home.score}-${m.away.score} ${m.away.team.shortName || m.away.team.name} (${m.prediction?.tip})`,
    );
    return [
      header,
      b('MATCHDAY UPDATE & TOP PICKS'),
      wins.length + losses.length > 0
        ? `Recent Form: ${wins.length}W-${losses.length}L (${winRate}%)`
        : '',
      '',
      ...(shortWins.length > 0 ? [b('Recent Hits:'), ...shortWins, ''] : []),
      ...(shortFree.length > 0 ? [b("Today's Best Free Picks:"), ...shortFree] : []),
      footer,
    ]
      .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
      .join('\n');
  }, [
    mode,
    platform,
    promoCode,
    promoDiscount,
    upcoming,
    settled,
    settings,
    siteContent.brandName,
  ]);

  useEffect(() => {
    if (!hasManualEdit) {
      setCustomText(generatedPost);
    }
  }, [generatedPost, hasManualEdit]);

  const activePostText = hasManualEdit ? customText : generatedPost;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activePostText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-[#292929] border-[1.5px] border-[#DDAA18]/70 rounded-2xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-[#DDAA18] flex items-center justify-center shrink-0">
              <Megaphone className="w-4 h-4 text-[#080808]" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-white">
                WhatsApp &amp; Telegram Post Generator
              </h3>
              <p className="text-[11px] text-white/65">
                Auto-fills today&apos;s real picks, settled results, promo code &amp; MoMo details
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setHasManualEdit(false);
              loadData();
            }}
            className="min-h-[36px] px-3 py-1 rounded-xl bg-[#141414] border border-[#DDAA18]/50 text-[#DDAA18] text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Data
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {(
            [
              { id: 'daily-free', label: 'Daily Free Tips' },
              { id: 'vip-recap', label: 'Results Recap' },
              { id: 'promo-checkout', label: 'VIP Promo Post' },
              { id: 'combo', label: 'Combo Broadcast' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMode(item.id);
                setHasManualEdit(false);
              }}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                mode === item.id
                  ? 'bg-[#DDAA18] text-[#080808] border-[#DDAA18]'
                  : 'bg-[#141414] text-white/80 border-white/10 hover:border-[#DDAA18]/50'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 bg-[#141414] p-1 rounded-xl">
            {(
              [
                { id: 'whatsapp', label: 'WhatsApp Format' },
                { id: 'telegram', label: 'Telegram Format' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setPlatform(p.id);
                  setHasManualEdit(false);
                }}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                  platform === p.id
                    ? 'bg-[#DDAA18] text-[#080808]'
                    : 'text-white/70 hover:text-white'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {mode === 'promo-checkout' ? (
            <div className="flex items-center gap-2">
              <input
                type="text"
                maxLength={24}
                value={promoCode}
                onChange={(e) => {
                  setPromoCode(e.target.value.toUpperCase());
                  setHasManualEdit(false);
                }}
                placeholder="Promo code (e.g. OVO20)"
                className="min-h-[36px] px-2.5 rounded-lg bg-[#141414] border border-white/15 text-xs text-white uppercase focus:outline-none focus:border-[#DDAA18] w-40"
              />
              <input
                type="number"
                min={1}
                max={90}
                value={promoDiscount}
                onChange={(e) => {
                  setPromoDiscount(e.target.value);
                  setHasManualEdit(false);
                }}
                placeholder="%"
                className="min-h-[36px] px-2.5 rounded-lg bg-[#141414] border border-white/15 text-xs text-white w-16 tabular-nums focus:outline-none focus:border-[#DDAA18]"
              />
            </div>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-white/60">
            <span className="inline-flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-[#DDAA18]" />
              Preview (you can edit before posting)
            </span>
            {hasManualEdit ? (
              <button
                type="button"
                onClick={() => setHasManualEdit(false)}
                className="text-[#DDAA18] hover:underline cursor-pointer"
              >
                Reset to auto-draft
              </button>
            ) : null}
          </div>
          <textarea
            rows={12}
            value={activePostText}
            onChange={(e) => {
              setHasManualEdit(true);
              setCustomText(e.target.value);
            }}
            className="w-full p-3.5 rounded-xl bg-[#101010] border border-[#DDAA18]/40 text-xs text-white leading-relaxed font-mono focus:outline-none focus:border-[#DDAA18]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase inline-flex items-center justify-center gap-2 cursor-pointer hover:bg-[#eab92e]"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copied!' : 'Copy Post'}
          </button>

          <a
            href={`https://wa.me/?text=${encodeURIComponent(activePostText)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1f5c2d] border border-[#43A842]/70 text-white font-extrabold text-xs uppercase inline-flex items-center justify-center gap-2 hover:bg-[#267037]"
          >
            <Send className="w-4 h-4" />
            Post on WhatsApp
          </a>

          <a
            href={`https://t.me/share/url?url=${encodeURIComponent(settings.telegramUrl || 'https://t.me/ovobriantechfootball')}&text=${encodeURIComponent(activePostText)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#164b69] border border-sky-400/60 text-white font-extrabold text-xs uppercase inline-flex items-center justify-center gap-2 hover:bg-[#1c5e82]"
          >
            <Send className="w-4 h-4" />
            Share to Telegram
          </a>
        </div>
      </div>
    </div>
  );
}
