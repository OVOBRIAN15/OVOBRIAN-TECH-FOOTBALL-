import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  BellRing,
  CheckCheck,
  Clock,
  Crown,
  Megaphone,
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

  if (!notifDrawerOpen) return null;

  const handleEnableBrowserAlerts = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setBrowserPerm('unsupported');
      return;
    }
    try {
      const res = await window.Notification.requestPermission();
      setBrowserPerm(res);
    } catch {
      setBrowserPerm('denied');
    }
  };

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
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#DDAA18] flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5 text-[#080808]" />
            </div>
            <div>
              <p className="text-[#DDAA18] font-extrabold text-sm uppercase tracking-wider">
                Notifications
              </p>
              <p className="text-white/65 text-[11px]">
                {unreadNotifCount} unread alert(s)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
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
          {browserPerm === 'default' ? (
            <div className="bg-[#292929] border border-[#DDAA18]/50 rounded-2xl p-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <BellRing className="w-4 h-4 text-[#DDAA18] shrink-0" />
                <p className="text-xs text-white/85">
                  Enable browser alerts for important matchday notices.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleEnableBrowserAlerts()}
                className="px-3 py-1.5 rounded-lg bg-[#DDAA18] text-[#080808] font-extrabold text-[11px] uppercase shrink-0 cursor-pointer"
              >
                Enable
              </button>
            </div>
          ) : null}

          {!siteContent.notificationsEnabled ? (
            <div className="bg-[#292929] border border-white/15 rounded-2xl p-5 text-center text-xs text-white/70">
              In-app notifications are currently paused by the administrator.
            </div>
          ) : notifications.length === 0 ? (
            <div className="bg-[#292929] border border-[#DDAA18]/35 rounded-2xl p-6 text-center space-y-2">
              <Bell className="w-8 h-8 text-[#DDAA18]/60 mx-auto" />
              <p className="text-sm font-bold text-[#DDAA18]">No notifications yet</p>
              <p className="text-xs text-white/65">
                Matchday updates, VIP alerts, and administrator replies appear here.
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

              return (
                <div
                  key={item.id}
                  onClick={() => markNotificationRead(item.id)}
                  className={`rounded-2xl border p-3.5 space-y-2 transition cursor-pointer ${
                    isUrgent
                      ? 'bg-red-950/50 border-red-400/70'
                      : !isRead
                        ? 'bg-[#292929] border-[#DDAA18]'
                        : 'bg-[#171717] border-white/15 opacity-85'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                          isUrgent
                            ? 'bg-red-500 text-white'
                            : isWarning
                              ? 'bg-[#FFA81D] text-[#080808]'
                              : 'bg-[#DDAA18] text-[#080808]'
                        }`}
                      >
                        {isUrgent || isWarning ? (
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
                          <Clock className="w-3 h-3" />
                          <span>{new Date(item.createdAtIso).toLocaleString()}</span>
                          <span>·</span>
                          <span>{item.senderLabel}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {item.targetType === 'vip' ? (
                        <span className="px-2 py-0.5 rounded-full bg-[#DDAA18]/20 text-[#DDAA18] text-[9px] font-extrabold uppercase inline-flex items-center gap-0.5">
                          <Crown className="w-2.5 h-2.5" />
                          VIP
                        </span>
                      ) : item.targetType === 'user' ? (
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

                  <p className="text-xs text-white/90 leading-relaxed whitespace-pre-wrap">
                    {item.message}
                  </p>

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
                      <span>Open Section</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
