import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Download,
  Edit3,
  Gift,
  MessageCircle,
  MessageSquare,
  RefreshCw,
  Save,
  Search,
  Send,
  Shield,
  ShieldOff,
  Smartphone,
  Tag,
  Trash2,
  TrendingUp,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { APP_CONFIG } from '../../config/appConfig';
import { useAppPublicConfig } from '../../context/AppPublicConfigContext';
import {
  adminAddFirestoreAdmin,
  adminApproveVipPaymentRequest,
  adminDeclineVipPaymentRequest,
  adminDeleteConversation,
  adminDeleteMemberAccount,
  adminDeletePromoCode,
  adminDeleteReferralLeaderboardEntry,
  adminDeleteVipPaymentRequest,
  adminLoadMemberConversations,
  adminRemoveFirestoreAdmin,
  adminReplyToConversation,
  adminSaveNotification,
  adminSavePromoCode,
  adminSetMemberVipStatus,
  adminSyncReferralLeaderboard,
  adminUpdateMemberAccount,
  computeVipRemainingText,
  isVipExpiringWithinHours,
  isVipPassActive,
  loadAllFirestoreAdmins,
  loadAllMemberAccountsForAdmin,
  loadAllPromoCodesForAdmin,
  loadAllVipPaymentRequestsForAdmin,
  loadReferralLeaderboard,
  type AdminRoleRecord,
  type MemberAccountRecord,
  type PromoCodeRecord,
  type ReferralLeaderboardRecord,
  type VipPaymentRequestRecord,
} from '../../services/cloudSyncService';
import type { LocalConversation } from '../../services/localGuestStore';
import { exportMembersCsv, exportPaymentsCsv } from '../../utils/adminExport';
import {
  buildApprovalReceiptWhatsAppText,
  buildRenewalNudgeWhatsAppText,
  buildWelcomeWhatsAppText,
  buildWhatsAppUrl,
} from '../../utils/whatsappMessaging';

interface AdminMembersPanelProps {
  user: User;
  adminToken: string;
  feedbackCount: number;
  deletionCount: number;
  onPendingPaymentsCountChange?: (count: number) => void;
}

