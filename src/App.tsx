import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { BellRing, Cloud, Loader2, Lock, Wrench, X } from 'lucide-react';
import { AppUpdateBanner } from './components/AppUpdateBanner';
import { BetSlipDrawer } from './components/BetSlipDrawer';
import { DrawerMenu } from './components/DrawerMenu';
import { FirstSignInWelcomeModal } from './components/FirstSignInWelcomeModal';
import { FloatingTelegramButton } from './components/FloatingTelegramButton';
import { GlobalAnnouncementsBanner } from './components/GlobalAnnouncementsBanner';
import { GoalAlertToast } from './components/GoalAlertToast';
import { GuestMigrationModal } from './components/GuestMigrationModal';
import { Header } from './components/Header';
import { HomeScreen } from './components/HomeScreen';
import { KickoffReminderManager } from './components/KickoffReminderManager';
import { MobileBottomNav } from './components/MobileBottomNav';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { OfflineIndicator } from './components/OfflineIndicator';
import { VipLiveCountdownTimer } from './components/VipLiveCountdownTimer';
import { VipRenewalBanner } from './components/VipRenewalBanner';
import { useAppAuth } from './context/AppAuthContext';
import { useAppPublicConfig } from './context/AppPublicConfigContext';
import { HOME_SECTIONS } from './data/homeSections';
import type { FootballMatch, PageRoute, TipCategory } from './types/football';

const AccountPage = lazy(() =>
  import('./pages/AccountPage').then((m) => ({ default: m.AccountPage })),
);
const AdminDashboardPage = lazy(() =>
  import('./pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage })),
);
const AppDownloadsSupportPage = lazy(() =>
  import('./pages/AppDownloadsSupportPage').then((m) => ({ default: m.AppDownloadsSupportPage })),
);
const AssistantPage = lazy(() =>
  import('./pages/AssistantPage').then((m) => ({ default: m.AssistantPage })),
);
const BestAnalysedMatchesPage = lazy(() =>
  import('./pages/BestAnalysedMatchesPage').then((m) => ({ default: m.BestAnalysedMatchesPage })),
);
const ContactPage = lazy(() =>
  import('./pages/ContactPage').then((m) => ({ default: m.ContactPage })),
);
const DailyFreeTipsPage = lazy(() =>
  import('./pages/DailyFreeTipsPage').then((m) => ({ default: m.DailyFreeTipsPage })),
);
const FaqPage = lazy(() =>
  import('./pages/FaqPage').then((m) => ({ default: m.FaqPage })),
);
const FeedbackPage = lazy(() =>
  import('./pages/FeedbackPage').then((m) => ({ default: m.FeedbackPage })),
);
const FixedCsVipPage = lazy(() =>
  import('./pages/FixedCsVipPage').then((m) => ({ default: m.FixedCsVipPage })),
);
const LiveTrackerPage = lazy(() =>
  import('./pages/LiveTrackerPage').then((m) => ({ default: m.LiveTrackerPage })),
);
const MatchCenterPage = lazy(() =>
  import('./pages/MatchCenterPage').then((m) => ({ default: m.MatchCenterPage })),
);
const MatchStatisticsPage = lazy(() =>
  import('./pages/MatchStatisticsPage').then((m) => ({ default: m.MatchStatisticsPage })),
);
const ModelAccuracyDashboardPage = lazy(() =>
  import('./pages/ModelAccuracyDashboardPage').then((m) => ({
    default: m.ModelAccuracyDashboardPage,
  })),
);
const PrivacyPage = lazy(() =>
  import('./pages/PrivacyPage').then((m) => ({ default: m.PrivacyPage })),
);
const ReferralLeaderboardPage = lazy(() =>
  import('./pages/ReferralLeaderboardPage').then((m) => ({ default: m.ReferralLeaderboardPage })),
);
const RolloverChallengePage = lazy(() =>
  import('./pages/RolloverChallengePage').then((m) => ({ default: m.RolloverChallengePage })),
);
const TicketBuilderPage = lazy(() =>
  import('./pages/TicketBuilderPage').then((m) => ({ default: m.TicketBuilderPage })),
);
const TipsterLeaderboardPage = lazy(() =>
  import('./pages/TipsterLeaderboardPage').then((m) => ({ default: m.TipsterLeaderboardPage })),
);
const VipCheckoutPage = lazy(() =>
  import('./pages/VipCheckoutPage').then((m) => ({ default: m.VipCheckoutPage })),
);
const WinningHistoryPage = lazy(() =>
  import('./pages/WinningHistoryPage').then((m) => ({ default: m.WinningHistoryPage })),
);

function PageLoadingFallback() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center py-20 gap-3 text-[#DDAA18]">
      <Loader2 className="w-7 h-7 animate-spin" />
      <span className="text-xs font-extrabold uppercase tracking-wider text-white/70">
        Loading...
      </span>
    </div>
  );
}

