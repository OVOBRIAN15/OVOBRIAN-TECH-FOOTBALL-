import { useMemo, useState } from 'react';
import { Cloud, Lock, Wrench, X } from 'lucide-react';
import { BetSlipDrawer } from './components/BetSlipDrawer';
import { DrawerMenu } from './components/DrawerMenu';
import { FloatingTelegramButton } from './components/FloatingTelegramButton';
import { GlobalAnnouncementsBanner } from './components/GlobalAnnouncementsBanner';
import { GuestMigrationModal } from './components/GuestMigrationModal';
import { Header } from './components/Header';
import { HomeScreen } from './components/HomeScreen';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { useAppAuth } from './context/AppAuthContext';
import { useAppPublicConfig } from './context/AppPublicConfigContext';
import { HOME_SECTIONS } from './data/homeSections';
import { AccountPage } from './pages/AccountPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AssistantPage } from './pages/AssistantPage';
import { ContactPage } from './pages/ContactPage';
import { DailyFreeTipsPage } from './pages/DailyFreeTipsPage';
import { FaqPage } from './pages/FaqPage';
import { FeedbackPage } from './pages/FeedbackPage';
import { MatchStatisticsPage } from './pages/MatchStatisticsPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { WinningHistoryPage } from './pages/WinningHistoryPage';
import type { FootballMatch, PageRoute, TipCategory } from './types/football';

const EXTRA_TITLES: Partial<Record<PageRoute, string>> = {
  account: 'Account & Sync',
  assistant: 'Football Assistant',
  feedback: 'Comments & Feedback',
  privacy: 'Privacy & Data',
  admin: 'Admin Dashboard',
};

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
  const { siteContent, homeCardConfigs } = useAppPublicConfig();
  const [route, setRoute] = useState<PageRoute>('home');
  const [menuOpen, setMenuOpen] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);
  const [selectedMatch, setSelectedMatch] = useState<FootballMatch | null>(null);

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

  const handleOpenStats = (match: FootballMatch) => {
    setSelectedMatch(match);
  };

  const isHome = route === 'home';
  const isDailyFreeTips = !selectedMatch && route === 'daily-free-tips';
  const vipMeta = !selectedMatch ? VIP_PAGE_META[route] : undefined;
  const isGreenTipsScreen = isDailyFreeTips || Boolean(vipMeta);
  const isFootballDataPage = Boolean(selectedMatch) || route === 'winning-history';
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
    <div className="min-h-screen bg-[#080808] text-white flex flex-col">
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
      ) : isGreenTipsScreen ? (
        <DailyFreeTipsPage
          key={vipMeta?.category ?? 'daily-free-tips'}
          refreshToken={refreshToken}
          onInspectMatch={handleOpenStats}
          category={vipMeta?.category ?? 'daily-free-tips'}
          tagLabel={vipMeta?.tagLabel ?? 'Free Tip'}
          rightLabel={vipMeta?.rightLabel ?? 'FREE TIPS'}
        />
      ) : (
        <main className="max-w-5xl w-full mx-auto px-3.5 sm:px-6 pt-3 pb-28 flex-1">
          {route !== 'admin' ? <GlobalAnnouncementsBanner compact /> : null}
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

          {!selectedMatch && route === 'admin' ? (
            <AdminDashboardPage onNavigate={handleNavigate} />
          ) : null}
        </main>
      )}

      {isHome && !isBlockedByMaintenance ? <FloatingTelegramButton /> : null}
      {!isBlockedByMaintenance ? <BetSlipDrawer hideFloatingBar={isHome} /> : null}
    </div>
  );
}