export function AdminMembersPanel({
  user,
  adminToken,
  feedbackCount,
  deletionCount,
  onPendingPaymentsCountChange,
}: AdminMembersPanelProps) {
  const { settings } = useAppPublicConfig();
  const [members, setMembers] = useState<MemberAccountRecord[]>([]);
  const [vipRequests, setVipRequests] = useState<VipPaymentRequestRecord[]>([]);
  const [leaderboard, setLeaderboard] = useState<ReferralLeaderboardRecord[]>([]);
  const [paymentFilter, setPaymentFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [paymentNetworkFilter, setPaymentNetworkFilter] = useState<'all' | 'mtn' | 'airtel'>('all');
  const [paymentDateFilter, setPaymentDateFilter] = useState<'all' | 'today' | '7d' | '30d'>('all');
  const [paymentSearch, setPaymentSearch] = useState('');
  const [paymentNoteDrafts, setPaymentNoteDrafts] = useState<Record<string, string>>({});
  const [busyPaymentId, setBusyPaymentId] = useState<string | null>(null);
  const [nudgedUids, setNudgedUids] = useState<Set<string>>(() => new Set());
  const [busyNudgeUid, setBusyNudgeUid] = useState<string | null>(null);
  const [copiedTxId, setCopiedTxId] = useState<string | null>(null);
  const [manualVipDays, setManualVipDays] = useState<number>(7);
  const [bulkExtendDays, setBulkExtendDays] = useState<number>(1);
  const [bulkBusy, setBulkBusy] = useState<'nudge' | 'extend' | null>(null);
  const [removingLbUid, setRemovingLbUid] = useState<string | null>(null);
  const [promoCodes, setPromoCodes] = useState<PromoCodeRecord[]>([]);
  const [newPromoCode, setNewPromoCode] = useState('');
  const [newPromoDiscount, setNewPromoDiscount] = useState<number>(10);
  const [newPromoNote, setNewPromoNote] = useState('');
  const [savingPromo, setSavingPromo] = useState(false);
  const [busyPromoCode, setBusyPromoCode] = useState<string | null>(null);

  const [firestoreAdmins, setFirestoreAdmins] = useState<AdminRoleRecord[]>([]);
  const [serverCoAdmins, setServerCoAdmins] = useState<Array<{ uid: string; email: string }>>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [lastApprovedWa, setLastApprovedWa] = useState<{
    userName: string;
    url: string;
  } | null>(null);

  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [syncingLeaderboard, setSyncingLeaderboard] = useState(false);

  // Full member edit mode
  const [editingMemberUid, setEditingMemberUid] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editVip, setEditVip] = useState(false);
  const [editNote, setEditNote] = useState('');
  const [editVipDays, setEditVipDays] = useState<number>(7);

  // Member assistant chat inspection & direct admin reply
  const [inspectingUid, setInspectingUid] = useState<string | null>(null);
  const [memberConvs, setMemberConvs] = useState<LocalConversation[]>([]);
  const [loadingConvs, setLoadingConvs] = useState(false);
  const [convReplyDrafts, setConvReplyDrafts] = useState<Record<string, string>>({});

  const loadMembersAndAdmins = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const idToken = await user.getIdToken();
      const [memberList, fsAdmins, paymentList, lbList, promoList, serverRes] = await Promise.all([
        loadAllMemberAccountsForAdmin(),
        loadAllFirestoreAdmins(),
        loadAllVipPaymentRequestsForAdmin().catch(() => [] as VipPaymentRequestRecord[]),
        loadReferralLeaderboard(50).catch(() => [] as ReferralLeaderboardRecord[]),
        loadAllPromoCodesForAdmin().catch(() => [] as PromoCodeRecord[]),
        fetch('/api/admin/co-admins', {
          headers: {
            Authorization: `Bearer ${idToken}`,
            'X-Admin-Session': adminToken,
          },
        })
          .then((r) => r.json())
          .catch(() => ({ coAdmins: [] })),
      ]);

      setMembers(memberList);
      setFirestoreAdmins(fsAdmins);
      setVipRequests(paymentList);
      setLeaderboard(lbList);
      setPromoCodes(promoList);
      onPendingPaymentsCountChange?.(
        paymentList.filter((r) => r.status === 'pending').length,
      );
      setServerCoAdmins(Array.isArray(serverRes?.coAdmins) ? serverRes.coAdmins : []);

      const nextNotes: Record<string, string> = {};
      for (const m of memberList) {
        nextNotes[m.uid] = m.vipTierNote || '';
      }
      setNoteDrafts(nextNotes);
    } catch (err: any) {
      setError(err?.message || 'Could not load member accounts.');
    } finally {
      setLoading(false);
    }
  }, [user, adminToken, onPendingPaymentsCountChange]);

  useEffect(() => {
    void loadMembersAndAdmins();
  }, [loadMembersAndAdmins]);

  const adminUidSet = useMemo(() => {
    const s = new Set<string>();
    for (const a of firestoreAdmins) s.add(a.uid);
    for (const a of serverCoAdmins) s.add(a.uid);
    return s;
  }, [firestoreAdmins, serverCoAdmins]);

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.displayName.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.uid.toLowerCase().includes(q),
    );
  }, [members, search]);

  const pendingRequests = useMemo(
    () => vipRequests.filter((r) => r.status === 'pending'),
    [vipRequests],
  );

  const visibleVipRequests = useMemo(() => {
    const q = paymentSearch.trim().toLowerCase();
    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayMs = startOfToday.getTime();
    const weekMs = now - 7 * 86_400_000;
    const monthMs = now - 30 * 86_400_000;

    return vipRequests.filter((r) => {
      if (paymentFilter !== 'all' && r.status !== paymentFilter) return false;
      if (paymentNetworkFilter !== 'all' && r.network !== paymentNetworkFilter) return false;
      if (paymentDateFilter !== 'all') {
        const ts = Date.parse(r.updatedAtIso || r.createdAtIso || '');
        if (!Number.isFinite(ts)) return false;
        if (paymentDateFilter === 'today' && ts < todayMs) return false;
        if (paymentDateFilter === '7d' && ts < weekMs) return false;
        if (paymentDateFilter === '30d' && ts < monthMs) return false;
      }
      if (q) {
        const hay = `${r.userName} ${r.userEmail} ${r.payerPhone} ${r.transactionId} ${r.planLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [vipRequests, paymentFilter, paymentNetworkFilter, paymentDateFilter, paymentSearch]);

  const activeTimedVipMembers = useMemo(
    () =>
      members.filter(
        (m) =>
          isVipPassActive(m.vipGranted, m.vipExpiresAtIso) &&
          Boolean(String(m.vipExpiresAtIso || '').trim()),
      ),
    [members],
  );

  const vipCount = useMemo(
    () => members.filter((m) => isVipPassActive(m.vipGranted, m.vipExpiresAtIso)).length,
    [members],
  );

  const expiringSoonMembers = useMemo(
    () =>
      members
        .filter((m) => isVipExpiringWithinHours(m.vipGranted, m.vipExpiresAtIso, 48))
        .sort((a, b) => Date.parse(a.vipExpiresAtIso) - Date.parse(b.vipExpiresAtIso)),
    [members],
  );

  const latestPhoneByUid = useMemo(() => {
    const map = new Map<string, string>();
    for (const req of vipRequests) {
      if (req.uid && req.payerPhone && !map.has(req.uid)) {
        map.set(req.uid, req.payerPhone);
      }
    }
    return map;
  }, [vipRequests]);

  const revenueStats = useMemo(() => {
    const approved = vipRequests.filter((r) => r.status === 'approved');
    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayMs = startOfToday.getTime();
    const weekAgoMs = now - 7 * 86_400_000;
    const monthAgoMs = now - 30 * 86_400_000;

    let todayUgx = 0;
    let weekUgx = 0;
    let monthUgx = 0;
    let allTimeUgx = 0;
    let mtnUgx = 0;
    let mtnCount = 0;
    let airtelUgx = 0;
    let airtelCount = 0;
    const byPlan = {
      daily: { count: 0, ugx: 0 },
      weekly: { count: 0, ugx: 0 },
      monthly: { count: 0, ugx: 0 },
      lifetime: { count: 0, ugx: 0 },
    };

    for (const r of approved) {
      const amount = Number(r.amountUgx || 0);
      const ts = Date.parse(r.updatedAtIso || r.createdAtIso || '');
      allTimeUgx += amount;
      if (Number.isFinite(ts)) {
        if (ts >= todayMs) todayUgx += amount;
        if (ts >= weekAgoMs) weekUgx += amount;
        if (ts >= monthAgoMs) monthUgx += amount;
      }
      if (r.network === 'airtel') {
        airtelUgx += amount;
        airtelCount += 1;
      } else {
        mtnUgx += amount;
        mtnCount += 1;
      }
      const bucket = byPlan[r.planId] ?? byPlan.weekly;
      bucket.count += 1;
      bucket.ugx += amount;
    }

    return {
      approvedCount: approved.length,
      todayUgx,
      weekUgx,
      monthUgx,
      allTimeUgx,
      mtnUgx,
      mtnCount,
      airtelUgx,
      airtelCount,
      byPlan,
    };
  }, [vipRequests]);

  const handleSendRenewalNudge = async (m: MemberAccountRecord) => {
    setBusyNudgeUid(m.uid);
    setError(null);
    setNotice(null);
    try {
      const remaining = computeVipRemainingText(m.vipExpiresAtIso);
      await adminSaveNotification({
        targetType: 'user',
        targetUid: m.uid,
        title: 'Your All-Access VIP Pass Is Ending Soon',
        message: `You have ${remaining}. Renew now on your Account page to keep all 6 VIP rooms unlocked without interruption.`,
        level: 'warning',
        actionRoute: 'account',
        active: true,
        senderLabel: 'VIP Desk',
      });
      setNudgedUids((prev) => new Set(prev).add(m.uid));
      setNotice(`Sent renewal reminder notification to ${m.displayName}.`);
    } catch (err: any) {
      setError(err?.message || 'Could not send renewal reminder.');
    } finally {
      setBusyNudgeUid(null);
    }
  };

  const handleBulkNudgeExpiring = async () => {
    const targets = expiringSoonMembers.filter((m) => !nudgedUids.has(m.uid));
    if (targets.length === 0) return;
    setBulkBusy('nudge');
    setError(null);
    setNotice(null);
    let sent = 0;
    try {
      for (const m of targets) {
        const remaining = computeVipRemainingText(m.vipExpiresAtIso);
        await adminSaveNotification({
          targetType: 'user',
          targetUid: m.uid,
          title: 'Your All-Access VIP Pass Is Ending Soon',
          message: `You have ${remaining}. Renew now on your Account page to keep all 6 VIP rooms unlocked without interruption.`,
          level: 'warning',
          actionRoute: 'account',
          active: true,
          senderLabel: 'VIP Desk',
        });
        sent += 1;
        setNudgedUids((prev) => new Set(prev).add(m.uid));
      }
      setNotice(`Sent renewal reminders to ${sent} expiring VIP member${sent === 1 ? '' : 's'}.`);
    } catch (err: any) {
      setError(err?.message || `Sent ${sent}, then encountered an error.`);
    } finally {
      setBulkBusy(null);
    }
  };

  const handleBulkExtendActiveTimedVips = async () => {
    if (activeTimedVipMembers.length === 0) return;
    setBulkBusy('extend');
    setError(null);
    setNotice(null);
    let updated = 0;
    try {
      for (const m of activeTimedVipMembers) {
        const currentMs = Date.parse(m.vipExpiresAtIso);
        if (!Number.isFinite(currentMs)) continue;
        const nextIso = new Date(currentMs + bulkExtendDays * 86_400_000).toISOString();
        await adminSetMemberVipStatus({
          uid: m.uid,
          vipGranted: true,
          vipTierNote: m.vipTierNote || 'All-Access VIP · Extended',
          vipExpiresAtIso: nextIso,
        });
        updated += 1;
      }
      setNotice(
        `Extended ${updated} active timed VIP pass${updated === 1 ? '' : 'es'} by +${bulkExtendDays} day${bulkExtendDays === 1 ? '' : 's'}. Lifetime passes were kept unchanged.`,
      );
      await loadMembersAndAdmins();
    } catch (err: any) {
      setError(err?.message || `Extended ${updated}, then encountered an error.`);
    } finally {
      setBulkBusy(null);
    }
  };

  const handleRemoveLeaderboardEntry = async (entry: ReferralLeaderboardRecord) => {
    setRemovingLbUid(entry.uid);
    setError(null);
    setNotice(null);
    try {
      await adminDeleteReferralLeaderboardEntry(entry.uid);
      setLeaderboard((prev) => prev.filter((item) => item.uid !== entry.uid));
      setNotice(`Removed ${entry.displayName} (${entry.referralCode}) from the public Referral Leaderboard.`);
    } catch (err: any) {
      setError(err?.message || 'Could not remove leaderboard entry.');
    } finally {
      setRemovingLbUid(null);
    }
  };

  const handleSavePromoCode = async () => {
    setSavingPromo(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await adminSavePromoCode({
        code: newPromoCode,
        discountPercent: newPromoDiscount,
        active: true,
        note: newPromoNote,
      });
      setPromoCodes((prev) => {
        const rest = prev.filter((item) => item.code !== saved.code);
        return [saved, ...rest];
      });
      setNewPromoCode('');
      setNewPromoDiscount(10);
      setNewPromoNote('');
      setNotice(`Saved promo code ${saved.code} (${saved.discountPercent}% off).`);
    } catch (err: any) {
      setError(err?.message || 'Could not save promo code.');
    } finally {
      setSavingPromo(false);
    }
  };

  const handleTogglePromoActive = async (promo: PromoCodeRecord) => {
    setBusyPromoCode(promo.code);
    setError(null);
    setNotice(null);
    try {
      const updated = await adminSavePromoCode({
        code: promo.code,
        discountPercent: promo.discountPercent,
        active: !promo.active,
        note: promo.note,
      });
      setPromoCodes((prev) =>
        prev.map((item) => (item.code === updated.code ? updated : item)),
      );
      setNotice(
        `${updated.code} is now ${updated.active ? 'active at checkout' : 'paused'}.`,
      );
    } catch (err: any) {
      setError(err?.message || 'Could not update promo code.');
    } finally {
      setBusyPromoCode(null);
    }
  };

  const handleDeletePromoCode = async (code: string) => {
    setBusyPromoCode(code);
    setError(null);
    setNotice(null);
    try {
      await adminDeletePromoCode(code);
      setPromoCodes((prev) => prev.filter((item) => item.code !== code));
      setNotice(`Deleted promo code ${code}.`);
    } catch (err: any) {
      setError(err?.message || 'Could not delete promo code.');
    } finally {
      setBusyPromoCode(null);
    }
  };

  const handleCopyTx = async (tx: string, id: string) => {
    try {
      await navigator.clipboard.writeText(tx);
      setCopiedTxId(id);
      window.setTimeout(() => setCopiedTxId(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleApprovePayment = async (req: VipPaymentRequestRecord) => {
    setBusyPaymentId(req.id);
    setError(null);
    setNotice(null);
    try {
      const { expiresAtIso, rewardedReferrerName, rewardedBonusDays } =
        await adminApproveVipPaymentRequest({
          request: req,
          adminNote: paymentNoteDrafts[req.id] || '',
          referralBonusDays: settings.referralBonusDays,
        });

      const expiryLabel = expiresAtIso
        ? `active until ${new Date(expiresAtIso).toLocaleDateString()}`
        : 'active forever (Lifetime)';
      const refSuffix =
        rewardedReferrerName && rewardedBonusDays
          ? ` Referral reward: +${rewardedBonusDays} bonus day(s) added to ${rewardedReferrerName}.`
          : '';
      let receiptSuffix = '';

      if (settings.memberEmailReceiptsEnabled && req.userEmail) {
        try {
          const idToken = await user.getIdToken();
          const receiptRes = await fetch('/api/email/vip-approval-receipt', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
              'X-Admin-Session': adminToken,
            },
            body: JSON.stringify({
              requestId: req.id,
              recipientEmail: req.userEmail,
              recipientName: req.userName,
              planLabel: req.planLabel,
              amountUgx: req.amountUgx,
              network: req.network,
              transactionId: req.transactionId,
              expiresAtIso,
            }),
          });
          receiptSuffix = receiptRes.ok
            ? ' Receipt email sent.'
            : ' (Receipt email skipped or domain unverified.)';
        } catch {
          receiptSuffix = ' (Receipt email could not be sent.)';
        }
      }

      const receiptWaText = buildApprovalReceiptWhatsAppText({
        userName: req.userName,
        planLabel: req.planLabel,
        amountUgx: req.amountUgx,
        network: req.network,
        transactionId: req.transactionId,
        expiresAtIso,
        rewardedReferrerName,
        rewardedBonusDays,
      });
      setLastApprovedWa({
        userName: req.userName,
        url: buildWhatsAppUrl(req.payerPhone, receiptWaText),
      });

      setNotice(
        `Approved ${req.planLabel} for ${req.userName}. VIP ${expiryLabel}.${refSuffix}${receiptSuffix}`,
      );
      await loadMembersAndAdmins();
    } catch (err: any) {
      setError(err?.message || 'Could not approve payment request.');
    } finally {
      setBusyPaymentId(null);
    }
  };

  const handleDeclinePayment = async (req: VipPaymentRequestRecord) => {
    setBusyPaymentId(req.id);
    setError(null);
    setNotice(null);
    try {
      await adminDeclineVipPaymentRequest({
        request: req,
        adminNote: paymentNoteDrafts[req.id] || '',
      });
      setNotice(`Declined payment reference ${req.transactionId} for ${req.userName}.`);
      await loadMembersAndAdmins();
    } catch (err: any) {
      setError(err?.message || 'Could not decline payment request.');
    } finally {
      setBusyPaymentId(null);
    }
  };

  const handleDeletePayment = async (id: string) => {
    setBusyPaymentId(id);
    setError(null);
    try {
      await adminDeleteVipPaymentRequest(id);
      setNotice('Removed payment record.');
      await loadMembersAndAdmins();
    } catch (err: any) {
      setError(err?.message || 'Could not delete payment record.');
    } finally {
      setBusyPaymentId(null);
    }
  };

  const handleToggleVip = async (m: MemberAccountRecord) => {
    setBusyUid(m.uid);
    setError(null);
    setNotice(null);
    try {
      const currentlyActive = isVipPassActive(m.vipGranted, m.vipExpiresAtIso);
      const nextGranted = !currentlyActive;
      const nextExpiresAtIso =
        nextGranted && manualVipDays > 0
          ? new Date(Date.now() + manualVipDays * 86_400_000).toISOString()
          : '';
      const defaultNote =
        nextGranted && manualVipDays > 0
          ? `All-Access VIP (${manualVipDays}d)`
          : nextGranted
            ? 'VIP Verified Member'
            : '';

      await adminSetMemberVipStatus({
        uid: m.uid,
        vipGranted: nextGranted,
        vipTierNote: (noteDrafts[m.uid] || '').trim() || defaultNote,
        vipExpiresAtIso: nextExpiresAtIso,
      });
      setNotice(
        nextGranted
          ? `Granted All-Access VIP to ${m.displayName}${manualVipDays > 0 ? ` for ${manualVipDays} day(s)` : ''}.`
          : `Revoked VIP status from ${m.displayName}.`,
      );
      await loadMembersAndAdmins();
    } catch (err: any) {
      setError(err?.message || 'Could not update member VIP status.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleStartEditMember = (m: MemberAccountRecord) => {
    setEditingMemberUid(m.uid);
    setEditName(m.displayName);
    setEditEmail(m.email);
    setEditVip(isVipPassActive(m.vipGranted, m.vipExpiresAtIso));
    setEditNote(m.vipTierNote);
    setEditVipDays(0);
  };

  const handleSaveEditMember = async (uid: string, existingExpiresIso: string) => {
    setBusyUid(uid);
    setError(null);
    setNotice(null);
    try {
      const nextExpires = !editVip
        ? ''
        : editVipDays > 0
          ? new Date(Date.now() + editVipDays * 86_400_000).toISOString()
          : existingExpiresIso;
      await adminUpdateMemberAccount({
        uid,
        displayName: editName,
        email: editEmail,
        vipGranted: editVip,
        vipTierNote: editNote,
        vipExpiresAtIso: nextExpires,
      });
      setEditingMemberUid(null);
      setNotice('Updated member account record.');
      await loadMembersAndAdmins();
    } catch (err: any) {
      setError(err?.message || 'Could not update member account.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleDeleteMember = async (m: MemberAccountRecord) => {
    if (m.email.toLowerCase() === APP_CONFIG.adminEmail.toLowerCase()) {
      setError('Cannot delete the primary owner administrator record.');
      return;
    }
    setBusyUid(m.uid);
    setError(null);
    setNotice(null);
    try {
      await adminDeleteMemberAccount(m.uid);
      if (inspectingUid === m.uid) {
        setInspectingUid(null);
        setMemberConvs([]);
      }
      setNotice(`Removed member directory record for ${m.displayName}.`);
      await loadMembersAndAdmins();
    } catch (err: any) {
      setError(err?.message || 'Could not delete member record.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleToggleInspectChats = async (uid: string) => {
    if (inspectingUid === uid) {
      setInspectingUid(null);
      setMemberConvs([]);
      return;
    }
    setInspectingUid(uid);
    setLoadingConvs(true);
    setError(null);
    try {
      const convs = await adminLoadMemberConversations(uid);
      setMemberConvs(convs);
    } catch (err: any) {
      setError(err?.message || 'Could not load member assistant conversations.');
      setMemberConvs([]);
    } finally {
      setLoadingConvs(false);
    }
  };

  const handleAdminReplyConv = async (uid: string, convId: string) => {
    const text = (convReplyDrafts[convId] || '').trim();
    if (!text) return;
    setBusyUid(uid);
    setError(null);
    setNotice(null);
    try {
      await adminReplyToConversation({ uid, conversationId: convId, content: text });
      setConvReplyDrafts((prev) => ({ ...prev, [convId]: '' }));
      const convs = await adminLoadMemberConversations(uid);
      setMemberConvs(convs);
      setNotice('Sent direct administrator message into member chat.');
    } catch (err: any) {
      setError(err?.message || 'Could not send chat message.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleDeleteConv = async (uid: string, convId: string) => {
    setBusyUid(uid);
    setError(null);
    try {
      await adminDeleteConversation(uid, convId);
      const convs = await adminLoadMemberConversations(uid);
      setMemberConvs(convs);
      setNotice('Deleted member assistant conversation.');
    } catch (err: any) {
      setError(err?.message || 'Could not delete conversation.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleAddAdmin = async (uid: string, email: string) => {
    const cleanUid = uid.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanUid || !cleanEmail) {
      setError('Both User UID and verified Email are required to add an admin.');
      return;
    }
    setBusyUid(cleanUid);
    setError(null);
    setNotice(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/co-admins', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          'X-Admin-Session': adminToken,
        },
        body: JSON.stringify({ uid: cleanUid, email: cleanEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Server rejected admin role addition.');

      await adminAddFirestoreAdmin({ uid: cleanUid, email: cleanEmail });
      setNewAdminUid('');
      setNewAdminEmail('');
      setNotice(`Added ${cleanEmail} as an administrator.`);
      await loadMembersAndAdmins();
    } catch (err: any) {
      setError(err?.message || 'Could not add administrator.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleRemoveAdmin = async (uid: string, email: string) => {
    setBusyUid(uid);
    setError(null);
    setNotice(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(`/api/admin/co-admins/${encodeURIComponent(uid)}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'X-Admin-Session': adminToken,
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not remove co-admin.');
      await adminRemoveFirestoreAdmin(uid);
      setNotice(`Removed administrator access for ${email}.`);
      await loadMembersAndAdmins();
    } catch (err: any) {
      setError(err?.message || 'Could not remove administrator.');
    } finally {
      setBusyUid(null);
    }
  };

  const combinedAdmins = useMemo(() => {
    const map = new Map<string, { uid: string; email: string }>();
    for (const a of firestoreAdmins) map.set(a.uid, { uid: a.uid, email: a.email });
    for (const a of serverCoAdmins) map.set(a.uid, { uid: a.uid, email: a.email });
    return Array.from(map.values());
  }, [firestoreAdmins, serverCoAdmins]);

  return (
    <div className="space-y-4">
      {/* Activity Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="bg-[#292929] border border-[#DDAA18]/60 rounded-2xl p-3.5">
          <p className="text-[11px] font-bold text-white/65 uppercase">Pending MoMo</p>
          <p className="text-xl font-extrabold text-[#DDAA18] mt-1 tabular-nums">
            {pendingRequests.length}
          </p>
        </div>
        <div className="bg-[#292929] border border-[#DDAA18]/60 rounded-2xl p-3.5">
          <p className="text-[11px] font-bold text-white/65 uppercase">Active VIPs</p>
          <p className="text-xl font-extrabold text-[#42B874] mt-1 tabular-nums">{vipCount}</p>
        </div>
        <div className="bg-[#292929] border border-[#DDAA18]/60 rounded-2xl p-3.5">
          <p className="text-[11px] font-bold text-white/65 uppercase">Members</p>
          <p className="text-xl font-extrabold text-white mt-1 tabular-nums">{members.length}</p>
        </div>
        <div className="bg-[#292929] border border-[#DDAA18]/60 rounded-2xl p-3.5">
          <p className="text-[11px] font-bold text-white/65 uppercase">Tickets & Co-Admins</p>
          <p className="text-xl font-extrabold text-[#DDAA18] mt-1 tabular-nums">
            {feedbackCount}
          </p>
          <p className="text-[10px] text-white/50">{deletionCount} deletion req(s)</p>
        </div>
      </div>

      {error ? (
        <div className="bg-red-950/60 border border-red-500/60 rounded-xl p-3 text-xs text-red-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      ) : null}

      {notice ? (
        <div className="bg-[#080808] border border-[#42B874] rounded-xl p-3 text-xs text-[#42B874] flex flex-wrap items-center justify-between gap-2 font-bold">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
          {lastApprovedWa ? (
            <a
              href={lastApprovedWa.url}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[34px] px-3 py-1 rounded-lg bg-[#25D366] text-[#080808] font-extrabold text-[11px] uppercase inline-flex items-center gap-1.5 shrink-0 hover:brightness-110"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>WhatsApp Receipt ({lastApprovedWa.userName})</span>
            </a>
          ) : null}
        </div>
      ) : null}

      {/* VIP Revenue & Plan Analytics */}
      <div className="bg-[#292929] border border-[#42B874]/60 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#42B874] font-extrabold text-xs uppercase tracking-wider">
            <TrendingUp className="w-4 h-4" />
            <span>VIP Revenue &amp; Plan Analytics ({revenueStats.approvedCount} approved)</span>
          </div>
          <span className="text-[11px] font-bold text-white/70 tabular-nums">
            MTN: {revenueStats.mtnCount} (UGX {revenueStats.mtnUgx.toLocaleString()}) · Airtel:{' '}
            {revenueStats.airtelCount} (UGX {revenueStats.airtelUgx.toLocaleString()})
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="bg-[#080808] border border-white/10 rounded-xl p-3">
            <p className="text-[10px] font-bold text-white/60 uppercase">Today</p>
            <p className="text-sm font-extrabold text-[#42B874] tabular-nums mt-0.5">
              UGX {revenueStats.todayUgx.toLocaleString()}
            </p>
          </div>
          <div className="bg-[#080808] border border-white/10 rounded-xl p-3">
            <p className="text-[10px] font-bold text-white/60 uppercase">Last 7 Days</p>
            <p className="text-sm font-extrabold text-white tabular-nums mt-0.5">
              UGX {revenueStats.weekUgx.toLocaleString()}
            </p>
          </div>
          <div className="bg-[#080808] border border-white/10 rounded-xl p-3">
            <p className="text-[10px] font-bold text-white/60 uppercase">Last 30 Days</p>
            <p className="text-sm font-extrabold text-white tabular-nums mt-0.5">
              UGX {revenueStats.monthUgx.toLocaleString()}
            </p>
          </div>
          <div className="bg-[#080808] border border-[#DDAA18]/40 rounded-xl p-3">
            <p className="text-[10px] font-bold text-[#DDAA18] uppercase">All-Time Total</p>
            <p className="text-sm font-extrabold text-[#DDAA18] tabular-nums mt-0.5">
              UGX {revenueStats.allTimeUgx.toLocaleString()}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
          {(
            [
              { key: 'daily', label: 'Daily' },
              { key: 'weekly', label: 'Weekly' },
              { key: 'monthly', label: 'Monthly' },
              { key: 'lifetime', label: 'Lifetime' },
            ] as const
          ).map((item) => {
            const bucket = revenueStats.byPlan[item.key];
            return (
              <div
                key={item.key}
                className="bg-[#080808] border border-white/10 rounded-lg px-2.5 py-2 flex items-center justify-between gap-2"
              >
                <span className="font-bold text-white/75">
                  {item.label} ({bucket.count})
                </span>
                <span className="font-extrabold text-[#DDAA18] tabular-nums">
                  {bucket.ugx.toLocaleString()}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bulk VIP Actions Bar */}
      <div className="bg-[#292929] border border-[#DDAA18]/45 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs">
          <p className="text-[#DDAA18] font-extrabold uppercase tracking-wider">Bulk VIP Actions</p>
          <p className="text-[11px] text-white/65 tabular-nums">
            {activeTimedVipMembers.length} active timed VIP(s) · {expiringSoonMembers.length} ending within 48h
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5">
            <select
              aria-label="Bulk extension days"
              value={bulkExtendDays}
              onChange={(e) => setBulkExtendDays(Number(e.target.value))}
              className="min-h-[34px] px-2 rounded-lg bg-[#080808] border border-white/20 text-white text-[11px] font-bold"
            >
              <option value={1}>+1 Day</option>
              <option value={3}>+3 Days</option>
              <option value={7}>+7 Days</option>
            </select>
            <button
              type="button"
              disabled={bulkBusy !== null || activeTimedVipMembers.length === 0}
              onClick={() => void handleBulkExtendActiveTimedVips()}
              className="min-h-[34px] px-3 py-1 rounded-lg bg-[#42B874] text-[#080808] text-[11px] font-extrabold uppercase cursor-pointer disabled:opacity-50"
            >
              {bulkBusy === 'extend' ? 'Extending...' : 'Extend Active VIPs'}
            </button>
          </div>
          <button
            type="button"
            disabled={
              bulkBusy !== null ||
              expiringSoonMembers.filter((m) => !nudgedUids.has(m.uid)).length === 0
            }
            onClick={() => void handleBulkNudgeExpiring()}
            className="min-h-[34px] px-3 py-1 rounded-lg bg-[#FFA81D] text-[#080808] text-[11px] font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <Bell className="w-3.5 h-3.5" />
            <span>{bulkBusy === 'nudge' ? 'Sending...' : 'Nudge All Expiring'}</span>
          </button>
        </div>
      </div>

      {/* Expiring Within 48 Hours Tracker */}
      {expiringSoonMembers.length > 0 ? (
        <div className="bg-[#292929] border border-[#FFA81D]/70 rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-[#FFA81D] font-extrabold text-xs uppercase tracking-wider">
            <Clock className="w-4 h-4" />
            <span>Expiring Within 48 Hours ({expiringSoonMembers.length})</span>
          </div>
          <div className="space-y-2">
            {expiringSoonMembers.map((m) => {
              const alreadyNudged = nudgedUids.has(m.uid);
              return (
                <div
                  key={m.uid}
                  className="bg-[#080808] border border-[#FFA81D]/35 rounded-xl px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="text-white font-extrabold truncate">
                      {m.displayName}{' '}
                      <span className="text-white/55 font-normal">({m.email || m.uid})</span>
                    </p>
                    <p className="text-[11px] text-[#FFA81D] font-bold tabular-nums">
                      {computeVipRemainingText(m.vipExpiresAtIso)} · Ends{' '}
                      {new Date(m.vipExpiresAtIso).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <a
                      href={buildWhatsAppUrl(
                        latestPhoneByUid.get(m.uid),
                        buildRenewalNudgeWhatsAppText({
                          userName: m.displayName,
                          remainingText: computeVipRemainingText(m.vipExpiresAtIso),
                          vipDailyUgx: settings.vipDailyUgx,
                          vipWeeklyUgx: settings.vipWeeklyUgx,
                          vipMonthlyUgx: settings.vipMonthlyUgx,
                          vipLifetimeUgx: settings.vipLifetimeUgx,
                        }),
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[34px] px-3 py-1 rounded-lg bg-[#25D366] text-[#080808] font-extrabold text-[11px] uppercase inline-flex items-center gap-1.5 hover:brightness-110"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp</span>
                    </a>
                    <button
                      type="button"
                      disabled={busyNudgeUid === m.uid || alreadyNudged}
                      onClick={() => void handleSendRenewalNudge(m)}
                      className="min-h-[34px] px-3 py-1 rounded-lg bg-[#FFA81D] text-[#080808] font-extrabold text-[11px] uppercase inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <Bell className="w-3.5 h-3.5" />
                      <span>
                        {alreadyNudged
                          ? 'Nudge Sent'
                          : busyNudgeUid === m.uid
                            ? 'Sending...'
                            : 'In-App Nudge'}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* VIP Mobile Money Payment Approvals Queue */}
      <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
            <Smartphone className="w-4 h-4" />
            <span>VIP Mobile Money Payment Approvals ({pendingRequests.length} pending)</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'pending', label: `Pending (${pendingRequests.length})` },
                { id: 'approved', label: 'Approved' },
                { id: 'rejected', label: 'Declined' },
                { id: 'all', label: `All (${vipRequests.length})` },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setPaymentFilter(btn.id)}
                className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-extrabold uppercase cursor-pointer ${
                  paymentFilter === btn.id
                    ? 'bg-[#DDAA18] text-[#080808]'
                    : 'bg-[#080808] text-white/75 border border-white/15'
                }`}
              >
                {btn.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => exportPaymentsCsv(visibleVipRequests)}
              disabled={visibleVipRequests.length === 0}
              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#080808] border border-[#42B874]/60 text-[#42B874] text-[11px] font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={() => void loadMembersAndAdmins()}
              aria-label="Refresh payment requests"
              className="min-w-[34px] min-h-[34px] rounded-lg bg-[#080808] border border-[#DDAA18]/40 text-[#DDAA18] flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-white/50 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={paymentSearch}
              onChange={(e) => setPaymentSearch(e.target.value)}
              placeholder="Search name, phone, email, TX ID..."
              className="w-full min-h-[36px] pl-8 pr-3 rounded-xl bg-[#080808] border border-white/15 text-white text-xs"
            />
          </div>
          <select
            aria-label="Filter payments by network"
            value={paymentNetworkFilter}
            onChange={(e) => setPaymentNetworkFilter(e.target.value as 'all' | 'mtn' | 'airtel')}
            className="min-h-[36px] px-2.5 rounded-xl bg-[#080808] border border-white/15 text-white text-xs font-bold"
          >
            <option value="all">All Networks</option>
            <option value="mtn">MTN MoMo</option>
            <option value="airtel">Airtel Money</option>
          </select>
          <select
            aria-label="Filter payments by date"
            value={paymentDateFilter}
            onChange={(e) => setPaymentDateFilter(e.target.value as 'all' | 'today' | '7d' | '30d')}
            className="min-h-[36px] px-2.5 rounded-xl bg-[#080808] border border-white/15 text-white text-xs font-bold"
          >
            <option value="all">All Time</option>
            <option value="today">Today</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
          </select>
        </div>

        {visibleVipRequests.length === 0 ? (
          <div className="bg-[#080808] border border-white/10 rounded-xl p-4 text-center text-xs text-white/65">
            {paymentFilter === 'pending'
              ? 'No pending Mobile Money VIP payment proofs right now.'
              : 'No VIP payment submissions recorded yet.'}
          </div>
        ) : (
          <div className="space-y-2.5">
            {visibleVipRequests.map((req) => {
              const isBusy = busyPaymentId === req.id;
              return (
                <div
                  key={req.id}
                  className="bg-[#080808] border border-[#DDAA18]/45 rounded-xl p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-sm font-extrabold text-white">
                        {req.userName}{' '}
                        <span className="text-white/60 font-normal text-xs">
                          ({req.userEmail || req.uid})
                        </span>
                      </p>
                      <p className="text-xs font-bold text-[#DDAA18] tabular-nums">
                        {req.planLabel} · UGX {req.amountUgx.toLocaleString()} ·{' '}
                        {req.planId === 'lifetime' || req.durationDays === 0
                          ? 'Lifetime (Never expires)'
                          : `${req.durationDays} day(s)`}
                      </p>
                      <p className="text-[11px] text-white/75 font-mono">
                        {req.network.toUpperCase()} · Phone: {req.payerPhone} · Tx:{' '}
                        <span className="text-white font-bold">{req.transactionId}</span>
                      </p>
                      {req.referralCodeUsed ? (
                        <p className="text-[11px] text-[#42B874] font-bold inline-flex items-center gap-1">
                          <Gift className="w-3 h-3" />
                          <span>
                            Referral code: {req.referralCodeUsed} ·{' '}
                            {req.referralRewarded ? 'Bonus rewarded' : 'Pending reward on approval'}
                          </span>
                        </p>
                      ) : null}
                      {req.notes ? (
                        <p className="text-[11px] text-white/70">Note: {req.notes}</p>
                      ) : null}
                      <p className="text-[10px] text-white/45 inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>{new Date(req.createdAtIso).toLocaleString()}</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCopyTx(req.transactionId, req.id)}
                        className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#292929] border border-white/15 text-white/85 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedTxId === req.id ? (
                          <>
                            <Check className="w-3 h-3 text-[#42B874]" />
                            <span className="text-[#42B874]">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy Tx</span>
                          </>
                        )}
                      </button>

                      <span
                        className={`text-[11px] font-extrabold uppercase px-2 py-1 rounded-lg ${
                          req.status === 'approved'
                            ? 'bg-[#42B874]/20 text-[#42B874]'
                            : req.status === 'rejected'
                              ? 'bg-red-950/60 text-red-300'
                              : 'bg-[#DDAA18]/20 text-[#DDAA18]'
                        }`}
                      >
                        {req.status}
                      </span>
                    </div>
                  </div>

                  {req.status === 'pending' ? (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                      <input
                        type="text"
                        maxLength={240}
                        value={paymentNoteDrafts[req.id] ?? ''}
                        onChange={(e) =>
                          setPaymentNoteDrafts((prev) => ({
                            ...prev,
                            [req.id]: e.target.value,
                          }))
                        }
                        placeholder="Optional approval note or decline reason..."
                        className="flex-1 min-w-[200px] min-h-[38px] px-3 rounded-xl bg-[#181818] border border-white/20 text-white text-xs"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleApprovePayment(req)}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#42B874] text-[#080808] font-extrabold text-xs uppercase inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{isBusy ? 'Processing...' : 'Approve VIP'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDeclinePayment(req)}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-red-950/70 border border-red-500/60 text-red-200 font-extrabold text-xs uppercase inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Decline</span>
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px] text-white/65">
                      <span>
                        {req.adminNote || 'Processed'}
                        {req.status === 'approved'
                          ? req.expiresAtIso
                            ? ` · Expires ${new Date(req.expiresAtIso).toLocaleDateString()}`
                            : ' · Lifetime (Never expires)'
                          : ''}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {req.status === 'approved' ? (
                          <a
                            href={buildWhatsAppUrl(
                              req.payerPhone,
                              buildApprovalReceiptWhatsAppText({
                                userName: req.userName,
                                planLabel: req.planLabel,
                                amountUgx: req.amountUgx,
                                network: req.network,
                                transactionId: req.transactionId,
                                expiresAtIso: req.expiresAtIso,
                              }),
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 rounded-lg bg-[#25D366] text-[#080808] font-extrabold uppercase inline-flex items-center gap-1 hover:brightness-110"
                          >
                            <MessageCircle className="w-3 h-3" />
                            <span>WhatsApp Receipt</span>
                          </a>
                        ) : null}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeletePayment(req.id)}
                          className="px-2.5 py-1 rounded-lg bg-red-950/50 border border-red-500/40 text-red-300 font-bold uppercase cursor-pointer"
                        >
                          Remove Log
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Admin Accounts Manager */}
      <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 space-y-3">
        <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
          <Shield className="w-4 h-4" />
          <span>Administrator Accounts</span>
        </div>

        <div className="space-y-2">
          <div className="bg-[#080808] border border-[#DDAA18]/50 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
            <div>
              <p className="text-white font-bold">{APP_CONFIG.adminEmail}</p>
              <p className="text-[#DDAA18] text-[10px] font-extrabold uppercase">
                Primary Owner Administrator (Permanent)
              </p>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-[#DDAA18] text-[#080808] font-extrabold text-[10px] uppercase">
              Root Admin
            </span>
          </div>

          {combinedAdmins
            .filter((a) => a.email.toLowerCase() !== APP_CONFIG.adminEmail.toLowerCase())
            .map((a) => (
              <div
                key={a.uid}
                className="bg-[#080808] border border-white/15 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div>
                  <p className="text-white font-bold">{a.email}</p>
                  <p className="text-white/50 text-[10px] font-mono">UID: {a.uid}</p>
                </div>
                <button
                  type="button"
                  disabled={busyUid === a.uid}
                  onClick={() => void handleRemoveAdmin(a.uid, a.email)}
                  className="px-2.5 py-1 rounded-lg bg-red-950/60 border border-red-500/60 text-red-300 text-[11px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Remove</span>
                </button>
              </div>
            ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleAddAdmin(newAdminUid, newAdminEmail);
          }}
          className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-white/10"
        >
          <input
            type="text"
            required
            value={newAdminUid}
            onChange={(e) => setNewAdminUid(e.target.value)}
            placeholder="User UID"
            className="min-h-[38px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/40 text-white text-xs"
          />
          <input
            type="email"
            required
            value={newAdminEmail}
            onChange={(e) => setNewAdminEmail(e.target.value)}
            placeholder="Verified email address"
            className="min-h-[38px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/40 text-white text-xs"
          />
          <button
            type="submit"
            disabled={Boolean(busyUid)}
            className="min-h-[38px] px-3 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Add Co-Admin</span>
          </button>
        </form>
      </div>

      {/* Member Directory, Editing & Assistant Chat Inspection */}
      <div className="bg-[#292929] border border-[#DDAA18]/70 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
            <Users className="w-4 h-4" />
            <span>Member Accounts, Roles & Assistant Chats</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 flex-1 justify-end">
            <button
              type="button"
              disabled={members.length === 0}
              onClick={() => exportMembersCsv(filteredMembers)}
              className="min-h-[34px] px-3 py-1 rounded-lg bg-[#080808] border border-white/25 text-white/85 text-[11px] font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              disabled={syncingLeaderboard || members.length === 0}
              onClick={() => {
                setSyncingLeaderboard(true);
                setError(null);
                setNotice(null);
                void adminSyncReferralLeaderboard(members)
                  .then(async (count) => {
                    const refreshed = await loadReferralLeaderboard(50).catch(() => []);
                    setLeaderboard(refreshed);
                    setNotice(
                      `Synced ${count} referrer${count === 1 ? '' : 's'} to the public Referral Leaderboard.`,
                    );
                  })
                  .catch((err: any) => {
                    setError(err?.message || 'Could not sync referral leaderboard.');
                  })
                  .finally(() => setSyncingLeaderboard(false));
              }}
              className="min-h-[34px] px-3 py-1 rounded-lg bg-[#080808] border border-[#42B874]/60 text-[#42B874] text-[11px] font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingLeaderboard ? 'animate-spin' : ''}`} />
              <span>Sync Leaderboard</span>
            </button>

            <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-white/80">
              <span>Manual Grant Duration:</span>
              <select
                value={manualVipDays}
                onChange={(e) => setManualVipDays(Number(e.target.value))}
                className="min-h-[34px] px-2 rounded-lg bg-[#080808] border border-[#DDAA18]/40 text-white text-[11px] font-bold"
              >
                <option value={1}>1 Day (Daily)</option>
                <option value={7}>7 Days (Weekly)</option>
                <option value={30}>30 Days (Monthly)</option>
                <option value={0}>Lifetime (Never expires)</option>
              </select>
            </label>

            <div className="relative flex-1 min-w-[180px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-white/50 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, UID..."
                className="w-full min-h-[36px] pl-8 pr-3 rounded-xl bg-[#080808] border border-[#DDAA18]/40 text-white text-xs"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <p className="text-xs text-white/65 py-4 text-center">Loading member directory...</p>
        ) : filteredMembers.length === 0 ? (
          <p className="text-xs text-white/65 py-4 text-center">
            No signed-in member profiles recorded yet.
          </p>
        ) : (
          <div className="space-y-2.5">
            {filteredMembers.map((m) => {
              const isCoAdmin =
                adminUidSet.has(m.uid) ||
                m.email.toLowerCase() === APP_CONFIG.adminEmail.toLowerCase();
              const isEditing = editingMemberUid === m.uid;
              const isInspecting = inspectingUid === m.uid;
              const vipActive = isVipPassActive(m.vipGranted, m.vipExpiresAtIso);
              const vipExpired = Boolean(m.vipGranted && m.vipExpiresAtIso && !vipActive);

              return (
                <div
                  key={m.uid}
                  className="bg-[#080808] border border-white/15 rounded-xl p-3 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-white font-extrabold text-xs sm:text-sm">
                          {m.displayName}
                        </span>
                        {vipActive ? (
                          <span className="px-2 py-0.5 rounded-full bg-[#DDAA18] text-[#080808] font-extrabold text-[10px] uppercase inline-flex items-center gap-1">
                            <Crown className="w-3 h-3" />
                            <span>
                              VIP ·{' '}
                              {m.vipExpiresAtIso
                                ? computeVipRemainingText(m.vipExpiresAtIso)
                                : 'Lifetime'}
                            </span>
                          </span>
                        ) : vipExpired ? (
                          <span className="px-2 py-0.5 rounded-full bg-amber-950/70 border border-amber-500/50 text-amber-300 font-extrabold text-[10px] uppercase">
                            VIP Expired
                          </span>
                        ) : null}
                        {isCoAdmin ? (
                          <span className="px-2 py-0.5 rounded-full bg-[#43A842]/20 text-[#42B874] font-extrabold text-[10px] uppercase">
                            Admin
                          </span>
                        ) : null}
                      </div>
                      <p className="text-white/70 text-xs">{m.email || 'No email'}</p>
                      <p className="text-white/45 text-[10px] font-mono">
                        UID: {m.uid} · Last active {new Date(m.updatedAtIso).toLocaleDateString()}
                        {m.vipExpiresAtIso
                          ? ` · VIP Expiry: ${new Date(m.vipExpiresAtIso).toLocaleDateString()}`
                          : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyUid === m.uid}
                        onClick={() => void handleToggleVip(m)}
                        className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer ${
                          vipActive
                            ? 'bg-[#292929] border border-white/25 text-white/80'
                            : 'bg-[#DDAA18] text-[#080808]'
                        }`}
                      >
                        <Crown className="w-3.5 h-3.5" />
                        <span>{vipActive ? 'Revoke VIP' : 'Grant VIP'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          isEditing ? setEditingMemberUid(null) : handleStartEditMember(m)
                        }
                        className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#292929] border border-white/20 text-white/85 text-[11px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer"
                      >
                        {isEditing ? <X className="w-3 h-3" /> : <Edit3 className="w-3 h-3" />}
                        <span>{isEditing ? 'Cancel' : 'Edit'}</span>
                      </button>

                      <a
                        href={buildWhatsAppUrl(
                          latestPhoneByUid.get(m.uid),
                          buildWelcomeWhatsAppText({
                            userName: m.displayName,
                            referralCode: m.referralCode,
                            vipDailyUgx: settings.vipDailyUgx,
                            vipWeeklyUgx: settings.vipWeeklyUgx,
                            vipMonthlyUgx: settings.vipMonthlyUgx,
                            vipLifetimeUgx: settings.vipLifetimeUgx,
                          }),
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#25D366]/15 border border-[#25D366]/55 text-[#25D366] text-[11px] font-bold uppercase inline-flex items-center gap-1 hover:bg-[#25D366]/25"
                      >
                        <MessageCircle className="w-3 h-3" />
                        <span>WA Welcome</span>
                      </a>

                      <button
                        type="button"
                        onClick={() => void handleToggleInspectChats(m.uid)}
                        className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer ${
                          isInspecting
                            ? 'bg-[#43A842] border-[#43A842] text-white'
                            : 'bg-[#292929] border-[#42B874]/50 text-[#42B874]'
                        }`}
                      >
                        <MessageSquare className="w-3 h-3" />
                        <span>{isInspecting ? 'Close Chats' : 'Chats'}</span>
                      </button>

                      {m.email && !isCoAdmin ? (
                        <button
                          type="button"
                          disabled={busyUid === m.uid}
                          onClick={() => void handleAddAdmin(m.uid, m.email)}
                          className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#292929] border border-[#DDAA18]/50 text-[#DDAA18] text-[11px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Shield className="w-3.5 h-3.5" />
                          <span>Promote</span>
                        </button>
                      ) : isCoAdmin &&
                        m.email.toLowerCase() !== APP_CONFIG.adminEmail.toLowerCase() ? (
                        <button
                          type="button"
                          disabled={busyUid === m.uid}
                          onClick={() => void handleRemoveAdmin(m.uid, m.email)}
                          className="min-h-[32px] px-2.5 py-1 rounded-lg bg-red-950/60 border border-red-500/60 text-red-300 text-[11px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer"
                        >
                          <ShieldOff className="w-3.5 h-3.5" />
                          <span>Demote</span>
                        </button>
                      ) : null}

                      {m.email.toLowerCase() !== APP_CONFIG.adminEmail.toLowerCase() ? (
                        <button
                          type="button"
                          disabled={busyUid === m.uid}
                          onClick={() => void handleDeleteMember(m)}
                          className="min-h-[32px] px-2.5 py-1 rounded-lg bg-red-950/60 border border-red-500/60 text-red-300 text-[11px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {isEditing ? (
                    <div className="bg-[#292929] border border-[#DDAA18]/40 rounded-xl p-3 space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-[#DDAA18] mb-0.5">
                            Display Name
                          </label>
                          <input
                            type="text"
                            maxLength={80}
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#080808] border border-white/20 text-white text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#DDAA18] mb-0.5">
                            Account Email
                          </label>
                          <input
                            type="email"
                            maxLength={254}
                            value={editEmail}
                            onChange={(e) => setEditEmail(e.target.value)}
                            className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#080808] border border-white/20 text-white text-xs"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
                        <input
                          type="text"
                          maxLength={200}
                          value={editNote}
                          onChange={(e) => setEditNote(e.target.value)}
                          placeholder="VIP badge note"
                          className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#080808] border border-white/20 text-white text-xs"
                        />
                        <select
                          value={editVipDays}
                          onChange={(e) => setEditVipDays(Number(e.target.value))}
                          className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#080808] border border-white/20 text-white text-xs font-bold"
                        >
                          <option value={0}>Keep Existing Expiry</option>
                          <option value={1}>Set 1 Day from Now</option>
                          <option value={7}>Set 7 Days from Now</option>
                          <option value={30}>Set 30 Days from Now</option>
                          <option value={90}>Set 90 Days from Now</option>
                        </select>
                        <label className="inline-flex items-center gap-2 text-xs text-white cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editVip}
                            onChange={(e) => setEditVip(e.target.checked)}
                            className="w-4 h-4 accent-[#DDAA18]"
                          />
                          <span className="font-bold">VIP Status Active</span>
                        </label>
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={busyUid === m.uid}
                          onClick={() => void handleSaveEditMember(m.uid, m.vipExpiresAtIso)}
                          className="min-h-[34px] px-3.5 py-1 rounded-lg bg-[#DDAA18] text-[#080808] text-[11px] font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>Save Member</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={200}
                        value={noteDrafts[m.uid] ?? ''}
                        onChange={(e) =>
                          setNoteDrafts((prev) => ({ ...prev, [m.uid]: e.target.value }))
                        }
                        placeholder="Optional VIP badge note (e.g. VIP Verified Member)"
                        className="flex-1 min-h-[32px] px-2.5 rounded-lg bg-[#292929] border border-white/15 text-white text-[11px]"
                      />
                    </div>
                  )}

                  {isInspecting ? (
                    <div className="bg-[#292929] border border-[#42B874]/45 rounded-xl p-3 space-y-3">
                      <p className="text-[11px] font-extrabold uppercase text-[#42B874]">
                        Member Assistant Conversations ({memberConvs.length})
                      </p>
                      {loadingConvs ? (
                        <p className="text-xs text-white/65">Loading chat threads...</p>
                      ) : memberConvs.length === 0 ? (
                        <p className="text-xs text-white/60">
                          No cloud-synced assistant conversations found for this member.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {memberConvs.map((conv) => (
                            <div
                              key={conv.id}
                              className="bg-[#080808] border border-white/15 rounded-xl p-2.5 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="text-[#DDAA18] font-extrabold truncate">
                                  {conv.title}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteConv(m.uid, conv.id)}
                                  className="px-2 py-0.5 rounded bg-red-950/60 border border-red-500/50 text-red-300 text-[10px] font-bold uppercase cursor-pointer"
                                >
                                  Delete Thread
                                </button>
                              </div>

                              <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                                {conv.messages.map((msg) => (
                                  <div
                                    key={msg.id}
                                    className={`rounded-lg px-2.5 py-1.5 text-[11px] ${
                                      msg.role === 'user'
                                        ? 'bg-[#292929] text-white'
                                        : msg.role === 'admin'
                                          ? 'bg-[#43A842]/20 border border-[#42B874]/50 text-[#d1fae5]'
                                          : 'bg-white/5 text-white/80'
                                    }`}
                                  >
                                    <span className="font-extrabold uppercase text-[9px] text-[#DDAA18] mr-1.5">
                                      {msg.role === 'admin'
                                        ? 'Administrator'
                                        : msg.role === 'assistant'
                                          ? 'Assistant'
                                          : 'Member'}
                                      :
                                    </span>
                                    <span className="whitespace-pre-wrap">{msg.content}</span>
                                  </div>
                                ))}
                              </div>

                              <div className="flex gap-2">
                                <input
                                  type="text"
                                  maxLength={2000}
                                  value={convReplyDrafts[conv.id] ?? ''}
                                  onChange={(e) =>
                                    setConvReplyDrafts((prev) => ({
                                      ...prev,
                                      [conv.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Send direct admin reply into this chat..."
                                  className="flex-1 min-h-[34px] px-2.5 rounded-lg bg-[#292929] border border-white/20 text-white text-xs"
                                />
                                <button
                                  type="button"
                                  disabled={
                                    busyUid === m.uid || !(convReplyDrafts[conv.id] || '').trim()
                                  }
                                  onClick={() => void handleAdminReplyConv(m.uid, conv.id)}
                                  className="min-h-[34px] px-3 rounded-lg bg-[#43A842] text-white text-[11px] font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  <Send className="w-3 h-3" />
                                  <span>Reply</span>
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Promo & Discount Codes Manager */}
      <div className="bg-[#292929] border border-[#DDAA18]/45 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
            <Tag className="w-4 h-4" />
            <span>Promo &amp; Discount Codes ({promoCodes.length})</span>
          </div>
          <span className="text-[11px] text-white/60">
            Customers apply these inside Upgrade &amp; Checkout
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <input
            type="text"
            value={newPromoCode}
            onChange={(e) => setNewPromoCode(e.target.value.toUpperCase())}
            placeholder="Code (e.g. MATCHDAY10)"
            maxLength={24}
            className="sm:col-span-4 min-h-[38px] px-3 rounded-xl bg-[#080808] border border-white/20 text-white text-xs font-mono uppercase placeholder:normal-case placeholder:font-sans"
          />
          <input
            type="number"
            min={1}
            max={90}
            value={newPromoDiscount}
            onChange={(e) => setNewPromoDiscount(Number(e.target.value) || 0)}
            placeholder="% Off"
            aria-label="Discount percent"
            className="sm:col-span-2 min-h-[38px] px-3 rounded-xl bg-[#080808] border border-white/20 text-white text-xs tabular-nums"
          />
          <input
            type="text"
            value={newPromoNote}
            onChange={(e) => setNewPromoNote(e.target.value)}
            placeholder="Optional note (e.g. Weekend offer)"
            maxLength={120}
            className="sm:col-span-4 min-h-[38px] px-3 rounded-xl bg-[#080808] border border-white/20 text-white text-xs"
          />
          <button
            type="button"
            disabled={savingPromo || newPromoCode.trim().length < 3}
            onClick={() => void handleSavePromoCode()}
            className="sm:col-span-2 min-h-[38px] px-3 rounded-xl bg-[#DDAA18] text-[#080808] text-xs font-extrabold uppercase inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingPromo ? 'Saving...' : 'Save'}</span>
          </button>
        </div>

        {promoCodes.length === 0 ? (
          <div className="bg-[#080808] border border-white/10 rounded-xl p-3.5 text-center text-xs text-white/60">
            No promo codes yet. Create one above to give customers a percentage discount at checkout.
          </div>
        ) : (
          <div className="space-y-2">
            {promoCodes.map((promo) => (
              <div
                key={promo.code}
                className="bg-[#080808] border border-white/10 rounded-xl px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-extrabold text-[#DDAA18] text-sm">
                      {promo.code}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#42B874]/20 border border-[#42B874]/50 text-[#42B874] font-extrabold text-[10px] tabular-nums">
                      {promo.discountPercent}% OFF
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        promo.active
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                          : 'bg-white/10 text-white/55 border border-white/15'
                      }`}
                    >
                      {promo.active ? 'Active' : 'Paused'}
                    </span>
                  </div>
                  {promo.note ? (
                    <p className="text-[11px] text-white/65 truncate">{promo.note}</p>
                  ) : null}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={busyPromoCode === promo.code}
                    onClick={() => void handleTogglePromoActive(promo)}
                    className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#292929] border border-white/20 text-white text-[11px] font-bold uppercase cursor-pointer disabled:opacity-50"
                  >
                    {promo.active ? 'Pause' : 'Activate'}
                  </button>
                  <button
                    type="button"
                    disabled={busyPromoCode === promo.code}
                    onClick={() => void handleDeletePromoCode(promo.code)}
                    className="min-h-[32px] px-2.5 py-1 rounded-lg bg-red-950/60 border border-red-500/45 text-red-200 text-[11px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Referral Leaderboard Moderation */}
      <div className="bg-[#292929] border border-white/15 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
            <Trophy className="w-4 h-4" />
            <span>Public Referral Leaderboard Moderation ({leaderboard.length})</span>
          </div>
          <span className="text-[11px] text-white/60">
            Only first names &amp; invite codes are public
          </span>
        </div>

        {leaderboard.length === 0 ? (
          <div className="bg-[#080808] border border-white/10 rounded-xl p-4 text-center text-xs text-white/60">
            No entries on the public leaderboard yet. Click Sync Leaderboard above after members earn referrals.
          </div>
        ) : (
          <div className="space-y-2">
            {leaderboard.map((entry, idx) => (
              <div
                key={entry.uid}
                className="bg-[#080808] border border-white/10 rounded-xl px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-md bg-[#292929] text-[#DDAA18] font-extrabold text-[11px] flex items-center justify-center shrink-0 tabular-nums">
                    #{idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-white font-extrabold truncate">{entry.displayName}</p>
                    <p className="text-[11px] text-white/60 font-mono">
                      {entry.referralCode} · {entry.referralsCount} refs · +{entry.referralBonusDaysEarned}d
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={removingLbUid === entry.uid}
                  onClick={() => void handleRemoveLeaderboardEntry(entry)}
                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-red-950/60 border border-red-500/45 text-red-200 text-[11px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{removingLbUid === entry.uid ? 'Removing...' : 'Remove'}</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
