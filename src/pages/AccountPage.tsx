import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Cloud,
  Copy,
  Crown,
  Gift,
  Globe,
  KeyRound,
  LogOut,
  MailCheck,
  Palette,
  Plus,
  Share2,
  ShieldCheck,
  Sparkles,
  Star,
  Trophy,
  UserCheck,
  X,
} from 'lucide-react';
import { sendEmailVerification } from 'firebase/auth';
import { GoogleMarkIcon, GoogleSignInButton } from '../components/GoogleSignInButton';
import { SectionHeading } from '../components/SectionHeading';
import { VipLiveCountdownTimer } from '../components/VipLiveCountdownTimer';
import { VipWhatsAppCard } from '../components/VipWhatsAppCard';
import { APP_CONFIG, SUPPORTED_LEAGUES } from '../config/appConfig';
import { useAppAuth } from '../context/AppAuthContext';
import { useAppPublicConfig } from '../context/AppPublicConfigContext';
import { useLanguage } from '../context/LanguageContext';
import { APP_THEME_OPTIONS, useTheme } from '../context/ThemeContext';
import { computeVipRemainingText } from '../services/cloudSyncService';
import type { PageRoute } from '../types/football';

interface AccountPageProps {
  onNavigate: (route: PageRoute) => void;
}

const BENEFITS = [
  'Cloud backup of your personal football settings and saved data',
  'Synchronization across your phone, tablet, and desktop devices',
  'Saved favorite competition preferences and club filters',
  'Saved comments, feedback records, and administrator replies',
  'Saved assistant conversations and account history',
  'Secure account recovery if you switch or lose your device',
];

