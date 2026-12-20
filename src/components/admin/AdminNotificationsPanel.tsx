import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Bell,
  CheckCircle2,
  Edit3,
  Pause,
  Play,
  RefreshCw,
  Send,
  Trash2,
} from 'lucide-react';
import { useAppPublicConfig } from '../../context/AppPublicConfigContext';
import {
  adminDeleteNotification,
  adminSaveNotification,
  loadAllMemberAccountsForAdmin,
  loadAllNotificationsForAdmin,
  type AppNotificationRecord,
  type MemberAccountRecord,
} from '../../services/cloudSyncService';
import type { PageRoute } from '../../types/football';

const ROUTE_OPTIONS: Array<{ value: '' | PageRoute; label: string }> = [
  { value: '', label: 'No deep-link button' },
  { value: 'daily-free-tips', label: 'Daily Free Tips' },
  { value: 'sure-odds-vip', label: '10+ Sure Odds VIP' },
  { value: 'highstakers-vip', label: 'Highstakers VIP' },
  { value: 'fixed-draws-vip', label: 'Fixed Draws VIP' },
  { value: 'fixed-cs-vip', label: 'Fixed CS VIP' },
  { value: 'fixed-ht-ft-vip', label: 'Fixed Ht/Ft VIP' },
  { value: 'tycoons-vip', label: "Tycoon's VIP" },
  { value: 'best-matches', label: 'Best Analysed Matches' },
  { value: 'ticket-builder', label: 'Acca & Treble Builder' },
  { value: 'match-center', label: 'Live Match Center & Chat' },
  { value: 'model-dashboard', label: 'Model Accuracy Dashboard' },
  { value: 'live-tracker', label: 'Live Scores & Momentum' },
  { value: 'tipster-leaderboard', label: 'Tipster Leaderboard' },
  { value: 'referral-leaderboard', label: 'Referral Leaderboard' },
  { value: 'vip-checkout', label: 'Upgrade & Checkout' },
  { value: 'winning-history', label: 'Winning History' },
  { value: 'account', label: 'Account & VIP Pass' },
  { value: 'assistant', label: 'Football Assistant' },
  { value: 'feedback', label: 'Comments & Feedback' },
  { value: 'faqs', label: "FAQ's" },
  { value: 'contact-us', label: 'Contact Us' },
  { value: 'privacy', label: 'Privacy & Data Control' },
];

