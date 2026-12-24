import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Crown,
  MessageCircle,
  Phone,
  RefreshCw,
  Send,
  Smartphone,
} from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { useAppAuth } from '../context/AppAuthContext';
import { useAppPublicConfig } from '../context/AppPublicConfigContext';
import {
  loadMyVipPaymentRequests,
  submitVipPaymentRequest,
  VIP_ALL_ACCESS_PLANS,
  type MobileMoneyNetwork,
  type VipPaymentRequestRecord,
  type VipPlanId,
} from '../services/cloudSyncService';
import { GoogleSignInButton } from './GoogleSignInButton';

interface VipWhatsAppCardProps {
  defaultTier?: string;
  compact?: boolean;
  allowExtendWhenActive?: boolean;
}

function formatUgx(amount: number): string {
  return `UGX ${Math.round(amount).toLocaleString()}`;
}

export function VipWhatsAppCard({
  defaultTier,
  compact = false,
  allowExtendWhenActive = false,
}: VipWhatsAppCardProps) {
  const { user, isAdmin, vipStatus, refreshVipStatus, signInWithGoogle } = useAppAuth();
  const { settings } = useAppPublicConfig();

  const [expanded, setExpanded] = useState(!compact);
  const [selectedPlanId, setSelectedPlanId] = useState<VipPlanId>('weekly');
  const [network, setNetwork] = useState<MobileMoneyNetwork>('mtn');
  const [payerPhone, setPayerPhone] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [notes, setNotes] = useState('');
  const [referralCodeUsed, setReferralCodeUsed] = useState(() => {
    try {
      const fromUrl = new URLSearchParams(window.location.search).get('ref');
      if (fromUrl) {
        const cleaned = fromUrl.trim().toUpperCase().replace(/[^A-Z0-9\-]/g, '').slice(0, 24);
        localStorage.setItem('ovobrian_ref_code', cleaned);
        return cleaned;
      }
      return localStorage.getItem('ovobrian_ref_code') || '';
    } catch {
      return '';
    }
  });
  const [copiedNumber, setCopiedNumber] = useState(false);

  const [authBusy, setAuthBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [myRequests, setMyRequests] = useState<VipPaymentRequestRecord[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);

  const plans = useMemo(
    () =>
      VIP_ALL_ACCESS_PLANS.map((plan) => {
        const ugx =
          plan.id === 'daily'
            ? settings.vipDailyUgx
            : plan.id === 'weekly'
              ? settings.vipWeeklyUgx
              : plan.id === 'monthly'
                ? settings.vipMonthlyUgx
                : settings.vipLifetimeUgx;
        return { ...plan, ugx };
      }),
    [
      settings.vipDailyUgx,
      settings.vipWeeklyUgx,
      settings.vipMonthlyUgx,
      settings.vipLifetimeUgx,
    ],
  );

  const selectedPlan = useMemo(
    () => plans.find((p) => p.id === selectedPlanId) ?? plans[1],
    [plans, selectedPlanId],
  );

  const receiverNumber =
    network === 'mtn' ? settings.mtnMomoNumber : settings.airtelMoneyNumber;
  const receiverAccountName =
    network === 'mtn' ? settings.mtnAccountName : settings.airtelAccountName;

  const loadMyRequests = useCallback(async () => {
    if (!user?.uid) {
      setMyRequests([]);
      return;
    }
    setLoadingRequests(true);
    try {
      const list = await loadMyVipPaymentRequests(user.uid);
      setMyRequests(list);
    } catch {
      // Non-blocking history load
    } finally {
      setLoadingRequests(false);
    }
  }, [user?.uid]);

  useEffect(() => {
    void loadMyRequests();
  }, [loadMyRequests]);

  if (APP_CONFIG.freeAccessMode || isAdmin) {
    return null;
  }

  if (vipStatus?.vipGranted && !allowExtendWhenActive) {
    return null;
  }

  const handleCopyNumber = async () => {
    try {
      await navigator.clipboard.writeText(receiverNumber);
      setCopiedNumber(true);
      window.setTimeout(() => setCopiedNumber(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setAuthBusy(true);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      setError(err?.message || 'Google sign-in failed. Please try again.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSubmitProof = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    setNotice(null);
    setSubmitting(true);

    try {
      const created = await submitVipPaymentRequest({
        uid: user.uid,
        userName: user.displayName || user.email?.split('@')[0] || 'Member',
        userEmail: user.email || '',
        planId: selectedPlan.id,
        planLabel: selectedPlan.label,
        durationDays: selectedPlan.durationDays,
        amountUgx: selectedPlan.ugx,
        network,
        payerPhone,
        transactionId,
        notes: notes || (defaultTier ? `Requested from ${defaultTier}` : ''),
        referralCodeUsed,
      });

      void (async () => {
        try {
          const idToken = await user.getIdToken();
          await fetch('/api/email/vip-payment-alert', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              requestId: created.id,
              userName: created.userName,
              planId: created.planId,
              planLabel: created.planLabel,
              durationDays: created.durationDays,
              amountUgx: created.amountUgx,
              network: created.network,
              payerPhone: created.payerPhone,
              transactionId: created.transactionId,
              notes: created.notes,
            }),
          });
        } catch {
          // Non-blocking: payment request is already saved in Firestore for admin review
        }
      })();

      setTransactionId('');
      setNotes('');
      setNotice(
        'Payment reference submitted! Admin has been notified and will verify your Mobile Money SMS to activate your All-Access VIP pass shortly.',
      );
      await Promise.all([loadMyRequests(), refreshVipStatus()]);
    } catch (err: any) {
      setError(err?.message || 'Could not submit payment reference. Check your details and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const whatsappHref = `${APP_CONFIG.supportWhatsAppUrl}?text=${encodeURIComponent(
    `Hello OVOBRIAN TECH FOOTBALL Admin, I need help activating ${selectedPlan.label} (${formatUgx(selectedPlan.ugx)}).${user?.email ? ` Account: ${user.email}` : ''}`,
  )}`;

  const latestPending = myRequests.find((r) => r.status === 'pending');

  return (
    <section className="bg-[#080808] border-[1.5px] border-[#DDAA18] rounded-2xl text-white shadow-sm overflow-hidden">
      <div className={compact ? 'p-3.5 space-y-2.5' : 'p-4 sm:p-5 space-y-4'}>
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-[#DDAA18] flex items-center justify-center shrink-0">
              <Crown className="w-5 h-5 text-[#080808]" />
            </span>
            <div className="min-w-0">
              <h3 className="text-[#DDAA18] font-extrabold text-xs sm:text-sm uppercase tracking-wider truncate">
                {vipStatus?.vipGranted
                  ? 'Extend All-Access VIP Pass'
                  : vipStatus?.isExpired
                    ? 'VIP Pass Expired · Renew All-Access'
                    : 'All-Access VIP Pass · MTN & Airtel'}
              </h3>
              <p className="text-[11px] text-white/75 truncate">
                Unlocks all 6 VIP rooms · Instant activation on admin approval
              </p>
            </div>
          </div>

          {compact ? (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <span>{expanded ? 'Hide Checkout' : 'Pay MoMo / Unlock'}</span>
              {expanded ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>
          ) : null}
        </div>

        {/* Compact Status Teaser when collapsed */}
        {compact && !expanded && latestPending ? (
          <div className="bg-[#181818] border border-[#DDAA18]/40 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
            <span className="text-[#DDAA18] font-bold inline-flex items-center gap-1.5 truncate">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              Pending approval: {latestPending.planLabel} · Tx {latestPending.transactionId}
            </span>
            <button
              type="button"
              onClick={() => void Promise.all([loadMyRequests(), refreshVipStatus()])}
              className="text-white/75 hover:text-white font-bold underline shrink-0 cursor-pointer"
            >
              Refresh
            </button>
          </div>
        ) : null}

        {expanded ? (
          <div className="space-y-4 pt-1">
            {/* Step 1: Plan Selector */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-extrabold uppercase tracking-wider text-[#DDAA18]">
                  1. Choose All-Access Pass
                </span>
                <span className="text-white/60">Covers every VIP category</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {plans.map((plan) => {
                  const active = selectedPlanId === plan.id;
                  return (
                    <button
                      key={plan.id}
                      type="button"
                      onClick={() => setSelectedPlanId(plan.id)}
                      className={`min-h-[72px] p-3 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between gap-1 ${
                        active
                          ? 'bg-[#DDAA18] text-[#080808] border-[#DDAA18]'
                          : 'bg-[#181818] text-white border-white/15 hover:border-[#DDAA18]/65'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-extrabold uppercase tracking-wide">
                          {plan.shortLabel}
                        </span>
                        {plan.id === 'weekly' ? (
                          <span
                            className={`text-[9px] font-extrabold uppercase ${
                              active ? 'text-[#080808]/80' : 'text-[#42B874]'
                            }`}
                          >
                            Popular
                          </span>
                        ) : plan.id === 'lifetime' ? (
                          <span
                            className={`text-[9px] font-extrabold uppercase ${
                              active ? 'text-[#080808]/85' : 'text-[#DDAA18]'
                            }`}
                          >
                            Forever
                          </span>
                        ) : null}
                      </div>
                      <p className="text-base font-extrabold tabular-nums">
                        {formatUgx(plan.ugx)}
                      </p>
                      <p
                        className={`text-[11px] leading-snug ${
                          active ? 'text-[#080808]/80 font-semibold' : 'text-white/65'
                        }`}
                      >
                        {plan.subtitle}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Step 2: Mobile Money Network & Copyable Number */}
            <div className="bg-[#181818] border border-white/15 rounded-xl p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#DDAA18]">
                  2. Send {formatUgx(selectedPlan.ugx)} via Mobile Money
                </span>
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: 'mtn', label: 'MTN MoMo' },
                      { id: 'airtel', label: 'Airtel Money' },
                    ] as const
                  ).map((net) => {
                    const active = network === net.id;
                    return (
                      <button
                        key={net.id}
                        type="button"
                        onClick={() => setNetwork(net.id)}
                        className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                          active
                            ? net.id === 'mtn'
                              ? 'bg-[#FFCC00] text-[#080808]'
                              : 'bg-[#E11D48] text-white'
                            : 'bg-[#080808] text-white/75 border border-white/15 hover:border-white/40'
                        }`}
                      >
                        {net.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="bg-[#080808] border border-[#DDAA18]/40 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] text-white/65">
                    {network === 'mtn' ? 'MTN MoMo Number' : 'Airtel Money Number'} ·{' '}
                    <span className="text-white/90 font-bold">{receiverAccountName}</span>
                  </p>
                  <p className="text-base sm:text-lg font-extrabold text-[#DDAA18] tabular-nums tracking-wide mt-0.5">
                    {receiverNumber}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void handleCopyNumber()}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#292929] border border-[#DDAA18]/60 text-[#DDAA18] text-xs font-extrabold uppercase inline-flex items-center gap-1.5 hover:bg-[#333] cursor-pointer shrink-0"
                >
                  {copiedNumber ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#42B874]" />
                      <span className="text-[#42B874]">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Number</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Step 3: Google Sign-In Gate OR Payment Proof Form */}
            {!user ? (
              <div className="bg-[#181818] border border-[#DDAA18]/60 rounded-xl p-4 space-y-3">
                <div className="space-y-1">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-[#DDAA18]">
                    3. Sign In to Submit Payment & Sync VIP
                  </p>
                  <p className="text-xs text-white/80 leading-relaxed">
                    Sign in with Google so your {selectedPlan.label} pass stays linked to your account across every device.
                  </p>
                </div>

                <GoogleSignInButton
                  onClick={() => void handleGoogleSignIn()}
                  busy={authBusy}
                  label="Sign in with Google to Continue"
                  subtext="Quick 1-tap sign-in before entering your Transaction ID"
                />

                {error ? (
                  <p className="text-red-300 bg-red-950/60 border border-red-500/50 rounded-xl p-2.5 text-xs">
                    {error}
                  </p>
                ) : null}
              </div>
            ) : (
              <form onSubmit={handleSubmitProof} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#DDAA18]">
                    3. Submit Mobile Money Transaction ID
                  </span>
                  <span className="text-[11px] text-white/65 truncate">
                    Account: {user.email || user.displayName}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="vip-payer-phone"
                      className="block text-[11px] font-bold text-white/80 mb-1"
                    >
                      Mobile Money Phone Used
                    </label>
                    <div className="relative">
                      <Smartphone className="w-4 h-4 text-[#DDAA18] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="vip-payer-phone"
                        type="tel"
                        required
                        minLength={6}
                        maxLength={32}
                        value={payerPhone}
                        onChange={(e) => setPayerPhone(e.target.value)}
                        placeholder="e.g. 0772123456"
                        className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-[#181818] border border-white/20 text-white text-sm focus:outline-none focus:border-[#DDAA18]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="vip-tx-id"
                      className="block text-[11px] font-bold text-white/80 mb-1"
                    >
                      Transaction ID / Reference
                    </label>
                    <input
                      id="vip-tx-id"
                      type="text"
                      required
                      minLength={4}
                      maxLength={64}
                      value={transactionId}
                      onChange={(e) => setTransactionId(e.target.value)}
                      placeholder="e.g. 29481057312"
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[#181818] border border-white/20 text-white text-sm font-mono focus:outline-none focus:border-[#DDAA18]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="vip-pay-notes"
                      className="block text-[11px] font-bold text-white/80 mb-1"
                    >
                      Optional Note (Sender Name on MoMo)
                    </label>
                    <input
                      id="vip-pay-notes"
                      type="text"
                      maxLength={240}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Optional sender name if different"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#181818] border border-white/20 text-white text-xs focus:outline-none focus:border-[#DDAA18]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="vip-ref-code"
                      className="block text-[11px] font-bold text-white/80 mb-1"
                    >
                      Friend Referral Code (Optional)
                    </label>
                    <input
                      id="vip-ref-code"
                      type="text"
                      maxLength={24}
                      value={referralCodeUsed}
                      onChange={(e) => setReferralCodeUsed(e.target.value.toUpperCase())}
                      placeholder="e.g. REF-K4M92A"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#181818] border border-white/20 text-white text-xs font-mono uppercase focus:outline-none focus:border-[#DDAA18]"
                    />
                    <p className="text-[10px] text-white/55 mt-0.5">
                      Friend earns +{settings.referralBonusDays} bonus VIP day{settings.referralBonusDays === 1 ? '' : 's'} on approval
                    </p>
                  </div>
                </div>

                {error ? (
                  <div className="bg-red-950/60 border border-red-500/60 rounded-xl p-3 text-xs text-red-200 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                ) : null}

                {notice ? (
                  <div className="bg-[#112416] border border-[#42B874] rounded-xl p-3 text-xs text-[#42B874] flex items-start gap-2 font-semibold">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{notice}</span>
                  </div>
                ) : null}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#42B874] hover:brightness-110 text-[#080808] font-extrabold text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
                >
                  <Send className="w-4 h-4" />
                  <span>
                    {submitting
                      ? 'Submitting Proof...'
                      : `Submit ${selectedPlan.shortLabel} Payment (${formatUgx(selectedPlan.ugx)})`}
                  </span>
                </button>
              </form>
            )}

            {/* User's Submitted Payment Requests */}
            {user && myRequests.length > 0 ? (
              <div className="pt-3 border-t border-white/10 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-white/75">
                    Your Payment Requests ({myRequests.length})
                  </span>
                  <button
                    type="button"
                    disabled={loadingRequests}
                    onClick={() => void Promise.all([loadMyRequests(), refreshVipStatus()])}
                    className="text-[11px] font-bold text-[#DDAA18] inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingRequests ? 'animate-spin' : ''}`} />
                    <span>Check Status</span>
                  </button>
                </div>

                <div className="space-y-1.5">
                  {myRequests.slice(0, 4).map((req) => (
                    <div
                      key={req.id}
                      className="bg-[#181818] border border-white/10 rounded-xl px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="font-bold text-white truncate">
                          {req.planLabel} · {formatUgx(req.amountUgx)}
                        </p>
                        <p className="text-[11px] text-white/60 font-mono truncate">
                          {req.network.toUpperCase()} · {req.payerPhone} · Tx {req.transactionId}
                        </p>
                        {req.adminNote ? (
                          <p className="text-[11px] text-white/80">{req.adminNote}</p>
                        ) : null}
                      </div>

                      <span
                        className={`text-[11px] font-extrabold uppercase shrink-0 ${
                          req.status === 'approved'
                            ? 'text-[#42B874]'
                            : req.status === 'rejected'
                              ? 'text-red-400'
                              : 'text-[#DDAA18]'
                        }`}
                      >
                        {req.status === 'approved'
                          ? 'Approved'
                          : req.status === 'rejected'
                            ? 'Declined'
                            : 'Pending Check'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Optional Support Fallback */}
            <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/65">
              <span>Need help with Mobile Money?</span>
              <div className="flex items-center gap-3">
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#42B874] font-bold inline-flex items-center gap-1 hover:underline"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WhatsApp Desk</span>
                </a>
                <a
                  href={`tel:${APP_CONFIG.supportPhone}`}
                  className="text-[#DDAA18] font-bold inline-flex items-center gap-1 hover:underline tabular-nums"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>{APP_CONFIG.supportPhone}</span>
                </a>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
