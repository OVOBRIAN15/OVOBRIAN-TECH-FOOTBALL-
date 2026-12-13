import { useState } from 'react';
import { Check, Copy, Layers, ShieldCheck, Trash2, X } from 'lucide-react';
import { useAppPublicConfig } from '../context/AppPublicConfigContext';
import { useBetSlip } from '../context/BetSlipContext';

const QUICK_STAKES = [5, 10, 25, 50, 100];

export function BetSlipDrawer({ hideFloatingBar }: { hideFloatingBar?: boolean }) {
  const { siteContent } = useAppPublicConfig();
  const {
    items,
    stake,
    isOpen,
    combinedOdds,
    potentialReturn,
    openSlip,
    closeSlip,
    removeSelection,
    clearSlip,
    setStake,
  } = useBetSlip();
  const [copied, setCopied] = useState(false);

  if (!siteContent.betSlipEnabled) return null;

  const avgConfidence =
    items.length > 0
      ? Math.round(items.reduce((sum, it) => sum + (it.confidence || 70), 0) / items.length)
      : 0;

  const handleCopySlip = async () => {
    if (items.length === 0) return;
    const lines = [
      `${siteContent.brandName} — CUSTOM SLIP`,
      ...items.map(
        (it, idx) =>
          `${idx + 1}. ${it.homeName} vs ${it.awayName} (${it.categoryLabel}) -> ${it.tip} @ ${it.odd} [${it.confidence}% Conf]`,
      ),
      `Combined Odds: ${combinedOdds.toFixed(2)}`,
      `Stake: ${stake} | Est. Return: ${potentialReturn.toFixed(2)}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  return (
    <>
      {!hideFloatingBar && items.length > 0 && !isOpen ? (
        <div className="fixed bottom-4 inset-x-0 z-40 px-4 pointer-events-none">
          <div className="max-w-md mx-auto pointer-events-auto">
            <button
              type="button"
              onClick={openSlip}
              className="w-full bg-[#080808] border-2 border-[#DDAA18] text-white rounded-full px-4 py-2.5 shadow-2xl flex items-center justify-between gap-3 hover:brightness-110 active:scale-[0.99] transition cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-7 h-7 rounded-full bg-[#DDAA18] text-[#080808] font-extrabold text-xs flex items-center justify-center shrink-0 tabular-nums">
                  {items.length}
                </span>
                <div className="text-left min-w-0">
                  <p className="text-xs font-extrabold text-[#DDAA18] uppercase tracking-wide truncate">
                    Custom Slip
                  </p>
                  <p className="text-[11px] text-white/75 truncate tabular-nums">
                    Avg {avgConfidence}% Confidence
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="px-3 py-1 rounded-full bg-[#FFA81D] text-white font-extrabold text-xs tabular-nums">
                  Total: {combinedOdds.toFixed(2)}
                </span>
                <span className="text-xs font-extrabold text-[#DDAA18] uppercase">
                  View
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
          aria-label="Custom Accumulator Slip"
        >
          <div className="w-full max-w-lg bg-[#141414] border-t-2 sm:border-2 border-[#DDAA18] rounded-t-3xl sm:rounded-2xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-3.5 bg-[#080808] border-b border-[#DDAA18]/40 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Layers className="w-5 h-5 text-[#DDAA18]" />
                <div>
                  <h2 className="text-sm font-extrabold text-[#DDAA18] uppercase tracking-wider">
                    Custom Accumulator Slip
                  </h2>
                  <p className="text-[11px] text-white/70">
                    {items.length} {items.length === 1 ? 'selection' : 'selections'} · Avg {avgConfidence}% confidence
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeSlip}
                aria-label="Close slip"
                className="min-w-[38px] min-h-[38px] rounded-xl text-white/75 hover:text-white hover:bg-[#292929] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
              {items.length === 0 ? (
                <div className="bg-[#292929] rounded-2xl p-6 text-center space-y-2">
                  <p className="text-sm font-extrabold text-[#DDAA18]">Your Custom Slip Is Empty</p>
                  <p className="text-xs text-white/75">
                    Tap <span className="font-bold text-white">+ Slip</span> on any upcoming tip card across Daily Free Tips or VIP tiers to calculate combined accumulator odds.
                  </p>
                </div>
              ) : (
                items.map((item) => (
                  <div
                    key={item.key}
                    className="bg-white text-[#111827] rounded-2xl p-3 space-y-2 shadow-xs"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-gray-500 font-semibold">
                      <span className="truncate uppercase">
                        {item.leagueName} · {item.categoryLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeSelection(item.key)}
                        aria-label={`Remove ${item.homeName} vs ${item.awayName}`}
                        className="text-gray-400 hover:text-red-600 p-1 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <p className="font-extrabold text-sm leading-tight">
                      {item.homeName} <span className="text-gray-400 font-semibold">vs</span>{' '}
                      {item.awayName}
                    </p>

                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="inline-flex items-center bg-[#43A842] text-white font-bold text-xs px-3 py-1 rounded-full">
                          {item.tip}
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
                ))
              )}
            </div>

            {items.length > 0 ? (
              <div className="p-4 bg-[#080808] border-t border-[#DDAA18]/40 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-bold text-white/75 uppercase">Stake Amount</span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {QUICK_STAKES.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setStake(preset)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-extrabold cursor-pointer transition ${
                          stake === preset
                            ? 'bg-[#DDAA18] text-[#080808]'
                            : 'bg-[#292929] text-white/80 hover:text-white'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={stake || ''}
                      onChange={(e) => setStake(parseFloat(e.target.value) || 0)}
                      aria-label="Custom stake amount"
                      className="w-20 px-2.5 py-1 rounded-lg bg-[#292929] border border-[#DDAA18]/50 text-white text-xs font-extrabold text-right focus:outline-none focus:border-[#DDAA18] tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 bg-[#292929] rounded-xl p-3">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-white/65 font-bold">
                      Combined Odds
                    </p>
                    <p className="text-lg font-extrabold text-[#FFA81D] tabular-nums">
                      {combinedOdds.toFixed(2)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] uppercase tracking-wider text-white/65 font-bold">
                      Est. Return
                    </p>
                    <p className="text-lg font-extrabold text-[#43A842] tabular-nums">
                      {potentialReturn.toFixed(2)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopySlip()}
                    className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase tracking-wider inline-flex items-center justify-center gap-1.5 hover:brightness-110 transition cursor-pointer"
                  >
                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{copied ? 'Slip Copied!' : 'Copy Slip Summary'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={clearSlip}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#292929] border border-white/15 text-white/85 font-bold text-xs uppercase hover:bg-red-950/60 hover:text-red-300 transition cursor-pointer"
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
