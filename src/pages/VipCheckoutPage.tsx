import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Clock,
  Copy,
  Crown,
  Image as ImageIcon,
  MessageCircle,
  PhoneCall,
  ShieldCheck,
  Tag,
  Trash2,
} from 'lucide-react';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { SectionHeading } from '../components/SectionHeading';
import { VipLiveCountdownTimer } from '../components/VipLiveCountdownTimer';
import { VipRecapTeaserCard } from '../components/VipRecapTeaserCard';
import { APP_CONFIG } from '../config/appConfig';
import { useAppAuth } from '../context/AppAuthContext';
import { useAppPublicConfig } from '../context/AppPublicConfigContext';
import {
  submitVipPaymentRequest,
  subscribeMyVipPaymentRequests,
  validatePromoCode,
  VIP_ALL_ACCESS_PLANS,
  type MobileMoneyNetwork,
  type PromoCodeRecord,
  type VipPaymentRequestRecord,
  type VipPlanId,
} from '../services/cloudSyncService';
import type { PageRoute } from '../types/football';
import { parseUgandaMomoSms } from '../utils/momoSmsParser';
import { buildWhatsAppUrl } from '../utils/whatsappMessaging';

interface VipCheckoutPageProps {
  onNavigate: (route: PageRoute) => void;
}

function formatUgx(amount: number): string {
  return `UGX ${Math.round(amount).toLocaleString()}`;
}

