import { useEffect, useState } from 'react';
import { Clock, Crown, Infinity as InfinityIcon } from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { useAppAuth } from '../context/AppAuthContext';
import { computeVipCountdownParts } from '../services/cloudSyncService';

interface VipLiveCountdownTimerProps {
  variant: 'card' | 'sticky-bar';
  onExtend?: () => void;
}

export function VipLiveCountdownTimer({ variant, onExtend }: VipLiveCountdownTimerProps) {
  const { user, isAdmin, vipStatus, refreshVipStatus } = useAppAuth();
  const [nowMs, setNowMs] = useState(() => Date.now());

  const expiresAtIso = vipStatus?.vipExpiresAtIso || '';
  const isActive = !APP_CONFIG.freeAccessMode && Boolean(user && !isAdmin && vipStatus?.vipGranted);
  const isLifetime = isActive && !expiresAtIso.trim();

  useEffect(() => {
    if (!isActive || isLifetime) return;
    setNowMs(Date.now());
    const targetMs = Date.parse(expiresAtIso);
    if (!Number.isFinite(targetMs)) return;

    const tick = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= targetMs) {
        window.clearInterval(tick);
        void refreshVipStatus();
      }
    }, 1000);

    return () => window.clearInterval(tick);
  }, [isActive, isLifetime, expiresAtIso, refreshVipStatus]);

  if (!isActive) return null;

  const parts = computeVipCountdownParts(expiresAtIso, nowMs);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const isUrgent = !parts.isLifetime && parts.remainingMs <= 24 * 3_600_000;

  if (variant === 'sticky-bar') {
    return (
      <div
        role="timer"
        aria-live="off"
        className={`sticky top-[56px] sm:top-[64px] z-30 w-full border-b px-3.5 py-2 flex items-center justify-between gap-2 text-xs backdrop-blur-sm ${
          parts.isLifetime
            ? 'bg-[#080808]/95 border-[#DDAA18]/70 text-[#DDAA18]'
            : isUrgent
              ? 'bg-[#1a1103]/95 border-[#FFA81D] text-[#FFA81D]'
              : 'bg-[#080808]/95 border-[#42B874]/60 text-white'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {parts.isLifetime ? (
            <InfinityIcon className="w-4 h-4 text-[#DDAA18] shrink-0" />
          ) : (
            <Clock
              className={`w-4 h-4 shrink-0 ${isUrgent ? 'text-[#FFA81D]' : 'text-[#42B874]'}`}
            />
          )}
          <span className="font-extrabold uppercase tracking-wider text-[10px] sm:text-[11px] truncate">
            {parts.isLifetime ? 'All-Access VIP Active' : isUrgent ? 'VIP Ending Soon' : 'VIP Time Left'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {parts.isLifetime ? (
            <span className="font-extrabold text-[11px] sm:text-xs text-[#DDAA18] inline-flex items-center gap-1 whitespace-nowrap">
              <Crown className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">Lifetime</span>
              <span className="hidden sm:inline">Lifetime · Never expires</span>
            </span>
          ) : (
            <span className="font-mono font-extrabold text-[11px] sm:text-xs tabular-nums tracking-wide">
              {parts.formatted}
            </span>
          )}

          {!parts.isLifetime && isUrgent && onExtend ? (
            <button
              type="button"
              onClick={onExtend}
              className="px-2.5 py-1 rounded-lg bg-[#DDAA18] text-[#080808] font-extrabold text-[10px] uppercase cursor-pointer hover:brightness-110"
            >
              Renew
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  // 'card' variant for Account page active VIP card
  if (parts.isLifetime) {
    return (
      <div className="w-full rounded-xl bg-[#181818] border border-[#DDAA18]/60 px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[#DDAA18]">
          <InfinityIcon className="w-4 h-4 shrink-0" />
          <span className="text-[11px] font-extrabold uppercase tracking-wider">
            Lifetime Pass
          </span>
        </div>
        <span className="text-xs font-extrabold text-[#42B874]">
          Permanent · Never expires
        </span>
      </div>
    );
  }

  const units = [
    { label: 'Days', value: pad2(parts.days) },
    { label: 'Hrs', value: pad2(parts.hours) },
    { label: 'Min', value: pad2(parts.minutes) },
    { label: 'Sec', value: pad2(parts.seconds) },
  ];

  return (
    <div
      role="timer"
      aria-live="off"
      className={`w-full rounded-xl border px-3 py-2.5 space-y-2 ${
        isUrgent
          ? 'bg-[#1a1103] border-[#FFA81D]'
          : 'bg-[#181818] border-[#42B874]/60'
      }`}
    >
      <div className="flex items-center justify-between gap-2 text-[10px] font-extrabold uppercase tracking-wider">
        <span
          className={`inline-flex items-center gap-1.5 ${
            isUrgent ? 'text-[#FFA81D]' : 'text-[#42B874]'
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          <span>{isUrgent ? 'Expiring Soon · Live Countdown' : 'Time Remaining'}</span>
        </span>
        <span className="text-white/60 tabular-nums">
          Ends {new Date(expiresAtIso).toLocaleString()}
        </span>
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        {units.map((u) => (
          <div
            key={u.label}
            className="bg-[#080808] border border-white/10 rounded-lg py-1.5 text-center"
          >
            <p
              className={`font-mono font-extrabold text-base sm:text-lg leading-none tabular-nums ${
                isUrgent ? 'text-[#FFA81D]' : 'text-[#DDAA18]'
              }`}
            >
              {u.value}
            </p>
            <p className="text-[9px] font-bold uppercase text-white/55 mt-1">{u.label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
