import { useEffect, useState } from 'react';
import { Check, Copy, Crown, Gift, MessageCircle, Sparkles, X } from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { useAppAuth } from '../context/AppAuthContext';
import { useAppPublicConfig } from '../context/AppPublicConfigContext';
import { buildWelcomeWhatsAppText, buildWhatsAppUrl } from '../utils/whatsappMessaging';

interface FirstSignInWelcomeModalProps {
  onOpenAccount: () => void;
}

export function FirstSignInWelcomeModal({ onOpenAccount }: FirstSignInWelcomeModalProps) {
  const { user, isAdmin, vipStatus } = useAppAuth();
  const { settings } = useAppPublicConfig();
  const [open, setOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (!user || isAdmin) {
      setOpen(false);
      return;
    }
    const storageKey = `ovobrian_welcome_shown_${user.uid}`;
    try {
      if (localStorage.getItem(storageKey) === '1') {
        setOpen(false);
        return;
      }
      const createdAtMs = Date.parse(user.metadata?.creationTime || '');
      const isNewAccount =
        Number.isFinite(createdAtMs) && Date.now() - createdAtMs <= 24 * 3_600_000;
      if (isNewAccount) {
        setOpen(true);
      }
    } catch {
      // Ignore storage access errors
    }
  }, [user, isAdmin]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!open || !user) return null;

  const displayName = user.displayName || user.email?.split('@')[0] || 'Member';
  const refCode = vipStatus?.referralCode || '';

  const handleDismiss = () => {
    try {
      localStorage.setItem(`ovobrian_welcome_shown_${user.uid}`, '1');
    } catch {
      // Ignore storage error
    }
    setOpen(false);
  };

  const handleCopyCode = async () => {
    if (!refCode) return;
    try {
      await navigator.clipboard.writeText(refCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const supportWaUrl = buildWhatsAppUrl(
    APP_CONFIG.supportPhone,
    buildWelcomeWhatsAppText({
      userName: displayName,
      referralCode: refCode,
      vipDailyUgx: settings.vipDailyUgx,
      vipWeeklyUgx: settings.vipWeeklyUgx,
      vipMonthlyUgx: settings.vipMonthlyUgx,
      vipLifetimeUgx: settings.vipLifetimeUgx,
    }),
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-modal-title"
      className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md bg-[#181818] border-2 border-[#DDAA18] rounded-2xl p-5 text-white shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-[#DDAA18] text-[#080808] flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#DDAA18]">
                {APP_CONFIG.brandName}
              </p>
              <h2 id="welcome-modal-title" className="text-base font-extrabold text-white truncate">
                Welcome, {displayName}!
              </h2>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close welcome message"
            onClick={handleDismiss}
            className="min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-white/85 leading-relaxed">
          Your account is active with cloud sync, daily football tips, live match tracking, and saved slips across devices.
        </p>

        {refCode ? (
          <div className="bg-[#080808] border border-[#42B874]/60 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-extrabold uppercase text-[#42B874] inline-flex items-center gap-1">
                <Gift className="w-3 h-3" />
                <span>Your Referral Code</span>
              </p>
              <p className="text-sm font-mono font-extrabold text-white mt-0.5">{refCode}</p>
              <p className="text-[10px] text-white/60">
                {APP_CONFIG.freeAccessMode
                  ? 'Invite friends to join OVOBRIAN TECH FOOTBALL for free.'
                  : `Share with friends to earn +${settings.referralBonusDays} bonus VIP day${settings.referralBonusDays === 1 ? '' : 's'} per upgrade.`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="min-h-[34px] px-3 py-1 rounded-lg bg-[#292929] border border-[#42B874]/60 text-[#42B874] text-[11px] font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedCode ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        ) : null}

        {!APP_CONFIG.freeAccessMode ? (
          <div className="bg-[#080808] border border-[#DDAA18]/40 rounded-xl p-3 space-y-1.5">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#DDAA18]">
              All-Access VIP Passes (All 6 Rooms)
            </p>
            <div className="grid grid-cols-2 gap-1.5 text-[11px] tabular-nums">
              <span className="text-white/80">Daily (24h): <strong className="text-white">UGX {settings.vipDailyUgx.toLocaleString()}</strong></span>
              <span className="text-white/80">Weekly (7d): <strong className="text-white">UGX {settings.vipWeeklyUgx.toLocaleString()}</strong></span>
              <span className="text-white/80">Monthly (30d): <strong className="text-white">UGX {settings.vipMonthlyUgx.toLocaleString()}</strong></span>
              <span className="text-white/80">Lifetime: <strong className="text-[#DDAA18]">UGX {settings.vipLifetimeUgx.toLocaleString()}</strong></span>
            </div>
          </div>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              handleDismiss();
              onOpenAccount();
            }}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase inline-flex items-center justify-center gap-1.5 cursor-pointer hover:brightness-110"
          >
            {APP_CONFIG.freeAccessMode ? (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Start Exploring</span>
              </>
            ) : (
              <>
                <Crown className="w-4 h-4" />
                <span>View VIP Passes</span>
              </>
            )}
          </button>

          <a
            href={supportWaUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleDismiss}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#25D366] text-[#080808] font-extrabold text-xs uppercase inline-flex items-center justify-center gap-1.5 hover:brightness-110"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Say Hi on WhatsApp</span>
          </a>
        </div>
      </div>
    </div>
  );
}
