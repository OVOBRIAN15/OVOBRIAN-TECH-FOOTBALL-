import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Cloud,
  Crown,
  KeyRound,
  LogOut,
  MailCheck,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { sendEmailVerification } from 'firebase/auth';
import { SectionHeading } from '../components/SectionHeading';
import { SUPPORTED_LEAGUES } from '../config/appConfig';
import { useAppAuth } from '../context/AppAuthContext';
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

  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
      <SectionHeading title="OPTIONAL ACCOUNT & CLOUD SYNC" />

      <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#DDAA18] flex items-center justify-center shrink-0">
              {user ? (
                <UserCheck className="w-6 h-6 text-[#080808]" />
              ) : (
                <Cloud className="w-6 h-6 text-[#080808]" />
              )}
            </div>
            <div>
              <h3 className="text-[#DDAA18] font-extrabold text-sm sm:text-base">
                {user
                  ? user.displayName || user.email || 'Signed-In Member'
                  : 'Guest Mode Active (No Account Required)'}
              </h3>
              <p className="text-white/75 text-xs mt-0.5">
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

        {user && vipStatus?.vipGranted ? (
          <div className="bg-[#080808] border border-[#DDAA18] rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 text-xs">
            <Crown className="w-4 h-4 text-[#DDAA18] shrink-0" />
            <div>
              <p className="text-[#DDAA18] font-extrabold uppercase tracking-wider text-[11px]">
                VIP Verified Member
              </p>
              {vipStatus.vipTierNote ? (
                <p className="text-white/80 text-xs mt-0.5">{vipStatus.vipTierNote}</p>
              ) : null}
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

      {user ? (
        <div className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-white font-bold text-sm">Session & Backup Controls</p>
              <p className="text-white/70 text-xs">
                Sign out anytime without losing your cloud-saved data.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#080808] border border-[#DDAA18] text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider inline-flex items-center gap-2 hover:bg-[#1a1a1a] cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="space-y-1">
            <h3 className="text-[#DDAA18] font-extrabold text-sm uppercase tracking-wider">
              Optional Sign In or Create Account
            </h3>
            <p className="text-white/75 text-xs">
              Registration is completely optional. Sign in whenever you want cloud backup.
            </p>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={handleGoogle}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-white text-[#080808] font-extrabold text-sm flex items-center justify-center gap-2.5 hover:bg-gray-100 active:scale-[0.99] transition cursor-pointer disabled:opacity-60"
          >
            <span>Continue with Google</span>
          </button>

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