const EXTRA_TITLES: Partial<Record<PageRoute, string>> = {
  'best-matches': 'Best Analysed Matches',
  'ticket-builder': 'Acca & Treble Builder',
  'rollover-challenge': 'Rollover Challenge',
  'match-center': 'Live Match Center',
  'model-dashboard': 'Model Accuracy & Stats',
  'live-tracker': 'Live Scores & Momentum',
  'tipster-leaderboard': 'Tipster Leaderboard',
  'referral-leaderboard': 'Referral Leaderboard',
  'vip-checkout': 'Upgrade & Checkout',
  account: 'Account & Sync',
  assistant: 'Football Assistant',
  feedback: 'Comments & Feedback',
  privacy: 'Privacy & Data',
  'app-support': 'App & Support',
  admin: 'Admin Dashboard',
};

const VALID_APP_ROUTES = new Set<PageRoute>([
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
  'rollover-challenge',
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
  'app-support',
  'admin',
]);

function getToastActionLabel(actionRoute: PageRoute): string {
  switch (actionRoute) {
    case 'winning-history':
      return 'Open Matchday Results →';
    case 'account':
      return 'Open Account & VIP →';
    case 'vip-checkout':
      return 'Open Checkout →';
    case 'referral-leaderboard':
      return 'Open Referral Leaderboard →';
    case 'tipster-leaderboard':
      return 'Open Tipster Leaderboard →';
    case 'daily-free-tips':
      return 'Open Daily Free Tips →';
    case 'ticket-builder':
      return 'Open Ticket Builder →';
    case 'match-center':
      return 'Open Match Center →';
    case 'live-tracker':
      return 'Open Live Tracker →';
    case 'sure-odds-vip':
    case 'highstakers-vip':
    case 'fixed-draws-vip':
    case 'fixed-cs-vip':
    case 'fixed-ht-ft-vip':
    case 'tycoons-vip':
      return 'Open VIP Room →';
    default:
      return 'Open Page →';
  }
}

const VIP_PAGE_META: Partial<
  Record<PageRoute, { category: TipCategory; tagLabel: string; rightLabel: string }>
> = {
  'sure-odds-vip': {
    category: 'sure-odds-vip',
    tagLabel: 'Maxbet',
    rightLabel: 'VIP TIPS',
  },
  'highstakers-vip': {
    category: 'highstakers-vip',
    tagLabel: 'Highstaker',
    rightLabel: 'VIP TIPS',
  },
  'fixed-draws-vip': {
    category: 'fixed-draws-vip',
    tagLabel: 'Fixed Draw',
    rightLabel: 'VIP TIPS',
  },
  'fixed-cs-vip': {
    category: 'fixed-cs-vip',
    tagLabel: 'Exact Score',
    rightLabel: 'VIP TIPS',
  },
  'fixed-ht-ft-vip': {
    category: 'fixed-ht-ft-vip',
    tagLabel: 'Half / Full',
    rightLabel: 'VIP TIPS',
  },
  'tycoons-vip': {
    category: 'tycoons-vip',
    tagLabel: "Tycoon's",
    rightLabel: 'VIP TIPS',
  },
};