export function VipCheckoutPage({ onNavigate }: VipCheckoutPageProps) {
  const { user, vipStatus, refreshVipStatus, signInWithGoogle } = useAppAuth();
  const { settings } = useAppPublicConfig();

  const [selectedPlanId, setSelectedPlanId] = useState<VipPlanId>('weekly');
  const [network, setNetwork] = useState<MobileMoneyNetwork>('mtn');
  const [payerPhone, setPayerPhone] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [notes, setNotes] = useState('');
  const [smsText, setSmsText] = useState('');
  const [smsFeedback, setSmsFeedback] = useState<string | null>(null);

  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<PromoCodeRecord | null>(null);
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoMsg, setPromoMsg] = useState<{ ok: boolean; text: string } | null>(null);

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

  const [screenshotPreview, setScreenshotPreview] = useState<string | null>(null);
  const [screenshotRef, setScreenshotRef] = useState<string>('');
  const [screenshotName, setScreenshotName] = useState<string>('');

  const [copiedField, setCopiedField] = useState<'number' | 'amount' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [myRequests, setMyRequests] = useState<VipPaymentRequestRecord[]>([]);

  // Real-time live approval status listener for signed-in user
  useEffect(() => {
    if (!user?.uid) {
      setMyRequests([]);
      return;
    }
    let prevLatestStatus: string | null = null;
    const unsub = subscribeMyVipPaymentRequests(user.uid, (items) => {
      setMyRequests(items);
      const latestStatus = items[0]?.status ?? null;
      if (prevLatestStatus === 'pending' && latestStatus === 'approved') {
        void refreshVipStatus();
      }
      prevLatestStatus = latestStatus;
    });
    return unsub;
  }, [user?.uid, refreshVipStatus]);

  // Clean up object URL preview
  useEffect(() => {
    return () => {
      if (screenshotPreview) URL.revokeObjectURL(screenshotPreview);
    };
  }, [screenshotPreview]);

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

  const finalAmountUgx = useMemo(() => {
    if (!appliedPromo) return selectedPlan.ugx;
    const discounted = Math.round(selectedPlan.ugx * (1 - appliedPromo.discountPercent / 100));
    return Math.max(1000, discounted);
  }, [selectedPlan.ugx, appliedPromo]);

  const receiverNumber =
    network === 'mtn' ? settings.mtnMomoNumber : settings.airtelMoneyNumber;
  const receiverAccountName =
    network === 'mtn' ? settings.mtnAccountName : settings.airtelAccountName;
  const ussdCode = network === 'mtn' ? '*165*3#' : '*185*9#';
  const ussdHref = network === 'mtn' ? 'tel:*165*3%23' : 'tel:*185*9%23';

  const latestRequest = myRequests[0] ?? null;

  const handleCopy = async (value: string, field: 'number' | 'amount') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleApplyPromo = async () => {
    setPromoMsg(null);
    setAppliedPromo(null);
    const clean = promoInput.trim();
    if (!clean) return;
    setPromoBusy(true);
    try {
      const found = await validatePromoCode(clean);
      if (!found) {
        setPromoMsg({ ok: false, text: 'Code not found or expired.' });
      } else {
        setAppliedPromo(found);
        setPromoMsg({
          ok: true,
          text: `${found.code} applied — ${found.discountPercent}% off!`,
        });
      }
    } finally {
      setPromoBusy(false);
    }
  };

  const handleParseSms = () => {
    const parsed = parseUgandaMomoSms(smsText);
    const parts: string[] = [];
    if (parsed.transactionId) {
      setTransactionId(parsed.transactionId);
      parts.push(`TX ID: ${parsed.transactionId}`);
    }
    if (parsed.phone) {
      setPayerPhone(parsed.phone);
      parts.push(`Phone: ${parsed.phone}`);
    }
    if (parsed.network) {
      setNetwork(parsed.network);
      parts.push(`Network: ${parsed.network.toUpperCase()}`);
    }
    if (parsed.amountUgx) {
      parts.push(`Amount seen: UGX ${parsed.amountUgx.toLocaleString()}`);
    }
    if (parts.length > 0) {
      setSmsFeedback(`Auto-filled ${parts.join(' · ')}`);
    } else {
      setSmsFeedback('Could not detect a Transaction ID. Please copy it manually from your SMS.');
    }
  };

  const handleScreenshotSelected = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please pick an image screenshot (PNG, JPG, or WebP).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Screenshot must be under 10 MB.');
      return;
    }
    if (screenshotPreview) URL.revokeObjectURL(screenshotPreview);
    const url = URL.createObjectURL(file);
    const refTag = `IMG-${Date.now().toString(36).toUpperCase().slice(-6)}`;
    setScreenshotPreview(url);
    setScreenshotRef(refTag);
    setScreenshotName(file.name);
    setError(null);
  };

  const clearScreenshot = () => {
    if (screenshotPreview) URL.revokeObjectURL(screenshotPreview);
    setScreenshotPreview(null);
    setScreenshotRef('');
    setScreenshotName('');
  };

  const notifyAdminByEmail = async (created: VipPaymentRequestRecord) => {
    if (!user) return;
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
      // Non-blocking alert
    }
  };

  const handleSubmitManualProof = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    setNotice(null);
    setSubmitting(true);

    try {
      const composedNotes = [
        notes.trim(),
        appliedPromo ? `Promo: ${appliedPromo.code} (-${appliedPromo.discountPercent}%)` : '',
        screenshotRef ? `Receipt Screenshot Ref: ${screenshotRef}` : '',
      ]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 240);

      const created = await submitVipPaymentRequest({
        uid: user.uid,
        userName: user.displayName || user.email?.split('@')[0] || 'Member',
        userEmail: user.email || '',
        planId: selectedPlan.id,
        planLabel: selectedPlan.label,
        durationDays: selectedPlan.durationDays,
        amountUgx: finalAmountUgx,
        network,
        payerPhone,
        transactionId,
        notes: composedNotes,
        referralCodeUsed,
      });

      void notifyAdminByEmail(created);

      setTransactionId('');
      setNotes('');
      setSmsText('');
      setSmsFeedback(null);
      clearScreenshot();
      setNotice(
        `Payment proof (${created.transactionId}) submitted! Track your approval status live below.`,
      );
    } catch (err: any) {
      setError(err?.message || 'Could not submit payment proof.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignIn = async () => {
    setError(null);
    setAuthBusy(true);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      setError(err?.message || 'Google sign-in failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const whatsappReceiptUrl = buildWhatsAppUrl(
    settings.mtnMomoNumber,
    `Hello ${APP_CONFIG.brandName}, I just paid ${formatUgx(finalAmountUgx)} for ${selectedPlan.label} (${network.toUpperCase()}). ${
      transactionId ? `TX ID: ${transactionId}. ` : ''
    }${screenshotRef ? `Screenshot Ref: ${screenshotRef}. ` : ''}Account: ${user?.email || 'Guest'}.`,
  );

  if (APP_CONFIG.freeAccessMode) {
    return (
      <div className="space-y-4 max-w-2xl mx-auto">
        <SectionHeading title="Free Access" />
        <div className="bg-[#181818] border-2 border-[#DDAA18] rounded-2xl p-6 text-center space-y-3 shadow-md">
          <div className="w-12 h-12 rounded-2xl bg-[#42B874] text-[#080808] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h2 className="text-white font-extrabold text-lg">
            Everything Is Free Right Now
          </h2>
          <p className="text-white/80 text-xs sm:text-sm max-w-md mx-auto leading-relaxed">
            All prediction rooms, match analytics, correct scores, and daily tips on{' '}
            <span className="text-[#DDAA18] font-bold">{APP_CONFIG.brandName}</span> are currently unlocked for everyone with no payment required.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('daily-free-tips')}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase tracking-wider cursor-pointer hover:brightness-110"
            >
              Open Daily Tips
            </button>
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[#292929] border border-white/15 text-white font-extrabold text-xs uppercase tracking-wider cursor-pointer hover:border-[#DDAA18]/60"
            >
              Back Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-3xl mx-auto">
      <SectionHeading title="Upgrade & Checkout" />

      {/* Active VIP notice / countdown */}
      {vipStatus?.vipGranted ? (
        <div className="space-y-2.5">
          <VipLiveCountdownTimer variant="card" />
          <p className="text-xs text-white/75 text-center">
            You can extend your current All-Access VIP pass below anytime—extra days stack onto your remaining time.
          </p>
        </div>
      ) : null}

      <VipRecapTeaserCard compact />

      {/* Live Pending-Approval Progress Tracker */}
      {latestRequest ? (
        <section className="bg-[#141414] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {latestRequest.status === 'approved' ? (
                <CheckCircle2 className="w-4 h-4 text-[#42B874]" />
              ) : latestRequest.status === 'rejected' ? (
                <AlertCircle className="w-4 h-4 text-red-400" />
              ) : (
                <Clock className="w-4 h-4 text-[#DDAA18]" />
              )}
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-white">
                Latest Payment Status · {latestRequest.planLabel}
              </h2>
            </div>
            <span className="font-mono text-[11px] text-[#DDAA18] font-bold">
              {latestRequest.transactionId}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center text-[11px] font-bold">
            <div className="rounded-xl p-2 bg-[#42B874]/20 border border-[#42B874]/60 text-[#42B874]">
              1. Submitted
            </div>
            <div
              className={`rounded-xl p-2 border ${
                latestRequest.status === 'approved'
                  ? 'bg-[#42B874]/20 border-[#42B874]/60 text-[#42B874]'
                  : latestRequest.status === 'rejected'
                    ? 'bg-red-950/60 border-red-500/60 text-red-300'
                    : 'bg-[#DDAA18]/20 border-[#DDAA18] text-[#DDAA18]'
              }`}
            >
              {latestRequest.status === 'rejected' ? '2. Needs Fix' : '2. Reviewing'}
            </div>
            <div
              className={`rounded-xl p-2 border ${
                latestRequest.status === 'approved'
                  ? 'bg-[#42B874] border-[#42B874] text-[#080808]'
                  : 'bg-[#080808] border-white/15 text-white/45'
              }`}
            >
              3. VIP Unlocked
            </div>
          </div>

          <p className="text-xs text-white/75 leading-snug">
            {latestRequest.status === 'approved'
              ? 'Your VIP pass is active! All 6 VIP rooms are now unlocked.'
              : latestRequest.status === 'rejected'
                ? latestRequest.adminNote || 'Payment reference could not be verified. Please resubmit below.'
                : 'This page updates automatically the moment your payment is approved—no need to refresh.'}
          </p>

          {latestRequest.status === 'approved' ? (
            <button
              type="button"
              onClick={() => onNavigate('sure-odds-vip')}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#42B874] text-[#080808] font-extrabold text-xs uppercase cursor-pointer"
            >
              Open VIP Rooms →
            </button>
          ) : null}
        </section>
      ) : null}

      {/* Step 1: Plan Selection + Promo Code */}
      <section className="bg-[#292929] border-[1.5px] border-[#DDAA18]/70 rounded-2xl p-4 space-y-3.5">
        <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
          <Crown className="w-4 h-4" />
          <span>Step 1 · Choose All-Access VIP Pass</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {plans.map((plan) => {
            const active = plan.id === selectedPlanId;
            return (
              <button
                key={plan.id}
                type="button"
                onClick={() => setSelectedPlanId(plan.id)}
                className={`text-left rounded-xl p-3 border-[1.5px] transition cursor-pointer ${
                  active
                    ? 'bg-[#080808] border-[#DDAA18] shadow-md'
                    : 'bg-[#181818] border-white/15 hover:border-white/35'
                }`}
              >
                <p className="text-[11px] font-extrabold text-white/80 uppercase">
                  {plan.id === 'lifetime' ? 'Lifetime' : plan.label.split(' ')[0]}
                </p>
                <p className="text-sm sm:text-base font-extrabold text-[#DDAA18] tabular-nums mt-0.5">
                  {formatUgx(plan.ugx)}
                </p>
                <p className="text-[10px] text-white/55 mt-0.5">
                  {plan.durationDays === 0
                    ? 'Never expires'
                    : `${plan.durationDays} day${plan.durationDays === 1 ? '' : 's'} timer`}
                </p>
              </button>
            );
          })}
        </div>

        {/* Promo / Coupon Code */}
        <div className="pt-2 border-t border-white/10 space-y-2">
          <label
            htmlFor="checkout-promo"
            className="text-[11px] font-extrabold uppercase text-white/75 inline-flex items-center gap-1.5"
          >
            <Tag className="w-3.5 h-3.5 text-[#DDAA18]" />
            <span>Promo / Discount Code (Optional)</span>
          </label>
          <div className="flex gap-2">
            <input
              id="checkout-promo"
              type="text"
              value={promoInput}
              onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
              placeholder="e.g. SAVE10"
              className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#080808] border border-white/20 text-white text-xs font-mono uppercase"
            />
            <button
              type="button"
              disabled={promoBusy || !promoInput.trim()}
              onClick={() => void handleApplyPromo()}
              className="min-h-[40px] px-4 rounded-xl bg-[#DDAA18] text-[#080808] text-xs font-extrabold uppercase cursor-pointer disabled:opacity-50"
            >
              {promoBusy ? 'Checking...' : 'Apply'}
            </button>
          </div>
          {promoMsg ? (
            <p className={`text-[11px] font-bold ${promoMsg.ok ? 'text-[#42B874]' : 'text-red-300'}`}>
              {promoMsg.text}
            </p>
          ) : null}
          {appliedPromo ? (
            <div className="flex items-center justify-between text-xs bg-[#42B874]/15 border border-[#42B874]/45 rounded-xl px-3 py-2">
              <span className="text-[#42B874] font-bold tabular-nums">
                Total after {appliedPromo.discountPercent}% off: {formatUgx(finalAmountUgx)}
              </span>
              <button
                type="button"
                onClick={() => {
                  setAppliedPromo(null);
                  setPromoMsg(null);
                }}
                className="text-[11px] font-bold text-white/70 hover:text-white underline cursor-pointer"
              >
                Remove
              </button>
            </div>
          ) : null}
        </div>
      </section>

      {/* Not Signed In Gate */}
      {!user ? (
        <section className="bg-[#292929] border border-[#DDAA18]/60 rounded-2xl p-5 text-center space-y-3">
          <ShieldCheck className="w-8 h-8 text-[#DDAA18] mx-auto" />
          <div>
            <p className="text-white font-extrabold text-sm">Sign In to Complete Your Checkout</p>
            <p className="text-white/70 text-xs mt-0.5">
              Your VIP pass and live countdown timer attach directly to your account.
            </p>
          </div>
          <div className="max-w-xs mx-auto">
            <GoogleSignInButton
              label={authBusy ? 'Signing in...' : 'Sign in with Google'}
              busy={authBusy}
              onClick={() => void handleSignIn()}
            />
          </div>
        </section>
      ) : (
        /* Guided 3-Step MTN MoMo / Airtel Money Checkout */
        <form onSubmit={(e) => void handleSubmitManualProof(e)} className="space-y-4">
          {/* Step 2: Send Money */}
          <section className="bg-[#292929] border border-[#DDAA18]/60 rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
              <PhoneCall className="w-4 h-4" />
              <span>Step 2 · Send {formatUgx(finalAmountUgx)}</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(['mtn', 'airtel'] as const).map((net) => (
                <button
                  key={net}
                  type="button"
                  onClick={() => setNetwork(net)}
                  className={`min-h-[42px] rounded-xl text-xs font-extrabold uppercase cursor-pointer border ${
                    network === net
                      ? net === 'mtn'
                        ? 'bg-[#DDAA18] text-[#080808] border-[#DDAA18]'
                        : 'bg-red-600 text-white border-red-500'
                      : 'bg-[#080808] text-white/75 border-white/15'
                  }`}
                >
                  {net === 'mtn' ? 'MTN MoMo' : 'Airtel Money'}
                </button>
              ))}
            </div>

            <div className="bg-[#080808] border border-white/15 rounded-xl p-3.5 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold uppercase text-white/55">
                    Send To ({receiverAccountName})
                  </p>
                  <p className="font-mono text-base font-extrabold text-[#DDAA18] tracking-wide">
                    {receiverNumber}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy(receiverNumber, 'number')}
                  className="min-h-[34px] px-3 rounded-lg bg-[#292929] border border-[#DDAA18]/50 text-[#DDAA18] text-[11px] font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedField === 'number' ? <Check className="w-3.5 h-3.5 text-[#42B874]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedField === 'number' ? 'Copied' : 'Copy Number'}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                <div>
                  <p className="text-[10px] font-bold uppercase text-white/55">Exact Amount</p>
                  <p className="font-mono text-sm font-extrabold text-[#42B874] tabular-nums">
                    {formatUgx(finalAmountUgx)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopy(String(finalAmountUgx), 'amount')}
                    className="min-h-[34px] px-3 rounded-lg bg-[#292929] border border-white/20 text-white text-[11px] font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedField === 'amount' ? <Check className="w-3.5 h-3.5 text-[#42B874]" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedField === 'amount' ? 'Copied' : 'Amount'}</span>
                  </button>
                  <a
                    href={ussdHref}
                    className="min-h-[34px] px-3 rounded-lg bg-[#42B874] text-[#080808] text-[11px] font-extrabold uppercase inline-flex items-center gap-1"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    <span>Dial {ussdCode}</span>
                  </a>
                </div>
              </div>
            </div>
          </section>

          {/* Step 3: SMS Auto-Fill, Receipt Helper & Confirm */}
          <section className="bg-[#292929] border border-[#DDAA18]/60 rounded-2xl p-4 space-y-3.5">
            <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
              <ClipboardPaste className="w-4 h-4" />
              <span>Step 3 · Confirm Payment Inside App</span>
            </div>

            {/* SMS Paste Auto-Fill */}
            <div className="bg-[#080808] border border-white/15 rounded-xl p-3 space-y-2">
              <label
                htmlFor="checkout-sms"
                className="text-[11px] font-extrabold uppercase text-[#42B874] block"
              >
                Quick Auto-Fill: Paste Confirmation SMS (Optional)
              </label>
              <textarea
                id="checkout-sms"
                rows={2}
                value={smsText}
                onChange={(e) => setSmsText(e.target.value)}
                placeholder="Paste your MTN MoMo or Airtel Money SMS here to auto-fill Transaction ID and phone..."
                className="w-full px-3 py-2 rounded-lg bg-[#181818] border border-white/15 text-white text-xs resize-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={!smsText.trim()}
                  onClick={handleParseSms}
                  className="min-h-[32px] px-3 rounded-lg bg-[#42B874] text-[#080808] text-[11px] font-extrabold uppercase cursor-pointer disabled:opacity-50"
                >
                  Auto-Fill Details
                </button>
                {smsFeedback ? (
                  <span className="text-[11px] font-bold text-[#DDAA18]">{smsFeedback}</span>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 text-xs">
                <span className="font-bold text-white/80">Your MoMo / Airtel Phone *</span>
                <input
                  type="tel"
                  required
                  value={payerPhone}
                  onChange={(e) => setPayerPhone(e.target.value)}
                  placeholder="0770 123 456"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#080808] border border-white/20 text-white text-xs"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-bold text-white/80">Transaction ID / Reference *</span>
                <input
                  type="text"
                  required
                  value={transactionId}
                  onChange={(e) => setTransactionId(e.target.value.toUpperCase())}
                  placeholder="e.g. 24019283746"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#080808] border border-white/20 text-white font-mono text-xs uppercase"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 text-xs">
                <span className="font-bold text-white/80">Referral Code (Optional)</span>
                <input
                  type="text"
                  value={referralCodeUsed}
                  onChange={(e) => setReferralCodeUsed(e.target.value.toUpperCase())}
                  placeholder="REF-XXXXXX"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#080808] border border-white/20 text-white font-mono text-xs uppercase"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-bold text-white/80">Extra Note (Optional)</span>
                <input
                  type="text"
                  maxLength={140}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Registered name if different"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#080808] border border-white/20 text-white text-xs"
                />
              </label>
            </div>

            {/* Screenshot Receipt Helper */}
            <div className="bg-[#080808] border border-white/15 rounded-xl p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="min-h-[34px] px-3 py-1 rounded-lg bg-[#292929] border border-white/20 text-white text-[11px] font-bold uppercase inline-flex items-center gap-1.5 cursor-pointer hover:border-[#DDAA18]">
                  <ImageIcon className="w-3.5 h-3.5 text-[#DDAA18]" />
                  <span>{screenshotRef ? 'Change Screenshot' : 'Attach Screenshot Ref'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleScreenshotSelected}
                    className="hidden"
                  />
                </label>
                <a
                  href={whatsappReceiptUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-[#25D366] text-[#080808] text-[11px] font-extrabold uppercase inline-flex items-center gap-1"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Send on WhatsApp</span>
                </a>
              </div>

              {screenshotPreview ? (
                <div className="flex items-center gap-3 pt-1">
                  <img
                    src={screenshotPreview}
                    alt="Payment screenshot preview"
                    className="w-16 h-16 object-cover rounded-lg border border-[#DDAA18]/60 shrink-0"
                  />
                  <div className="min-w-0 flex-1 text-xs">
                    <p className="text-white font-bold truncate">{screenshotName}</p>
                    <p className="text-[#42B874] font-mono text-[11px]">
                      Ref tag attached: {screenshotRef}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={clearScreenshot}
                    aria-label="Remove screenshot"
                    className="min-w-[32px] min-h-[32px] rounded-lg bg-red-950/60 text-red-300 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <p className="text-[11px] text-white/55">
                  Preview a payment screenshot locally to attach a receipt reference tag to your submission. You can also send the full image directly on WhatsApp.
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-sm uppercase tracking-wide hover:brightness-110 transition cursor-pointer disabled:opacity-60"
            >
              {submitting
                ? 'Submitting Payment Proof...'
                : `Submit ${formatUgx(finalAmountUgx)} Payment Proof`}
            </button>
          </section>
        </form>
      )}

      {error ? (
        <div className="bg-red-950/60 border border-red-500/60 rounded-xl p-3 text-xs text-red-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      ) : null}

      {notice ? (
        <div className="bg-[#163623] border border-[#42B874] rounded-xl p-3 text-xs text-[#E7FBEF] flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#42B874] shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      ) : null}

      {/* Past Payment History */}
      {myRequests.length > 0 ? (
        <section className="bg-[#292929] border border-white/15 rounded-2xl p-4 space-y-2.5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-white/80">
            Your Recent Payment Submissions
          </h3>
          <div className="space-y-2">
            {myRequests.slice(0, 5).map((r) => (
              <div
                key={r.id}
                className="bg-[#080808] border border-white/10 rounded-xl px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="text-white font-bold truncate">
                    {r.planLabel} · {formatUgx(r.amountUgx)}
                  </p>
                  <p className="text-[11px] text-white/55 font-mono truncate">
                    {r.network.toUpperCase()} · {r.transactionId}
                  </p>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                    r.status === 'approved'
                      ? 'bg-[#42B874] text-[#080808]'
                      : r.status === 'rejected'
                        ? 'bg-red-900/70 text-red-200'
                        : 'bg-[#DDAA18]/20 text-[#DDAA18]'
                  }`}
                >
                  {r.status}
                </span>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
