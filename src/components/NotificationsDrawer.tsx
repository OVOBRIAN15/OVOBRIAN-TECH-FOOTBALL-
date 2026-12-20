import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bell,
  BellRing,
  CheckCheck,
  Clock,
  Crown,
  Megaphone,
  RefreshCw,
  User,
  X,
} from 'lucide-react';
import { useAppPublicConfig } from '../context/AppPublicConfigContext';
import type { PageRoute } from '../types/football';

const VALID_ROUTES = new Set<PageRoute>([
  'home',
  'daily-free-tips',
  'winning-history',
  'faqs',
  'sure-odds-vip',
  'highstakers-vip',
  'contact-us',
  'fixed-draws-vip',
  'fixed-cs-vip',
  'fixed-ht-ft-vip',
  'tycoons-vip',
  'best-matches',
  'ticket-builder',
  'match-center',
  'model-dashboard',
  'live-tracker',
  'tipster-leaderboard',
  'referral-leaderboard',
  'vip-checkout',
  'account',
  'assistant',
  'feedback',
  'privacy',
  'admin',
]);

export function NotificationsDrawer({
  onNavigate,
}: {
  onNavigate: (route: PageRoute) => void;
}) {
  const {
    notifications,
    dailyPerfReports,
    latestDailyReport,
    generatingDailyReport,
    generateDailyDigestNow,
    sendBrowserAlertForReport,
    pushSupported,
    pushSubscribed,
    pushSubscriberCount,
    pushBusy,
    enableAutomaticPushPopups,
    disableAutomaticPushPopups,
    sendTestPushPopup,
    unreadNotifCount,
    readNotifIds,
    notifDrawerOpen,
    closeNotifDrawer,
    markNotificationRead,
    markAllNotificationsRead,
    siteContent,
  } = useAppPublicConfig();

  const [browserPerm, setBrowserPerm] = useState<string>(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      return window.Notification.permission;
    }
    return 'unsupported';
  });
  const [actionStatus, setActionStatus] = useState<string | null>(null);

  const summaryStats = useMemo(() => {
    const latestDayKey = dailyPerfReports[0]?.dateKey;
    if (!latestDayKey) return null;
    const dayReports = dailyPerfReports.filter(
      (r) => r.dateKey === latestDayKey && !r.isCombinedVip,
    );
    const vipWon = dayReports
      .filter((r) => r.sectionKey && r.sectionKey !== 'daily-free-tips')
      .reduce((sum, r) => sum + r.wonCount, 0);
    const vipLost = dayReports
      .filter((r) => r.sectionKey && r.sectionKey !== 'daily-free-tips')
      .reduce((sum, r) => sum + r.lostCount, 0);
    const freeReport = dayReports.find((r) => r.sectionKey === 'daily-free-tips');
    return {
      label: dailyPerfReports[0]?.label || 'Latest',
      vipWon,
      vipLost,
      freeWon: freeReport?.wonCount ?? 0,
      freeLost: freeReport?.lostCount ?? 0,
    };
  }, [dailyPerfReports]);

  if (!notifDrawerOpen) return null;

  const handleEnableBrowserAlerts = async () => {
    setActionStatus(null);
    const res = await enableAutomaticPushPopups();
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setBrowserPerm(window.Notification.permission);
    }
    if (res === 'subscribed') {
      setActionStatus(
        'Automatic pop-ups enabled! Daily win/loss recaps arrive automatically at 3:00 PM & 10:00 PM EAT.',
      );
    } else if (res === 'permission_denied') {
      setBrowserPerm('denied');
      setActionStatus('Pop-up permission was blocked in browser/device settings.');
    } else {
      setActionStatus('Background push alerts are unavailable on this browser.');
    }
  };

  const handleDisableBrowserAlerts = async () => {
    setActionStatus(null);
    await disableAutomaticPushPopups();
    setActionStatus('Background pop-up alerts paused on this device.');
  };

  const handleGenerateNow = async () => {
    setActionStatus(null);
    try {
      const rep = await generateDailyDigestNow();
      if (rep) {
        setActionStatus(`Updated: ${rep.message}`);
      } else {
        setActionStatus('7-day section win/loss check completed.');
      }
    } catch (err: any) {
      setActionStatus(err?.message || 'Could not refresh daily recap offline.');
    }
  };

  const handleTestBrowserAlert = async () => {
    setActionStatus(null);
    try {
      if (!pushSubscribed) {
        const subResult = await enableAutomaticPushPopups();
        if (typeof window !== 'undefined' && 'Notification' in window) {
          setBrowserPerm(window.Notification.permission);
        }
        if (subResult === 'permission_denied') {
          setActionStatus('Notifications are blocked in your browser site settings.');
          return;
        }
      }
      const pushRes = await sendTestPushPopup();
      if (pushRes.sentCount > 0) {
        setActionStatus(`Live pop-up sent to ${pushRes.sentCount} subscribed device(s).`);
      } else {
        const localRes = await sendBrowserAlertForReport(latestDailyReport);
        setActionStatus(
          localRes === 'sent'
            ? 'Live pop-up displayed on screen!'
            : 'Pop-up preview shown on screen! Open in your browser tab and tap Allow for lock-screen delivery.',
        );
      }
    } catch {
      const localRes = await sendBrowserAlertForReport(latestDailyReport);
      setActionStatus(
        localRes === 'sent'
          ? 'Live pop-up displayed on screen!'
          : 'Pop-up preview shown on screen! Allow browser notifications for lock-screen alerts.',
      );
    }
  };

  const reportById = new Map(dailyPerfReports.map((r) => [r.id, r]));

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Notifications"
    >
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-xs"
        onClick={closeNotifDrawer}
      />

      <aside className="relative z-10 w-full max-w-md h-full bg-[#080808] border-l-[1.5px] border-[#DDAA18] flex flex-col shadow-2xl">
        <div className="px-4 py-4 border-b border-[#292929] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#DDAA18] flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5 text-[#080808]" />
            </div>
            <div className="min-w-0">
              <p className="text-[#DDAA18] font-extrabold text-sm uppercase tracking-wider truncate">
                Notifications
              </p>
              <p className="text-white/65 text-[11px] truncate">
                {unreadNotifCount} unread · 7-day recaps · 3 PM & 10 PM EAT
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {notifications.length > 0 && unreadNotifCount > 0 ? (
              <button
                type="button"
                onClick={markAllNotificationsRead}
                className="px-2.5 py-1.5 rounded-xl bg-[#292929] border border-[#DDAA18]/40 text-[#DDAA18] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark Read</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={closeNotifDrawer}
              aria-label="Close notifications"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-[#DDAA18] hover:bg-[#292929] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          <div className="bg-[#181818] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Crown className="w-4 h-4 text-[#DDAA18] shrink-0" />
                <span className="text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider truncate">
                  VIP & Free Daily Scoreboard
                </span>
              </div>
              {summaryStats ? (
                <span className="px-2 py-0.5 rounded-full bg-[#42B874]/20 text-[#42B874] text-[10px] font-extrabold shrink-0">
                  {summaryStats.label}
                </span>
              ) : null}
            </div>

            {summaryStats ? (
              <div className="grid grid-cols-2 gap-2">
                <div className="bg-[#080808] border border-white/10 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[10px] text-[#DDAA18] font-extrabold uppercase">VIP Sections</p>
                    <p className="text-xs text-white/90 font-bold tabular-nums">
                      <span className="text-[#42B874]">{summaryStats.vipWon} Won</span>
                      {' · '}
                      <span className="text-red-400">{summaryStats.vipLost} Losses</span>
                    </p>
                  </div>
                </div>
                <div className="bg-[#080808] border border-white/10 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[10px] text-white/65 font-extrabold uppercase">Daily Free</p>
                    <p className="text-xs text-white/90 font-bold tabular-nums">
                      <span className="text-[#42B874]">{summaryStats.freeWon} Won</span>
                      {' · '}
                      <span className="text-red-400">{summaryStats.freeLost} Losses</span>
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-white/70">
                Section win/loss recaps update automatically twice daily at 3:00 PM and 10:00 PM EAT.
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={generatingDailyReport}
                onClick={() => void handleGenerateNow()}
                className="flex-1 min-h-[36px] px-3 py-1.5 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-[11px] uppercase inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${generatingDailyReport ? 'animate-spin' : ''}`}
                />
                <span>{generatingDailyReport ? 'Checking...' : "Run Today's Check"}</span>
              </button>

              <button
                type="button"
                disabled={pushBusy}
                onClick={() => void handleTestBrowserAlert()}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#292929] border border-[#DDAA18]/60 text-[#DDAA18] font-extrabold text-[11px] uppercase inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <BellRing className="w-3.5 h-3.5" />
                <span>{pushBusy ? 'Sending...' : 'Send Pop-Up Now'}</span>
              </button>
            </div>

            {actionStatus ? (
              <p className="text-[11px] text-[#42B874] font-semibold bg-[#080808] border border-[#42B874]/40 rounded-lg px-2.5 py-1.5">
                {actionStatus}
              </p>
            ) : null}
          </div>

          {pushSupported ? (
            <div className="bg-[#292929] border border-[#DDAA18]/50 rounded-2xl p-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <BellRing
                  className={`w-4 h-4 shrink-0 ${pushSubscribed ? 'text-[#42B874]' : 'text-[#DDAA18]'}`}
                />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white">
                    {pushSubscribed
                      ? 'Automatic EAT Pop-Ups Active'
                      : browserPerm === 'denied'
                        ? 'Device Pop-Ups Blocked'
                        : 'Get 3 PM & 10 PM EAT Pop-Ups'}
                  </p>
                  <p className="text-[11px] text-white/65 leading-snug">
                    {pushSubscribed
                      ? `Daily win/loss recaps push to ${Math.max(1, pushSubscriberCount)} device(s) even when closed.`
                      : browserPerm === 'denied'
                        ? 'Allow Notifications in your browser site settings to receive automatic daily alerts.'
                        : 'Tap Enable once to get automatic VIP & Free win/loss pop-ups on your screen.'}
                  </p>
                </div>
              </div>
              {pushSubscribed ? (
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={() => void handleDisableBrowserAlerts()}
                  className="px-3 py-1.5 rounded-lg bg-[#141414] border border-white/20 text-white/80 font-extrabold text-[11px] uppercase shrink-0 cursor-pointer"
                >
                  Pause
                </button>
              ) : browserPerm !== 'denied' ? (
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={() => void handleEnableBrowserAlerts()}
                  className="px-3 py-1.5 rounded-lg bg-[#DDAA18] text-[#080808] font-extrabold text-[11px] uppercase shrink-0 cursor-pointer"
                >
                  {pushBusy ? '...' : 'Enable'}
                </button>
              ) : null}
            </div>
          ) : null}

          {!siteContent.notificationsEnabled ? (
            <div className="bg-[#292929] border border-white/15 rounded-2xl p-5 text-center text-xs text-white/70">
              In-app notifications are currently paused by the administrator.
            </div>
          ) : notifications.length === 0 ? (
            <div className="bg-[#292929] border border-[#DDAA18]/35 rounded-2xl p-6 text-center space-y-2">
              <Bell className="w-8 h-8 text-[#DDAA18]/60 mx-auto" />
              <p className="text-sm font-bold text-[#DDAA18]">No recent recaps yet</p>
              <p className="text-xs text-white/65">
                Daily Free and VIP win/loss recaps for the last 7 days appear here automatically.
              </p>
            </div>
          ) : (
            notifications.map((item) => {
              const isRead = readNotifIds.has(item.id);
              const isUrgent = item.level === 'urgent';
              const isWarning = item.level === 'warning';
              const targetRoute = VALID_ROUTES.has(item.actionRoute as PageRoute)
                ? (item.actionRoute as PageRoute)
                : null;
              const perfDetail = reportById.get(item.id);
              const isVipCard = Boolean(perfDetail?.sectionKey && perfDetail.sectionKey !== 'daily-free-tips');

              return (
                <div
                  key={item.id}
                  onClick={() => markNotificationRead(item.id)}
                  className={`rounded-2xl border p-3.5 space-y-2.5 transition cursor-pointer ${
                    isUrgent
                      ? 'bg-red-950/50 border-red-400/70'
                      : !isRead
                        ? 'bg-[#292929] border-[#DDAA18]'
                        : 'bg-[#171717] border-white/15 opacity-90'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          isUrgent
                            ? 'bg-red-500 text-white'
                            : isWarning
                              ? 'bg-[#FFA81D] text-[#080808]'
                              : isVipCard
                                ? 'bg-[#DDAA18] text-[#080808]'
                                : perfDetail
                                  ? 'bg-[#42B874] text-[#080808]'
                                  : 'bg-[#DDAA18] text-[#080808]'
                        }`}
                      >
                        {isVipCard ? (
                          <Crown className="w-4 h-4" />
                        ) : perfDetail ? (
                          <BarChart3 className="w-4 h-4" />
                        ) : isUrgent || isWarning ? (
                          <AlertTriangle className="w-4 h-4" />
                        ) : (
                          <Megaphone className="w-4 h-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="text-[#DDAA18] font-extrabold text-xs uppercase tracking-wide truncate">
                          {item.title}
                        </p>
                        <div className="flex items-center gap-1.5 text-[10px] text-white/55">
                          <Clock className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {perfDetail
                              ? `${perfDetail.label} · ${item.senderLabel}`
                              : `${new Date(item.createdAtIso).toLocaleDateString()} · ${item.senderLabel}`}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.targetType === 'user' ? (
                        <span className="px-2 py-0.5 rounded-full bg-[#42B874]/20 text-[#42B874] text-[9px] font-extrabold uppercase inline-flex items-center gap-0.5">
                          <User className="w-2.5 h-2.5" />
                          Direct
                        </span>
                      ) : null}
                      {!isRead ? (
                        <span className="w-2 h-2 rounded-full bg-[#DDAA18]" aria-label="Unread" />
                      ) : null}
                    </div>
                  </div>

                  <p className="text-sm text-white font-semibold leading-snug">
                    {item.message}
                  </p>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    {perfDetail ? (
                      <div className="flex items-center gap-2 text-[11px] font-bold tabular-nums">
                        <span className="text-[#42B874]">{perfDetail.wonCount} Won</span>
                        <span className="text-white/30">·</span>
                        <span className="text-red-400">{perfDetail.lostCount} Losses</span>
                      </div>
                    ) : (
                      <span />
                    )}

                    {targetRoute ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          markNotificationRead(item.id);
                          closeNotifDrawer();
                          onNavigate(targetRoute);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-[11px] uppercase cursor-pointer hover:brightness-110"
                      >
                        <span>
                          {targetRoute === 'winning-history' ? 'Winning History' : 'Open Section'}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
