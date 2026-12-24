import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Bot,
  ChevronDown,
  Crown,
  Download,
  Flame,
  Globe,
  Home,
  Layers,
  MessageSquarePlus,
  Palette,
  Radio,
  Shield,
  ShieldCheck,
  Trophy,
  User,
  UserCircle2,
  X,
} from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { useAppAuth } from '../context/AppAuthContext';
import { useAppPublicConfig } from '../context/AppPublicConfigContext';
import { useLanguage } from '../context/LanguageContext';
import { APP_THEME_OPTIONS, useTheme } from '../context/ThemeContext';
import { HOME_SECTIONS } from '../data/homeSections';
import type { HomeCardItem, PageRoute } from '../types/football';
import { GoogleSignInButton } from './GoogleSignInButton';

interface DrawerMenuProps {
  isOpen: boolean;
  currentRoute: PageRoute;
  onClose: () => void;
  onNavigate: (route: PageRoute) => void;
}

export function DrawerMenu({
  isOpen,
  currentRoute,
  onClose,
  onNavigate,
}: DrawerMenuProps) {
  const { user, isAdmin, vipStatus, signInWithGoogle } = useAppAuth();
  const { theme, themeMeta, setTheme } = useTheme();
  const { language, setLanguage, t } = useLanguage();
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    setAvatarFailed(false);
  }, [user?.photoURL]);

  const userDisplayName =
    (user?.displayName || '').trim() ||
    user?.email?.split('@')[0] ||
    'Football Member';

  const userInitials = userDisplayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
  const {
    siteContent,
    homeCardConfigs,
    unreadNotifCount,
    openNotifDrawer,
  } = useAppPublicConfig();

  const resolvedSections = useMemo(() => {
    const configById = new Map(homeCardConfigs.map((c) => [c.id, c]));
    return HOME_SECTIONS.map((section) => {
      const cards: HomeCardItem[] = [];
      let secTitle = section.title;
      for (const baseCard of section.cards) {
        const ov = configById.get(baseCard.id);
        if (ov) {
          if (!ov.visible) continue;
          if (ov.sectionTitle) secTitle = ov.sectionTitle;
          cards.push({
            ...baseCard,
            title: ov.title || baseCard.title,
            badge:
              APP_CONFIG.freeAccessMode && (ov.badge || baseCard.badge) === 'VIP'
                ? 'FREE'
                : ov.badge || baseCard.badge,
          });
        } else {
          cards.push({
            ...baseCard,
            badge:
              APP_CONFIG.freeAccessMode && baseCard.badge === 'VIP'
                ? 'FREE'
                : baseCard.badge,
          });
        }
      }
      return { ...section, title: secTitle, cards };
    }).filter((s) => s.cards.length > 0);
  }, [homeCardConfigs]);

  if (!isOpen) return null;

  const handleSelect = (route: PageRoute) => {
    onNavigate(route);
    onClose();
  };

  const utilityItems: Array<{
    id: PageRoute;
    label: string;
    badge: string;
    icon: typeof UserCircle2;
  }> = [
    {
      id: 'account',
      label: user ? t('accountSync') : 'Optional Sign In / Account',
      badge: user
        ? !APP_CONFIG.freeAccessMode && vipStatus?.vipGranted
          ? 'VIP'
          : 'SYNCED'
        : 'GUEST',
      icon: UserCircle2,
    },
    {
      id: 'match-center',
      label: t('matchCenterChat'),
      badge: 'LIVE',
      icon: Radio,
    },
    {
      id: 'ticket-builder',
      label: t('ticketBuilder'),
      badge: 'TICKETS',
      icon: Layers,
    },
    {
      id: 'rollover-challenge',
      label: 'Daily Banker Rollover',
      badge: '7-DAY',
      icon: Flame,
    },
    ...(!APP_CONFIG.freeAccessMode
      ? [
          {
            id: 'vip-checkout' as PageRoute,
            label: t('upgradeCheckout'),
            badge: 'VIP',
            icon: Crown,
          },
        ]
      : []),
    {
      id: 'referral-leaderboard',
      label: t('referralLeaderboard'),
      badge: 'REWARDS',
      icon: Trophy,
    },
    ...(siteContent.assistantEnabled
      ? [
          {
            id: 'assistant' as PageRoute,
            label: 'Football & App Assistant',
            badge: 'AI',
            icon: Bot,
          },
        ]
      : []),
    {
      id: 'feedback',
      label: t('commentsFeedback'),
      badge: 'SUPPORT',
      icon: MessageSquarePlus,
    },
    {
      id: 'privacy',
      label: t('privacyData'),
      badge: 'DATA',
      icon: Shield,
    },
    {
      id: 'app-support',
      label: 'App, Updates & Support',
      badge: 'APK',
      icon: Download,
    },
    {
      id: 'admin',
      label: t('adminDashboard'),
      badge: isAdmin ? 'ADMIN' : 'LOCKED',
      icon: ShieldCheck,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex"
      role="dialog"
      aria-modal="true"
      aria-label="Navigation menu"
    >
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      <aside className="relative z-10 w-[82%] max-w-[320px] h-full bg-[#080808] border-r-[1.5px] border-[#DDAA18] flex flex-col shadow-2xl">
        <div className="px-4 py-3 border-b border-[#292929] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <p className="text-[#DDAA18] font-extrabold text-sm tracking-wider uppercase leading-tight truncate">
              {siteContent.brandName}
            </p>
            {!user ? (
              <p className="text-white/60 text-[11px] font-medium mt-0.5 truncate max-w-[200px]">
                Guest Mode · Local Storage Active
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#DDAA18] hover:bg-[#292929] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {user ? (
            <button
              type="button"
              onClick={() => handleSelect('account')}
              className="w-full flex flex-col items-center justify-center pt-1 pb-4 border-b border-[#292929] group cursor-pointer"
              aria-label={`Open account for ${userDisplayName}`}
            >
              <div className="w-[74px] h-[74px] rounded-full border-2 border-[#DDAA18] ring-4 ring-[#DDAA18]/15 bg-[#1a1a1a] overflow-hidden flex items-center justify-center shadow-[0_6px_22px_rgba(221,170,24,0.24)] mb-2.5 group-hover:scale-105 transition-transform">
                {user.photoURL && !avatarFailed ? (
                  <img
                    src={user.photoURL}
                    alt={userDisplayName}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                    className="w-full h-full object-cover object-top"
                  />
                ) : userInitials ? (
                  <div className="w-full h-full flex items-center justify-center bg-gradient-to-b from-[#292929] to-[#111111] text-[#DDAA18] font-extrabold text-xl tracking-wide">
                    {userInitials}
                  </div>
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-gradient-to-b from-[#292929] to-[#111111]">
                    <User className="w-8 h-8 text-[#DDAA18]" />
                  </div>
                )}
              </div>
              <p className="text-white font-extrabold text-sm tracking-wide text-center leading-snug truncate max-w-full px-2 group-hover:text-[#DDAA18] transition-colors">
                {userDisplayName}
              </p>
            </button>
          ) : null}
          {!user ? (
            <div className="bg-[#161616] border border-[#DDAA18]/45 rounded-xl p-2.5 space-y-2">
              <GoogleSignInButton
                compact
                label="Sign in with Google"
                onClick={() => {
                  void signInWithGoogle()
                    .then(() => onClose())
                    .catch(() => {
                      onClose();
                      onNavigate('account');
                    });
                }}
              />
            </div>
          ) : null}

          <div className="space-y-2">
            <button
              type="button"
              onClick={() => handleSelect('home')}
              className={`w-full min-h-[46px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 font-bold text-sm transition-colors cursor-pointer ${
                currentRoute === 'home'
                  ? 'bg-[#DDAA18] text-[#080808]'
                  : 'bg-[#292929] text-[#DDAA18] border border-[#DDAA18]/40 hover:border-[#DDAA18]'
              }`}
            >
              <Home className="w-4 h-4 shrink-0" />
              <span>Home Screen</span>
            </button>

            {siteContent.notificationsEnabled ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  openNotifDrawer();
                }}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#292929] border border-[#DDAA18]/40 text-white/90 hover:border-[#DDAA18] flex items-center justify-between gap-2 text-[13px] font-semibold cursor-pointer"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Bell className="w-4 h-4 text-[#DDAA18]" />
                  <span>Notifications & Alerts</span>
                </span>
                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[#DDAA18] text-[#080808] tabular-nums">
                  {unreadNotifCount}
                </span>
              </button>
            ) : null}

            <div className="rounded-xl bg-[#292929] border border-[#DDAA18]/40 overflow-hidden">
              <button
                type="button"
                aria-expanded={themeMenuOpen}
                onClick={() => setThemeMenuOpen((prev) => !prev)}
                className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-2 text-xs font-bold text-white/90 hover:bg-white/5 transition cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Palette className="w-4 h-4 text-[#DDAA18]" />
                  <span>Display Theme</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="text-[10px] font-extrabold text-[#DDAA18] uppercase">
                    {themeMeta.shortLabel}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#DDAA18] transition-transform ${
                      themeMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </span>
              </button>
              {themeMenuOpen ? (
                <div className="px-3 pb-3 pt-1 grid grid-cols-2 gap-1.5 border-t border-white/10">
                  {APP_THEME_OPTIONS.map((opt) => {
                    const active = theme === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setTheme(opt.id);
                          setThemeMenuOpen(false);
                        }}
                        className={`min-h-[34px] px-2 py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-between gap-1.5 border cursor-pointer transition ${
                          active
                            ? 'bg-[#DDAA18] text-[#080808] border-[#DDAA18]'
                            : 'bg-[#141414] text-white/85 border-white/10 hover:border-[#DDAA18]/50'
                        }`}
                      >
                        <span className="truncate">{opt.shortLabel}</span>
                        <span className="inline-flex items-center gap-0.5 shrink-0">
                          {opt.swatches.map((hex, i) => (
                            <span
                              key={i}
                              className="w-2 h-2 rounded-full border border-white/25"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>

            <div className="rounded-xl bg-[#292929] border border-[#DDAA18]/40 px-3 py-2 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-bold text-white/90">
                <Globe className="w-4 h-4 text-[#DDAA18]" />
                <span>{t('language')}</span>
              </span>
              <div className="flex items-center gap-1 bg-[#141414] p-0.5 rounded-lg">
                {(
                  [
                    { id: 'en', label: 'EN' },
                    { id: 'lg', label: 'Luganda' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLanguage(opt.id)}
                    className={`px-2 py-1 rounded-md text-[10px] font-extrabold cursor-pointer transition ${
                      language === opt.id
                        ? 'bg-[#DDAA18] text-[#080808]'
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {resolvedSections.map((section) => (
            <div key={section.id} className="space-y-1.5">
              <div className="flex items-center gap-2 px-1.5">
                <span className="w-[3px] h-3.5 bg-[#DDAA18] rounded-full" />
                <span className="text-[11px] font-extrabold text-[#DDAA18]/90 tracking-wider uppercase">
                  {section.title}
                </span>
              </div>
              <div className="space-y-1">
                {section.cards.map((card) => {
                  const active = currentRoute === card.id;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => handleSelect(card.id)}
                      className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-[13px] font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#DDAA18] text-[#080808]'
                          : 'text-white/90 hover:bg-[#292929] hover:text-[#DDAA18]'
                      }`}
                    >
                      <span className="truncate">{card.title}</span>
                      <span
                        className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full uppercase shrink-0 ${
                          active
                            ? 'bg-[#080808] text-[#DDAA18]'
                            : 'bg-[#292929] text-[#DDAA18] border border-[#DDAA18]/40'
                        }`}
                      >
                        {card.badge}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="space-y-1.5 pb-4">
            <div className="flex items-center gap-2 px-1.5">
              <span className="w-[3px] h-3.5 bg-[#DDAA18] rounded-full" />
              <span className="text-[11px] font-extrabold text-[#DDAA18]/90 tracking-wider uppercase">
                Account, Assistant & Support
              </span>
            </div>
            <div className="space-y-1">
              {utilityItems.map((item) => {
                const Icon = item.icon;
                const active = currentRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-[13px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#DDAA18] text-[#080808]'
                        : 'text-white/90 hover:bg-[#292929] hover:text-[#DDAA18]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <span
                      className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full uppercase shrink-0 ${
                        active
                          ? 'bg-[#080808] text-[#DDAA18]'
                          : 'bg-[#292929] text-[#DDAA18] border border-[#DDAA18]/40'
                      }`}
                    >
                      {item.badge}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </nav>
      </aside>
    </div>
  );
}