export function AdminNotificationsPanel() {
  const {
    refreshPublicConfig,
    latestDailyReport,
    generatingDailyReport,
    generateDailyDigestNow,
  } = useAppPublicConfig();

  const [notifications, setNotifications] = useState<AppNotificationRecord[]>([]);
  const [members, setMembers] = useState<MemberAccountRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishingDigest, setPublishingDigest] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [targetType, setTargetType] = useState<'all' | 'vip' | 'user'>('all');
  const [targetUid, setTargetUid] = useState('');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [level, setLevel] = useState<'info' | 'warning' | 'urgent'>('info');
  const [actionRoute, setActionRoute] = useState<string>('');
  const [active, setActive] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [notifList, memberList] = await Promise.all([
        loadAllNotificationsForAdmin(),
        loadAllMemberAccountsForAdmin().catch(() => [] as MemberAccountRecord[]),
      ]);
      setNotifications(notifList);
      setMembers(memberList);
    } catch (err: any) {
      setError(err?.message || 'Could not load notifications.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const resetForm = () => {
    setEditingId(null);
    setTargetType('all');
    setTargetUid('');
    setTitle('');
    setMessage('');
    setLevel('info');
    setActionRoute('');
    setActive(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (targetType === 'user' && !/^[a-zA-Z0-9_-]{1,128}$/.test(targetUid.trim())) {
      setError('Select a member or enter a valid recipient UID.');
      return;
    }

    setSaving(true);
    try {
      await adminSaveNotification({
        id: editingId || undefined,
        targetType,
        targetUid: targetType === 'user' ? targetUid.trim() : undefined,
        title,
        message,
        level,
        actionRoute,
        active,
        senderLabel: 'Administrator',
      });
      setNotice(editingId ? 'Notification updated.' : 'In-app notification published.');
      resetForm();
      await Promise.all([loadData(), refreshPublicConfig()]);
    } catch (err: any) {
      setError(err?.message || 'Could not save notification.');
    } finally {
      setSaving(false);
    }
  };

  const handleStartEdit = (n: AppNotificationRecord) => {
    setEditingId(n.id);
    setTargetType(n.targetType);
    setTargetUid(n.targetType === 'user' ? n.targetUid : '');
    setTitle(n.title);
    setMessage(n.message);
    setLevel(n.level);
    setActionRoute(n.actionRoute || '');
    setActive(n.active);
    setNotice(null);
    setError(null);
  };

  const handleToggleActive = async (n: AppNotificationRecord) => {
    setError(null);
    setNotice(null);
    try {
      await adminSaveNotification({
        id: n.id,
        targetType: n.targetType,
        targetUid: n.targetType === 'user' ? n.targetUid : undefined,
        title: n.title,
        message: n.message,
        level: n.level,
        actionRoute: n.actionRoute,
        active: !n.active,
        senderLabel: n.senderLabel,
      });
      setNotice(n.active ? 'Notification paused.' : 'Notification activated.');
      await Promise.all([loadData(), refreshPublicConfig()]);
    } catch (err: any) {
      setError(err?.message || 'Could not toggle notification.');
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    setNotice(null);
    try {
      await adminDeleteNotification(id);
      if (editingId === id) resetForm();
      setNotice('Notification deleted.');
      await Promise.all([loadData(), refreshPublicConfig()]);
    } catch (err: any) {
      setError(err?.message || 'Could not delete notification.');
    }
  };

  return (
    <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
          <Bell className="w-4 h-4" />
          <span>In-App Notifications Controller</span>
        </div>
        {editingId ? (
          <button
            type="button"
            onClick={resetForm}
            className="text-[11px] font-bold text-white/70 hover:text-white underline cursor-pointer"
          >
            Cancel Edit
          </button>
        ) : null}
      </div>

      {error ? (
        <div className="bg-red-950/60 border border-red-500/60 rounded-xl p-3 text-xs text-red-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      ) : null}

      {notice ? (
        <div className="bg-[#080808] border border-[#42B874] rounded-xl p-3 text-xs text-[#42B874] flex items-center gap-2 font-bold">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      ) : null}

      <div className="bg-[#080808] border border-[#DDAA18]/50 rounded-xl p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
            <BarChart3 className="w-4 h-4" />
            <span>Auto Daily Prediction Recap</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={generatingDailyReport}
              onClick={async () => {
                setError(null);
                setNotice(null);
                try {
                  const rep = await generateDailyDigestNow();
                  setNotice(
                    rep
                      ? `Recalculated daily recap: ${rep.title}`
                      : 'Daily prediction check completed.',
                  );
                } catch (err: any) {
                  setError(err?.message || 'Could not generate daily recap.');
                }
              }}
              className="px-2.5 py-1.5 rounded-lg bg-[#292929] border border-[#DDAA18]/50 text-[#DDAA18] text-[11px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3 h-3 ${generatingDailyReport ? 'animate-spin' : ''}`}
              />
              <span>Refresh Recap</span>
            </button>

            {latestDailyReport ? (
              <button
                type="button"
                disabled={publishingDigest}
                onClick={async () => {
                  setError(null);
                  setNotice(null);
                  setPublishingDigest(true);
                  try {
                    await adminSaveNotification({
                      id: latestDailyReport.id,
                      targetType: 'all',
                      title: latestDailyReport.title.slice(0, 120),
                      message: latestDailyReport.message.slice(0, 600),
                      level: latestDailyReport.level,
                      actionRoute: latestDailyReport.actionRoute.slice(0, 40),
                      active: true,
                      senderLabel: 'Daily Performance Engine',
                    });
                    setNotice('Published today performance recap to Firestore for all users!');
                    await Promise.all([loadData(), refreshPublicConfig()]);
                  } catch (err: any) {
                    setError(err?.message || 'Could not publish daily recap to Firestore.');
                  } finally {
                    setPublishingDigest(false);
                  }
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#DDAA18] text-[#080808] text-[11px] font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
              >
                <Send className="w-3 h-3" />
                <span>{publishingDigest ? 'Syncing...' : 'Sync to Firestore'}</span>
              </button>
            ) : null}
          </div>
        </div>

        {latestDailyReport ? (
          <div className="text-xs space-y-1">
            <p className="font-bold text-white">{latestDailyReport.title}</p>
            <p className="text-white/75 leading-relaxed">{latestDailyReport.message}</p>
          </div>
        ) : (
          <p className="text-xs text-white/60">
            Click Refresh Recap to compute today&apos;s prediction performance report immediately.
          </p>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div>
            <label className="block text-[10px] font-bold text-[#DDAA18] mb-0.5">Audience</label>
            <select
              value={targetType}
              onChange={(e) => setTargetType(e.target.value as 'all' | 'vip' | 'user')}
              className="w-full min-h-[38px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs font-bold"
            >
              <option value="all">All App Users & Guests</option>
              <option value="vip">VIP Verified Members Only</option>
              <option value="user">Specific Member (Direct)</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold text-[#DDAA18] mb-0.5">Priority</label>
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value as 'info' | 'warning' | 'urgent')}
              className="w-full min-h-[38px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs font-bold"
            >
              <option value="info">Standard Gold Alert</option>
              <option value="warning">Amber Update</option>
              <option value="urgent">Urgent Red Alert</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold text-[#DDAA18] mb-0.5">
              Tap Action Page
            </label>
            <select
              value={actionRoute}
              onChange={(e) => setActionRoute(e.target.value)}
              className="w-full min-h-[38px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs font-bold"
            >
              {ROUTE_OPTIONS.map((r) => (
                <option key={r.value || 'none'} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {targetType === 'user' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <select
              aria-label="Choose registered member"
              value={members.some((m) => m.uid === targetUid) ? targetUid : ''}
              onChange={(e) => {
                if (e.target.value) setTargetUid(e.target.value);
              }}
              className="min-h-[38px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs"
            >
              <option value="">Select member from directory...</option>
              {members.map((m) => (
                <option key={m.uid} value={m.uid}>
                  {m.displayName} ({m.email || m.uid})
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              maxLength={128}
              value={targetUid}
              onChange={(e) => setTargetUid(e.target.value)}
              placeholder="Or paste target User UID"
              className="min-h-[38px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs font-mono"
            />
          </div>
        ) : null}

        <input
          type="text"
          required
          maxLength={120}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Notification headline (e.g. Fresh VIP Picks Posted)"
          className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs"
        />

        <textarea
          rows={2}
          required
          maxLength={600}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Write the notification message users will see in their bell drawer..."
          className="w-full px-3 py-2 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex items-center gap-2 text-xs text-white/85 cursor-pointer">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="w-4 h-4 accent-[#DDAA18]"
            />
            <span>Deliver immediately (active)</span>
          </label>

          <button
            type="submit"
            disabled={saving}
            className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{saving ? 'Sending...' : editingId ? 'Update Notification' : 'Send Notification'}</span>
          </button>
        </div>
      </form>

      <div className="space-y-2 pt-2 border-t border-white/10">
        {loading ? (
          <p className="text-xs text-white/60 text-center py-3">Loading notifications...</p>
        ) : notifications.length === 0 ? (
          <p className="text-xs text-white/60 text-center py-3">
            No notifications published yet.
          </p>
        ) : (
          notifications.map((n) => (
            <div
              key={n.id}
              className="bg-[#080808] border border-white/15 rounded-xl p-3 flex flex-wrap items-start justify-between gap-2 text-xs"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[#DDAA18] font-extrabold">{n.title}</span>
                  <span className="px-2 py-0.5 rounded-full bg-white/10 text-white/80 text-[10px] font-bold uppercase">
                    {n.targetType === 'all'
                      ? 'All Users'
                      : n.targetType === 'vip'
                        ? 'VIP Only'
                        : `Direct: ${n.targetUid.slice(0, 10)}...`}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                      n.active ? 'bg-[#43A842]/20 text-[#42B874]' : 'bg-white/10 text-white/55'
                    }`}
                  >
                    {n.active ? 'Active' : 'Paused'}
                  </span>
                </div>
                <p className="text-white/80 text-xs">{n.message}</p>
                {n.actionRoute ? (
                  <p className="text-[10px] text-[#DDAA18]/80">Links to: {n.actionRoute}</p>
                ) : null}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleStartEdit(n)}
                  className="px-2.5 py-1 rounded-lg bg-[#292929] border border-white/20 text-white text-[11px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleActive(n)}
                  className="px-2.5 py-1 rounded-lg bg-[#292929] border border-[#DDAA18]/50 text-[#DDAA18] text-[11px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer"
                >
                  {n.active ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  <span>{n.active ? 'Pause' : 'Resume'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(n.id)}
                  className="px-2.5 py-1 rounded-lg bg-red-950/60 border border-red-500/60 text-red-300 text-[11px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
