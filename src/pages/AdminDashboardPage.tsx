import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Filter,
  Inbox,
  LayoutDashboard,
  Lock,
  Mail,
  Megaphone,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Trophy,
  Users,
} from 'lucide-react';
import { SectionHeading } from '../components/SectionHeading';
import { AdminAppControlsPanel } from '../components/admin/AdminAppControlsPanel';
import { AdminCommentsPanel } from '../components/admin/AdminCommentsPanel';
import { AdminMembersPanel } from '../components/admin/AdminMembersPanel';
import { AdminOverviewPanel } from '../components/admin/AdminOverviewPanel';
import { AdminPostGeneratorPanel } from '../components/admin/AdminPostGeneratorPanel';
import { AdminTipsPanel } from '../components/admin/AdminTipsPanel';
import { useAppAuth } from '../context/AppAuthContext';
import {
  adminDeleteFeedbackMessage,
  adminMarkDeletionCompleted,
  adminUpdateFeedbackFull,
  loadAllFeedbackForAdmin,
  loadAllMemberAccountsForAdmin,
  loadAllPublicCommentsForAdmin,
  loadAllVipPaymentRequestsForAdmin,
  loadDeletionRequestsForAdmin,
  loadReferralLeaderboard,
  type CloudFeedbackRecord,
  type MemberAccountRecord,
  type ReferralLeaderboardRecord,
  type VipPaymentRequestRecord,
} from '../services/cloudSyncService';
import type { FeedbackCategory } from '../services/localGuestStore';
import type { PageRoute } from '../types/football';

type AdminTab = 'overview' | 'tips' | 'posts' | 'inbox' | 'comments' | 'members' | 'settings';

interface AdminDashboardPageProps {
  onNavigate: (route: PageRoute) => void;
}

interface DeletionRequestItem {
  id: string;
  requesterType: string;
  requesterUid: string;
  contactEmail: string;
  reason: string;
  status: 'requested' | 'completed';
  createdAtIso: string;
}

