import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Layers,
  Menu,
  RefreshCw,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useAppAuth } from '../context/AppAuthContext';
import { useAppPublicConfig } from '../context/AppPublicConfigContext';
import { useBetSlip } from '../context/BetSlipContext';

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
  const {
    siteContent,
    runtimeConfig,
    unreadNotifCount,
    openNotifDrawer,
  } = useAppPublicConfig();

  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [runtimeConfig.welcomeImageVersion, runtimeConfig.hasWelcomeImage]);

  const isGreen = !isHome && (variant === 'green' || variant === 'green-gold');
  const isGreenGold = !isHome && variant === 'green-gold';
  const showWelcomeAvatar = isHome && runtimeConfig.welcomeImageEnabled;
  const welcomeSrc =
    runtimeConfig.hasWelcomeImage && !imgFailed
      ? `/api/app/welcome-image?v=${encodeURIComponent(runtimeConfig.welcomeImageVersion || '1')}`
      : null;

  const rightControls = (
    <div className="flex items-center justify-end gap-1.5 min-w-[44px]">
      {!isHome && !isGreen && onRefresh ? (
        <button
          type="button"
          onClick={onRefresh}
          aria-label="Refresh football data"
          className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-[#DDAA18] hover:bg-[#292929] active:scale-95 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DDAA18] cursor-pointer"
        >
          <RefreshCw
            className={`w-5 h-5 stroke-[2.2] ${isRefreshing ? 'animate-spin' : ''}`}
          />
        </button>
      ) : null}

      {isAdmin && onOpenAdmin ? (
        <button
          type="button"
          onClick={onOpenAdmin}
          aria-label="Open Administrator Dashboard"
          title="Administrator Dashboard"
          className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl active:scale-95 transition-colors cursor-pointer ${
            isGreen
              ? 'text-white hover:bg-black/10'
              : 'text-[#DDAA18] hover:bg-[#292929]'
          }`}
        >
          <ShieldCheck className="w-5 h-5" />
        </button>
      ) : null}

      {siteContent.notificationsEnabled ? (
        <button
          type="button"
          onClick={openNotifDrawer}
          aria-label={
            unreadNotifCount > 0
              ? `Notifications (${unreadNotifCount} unread)`
              : 'Open notifications'
          }
          className={`relative min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl active:scale-95 transition-colors cursor-pointer ${
            isGreen
              ? 'text-white hover:bg-black/10'
              : 'text-[#DDAA18] hover:bg-[#292929]'
          }`}
        >
          <Bell className="w-5 h-5 stroke-[2.2]" />
          {unreadNotifCount > 0 ? (
            <span
              className={`absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-extrabold flex items-center justify-center tabular-nums ${
                isGreen
                  ? 'bg-[#080808] text-[#DDAA18]'
                  : 'bg-[#DDAA18] text-[#080808]'
              }`}
            >
              {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
            </span>
          ) : null}
        </button>
      ) : null}

      {siteContent.betSlipEnabled && items.length > 0 ? (
        <button
          type="button"
          onClick={openSlip}
          aria-label={`Open custom slip with ${items.length} selections`}
          className={`min-h-[34px] px-2.5 py-1 rounded-full font-extrabold text-xs inline-flex items-center gap-1.5 transition cursor-pointer ${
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
        <div className="max-w-5xl mx-auto px-3 sm:px-6 pt-2 pb-3">
          <div className="h-11 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onOpenMenu}
              aria-label="Open navigation menu"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#DDAA18] hover:bg-[#292929] active:scale-95 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DDAA18] cursor-pointer"
            >
              <Menu className="w-7 h-7 stroke-[2.25]" />
            </button>

            <span className="text-[11px] font-bold text-white/45 tracking-wider uppercase truncate max-w-[180px] sm:max-w-xs">
              {siteContent.brandName}
            </span>

            {rightControls}
          </div>

          <div className="flex flex-col items-center justify-center pt-1">
            {showWelcomeAvatar ? (
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full border-2 border-[#DDAA18] ring-4 ring-[#DDAA18]/15 bg-[#1B1B1B] overflow-hidden flex items-center justify-center shadow-[0_6px_22px_rgba(221,170,24,0.22)] mb-2.5">
                {welcomeSrc ? (
                  <img
                    src={welcomeSrc}
                    alt={siteContent.brandName}
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover object-top"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-gradient-to-b from-[#292929] to-[#111111]">
                    <User className="w-8 h-8 sm:w-9 sm:h-9 text-[#DDAA18]" />
                  </div>
                )}
              </div>
            ) : null}

            <h1 className="text-[#DDAA18] font-extrabold text-[20px] sm:text-2xl tracking-[0.28em] uppercase text-center truncate max-w-full">
              {siteContent.homeHeaderTitle}
            </h1>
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
      <div className="max-w-5xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to home screen"
          className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl active:scale-95 transition-colors focus-visible:outline-none focus-visible:ring-2 cursor-pointer ${
            isGreen
              ? 'text-white hover:bg-black/10 focus-visible:ring-white'
              : 'text-[#DDAA18] hover:bg-[#292929] focus-visible:ring-[#DDAA18]'
          }`}
        >
          <ArrowLeft className="w-6 h-6 stroke-[2.25]" />
        </button>

        <h1
          className={
            isGreenGold
              ? 'text-[#F6C324] font-bold text-lg sm:text-xl tracking-normal text-center truncate px-2'
              : isGreen
                ? 'text-white font-bold text-lg sm:text-xl tracking-normal text-center truncate px-2'
                : 'text-[#DDAA18] font-extrabold text-sm sm:text-lg tracking-[0.08em] uppercase text-center truncate px-2'
          }
        >
          {title}
        </h1>

        {rightControls}
      </div>
    </header>
  );
}
