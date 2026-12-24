import { useState } from 'react';
import { Clock, Crown, X } from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { useAppAuth } from '../context/AppAuthContext';
import {
  computeVipRemainingText,
  isVipExpiringWithinHours,
} from '../services/cloudSyncService';

interface VipRenewalBannerProps {
  onRenew: () => void;
  compact?: boolean;
}

export function VipRenewalBanner({ onRenew, compact = false }: VipRenewalBannerProps) {
  const { user, isAdmin, vipStatus } = useAppAuth();
  const [dismissedForExpiry, setDismissedForExpiry] = useState<string | null>(null);

  if (APP_CONFIG.freeAccessMode) return null;
  if (!user || isAdmin || !vipStatus?.vipGranted) return null;
  if (!isVipExpiringWithinHours(vipStatus.vipGranted, vipStatus.vipExpiresAtIso, 24)) {
    return null;
  }
  if (dismissedForExpiry === vipStatus.vipExpiresAtIso) return null;

  const remaining = computeVipRemainingText(vipStatus.vipExpiresAtIso);

  return (
    <div
      role="status"
      className={`${compact ? 'mb-3' : ''} rounded-2xl border-[1.5px] border-[#FFA81D] bg-[#080808] text-white px-3.5 py-3 flex flex-wrap items-center justify-between gap-2.5 shadow-sm`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <span className="w-8 h-8 rounded-xl bg-[#FFA81D] text-[#080808] flex items-center justify-center shrink-0 mt-0.5">
          <Clock className="w-4 h-4" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#FFA81D]">
            All-Access VIP Expiring Soon
          </p>
          <p className="text-xs text-white/90 leading-snug mt-0.5 tabular-nums">
            {remaining} — renew early to stack days with zero interruption.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onRenew}
          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-[11px] uppercase inline-flex items-center gap-1.5 cursor-pointer hover:brightness-110 transition"
        >
          <Crown className="w-3.5 h-3.5" />
          <span>Renew Pass</span>
        </button>
        <button
          type="button"
          aria-label="Dismiss renewal reminder"
          onClick={() => setDismissedForExpiry(vipStatus.vipExpiresAtIso)}
          className="min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