export function AdminDashboardPage({ onNavigate }: AdminDashboardPageProps) {
  const { user, isAdmin, signInWithGoogle, signInWithEmail, signOutUser } = useAppAuth();
  const [messages, setMessages] = useState<CloudFeedbackRecord[]>([]);
  const [deletionRequests, setDeletionRequests] = useState<DeletionRequestItem[]>([]);
  const [overviewMembers, setOverviewMembers] = useState<MemberAccountRecord[]>([]);
  const [overviewPayments, setOverviewPayments] = useState<VipPaymentRequestRecord[]>([]);
  const [overviewLeaderboard, setOverviewLeaderboard] = useState<ReferralLeaderboardRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'new' | 'in_review' | 'resolved'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');

  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [statusDrafts, setStatusDrafts] = useState<Record<string, 'new' | 'in_review' | 'resolved'>>({});
  const [subjectDrafts, setSubjectDrafts] = useState<Record<string, string>>({});
  const [messageDrafts, setMessageDrafts] = useState<Record<string, string>>({});
  const [categoryDrafts, setCategoryDrafts] = useState<Record<string, FeedbackCategory>>({});
  const [commentsCount, setCommentsCount] = useState<number>(0);
  const [pendingVipPaymentsCount, setPendingVipPaymentsCount] = useState<number>(0);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [emailProviderStatus, setEmailProviderStatus] = useState<{
    configured: boolean;
    provider: string;
  } | null>(null);

  // Stage 1: Firebase sign-in inputs when not signed in as admin
  const [signInEmailInput, setSignInEmailInput] = useState('');
  const [signInPasswordInput, setSignInPasswordInput] = useState('');
  const [showSignInPassword, setShowSignInPassword] = useState(false);
  const [signInBusy, setSignInBusy] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);

  // Stage 2: Server-verified Admin Passcode activation (in-memory token only)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [passcodeConfigured, setPasscodeConfigured] = useState<boolean | null>(null);
  const [gateEmail, setGateEmail] = useState('');
  const [gatePassword, setGatePassword] = useState('');
  const [gateConfirmPassword, setGateConfirmPassword] = useState('');
  const [showGatePassword, setShowGatePassword] = useState(false);
  const [showGateConfirmPassword, setShowGateConfirmPassword] = useState(false);
  const [gateBusy, setGateBusy] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin || !user) {
      setAdminToken(null);
      setPasscodeConfigured(null);
      setShowGatePassword(false);
      setShowGateConfirmPassword(false);
      setMessages([]);
      setDeletionRequests([]);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const idToken = await user.getIdToken();
        const res = await fetch('/api/admin/status', {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        const data = await res.json().catch(() => ({}));
        if (!cancelled && res.ok) {
          setPasscodeConfigured(Boolean(data?.configured));
        }
      } catch {
        if (!cancelled) setPasscodeConfigured(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isAdmin, user]);

  const loadData = useCallback(async () => {
    if (!isAdmin || !adminToken) return;
    setLoading(true);
    setError(null);
    try {
      const [fbList, delList, emailRes, commentList, vipPayList, memberList, lbList] =
        await Promise.all([
          loadAllFeedbackForAdmin(),
          loadDeletionRequestsForAdmin(),
          fetch('/api/email/status')
            .then((r) => r.json())
            .catch(() => null),
          loadAllPublicCommentsForAdmin().catch(() => []),
          loadAllVipPaymentRequestsForAdmin().catch(() => []),
          loadAllMemberAccountsForAdmin().catch(() => []),
          loadReferralLeaderboard(25).catch(() => []),
        ]);
      setMessages(fbList);
      setDeletionRequests(delList);
      setOverviewMembers(memberList);
      setOverviewPayments(vipPayList);
      setOverviewLeaderboard(lbList);
      setCommentsCount(commentList.length);
      setPendingVipPaymentsCount(vipPayList.filter((r) => r.status === 'pending').length);
      if (emailRes) setEmailProviderStatus(emailRes);

      const nextReplies: Record<string, string> = {};
      const nextStatuses: Record<string, 'new' | 'in_review' | 'resolved'> = {};
      const nextSubjects: Record<string, string> = {};
      const nextMessages: Record<string, string> = {};
      const nextCats: Record<string, FeedbackCategory> = {};
      for (const item of fbList) {
        nextReplies[item.id] = item.adminReply || '';
        nextStatuses[item.id] = item.status;
        nextSubjects[item.id] = item.subject;
        nextMessages[item.id] = item.message;
        nextCats[item.id] = item.category;
      }
      setReplyDrafts(nextReplies);
      setStatusDrafts(nextStatuses);
      setSubjectDrafts(nextSubjects);
      setMessageDrafts(nextMessages);
      setCategoryDrafts(nextCats);
    } catch (err: any) {
      setError(err?.message || 'Unable to load administrator records.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, adminToken]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleAdminFirebaseGoogle = async () => {
    setSignInError(null);
    setSignInBusy(true);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      setSignInError(err?.message || 'Google sign-in failed.');
    } finally {
      setSignInBusy(false);
    }
  };

  const handleAdminFirebaseEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setSignInError(null);
    setSignInBusy(true);
    try {
      await signInWithEmail(signInEmailInput, signInPasswordInput);
      setSignInPasswordInput('');
      setShowSignInPassword(false);
    } catch (err: any) {
      setSignInError(err?.message || 'Invalid email or password.');
    } finally {
      setSignInBusy(false);
    }
  };

  const handleAdminActivateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setGateError(null);
    setGateBusy(true);

    try {
      const idToken = await user.getIdToken();
      const endpoint = passcodeConfigured === false ? '/api/admin/setup' : '/api/admin/verify';
      const body =
        passcodeConfigured === false
          ? {
              email: gateEmail.trim(),
              password: gatePassword,
              confirmPassword: gateConfirmPassword,
            }
          : {
              email: gateEmail.trim(),
              password: gatePassword,
            };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.adminToken) {
        throw new Error(data?.error || 'Invalid administrator credentials. Access denied.');
      }

      setAdminToken(String(data.adminToken));
      setPasscodeConfigured(true);
      setGatePassword('');
      setGateConfirmPassword('');
      setShowGatePassword(false);
      setShowGateConfirmPassword(false);
    } catch (err: any) {
      setGateError(err?.message || 'Invalid administrator credentials. Access denied.');
    } finally {
      setGateBusy(false);
    }
  };

  const filteredMessages = useMemo(() => {
    return messages.filter((m) => {
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
      return true;
    });
  }, [messages, statusFilter, categoryFilter]);

  const openInboxCount = useMemo(
    () => messages.filter((m) => m.status !== 'resolved').length,
    [messages],
  );

  const handleSaveAndReply = async (item: CloudFeedbackRecord, sendEmailReply: boolean) => {
    if (!user || !adminToken) return;
    setSavingId(item.id);
    setActionNotice((prev) => {
      const copy = { ...prev };
      delete copy[item.id];
      return copy;
    });

    const replyText = (replyDrafts[item.id] || '').trim();
    const nextStatus = statusDrafts[item.id] || item.status;
    const nextSubject = (subjectDrafts[item.id] ?? item.subject).trim() || item.subject;
    const nextMessage = (messageDrafts[item.id] ?? item.message).trim() || item.message;
    const nextCategory = categoryDrafts[item.id] || item.category;

    try {
      await adminUpdateFeedbackFull({
        id: item.id,
        status: nextStatus,
        adminReply: replyText,
        subject: nextSubject,
        message: nextMessage,
        category: nextCategory,
      });

      let noticeMsg = 'Saved status and reply in Firestore.';
      let noticeOk = true;

      if (sendEmailReply && replyText) {
        if (!item.voluntaryEmail) {
          noticeOk = false;
          noticeMsg =
            'Reply saved in app database, but no user email was provided for email delivery.';
        } else {
          const idToken = await user.getIdToken();
          const res = await fetch('/api/email/admin-reply', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
              'X-Admin-Session': adminToken,
            },
            body: JSON.stringify({
              ticketId: item.id,
              recipientEmail: item.voluntaryEmail,
              recipientName: item.senderName,
              originalSubject: item.subject,
              replyText,
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok && data?.sent) {
            noticeMsg = `Reply saved in database and emailed to ${item.voluntaryEmail}.`;
          } else {
            noticeOk = false;
            noticeMsg = `Reply saved in database, but email delivery failed: ${data?.error || 'Email service unavailable'}`;
          }
        }
      }

      setActionNotice((prev) => ({
        ...prev,
        [item.id]: { ok: noticeOk, text: noticeMsg },
      }));
      await loadData();
    } catch (err: any) {
      setActionNotice((prev) => ({
        ...prev,
        [item.id]: {
          ok: false,
          text: err?.message || 'Could not update this record.',
        },
      }));
    } finally {
      setSavingId(null);
    }
  };

  const handleDeleteRecord = async (id: string) => {
    setSavingId(id);
    try {
      await adminDeleteFeedbackMessage(id);
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to delete message.');
    } finally {
      setSavingId(null);
    }
  };

  const handleMarkDeletionDone = async (id: string) => {
    try {
      await adminMarkDeletionCompleted(id);
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Could not update deletion request status.');
    }
  };

  if (!isAdmin) {
    return (
      <div className="space-y-5">
        <SectionHeading title="ADMINISTRATOR DASHBOARD" />
        <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-5 space-y-4">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-xl bg-[#DDAA18] flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6 text-[#080808]" />
            </div>
            <h3 className="text-[#DDAA18] font-extrabold text-base">
              Verified Administrator Sign-In Required
            </h3>
            <p className="text-white/80 text-xs sm:text-sm max-w-md mx-auto leading-relaxed">
              {user
                ? `Currently signed in as ${user.email || 'another account'}. Access is strictly denied unless signed in with the verified administrator email.`
                : 'Enter the verified administrator account credentials to continue to dashboard activation.'}
            </p>
          </div>

          {user ? (
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#080808] border border-[#DDAA18] text-[#DDAA18] font-extrabold text-xs uppercase cursor-pointer"
              >
                Sign Out & Switch Account
              </button>
              <button
                type="button"
                onClick={() => onNavigate('home')}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#080808] text-white/80 font-bold text-xs uppercase cursor-pointer"
              >
                Return Home
              </button>
            </div>
          ) : (
            <div className="max-w-md mx-auto space-y-3">
              <button
                type="button"
                disabled={signInBusy}
                onClick={() => void handleAdminFirebaseGoogle()}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-white text-[#080808] font-extrabold text-xs sm:text-sm hover:bg-gray-100 cursor-pointer disabled:opacity-60"
              >
                Continue with Google (Admin Account)
              </button>

              <form onSubmit={handleAdminFirebaseEmail} className="space-y-2.5 pt-2 border-t border-white/10">
                <input
                  type="email"
                  required
                  value={signInEmailInput}
                  onChange={(e) => setSignInEmailInput(e.target.value)}
                  placeholder="Administrator email"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs sm:text-sm focus:outline-none focus:border-[#DDAA18]"
                />
                <div className="relative">
                  <input
                    type={showSignInPassword ? 'text' : 'password'}
                    required
                    value={signInPasswordInput}
                    onChange={(e) => setSignInPasswordInput(e.target.value)}
                    placeholder="Account password"
                    className="w-full min-h-[42px] pl-3.5 pr-20 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs sm:text-sm focus:outline-none focus:border-[#DDAA18]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSignInPassword((prev) => !prev)}
                    aria-label={showSignInPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showSignInPassword}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[#DDAA18] hover:bg-[#292929] text-[11px] font-bold cursor-pointer transition"
                  >
                    {showSignInPassword ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Hide</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>Show</span>
                      </>
                    )}
                  </button>
                </div>
                {signInError ? (
                  <p className="text-red-300 bg-red-950/60 border border-red-500/50 rounded-xl p-2.5 text-xs">
                    {signInError}
                  </p>
                ) : null}
                <button
                  type="submit"
                  disabled={signInBusy}
                  className="w-full min-h-[44px] px-5 py-2 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase tracking-wider hover:brightness-110 cursor-pointer disabled:opacity-60"
                >
                  {signInBusy ? 'Verifying...' : 'Sign In'}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (!adminToken) {
    const isFirstRunSetup = passcodeConfigured === false;
    return (
      <div className="space-y-5">
        <SectionHeading title="ADMINISTRATOR ACTIVATION" />
        <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-5 space-y-4 max-w-md mx-auto">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-xl bg-[#DDAA18] flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6 text-[#080808]" />
            </div>
            <h3 className="text-[#DDAA18] font-extrabold text-base">
              {isFirstRunSetup ? 'Set Up Admin Activation Password' : 'Activate Admin Dashboard'}
            </h3>
            <p className="text-white/75 text-xs leading-relaxed">
              {isFirstRunSetup
                ? 'First-time setup: enter your admin email and choose your dashboard password (or set ADMIN_PASSCODE in Settings -> Secrets).'
                : 'Enter the exact administrator email and activation password. Wrong credentials are always denied.'}
            </p>
          </div>

          <form onSubmit={handleAdminActivateSubmit} className="space-y-3">
            <div>
              <label htmlFor="admin-gate-email" className="block text-xs font-bold text-[#DDAA18] mb-1">
                Administrator Email
              </label>
              <input
                id="admin-gate-email"
                type="email"
                required
                value={gateEmail}
                onChange={(e) => setGateEmail(e.target.value)}
                placeholder="Enter administrator email"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-sm focus:outline-none focus:border-[#DDAA18]"
              />
            </div>

            <div>
              <label htmlFor="admin-gate-password" className="block text-xs font-bold text-[#DDAA18] mb-1">
                {isFirstRunSetup ? 'New Activation Password (min 8 chars)' : 'Activation Password'}
              </label>
              <div className="relative">
                <input
                  id="admin-gate-password"
                  type={showGatePassword ? 'text' : 'password'}
                  required
                  minLength={isFirstRunSetup ? 8 : 1}
                  value={gatePassword}
                  onChange={(e) => setGatePassword(e.target.value)}
                  placeholder="Enter activation password"
                  className="w-full min-h-[44px] pl-3.5 pr-20 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-sm focus:outline-none focus:border-[#DDAA18]"
                />
                <button
                  type="button"
                  onClick={() => setShowGatePassword((prev) => !prev)}
                  aria-label={showGatePassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showGatePassword}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[#DDAA18] hover:bg-[#292929] text-[11px] font-bold cursor-pointer transition"
                >
                  {showGatePassword ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Hide</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>Show</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {isFirstRunSetup ? (
              <div>
                <label htmlFor="admin-gate-confirm" className="block text-xs font-bold text-[#DDAA18] mb-1">
                  Confirm Activation Password
                </label>
                <div className="relative">
                  <input
                    id="admin-gate-confirm"
                    type={showGateConfirmPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={gateConfirmPassword}
                    onChange={(e) => setGateConfirmPassword(e.target.value)}
                    placeholder="Re-enter activation password"
                    className="w-full min-h-[44px] pl-3.5 pr-20 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-sm focus:outline-none focus:border-[#DDAA18]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowGateConfirmPassword((prev) => !prev)}
                    aria-label={showGateConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    aria-pressed={showGateConfirmPassword}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[#DDAA18] hover:bg-[#292929] text-[11px] font-bold cursor-pointer transition"
                  >
                    {showGateConfirmPassword ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Hide</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>Show</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : null}

            {gateError ? (
              <div className="bg-red-950/60 border border-red-500/60 rounded-xl p-3 text-xs text-red-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{gateError}</span>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={gateBusy || passcodeConfigured === null}
              className="w-full min-h-[46px] rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase tracking-wider hover:brightness-110 transition cursor-pointer disabled:opacity-60"
            >
              {gateBusy
                ? 'Verifying...'
                : isFirstRunSetup
                  ? 'Save Password & Activate'
                  : 'Verify & Activate Dashboard'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const navItems: Array<{
    id: AdminTab;
    label: string;
    shortLabel: string;
    badge?: number;
    icon: typeof Trophy;
  }> = [
    { id: 'overview', label: 'Overview', shortLabel: 'Overview', icon: LayoutDashboard },
    {
      id: 'members',
      label: 'Members & VIP',
      shortLabel: 'Members',
      badge: pendingVipPaymentsCount > 0 ? pendingVipPaymentsCount : undefined,
      icon: Users,
    },
    { id: 'tips', label: 'Tips & History', shortLabel: 'Tips', icon: Trophy },
    { id: 'posts', label: 'Daily Posts', shortLabel: 'Posts', icon: Send },
    {
      id: 'inbox',
      label: 'Inbox',
      shortLabel: 'Inbox',
      badge: openInboxCount > 0 ? openInboxCount : undefined,
      icon: Inbox,
    },
    {
      id: 'comments',
      label: 'Comments',
      shortLabel: 'Comments',
      badge: commentsCount > 0 ? commentsCount : undefined,
      icon: MessageSquare,
    },
    { id: 'settings', label: 'App Controls', shortLabel: 'Controls', icon: Megaphone },
  ];

  return (
    <div className="space-y-4">
      <div className="print:hidden space-y-4">
        <SectionHeading title="ADMINISTRATOR DASHBOARD" />

        <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#DDAA18] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-[#080808]" />
            </div>
            <div className="min-w-0">
              <p className="text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider truncate">
                Verified Admin: {user?.email}
              </p>
              <p className="text-white/75 text-xs mt-0.5 truncate">
                {overviewMembers.length} member(s) · {pendingVipPaymentsCount} pending payment(s) ·{' '}
                {emailProviderStatus
                  ? emailProviderStatus.configured
                    ? 'Email active (Resend)'
                    : 'Resend not configured'
                  : 'Checking email...'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadData()}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#080808] border border-[#DDAA18] text-[#DDAA18] text-xs font-extrabold uppercase inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => setAdminToken(null)}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#080808] border border-white/25 text-white/85 text-xs font-bold uppercase inline-flex items-center gap-1.5 hover:border-[#DDAA18] cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Lock</span>
            </button>
          </div>
        </div>

        {/* Scrollable horizontal tabs on phone/tablet */}
        <div className="lg:hidden flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {navItems.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-extrabold uppercase inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ${
                  active
                    ? 'bg-[#DDAA18] text-[#080808]'
                    : 'bg-[#292929] border border-[#DDAA18]/40 text-white/85'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.shortLabel}</span>
                {tab.badge ? (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums leading-none ${
                      active ? 'bg-[#080808] text-[#DDAA18]' : 'bg-[#DDAA18] text-[#080808]'
                    }`}
                  >
                    {tab.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {error ? (
          <div className="bg-red-950/60 border border-red-500/60 rounded-xl p-3 text-xs text-red-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        ) : null}
      </div>

      {/* Desktop Sidebar + Main Workspace */}
      <div className="lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-5 items-start">
        <aside
          aria-label="Admin sections"
          className="hidden lg:flex flex-col gap-1.5 bg-[#292929] border border-[#DDAA18]/50 rounded-2xl p-2.5 sticky top-20 print:hidden"
        >
          <p className="px-3 pt-1.5 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-white/50">
            Admin Sections
          </p>
          {navItems.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`w-full min-h-[42px] px-3 py-2 rounded-xl text-xs font-extrabold uppercase flex items-center justify-between gap-2 transition cursor-pointer ${
                  active
                    ? 'bg-[#DDAA18] text-[#080808]'
                    : 'text-white/85 hover:bg-[#080808]/60 hover:text-white'
                }`}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </span>
                {tab.badge ? (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums leading-none shrink-0 ${
                      active ? 'bg-[#080808] text-[#DDAA18]' : 'bg-[#DDAA18] text-[#080808]'
                    }`}
                  >
                    {tab.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </aside>

        <div className="min-w-0 space-y-5">
          {activeTab === 'overview' ? (
            <AdminOverviewPanel
              members={overviewMembers}
              payments={overviewPayments}
              leaderboard={overviewLeaderboard}
              openInboxCount={openInboxCount}
              totalInboxCount={messages.length}
              commentsCount={commentsCount}
              loading={loading}
              onSelectTab={setActiveTab}
              onNavigatePublic={onNavigate}
            />
          ) : null}

          {activeTab === 'tips' && user ? (
            <AdminTipsPanel user={user} adminToken={adminToken} />
          ) : null}

          {activeTab === 'comments' ? (
            <AdminCommentsPanel onCountChange={setCommentsCount} />
          ) : null}

          {activeTab === 'members' && user ? (
            <AdminMembersPanel
              user={user}
              adminToken={adminToken}
              feedbackCount={messages.length}
              deletionCount={deletionRequests.length}
              onPendingPaymentsCountChange={setPendingVipPaymentsCount}
            />
          ) : null}

          {activeTab === 'posts' ? <AdminPostGeneratorPanel /> : null}

          {activeTab === 'settings' && user ? (
            <AdminAppControlsPanel user={user} adminToken={adminToken} />
          ) : null}

          {activeTab === 'inbox' ? (
            <>
              <div className="bg-[#292929] border border-[#DDAA18]/60 rounded-2xl p-3.5 flex flex-wrap items-center gap-3">
        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#DDAA18] uppercase">
          <Filter className="w-3.5 h-3.5" />
          Filters:
        </span>

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as any)}
          className="min-h-[38px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs font-bold"
        >
          <option value="all">All Statuses</option>
          <option value="new">New</option>
          <option value="in_review">In Review</option>
          <option value="resolved">Resolved</option>
        </select>

        <select
          aria-label="Filter by category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="min-h-[38px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs font-bold"
        >
          <option value="all">All Categories</option>
          <option value="comment">Comment</option>
          <option value="suggestion">Suggestion</option>
          <option value="problem">Problem Report</option>
          <option value="question">Question</option>
          <option value="feedback">General Feedback</option>
          <option value="assistant_escalation">Assistant Escalation</option>
        </select>
      </div>

      <div className="space-y-4">
        {filteredMessages.length === 0 ? (
          <div className="bg-[#292929] border border-[#DDAA18]/40 rounded-2xl p-5 text-center text-xs text-white/70">
            {loading ? 'Loading messages...' : 'No submissions match the selected filters.'}
          </div>
        ) : (
          filteredMessages.map((item) => {
            const notice = actionNotice[item.id];
            return (
              <div
                key={item.id}
                className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#DDAA18] text-[#080808] font-extrabold uppercase">
                      {item.category.replace('_', ' ')}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#080808] text-white border border-white/20 font-bold uppercase">
                      {item.senderType}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-bold uppercase ${
                        item.emailDeliveryStatus === 'sent'
                          ? 'bg-[#42B874]/20 text-[#42B874]'
                          : 'bg-amber-500/20 text-[#DDAA18]'
                      }`}
                    >
                      Admin Email: {item.emailDeliveryStatus}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-white/70">
                    <Clock className="w-3 h-3 text-[#DDAA18]" />
                    {new Date(item.createdAtIso).toLocaleString()}
                  </span>
                </div>

                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-bold text-[#DDAA18] mb-0.5">
                        Subject (Admin Editable)
                      </label>
                      <input
                        type="text"
                        maxLength={120}
                        value={subjectDrafts[item.id] ?? item.subject}
                        onChange={(e) =>
                          setSubjectDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        className="w-full min-h-[36px] px-3 rounded-xl bg-[#080808] border border-white/20 text-white text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-[#DDAA18] mb-0.5">
                        Category
                      </label>
                      <select
                        value={categoryDrafts[item.id] || item.category}
                        onChange={(e) =>
                          setCategoryDrafts((prev) => ({
                            ...prev,
                            [item.id]: e.target.value as FeedbackCategory,
                          }))
                        }
                        className="w-full min-h-[36px] px-2.5 rounded-xl bg-[#080808] border border-white/20 text-white text-xs font-bold"
                      >
                        <option value="comment">Comment</option>
                        <option value="suggestion">Suggestion</option>
                        <option value="problem">Problem Report</option>
                        <option value="question">Question</option>
                        <option value="feedback">General Feedback</option>
                        <option value="assistant_escalation">Assistant Escalation</option>
                      </select>
                    </div>
                  </div>
                  <p className="text-[#DDAA18] text-xs font-semibold">
                    From: {item.senderName}{' '}
                    {item.voluntaryEmail ? `(${item.voluntaryEmail})` : '(No email provided)'}
                  </p>
                  <div>
                    <label className="block text-[10px] font-bold text-white/60 mb-0.5">
                      Message Body (Admin Editable)
                    </label>
                    <textarea
                      rows={2}
                      maxLength={2500}
                      value={messageDrafts[item.id] ?? item.message}
                      onChange={(e) =>
                        setMessageDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-[#080808] border border-white/15 text-xs text-white/90"
                    />
                  </div>
                </div>

                {item.conversationExcerpt ? (
                  <details className="bg-[#080808] border border-[#DDAA18]/40 rounded-xl p-3 text-xs">
                    <summary className="text-[#DDAA18] font-bold cursor-pointer">
                      View Assistant Conversation Context
                    </summary>
                    <pre className="mt-2 whitespace-pre-wrap text-white/80 font-sans text-[11px] leading-relaxed">
                      {item.conversationExcerpt}
                    </pre>
                  </details>
                ) : null}

                {item.emailDeliveryError ? (
                  <p className="text-[11px] text-amber-300">
                    Email log: {item.emailDeliveryError}
                  </p>
                ) : null}

                <div className="space-y-2 pt-2 border-t border-white/10">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                        Administrator Response
                      </label>
                      <textarea
                        rows={2}
                        maxLength={2500}
                        value={replyDrafts[item.id] ?? ''}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        placeholder="Write a reply for the user account / email..."
                        className="w-full px-3 py-2 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs focus:outline-none focus:border-[#DDAA18]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                        Ticket Status
                      </label>
                      <select
                        value={statusDrafts[item.id] || item.status}
                        onChange={(e) =>
                          setStatusDrafts((prev) => ({
                            ...prev,
                            [item.id]: e.target.value as any,
                          }))
                        }
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs font-bold"
                      >
                        <option value="new">New</option>
                        <option value="in_review">In Review</option>
                        <option value="resolved">Resolved</option>
                      </select>
                    </div>
                  </div>

                  {notice ? (
                    <div
                      className={`rounded-xl p-2.5 text-xs flex items-start gap-2 border ${
                        notice.ok
                          ? 'bg-[#080808] border-[#42B874] text-[#42B874]'
                          : 'bg-[#080808] border-[#DDAA18] text-[#DDAA18]'
                      }`}
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{notice.text}</span>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={savingId === item.id}
                        onClick={() => void handleSaveAndReply(item, false)}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#080808] border border-[#DDAA18] text-[#DDAA18] font-extrabold text-[11px] uppercase inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Save Status & Reply</span>
                      </button>

                      {item.voluntaryEmail ? (
                        <button
                          type="button"
                          disabled={savingId === item.id || !(replyDrafts[item.id] || '').trim()}
                          onClick={() => void handleSaveAndReply(item, true)}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-[11px] uppercase inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <Mail className="w-3.5 h-3.5" />
                          <span>Save & Email User</span>
                        </button>
                      ) : null}
                    </div>

                    <button
                      type="button"
                      disabled={savingId === item.id}
                      onClick={() => void handleDeleteRecord(item.id)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-red-950/60 border border-red-500/60 text-red-300 font-bold text-[11px] uppercase inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {deletionRequests.length > 0 ? (
        <div className="space-y-3 pt-2">
          <h3 className="text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
            Personal Data Deletion Requests ({deletionRequests.length})
          </h3>
          <div className="space-y-2">
            {deletionRequests.map((req) => (
              <div
                key={req.id}
                className="bg-[#292929] border border-[#DDAA18]/60 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-0.5">
                  <p className="text-white font-bold">
                    {req.requesterType.toUpperCase()} ({req.requesterUid}) ·{' '}
                    {req.contactEmail || 'No email'}
                  </p>
                  <p className="text-white/70">{req.reason || 'Data deletion request'}</p>
                  <p className="text-white/50 text-[11px]">
                    {new Date(req.createdAtIso).toLocaleString()} · Status: {req.status}
                  </p>
                </div>
                {req.status === 'requested' ? (
                  <button
                    type="button"
                    onClick={() => void handleMarkDeletionDone(req.id)}
                    className="px-3 py-1.5 rounded-lg bg-[#DDAA18] text-[#080808] font-extrabold uppercase text-[11px] cursor-pointer"
                  >
                    Mark Completed
                  </button>
                ) : (
                  <span className="px-2.5 py-1 rounded-full bg-[#42B874]/20 text-[#42B874] font-bold uppercase text-[11px]">
                    Completed
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : null}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