export default function App() {
  const { user, isAdmin, preferences, updatePreferences } = useAppAuth();
  const { siteContent, homeCardConfigs, popupToast, dismissPopupToast } = useAppPublicConfig();
  const [route, setRoute] = useState<PageRoute>('home');
  const [menuOpen, setMenuOpen] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);
  const [selectedMatch, setSelectedMatch] = useState<FootballMatch | null>(null);
  const [matchCenterTarget, setMatchCenterTarget] = useState<{
    leagueCode: string;
    eventId: string;
  } | null>(null);

  const activeCard = useMemo(() => {
    const override = homeCardConfigs.find((c) => c.id === route);
    for (const section of HOME_SECTIONS) {
      const found = section.cards.find((c) => c.id === route);
      if (found) {
        return override ? { ...found, title: override.title || found.title } : found;
      }
    }
    return null;
  }, [route, homeCardConfigs]);

  const handleNavigate = (nextRoute: PageRoute) => {
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const onNativeNav = (ev: Event) => {
      const target = (ev as CustomEvent<{ route?: string }>)?.detail?.route as PageRoute | undefined;
      if (target && VALID_APP_ROUTES.has(target)) {
        setSelectedMatch(null);
        setRoute(target);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    };
    window.addEventListener('ovobrian-navigate', onNativeNav);
    return () => window.removeEventListener('ovobrian-navigate', onNativeNav);
  }, []);

  const handleOpenStats = (match: FootballMatch) => {
    setSelectedMatch(match);
  };

  const isHome = route === 'home';
  const isDailyFreeTips = !selectedMatch && route === 'daily-free-tips';
  const vipMeta = !selectedMatch ? VIP_PAGE_META[route] : undefined;
  const isGreenTipsScreen = isDailyFreeTips || Boolean(vipMeta);
  const isFootballDataPage =
    Boolean(selectedMatch) ||
    route === 'winning-history' ||
    route === 'best-matches' ||
    route === 'ticket-builder' ||
    route === 'match-center' ||
    route === 'model-dashboard' ||
    route === 'live-tracker';
  const headerTitle = selectedMatch
    ? `${selectedMatch.home.team.shortName} vs ${selectedMatch.away.team.shortName}`
    : activeCard?.title || EXTRA_TITLES[route] || siteContent.homeHeaderTitle;

  const isBlockedByMaintenance =
    siteContent.maintenanceMode && route !== 'admin' && !isAdmin;

  const showOptionalAccountReminder =
    !isHome &&
    !isGreenTipsScreen &&
    !user &&
    !preferences.dismissedAccountBanner &&
    route !== 'account' &&
    route !== 'privacy' &&
    route !== 'admin';

  return (
    <div className="app-root-shell min-h-screen w-full max-w-full overflow-x-clip bg-[#080808] text-white flex flex-col pb-16 md:pb-0">
      <Header
        isHome={isHome}
        title={headerTitle}
        variant={isDailyFreeTips ? 'green' : vipMeta ? 'green-gold' : 'dark'}
        onOpenMenu={() => setMenuOpen(true)}
        onBack={() => {
          setSelectedMatch(null);
          handleNavigate('home');
        }}
        onOpenAdmin={() => {
          setSelectedMatch(null);
          handleNavigate('admin');
        }}
        onRefresh={isFootballDataPage ? () => setRefreshToken((n) => n + 1) : undefined}
      />

      <DrawerMenu
        isOpen={menuOpen}
        currentRoute={route}
        onClose={() => setMenuOpen(false)}
        onNavigate={(next) => {
          setSelectedMatch(null);
          handleNavigate(next);
        }}
      />

      <NotificationsDrawer
        onNavigate={(next) => {
          setSelectedMatch(null);
          handleNavigate(next);
        }}
      />

      <GuestMigrationModal />

      <FirstSignInWelcomeModal
        onOpenAccount={() => {
          setSelectedMatch(null);
          handleNavigate('account');
        }}
      />

      <GoalAlertToast
        onNavigate={(next) => {
          setSelectedMatch(null);
          handleNavigate(next);
        }}
      />

      {popupToast ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-16 sm:top-20 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-1.5rem)] max-w-md bg-[#161616] border-2 border-[#DDAA18] rounded-2xl p-3.5 shadow-2xl flex items-start gap-3"
        >
          <div className="w-9 h-9 rounded-xl bg-[#DDAA18] flex items-center justify-center shrink-0">
            <BellRing className="w-5 h-5 text-[#080808]" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#DDAA18]">
              {popupToast.title}
            </p>
            <p className="text-xs text-white/90 leading-snug">{popupToast.message}</p>
            {popupToast.actionRoute &&
            VALID_APP_ROUTES.has(popupToast.actionRoute as PageRoute) ? (
              <button
                type="button"
                onClick={() => {
                  const target = popupToast.actionRoute as PageRoute;
                  dismissPopupToast();
                  setSelectedMatch(null);
                  handleNavigate(target);
                }}
                className="text-[11px] font-extrabold text-[#42B874] uppercase hover:underline cursor-pointer"
              >
                {getToastActionLabel(popupToast.actionRoute as PageRoute)}
              </button>
            ) : null}
          </div>
          <button
            type="button"
            onClick={dismissPopupToast}
            aria-label="Close notification pop-up"
            className="min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center text-white/60 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : null}

      {siteContent.maintenanceMode && isAdmin && route !== 'admin' ? (
        <div className="bg-[#DDAA18] text-[#080808] px-3 py-1.5 text-center text-xs font-extrabold uppercase tracking-wider">
          Maintenance Mode Active — Public visitors see the maintenance notice
        </div>
      ) : null}

      {isBlockedByMaintenance ? (
        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <div className="max-w-md w-full bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-6 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[#DDAA18] flex items-center justify-center mx-auto">
              <Wrench className="w-7 h-7 text-[#080808]" />
            </div>
            <div className="space-y-1.5">
              <p className="text-[#DDAA18] font-extrabold text-sm uppercase tracking-wider">
                {siteContent.brandName}
              </p>
              <h2 className="text-white font-extrabold text-lg">
                Scheduled Update in Progress
              </h2>
              <p className="text-white/80 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap">
                {siteContent.maintenanceMessage}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleNavigate('admin')}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#080808] border border-[#DDAA18]/60 text-[#DDAA18] font-bold text-xs uppercase inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Administrator Access</span>
            </button>
          </div>
        </main>
      ) : isHome ? (
        <HomeScreen onNavigate={handleNavigate} />
      ) : !selectedMatch && route === 'fixed-cs-vip' ? (
        <>
          <VipLiveCountdownTimer
            variant="sticky-bar"
            onExtend={() => handleNavigate('vip-checkout')}
          />
          <Suspense fallback={<PageLoadingFallback />}>
            <FixedCsVipPage
              refreshToken={refreshToken}
              onInspectMatch={handleOpenStats}
              onOpenCheckout={() => handleNavigate('vip-checkout')}
            />
          </Suspense>
        </>
      ) : isGreenTipsScreen ? (
        <>
          {vipMeta ? (
            <VipLiveCountdownTimer
              variant="sticky-bar"
              onExtend={() => handleNavigate('vip-checkout')}
            />
          ) : null}
          <Suspense fallback={<PageLoadingFallback />}>
            <DailyFreeTipsPage
              key={vipMeta?.category ?? 'daily-free-tips'}
              refreshToken={refreshToken}
              onInspectMatch={handleOpenStats}
              onOpenLiveTracker={() => handleNavigate('live-tracker')}
              onOpenTipsters={() => handleNavigate('tipster-leaderboard')}
              onOpenTicketBuilder={() => handleNavigate('ticket-builder')}
              onOpenCheckout={() => handleNavigate('vip-checkout')}
              category={vipMeta?.category ?? 'daily-free-tips'}
              tagLabel={vipMeta?.tagLabel ?? 'Free Tip'}
              rightLabel={vipMeta?.rightLabel ?? 'FREE TIPS'}
            />
          </Suspense>
        </>
      ) : (
        <main className="max-w-5xl w-full mx-auto px-3.5 sm:px-6 pt-3 pb-28 flex-1">
          <Suspense fallback={<PageLoadingFallback />}>
          {route !== 'admin' ? <GlobalAnnouncementsBanner compact /> : null}
          {route !== 'admin' && route !== 'account' && route !== 'vip-checkout' ? (
            <VipRenewalBanner
              compact
              onRenew={() => {
                setSelectedMatch(null);
                handleNavigate('vip-checkout');
              }}
            />
          ) : null}
          {showOptionalAccountReminder ? (
            <div className="mb-4 bg-[#292929] border border-[#DDAA18]/60 rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Cloud className="w-4 h-4 text-[#DDAA18] shrink-0" />
                <p className="text-xs text-white/85 leading-snug">
                  <span className="text-[#DDAA18] font-bold">Optional cloud backup:</span>{' '}
                  Create an account anytime to sync preferences, assistant chats, and feedback across devices.
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleNavigate('account')}
                  className="px-2.5 py-1.5 rounded-lg bg-[#DDAA18] text-[#080808] font-extrabold text-[11px] uppercase cursor-pointer"
                >
                  Account
                </button>
                <button
                  type="button"
                  aria-label="Dismiss optional account reminder"
                  onClick={() => void updatePreferences({ dismissedAccountBanner: true })}
                  className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-white/60 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : null}

          {selectedMatch ? (
            <MatchStatisticsPage
              refreshToken={refreshToken}
              initialMatch={selectedMatch}
            />
          ) : null}

          {!selectedMatch && route === 'winning-history' ? (
            <WinningHistoryPage
              refreshToken={refreshToken}
              onOpenStats={handleOpenStats}
            />
          ) : null}

          {!selectedMatch && route === 'best-matches' ? (
            <BestAnalysedMatchesPage
              refreshToken={refreshToken}
              onInspectMatch={handleOpenStats}
            />
          ) : null}

          {!selectedMatch && route === 'ticket-builder' ? (
            <TicketBuilderPage
              refreshToken={refreshToken}
              onOpenStats={handleOpenStats}
              onNavigate={handleNavigate}
            />
          ) : null}

          {!selectedMatch && route === 'rollover-challenge' ? (
            <RolloverChallengePage />
          ) : null}

          {!selectedMatch && route === 'model-dashboard' ? (
            <ModelAccuracyDashboardPage
              refreshToken={refreshToken}
              onNavigate={handleNavigate}
            />
          ) : null}

          {!selectedMatch && route === 'match-center' ? (
            <MatchCenterPage
              refreshToken={refreshToken}
              initialTarget={matchCenterTarget}
              onOpenStats={handleOpenStats}
            />
          ) : null}

          {!selectedMatch && route === 'live-tracker' ? (
            <LiveTrackerPage
              refreshToken={refreshToken}
              onInspectMatch={handleOpenStats}
              onOpenMatchCenter={(match) => {
                setSelectedMatch(null);
                setMatchCenterTarget(
                  match ? { leagueCode: match.leagueCode, eventId: match.id } : null,
                );
                handleNavigate('match-center');
              }}
            />
          ) : null}

          {!selectedMatch && route === 'tipster-leaderboard' ? (
            <TipsterLeaderboardPage />
          ) : null}

          {!selectedMatch && route === 'referral-leaderboard' ? (
            <ReferralLeaderboardPage onNavigate={handleNavigate} />
          ) : null}

          {!selectedMatch && route === 'vip-checkout' ? (
            <VipCheckoutPage onNavigate={handleNavigate} />
          ) : null}

          {!selectedMatch && route === 'faqs' ? <FaqPage /> : null}

          {!selectedMatch && route === 'contact-us' ? (
            <ContactPage onNavigate={handleNavigate} />
          ) : null}

          {!selectedMatch && route === 'account' ? (
            <AccountPage onNavigate={handleNavigate} />
          ) : null}

          {!selectedMatch && route === 'assistant' ? <AssistantPage /> : null}

          {!selectedMatch && route === 'feedback' ? <FeedbackPage /> : null}

          {!selectedMatch && route === 'privacy' ? (
            <PrivacyPage onNavigate={handleNavigate} />
          ) : null}

          {!selectedMatch && route === 'app-support' ? (
            <AppDownloadsSupportPage onNavigate={handleNavigate} />
          ) : null}

          {!selectedMatch && route === 'admin' ? (
            <AdminDashboardPage onNavigate={handleNavigate} />
          ) : null}
          </Suspense>
        </main>
      )}

      {isHome && !isBlockedByMaintenance ? <FloatingTelegramButton /> : null}
      {!isBlockedByMaintenance ? <BetSlipDrawer hideFloatingBar={isHome} /> : null}
      {!isBlockedByMaintenance ? (
        <MobileBottomNav
          currentRoute={route}
          hasSelectedMatch={Boolean(selectedMatch)}
          onNavigate={(next) => {
            setSelectedMatch(null);
            handleNavigate(next);
          }}
        />
      ) : null}
      {!isBlockedByMaintenance ? <AppUpdateBanner /> : null}
      {!isBlockedByMaintenance ? (
        <KickoffReminderManager
          onOpenMatchCenter={(target) => {
            setSelectedMatch(null);
            setMatchCenterTarget(target);
            handleNavigate('match-center');
          }}
        />
      ) : null}
      <OfflineIndicator />
    </div>
  );
}
