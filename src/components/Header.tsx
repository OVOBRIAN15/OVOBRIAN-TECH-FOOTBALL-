import {
  ArrowLeft,
  Bell,
  Layers,
  Menu,
  Palette,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useAppAuth } from '../context/AppAuthContext';
import { useAppPublicConfig } from '../context/AppPublicConfigContext';
import { useBetSlip } from '../context/BetSlipContext';
import { useGoalAlerts } from '../context/GoalAlertContext';
import { useTheme } from '../context/ThemeContext';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  isHome: boolean;
  title?: string;
  variant?: 'dark' | 'green' | 'green-gold';
  onOpenMenu: () => void;
  onBack: () => void;
  onRefresh?: () => void;
  onOpenAdmin?: () => void;
  isRefreshing?: boolean;
}

export function Header({
  isHome,
  title,
  variant = 'dark',
  onOpenMenu,
  onBack,
  onRefresh,
  onOpenAdmin,
  isRefreshing = false,
}: HeaderProps) {
  const { isAdmin } = useAppAuth();
  const { items, openSlip } = useBetSlip();
  const { themeMeta, toggleTheme } = useTheme();
  const {
    siteContent,
    unreadNotifCount,
    openNotifDrawer,
  } = useAppPublicConfig();
  const { unreadGoalCount } = useGoalAlerts();
  const totalUnreadNotifs = unreadNotifCount + unreadGoalCount;

  const isGreen = !isHome && (variant === 'green' || variant === 'green-gold');
  const isGreenGold = !isHome && variant === 'green-gold';

  const rightControls = (
    <div className="flex items-center justify-end gap-1 sm:gap-1.5 shrink-0">
      <PWAInstallButton compact isGreenHeader={isGreen} />

      <button
        type="button"
        onClick={toggleTheme}
        aria-label={`Switch display theme (Current: ${themeMeta.label})`}
        title={`Theme: ${themeMeta.label} (Tap to switch)`}
        className={`min-w-[36px] min-h-[36px] sm:min-w-[40px] sm:min-h-[40px] flex items-center justify-center rounded-xl active:scale-95 transition-colors cursor-pointer shrink-0 ${
          isGreen
            ? 'text-white hover:bg-black/10'
            : 'text-[#DDAA18] hover:bg-[#292929]'
        }`}
      >
        <Palette className="w-4 h-4 stroke-[2.2]" />
      </button>

      {!isHome && !isGreen && onRefresh ? (
        <button
          type="button"
          onClick={onRefresh}
          aria-label="Refresh football data"
          className="min-w-[36px] min-h-[36px] sm:min-w-[40px] sm:min-h-[40px] flex items-center justify-center rounded-xl text-[#DDAA18] hover:bg-[#292929] active:scale-95 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DDAA18] cursor-pointer shrink-0"
        >
          <RefreshCw
            className={`w-4 h-4 sm:w-5 sm:h-5 stroke-[2.2] ${isRefreshing ? 'animate-spin' : ''}`}
          />
        </button>
      ) : null}

      {isAdmin && onOpenAdmin ? (
        <button
          type="button"
          onClick={onOpenAdmin}
          aria-label="Open Administrator Dashboard"
          title="Administrator Dashboard"
          className={`min-w-[36px] min-h-[36px] sm:min-w-[40px] sm:min-h-[40px] flex items-center justify-center rounded-xl active:scale-95 transition-colors cursor-pointer shrink-0 ${
            isGreen
              ? 'text-white hover:bg-black/10'
              : 'text-[#DDAA18] hover:bg-[#292929]'
          }`}
        >
          <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5" />
        </button>
      ) : null}

      {siteContent.notificationsEnabled ? (
        <button
          type="button"
          onClick={openNotifDrawer}
          aria-label={
            totalUnreadNotifs > 0
              ? `Notifications (${totalUnreadNotifs} unread)`
              : 'Open notifications'
          }
          className={`relative min-w-[36px] min-h-[36px] sm:min-w-[40px] sm:min-h-[40px] flex items-center justify-center rounded-xl active:scale-95 transition-colors cursor-pointer shrink-0 ${
            isGreen
              ? 'text-white hover:bg-black/10'
              : 'text-[#DDAA18] hover:bg-[#292929]'
          }`}
        >
          <Bell className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.2]" />
          {totalUnreadNotifs > 0 ? (
            <span
              className={`absolute top-1 right-1 min-w-[15px] h-[15px] px-1 rounded-full text-[9px] font-extrabold flex items-center justify-center tabular-nums ${
                isGreen
                  ? 'bg-[#080808] text-[#DDAA18]'
                  : 'bg-[#DDAA18] text-[#080808]'
              }`}
            >
              {totalUnreadNotifs > 9 ? '9+' : totalUnreadNotifs}
            </span>
          ) : null}
        </button>
      ) : null}

      {siteContent.betSlipEnabled && items.length > 0 ? (
        <button
          type="button"
          onClick={openSlip}
          aria-label={`Open custom slip with ${items.length} selections`}
          className={`min-h-[34px] px-2 sm:px-2.5 py-1 rounded-full font-extrabold text-xs inline-flex items-center gap-1 transition cursor-pointer shrink-0 ${
            isGreen
              ? 'bg-[#080808] text-[#DDAA18] border border-[#DDAA18]/70 hover:brightness-110'
              : 'bg-[#DDAA18] text-[#080808] hover:brightness-110'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span className="tabular-nums">{items.length}</span>
        </button>
      ) : null}
    </div>
  );

  if (isHome) {
    return (
      <header className="sticky top-0 z-30 bg-[#080808]/95 backdrop-blur-sm text-[#DDAA18] border-b border-white/5">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 py-1.5">
          <div className="h-11 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onOpenMenu}
              aria-label="Open navigation menu"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#DDAA18] hover:bg-[#292929] active:scale-95 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DDAA18] cursor-pointer"
            >
              <Menu className="w-7 h-7 stroke-[2.25]" />
            </button>

            <span className="hidden sm:inline text-[11px] font-bold text-white/55 dark:text-white/55 tracking-wider uppercase truncate max-w-xs px-2">
              {siteContent.brandName}
            </span>

            {rightControls}
          </div>
        </div>
      </header>
    );
  }

  return (
    <header
      className={`sticky top-0 z-30 ${
        isGreen
          ? 'bg-[#6DB344] text-white'
          : 'bg-[#080808]/95 backdrop-blur-sm text-[#DDAA18]'
      }`}
    >
      <div className="max-w-5xl mx-auto px-2.5 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to home screen"
          className={`min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] flex items-center justify-center rounded-xl active:scale-95 transition-colors focus-visible:outline-none focus-visible:ring-2 cursor-pointer shrink-0 ${
            isGreen
              ? 'text-white hover:bg-black/10 focus-visible:ring-white'
              : 'text-[#DDAA18] hover:bg-[#292929] focus-visible:ring-[#DDAA18]'
          }`}
        >
          <ArrowLeft className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.25]" />
        </button>

        <h1
          className={
            isGreenGold
              ? 'flex-1 min-w-0 text-[#F6C324] font-bold text-sm sm:text-xl tracking-normal text-center truncate px-1'
              : isGreen
                ? 'flex-1 min-w-0 text-white font-bold text-sm sm:text-xl tracking-normal text-center truncate px-1'
                : 'flex-1 min-w-0 text-[#DDAA18] font-extrabold text-xs sm:text-lg tracking-[0.04em] sm:tracking-[0.08em] uppercase text-center truncate px-1'
          }
        >
          {title}
        </h1>

        {rightControls}
      </div>
    </header>
  );
}