export function AccountPage({ onNavigate }: AccountPageProps) {
  const {
    user,
    isAdmin,
    vipStatus,
    guestId,
    preferences,
    syncStatusMessage,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendRecoveryEmail,
    signOutUser,
    updatePreferences,
  } = useAppAuth();
  const { theme, setTheme } = useTheme();
  const { language, setLanguage, t } = useLanguage();
  const { settings } = useAppPublicConfig();

  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showExtendVip, setShowExtendVip] = useState(false);
  const [copiedRefCode, setCopiedRefCode] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [newTeamName, setNewTeamName] = useState('');
  const [teamFeedback, setTeamFeedback] = useState<string | null>(null);
  const activeThemeMeta =
    APP_THEME_OPTIONS.find((opt) => opt.id === theme) ?? APP_THEME_OPTIONS[0];
  const favoriteTeams = Array.isArray(preferences.favoriteTeams)
    ? preferences.favoriteTeams
    : [];

  const handleAddFavoriteTeam = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = newTeamName.trim().slice(0, 60);
    if (!cleaned) return;
    if (favoriteTeams.length >= 10) {
      setTeamFeedback('You can follow up to 10 favorite clubs at a time.');
      return;
    }
    const exists = favoriteTeams.some(
      (item) => item.trim().toLowerCase() === cleaned.toLowerCase(),
    );
    if (exists) {
      setTeamFeedback(`${cleaned} is already in your favorites.`);
      return;
    }
    void updatePreferences({ favoriteTeams: [...favoriteTeams, cleaned] });
    setNewTeamName('');
    setTeamFeedback(null);
  };

  const handleRemoveFavoriteTeam = (teamToRemove: string) => {
    void updatePreferences({
      favoriteTeams: favoriteTeams.filter((item) => item !== teamToRemove),
    });
    setTeamFeedback(null);
  };

  const handleGoogle = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await signInWithGoogle();
      setNotice('Signed in with Google. Your cloud backup is active.');
    } catch (err: any) {
      setError(err?.message || 'Google sign-in was cancelled or failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (mode === 'reset') {
        await sendRecoveryEmail(email);
        setNotice('Password recovery email sent. Check your inbox to reset your password.');
      } else if (mode === 'signup') {
        await signUpWithEmail(name, email, password);
        setNotice(
          'Account created! A verification email was sent so your account stays secure.',
        );
      } else {
        await signInWithEmail(email, password);
        setNotice('Signed in successfully. Cloud sync is active.');
      }
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.includes('operation-not-allowed')) {
        setError(
          'Email/Password sign-in is not enabled yet in Firebase Console (Authentication -> Sign-in method). You can still use Continue with Google or Guest mode.',
        );
      } else {
        setError(msg || 'Authentication failed. Please check your details.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerification = async () => {
    if (!user) return;
    setError(null);
    setNotice(null);
    try {
      await sendEmailVerification(user);
      setNotice('Verification link sent to your email address.');
    } catch (err: any) {
      setError(err?.message || 'Could not send verification email right now.');
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeading title="MY ACCOUNT" />

      <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Google profile'}
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-full border-2 border-[#DDAA18] object-cover shrink-0 bg-[#141414]"
              />
            ) : (
              <div className="w-11 h-11 rounded-xl bg-[#DDAA18] flex items-center justify-center shrink-0">
                {user ? (
                  <UserCheck className="w-6 h-6 text-[#080808]" />
                ) : (
                  <Cloud className="w-6 h-6 text-[#080808]" />
                )}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h3 className="text-[#DDAA18] font-extrabold text-sm sm:text-base truncate">
                  {user
                    ? user.displayName || user.email || 'Signed-In Member'
                    : 'Guest Mode Active (No Account Required)'}
                </h3>
                {user?.providerData?.some((p) => p.providerId.includes('google')) ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white text-[#1F1F1F] text-[10px] font-bold">
                    <GoogleMarkIcon className="w-3 h-3" />
                    <span>Google</span>
                  </span>
                ) : null}
              </div>
              <p className="text-white/75 text-xs mt-0.5 truncate">
                {user
                  ? `${user.email} · Automatic cloud backup enabled`
                  : `Local Guest ID: ${guestId} · All football features remain unlocked`}
              </p>
            </div>
          </div>
          {isAdmin ? (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="px-3 py-1.5 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-[11px] uppercase tracking-wider shrink-0 cursor-pointer"
            >
              Admin Desk
            </button>
          ) : null}
        </div>

        {!APP_CONFIG.freeAccessMode && user && vipStatus?.vipGranted ? (
          <div className="bg-[#080808] border border-[#DDAA18] rounded-xl px-3.5 py-3 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-start gap-2.5 min-w-0">
                <Crown className="w-4 h-4 text-[#DDAA18] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-[#DDAA18] font-extrabold uppercase tracking-wider text-[11px]">
                    All-Access VIP Active
                  </p>
                  <p className="text-white/90 font-bold text-xs tabular-nums mt-0.5">
                    {computeVipRemainingText(vipStatus.vipExpiresAtIso)}
                  </p>
                  {vipStatus.vipTierNote ? (
                    <p className="text-white/65 text-[11px] mt-0.5">{vipStatus.vipTierNote}</p>
                  ) : null}
                </div>
              </div>

              {vipStatus.vipExpiresAtIso ? (
                <button
                  type="button"
                  onClick={() => setShowExtendVip((prev) => !prev)}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#292929] border border-[#DDAA18]/60 text-[#DDAA18] font-extrabold text-[11px] uppercase cursor-pointer shrink-0"
                >
                  {showExtendVip ? 'Hide Renewal' : 'Extend Pass'}
                </button>
              ) : null}
            </div>

            <VipLiveCountdownTimer variant="card" />
          </div>
        ) : !APP_CONFIG.freeAccessMode && user && vipStatus?.isExpired ? (
          <div className="bg-[#080808] border border-amber-500/70 rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 text-xs">
            <Crown className="w-4 h-4 text-amber-400 shrink-0" />
            <div>
              <p className="text-amber-300 font-extrabold uppercase tracking-wider text-[11px]">
                VIP Pass Expired
              </p>
              <p className="text-white/80 text-xs mt-0.5">
                Expired on {new Date(vipStatus.vipExpiresAtIso).toLocaleDateString()}. Renew your All-Access Pass below.
              </p>
            </div>
          </div>
        ) : null}

        {user && !user.emailVerified ? (
          <div className="bg-[#080808] border border-[#DDAA18]/60 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-white/85">
              Verify your email address for full account recovery protection.
            </span>
            <button
              type="button"
              onClick={handleResendVerification}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#DDAA18] text-[#080808] font-extrabold uppercase cursor-pointer"
            >
              <MailCheck className="w-3.5 h-3.5" />
              <span>Resend Verification</span>
            </button>
          </div>
        ) : null}

        {syncStatusMessage ? (
          <p className="text-[#42B874] text-xs font-bold">{syncStatusMessage}</p>
        ) : null}
      </div>

      {user && vipStatus?.referralCode ? (
        <div className="bg-[#292929] border-[1.5px] border-[#42B874]/70 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-[#42B874] text-[#080808] flex items-center justify-center shrink-0">
                <Gift className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <h3 className="text-[#42B874] font-extrabold text-xs uppercase tracking-wider">
                  {APP_CONFIG.freeAccessMode
                    ? 'Invite Friends to Join Free'
                    : 'Invite Friends · Earn Free VIP Days'}
                </h3>
                <p className="text-[11px] text-white/75">
                  {APP_CONFIG.freeAccessMode
                    ? 'Share your invite code so friends can jump straight into all free football tips and live tracking.'
                    : `Earn +${settings.referralBonusDays} bonus VIP day${settings.referralBonusDays === 1 ? '' : 's'} per friend, plus +3 extra days at 5 friends & +7 extra days at 10!`}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 text-right tabular-nums shrink-0">
              <div>
                <p className="text-[10px] uppercase text-white/55 font-bold">Upgrades</p>
                <p className="text-sm font-extrabold text-white">{vipStatus.referralsCount}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-white/55 font-bold">Days Earned</p>
                <p className="text-sm font-extrabold text-[#DDAA18]">+{vipStatus.referralBonusDaysEarned}</p>
              </div>
            </div>
          </div>

          <div className="bg-[#080808] border border-white/15 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-base font-extrabold text-[#DDAA18] tracking-wider">
              {vipStatus.referralCode}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(vipStatus.referralCode).catch(() => {});
                  setCopiedRefCode(true);
                  window.setTimeout(() => setCopiedRefCode(false), 1800);
                }}
                className="min-h-[36px] px-3 py-1 rounded-lg bg-[#292929] border border-[#DDAA18]/50 text-[#DDAA18] text-[11px] font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedRefCode ? <Check className="w-3.5 h-3.5 text-[#42B874]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedRefCode ? 'Copied' : 'Copy Code'}</span>
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(
                  [
                    '⚽ *OVOBRIAN TECH FOOTBALL*',
                    APP_CONFIG.freeAccessMode
                      ? '🔥 *JOIN ME FOR FREE FOOTBALL TIPS*'
                      : '👑 *JOIN ME FOR DAILY TIPS & VIP PICKS*',
                    '━━━━━━━━━━━━━━━━',
                    '',
                    APP_CONFIG.freeAccessMode
                      ? 'Get daily football predictions, live scores, and correct score insights completely free.'
                      : 'Get daily football predictions, live scores, and access to all 6 VIP rooms.',
                    `🎁 Use my referral code: *${vipStatus.referralCode}*`,
                    '',
                    '━━━━━━━━━━━━━━━━',
                    `📲 Join here: ${window.location.origin}/?ref=${vipStatus.referralCode}`,
                  ].join('\n'),
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[36px] px-3 py-1 rounded-lg bg-[#42B874] text-[#080808] text-[11px] font-extrabold uppercase inline-flex items-center gap-1"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share</span>
              </a>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('referral-leaderboard')}
            className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-[#DDAA18] font-extrabold text-xs uppercase inline-flex items-center justify-center gap-1.5 hover:brightness-110 cursor-pointer"
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>View Referral Leaderboard &amp; Milestones</span>
          </button>
        </div>
      ) : null}

      <div className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-4 space-y-3">
        <label
          htmlFor="pref-fav-league"
          className="block text-xs font-extrabold text-[#DDAA18] uppercase tracking-wider"
        >
          Preferred Competition ({user ? 'Synced to Cloud' : 'Saved Locally'})
        </label>
        <select
          id="pref-fav-league"
          value={preferences.favoriteLeague}
          onChange={(e) => void updatePreferences({ favoriteLeague: e.target.value })}
          className="w-full min-h-[44px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/60 text-white font-bold text-sm focus:outline-none focus:border-[#DDAA18]"
        >
          {SUPPORTED_LEAGUES.map((lg) => (
            <option key={lg.code} value={lg.code}>
              {lg.name} ({lg.country})
            </option>
          ))}
        </select>
      </div>

      <div className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setThemeMenuOpen((prev) => !prev)}
          aria-expanded={themeMenuOpen}
          className="w-full p-4 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-white/5 transition"
        >
          <span className="text-xs font-extrabold text-[#DDAA18] uppercase tracking-wider inline-flex items-center gap-1.5">
            <Palette className="w-4 h-4" />
            <span>Display Theme</span>
          </span>
          <span className="inline-flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1">
              {activeThemeMeta.swatches.map((hex, i) => (
                <span
                  key={i}
                  className="w-2.5 h-2.5 rounded-full border border-white/25"
                  style={{ backgroundColor: hex }}
                />
              ))}
            </span>
            <span className="text-xs font-bold text-white/85 truncate max-w-[120px]">
              {activeThemeMeta.label}
            </span>
            <ChevronDown
              className={`w-4 h-4 text-[#DDAA18] shrink-0 transition-transform ${
                themeMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </span>
        </button>

        {themeMenuOpen ? (
          <div className="px-4 pb-4 pt-1 border-t border-white/10">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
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
                    className={`min-h-[58px] px-3 py-2 rounded-xl text-left flex flex-col justify-between gap-1.5 border cursor-pointer transition ${
                      active
                        ? 'bg-[#DDAA18] text-[#080808] border-[#DDAA18]'
                        : 'bg-[#080808] text-white/85 border-white/15 hover:border-[#DDAA18]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5 w-full">
                      <span className="inline-flex items-center gap-1">
                        {opt.swatches.map((hex, i) => (
                          <span
                            key={i}
                            className="w-2.5 h-2.5 rounded-full border border-black/25"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </span>
                      <span
                        className={`text-[9px] font-extrabold uppercase ${
                          active ? 'text-[#080808]/80' : 'text-white/50'
                        }`}
                      >
                        {opt.tone}
                      </span>
                    </div>
                    <span className="text-xs font-extrabold leading-tight truncate w-full">
                      {opt.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>

      <div className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-xs font-extrabold text-[#DDAA18] uppercase tracking-wider inline-flex items-center gap-1.5">
            <Globe className="w-4 h-4" />
            <span>{t('language')}</span>
          </span>
          <div className="inline-flex items-center gap-1.5 bg-[#080808] p-1 rounded-xl border border-white/15">
            <button
              type="button"
              onClick={() => setLanguage('en')}
              className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                language === 'en'
                  ? 'bg-[#DDAA18] text-[#080808]'
                  : 'text-white/75 hover:text-white'
              }`}
            >
              EN · {t('english')}
            </button>
            <button
              type="button"
              onClick={() => setLanguage('lg')}
              className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                language === 'lg'
                  ? 'bg-[#DDAA18] text-[#080808]'
                  : 'text-white/75 hover:text-white'
              }`}
            >
              LG · {t('luganda')}
            </button>
          </div>
        </div>
      </div>

      <div className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-xs font-extrabold text-[#DDAA18] uppercase tracking-wider inline-flex items-center gap-1.5">
            <Star className="w-4 h-4 fill-[#DDAA18] text-[#DDAA18]" />
            <span>{t('favoriteTeams')}</span>
          </span>
          <span className="text-[11px] font-bold text-white/60 tabular-nums">
            {favoriteTeams.length}/10 · {user ? 'Synced' : 'Local'}
          </span>
        </div>

        <form onSubmit={handleAddFavoriteTeam} className="flex items-center gap-2">
          <input
            type="text"
            value={newTeamName}
            onChange={(e) => setNewTeamName(e.target.value)}
            maxLength={60}
            placeholder={t('addTeamPlaceholder')}
            className="flex-1 min-w-0 min-h-[42px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs sm:text-sm focus:outline-none focus:border-[#DDAA18]"
          />
          <button
            type="submit"
            disabled={favoriteTeams.length >= 10 || !newTeamName.trim()}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>
        </form>

        {teamFeedback ? (
          <p className="text-[11px] font-semibold text-amber-300">{teamFeedback}</p>
        ) : null}

        {favoriteTeams.length === 0 ? (
          <p className="text-xs text-white/65 leading-relaxed">{t('noFavoritesYet')}</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {favoriteTeams.map((club) => (
              <span
                key={club}
                className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full bg-[#080808] border border-[#DDAA18]/60 text-white text-xs font-bold"
              >
                <Star className="w-3 h-3 fill-[#DDAA18] text-[#DDAA18] shrink-0" />
                <span>{club}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveFavoriteTeam(club)}
                  aria-label={`Remove ${club}`}
                  className="w-5 h-5 rounded-full hover:bg-white/15 flex items-center justify-center text-white/70 hover:text-white cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {!APP_CONFIG.freeAccessMode && (!vipStatus?.vipGranted || showExtendVip) ? (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => onNavigate('vip-checkout')}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs sm:text-sm uppercase tracking-wider inline-flex items-center justify-center gap-2 hover:brightness-110 transition cursor-pointer shadow-sm"
          >
            <Crown className="w-4 h-4 shrink-0" />
            <span>Open Full Upgrade &amp; Checkout Page</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
          <VipWhatsAppCard allowExtendWhenActive={showExtendVip} />
        </div>
      ) : null}

      {user ? (
        <div className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-white font-bold text-sm">Session & Backup Controls</p>
              <p className="text-white/70 text-xs">
                Switch Google accounts or sign out anytime without losing cloud data.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleGoogle}
                className="min-h-[42px] px-3.5 py-2 rounded-full bg-white border border-[#DADCE0] text-[#1F1F1F] font-semibold text-xs inline-flex items-center gap-2 hover:bg-[#F8F9FA] cursor-pointer disabled:opacity-60"
              >
                <GoogleMarkIcon className="w-4 h-4" />
                <span>{busy ? 'Switching...' : 'Switch Google Account'}</span>
              </button>
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#080808] border border-[#DDAA18] text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider inline-flex items-center gap-2 hover:bg-[#1a1a1a] cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="space-y-1">
            <h3 className="text-[#DDAA18] font-extrabold text-sm uppercase tracking-wider">
              Sign In With Your Google Account
            </h3>
            <p className="text-white/75 text-xs">
              Registration is optional. Choose your Google account on this device for instant sync.
            </p>
          </div>

          <GoogleSignInButton
            onClick={handleGoogle}
            busy={busy}
            label="Sign in with Google"
            subtext="Opens the official Google Account chooser (accounts.google.com)"
          />

          <div className="flex items-center gap-3 text-[11px] text-white/50 uppercase font-bold">
            <span className="h-px flex-1 bg-white/15" />
            <span>Or Email & Password</span>
            <span className="h-px flex-1 bg-white/15" />
          </div>

          <div className="flex gap-2">
            {(
              [
                { id: 'signin', label: 'Sign In' },
                { id: 'signup', label: 'Create Account' },
                { id: 'reset', label: 'Recover' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMode(tab.id);
                  setError(null);
                  setNotice(null);
                }}
                className={`flex-1 min-h-[40px] rounded-xl text-xs font-extrabold transition cursor-pointer ${
                  mode === tab.id
                    ? 'bg-[#DDAA18] text-[#080808]'
                    : 'bg-[#080808] text-[#DDAA18] border border-[#DDAA18]/40'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleEmailSubmit} className="space-y-3">
            {mode === 'signup' ? (
              <div>
                <label
                  htmlFor="auth-name"
                  className="block text-xs font-bold text-[#DDAA18] mb-1"
                >
                  Display Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-sm focus:outline-none focus:border-[#DDAA18]"
                />
              </div>
            ) : null}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-bold text-[#DDAA18] mb-1"
              >
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-sm focus:outline-none focus:border-[#DDAA18]"
              />
            </div>

            {mode !== 'reset' ? (
              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-bold text-[#DDAA18] mb-1"
                >
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-sm focus:outline-none focus:border-[#DDAA18]"
                />
              </div>
            ) : null}

            {error ? (
              <p className="text-red-300 bg-red-950/60 border border-red-500/50 rounded-xl p-3 text-xs">
                {error}
              </p>
            ) : null}

            {notice ? (
              <p className="text-[#42B874] bg-[#080808] border border-[#42B874]/60 rounded-xl p-3 text-xs font-semibold">
                {notice}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[46px] rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 hover:brightness-110 transition cursor-pointer disabled:opacity-60"
            >
              <KeyRound className="w-4 h-4" />
              <span>
                {busy
                  ? 'Please wait...'
                  : mode === 'signup'
                    ? 'Create Optional Account'
                    : mode === 'reset'
                      ? 'Send Recovery Email'
                      : 'Sign In with Email'}
              </span>
            </button>
          </form>
        </div>
      )}

      <div className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
          <Sparkles className="w-4 h-4" />
          <span>Why Create an Optional Account?</span>
        </div>
        <ul className="space-y-2 text-xs sm:text-sm text-white/85">
          {BENEFITS.map((benefit) => (
            <li key={benefit} className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#DDAA18] shrink-0 mt-0.5" />
              <span>{benefit}</span>
            </li>
          ))}
        </ul>
        <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-white/70">
            <ShieldCheck className="w-4 h-4 text-[#DDAA18]" />
            Guest data remains on this device until you migrate or delete it.
          </span>
          <button
            type="button"
            onClick={() => onNavigate('privacy')}
            className="text-xs font-extrabold text-[#DDAA18] underline cursor-pointer"
          >
            Privacy & Data Controls
          </button>
        </div>
      </div>
    </div>
  );
}
