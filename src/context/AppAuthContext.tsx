import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { APP_CONFIG } from '../config/appConfig';
import { auth, googleProvider } from '../firebase';
import {
  checkIsCoAdminDoc,
  deriveReferralCode,
  ensureUserPrivateProfile,
  isVipPassActive,
  loadCloudPreferences,
  loadMyMemberAccount,
  migrateGuestRecordsToCloud,
  saveCloudPreferences,
  submitDeletionRequestAndPurgeUser,
} from '../services/cloudSyncService';
import {
  clearAllGuestLocalData,
  getGuestConversations,
  getGuestFeedbackHistory,
  getGuestMigrationSummary,
  getGuestPreferences,
  getOrCreateGuestId,
  saveGuestPreferences,
  type LocalPreferences,
} from '../services/localGuestStore';

interface MigrationSummary {
  hasCustomPrefs: boolean;
  conversationsCount: number;
  feedbackCount: number;
  hasAnyData: boolean;
}

export interface VipStatusSummary {
  vipGranted: boolean;
  rawVipGranted: boolean;
  vipTierNote: string;
  vipExpiresAtIso: string;
  isExpired: boolean;
  referralCode: string;
  referralsCount: number;
  referralBonusDaysEarned: number;
}

interface AppAuthContextValue {
  authReady: boolean;
  user: User | null;
  isAdmin: boolean;
  isPrimaryAdmin: boolean;
  vipStatus: VipStatusSummary | null;
  refreshVipStatus: () => Promise<void>;
  guestId: string;
  preferences: LocalPreferences;
  migrationSummary: MigrationSummary;
  migrationPromptOpen: boolean;
  migrating: boolean;
  syncStatusMessage: string | null;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (name: string, email: string, password: string) => Promise<void>;
  sendRecoveryEmail: (email: string) => Promise<void>;
  signOutUser: () => Promise<void>;
  updatePreferences: (next: Partial<LocalPreferences>) => Promise<void>;
  migrateGuestData: (overwriteCloudPrefs: boolean) => Promise<void>;
  dismissMigrationPrompt: () => void;
  deleteAllPersonalData: (contactEmail: string, reason: string) => Promise<void>;
}

const AppAuthContext = createContext<AppAuthContextValue | null>(null);

export function AppAuthProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [guestId] = useState(() => getOrCreateGuestId());
  const [preferences, setPreferences] = useState<LocalPreferences>(() =>
    getGuestPreferences(),
  );
  const [migrationSummary, setMigrationSummary] = useState<MigrationSummary>(() =>
    getGuestMigrationSummary(),
  );
  const [migrationPromptOpen, setMigrationPromptOpen] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [syncStatusMessage, setSyncStatusMessage] = useState<string | null>(null);
  const [isCoAdmin, setIsCoAdmin] = useState(false);
  const [vipStatus, setVipStatus] = useState<VipStatusSummary | null>(null);

  const isPrimaryAdmin = Boolean(
    user &&
      user.emailVerified &&
      user.email?.toLowerCase() === APP_CONFIG.adminEmail.toLowerCase(),
  );
  const isAdmin = Boolean(
    user && user.emailVerified && (isPrimaryAdmin || isCoAdmin),
  );

  const buildVipStatus = useCallback(
    (memberAccount: Awaited<ReturnType<typeof loadMyMemberAccount>>): VipStatusSummary | null => {
      if (!memberAccount) return null;
      const active = isVipPassActive(memberAccount.vipGranted, memberAccount.vipExpiresAtIso);
      const isExpired = Boolean(
        memberAccount.vipGranted &&
          memberAccount.vipExpiresAtIso &&
          !active,
      );
      return {
        vipGranted: active,
        rawVipGranted: memberAccount.vipGranted,
        vipTierNote: memberAccount.vipTierNote,
        vipExpiresAtIso: memberAccount.vipExpiresAtIso,
        isExpired,
        referralCode: memberAccount.referralCode || deriveReferralCode(memberAccount.uid),
        referralsCount: memberAccount.referralsCount ?? 0,
        referralBonusDaysEarned: memberAccount.referralBonusDaysEarned ?? 0,
      };
    },
    [],
  );

  const refreshVipStatus = useCallback(async () => {
    if (!user) {
      setVipStatus(null);
      return;
    }
    const memberAccount = await loadMyMemberAccount(user.uid);
    setVipStatus(buildVipStatus(memberAccount));
  }, [user, buildVipStatus]);

  // Automatically stop active VIP access the exact moment the subscription timer expires
  useEffect(() => {
    if (!vipStatus?.vipGranted || !vipStatus.vipExpiresAtIso) return;
    const expiryMs = Date.parse(vipStatus.vipExpiresAtIso);
    if (!Number.isFinite(expiryMs)) return;

    const markExpired = () => {
      setVipStatus((prev) => {
        if (!prev || !prev.vipGranted || prev.vipExpiresAtIso !== vipStatus.vipExpiresAtIso) {
          return prev;
        }
        return {
          ...prev,
          vipGranted: false,
          isExpired: true,
        };
      });
    };

    const remainingMs = expiryMs - Date.now();
    if (remainingMs <= 0) {
      markExpired();
      return;
    }

    // JS setTimeout overflows past 32-bit signed max (~24.8 days), so re-schedule longer passes safely
    const MAX_TIMEOUT_MS = 2_147_483_647;
    const delay = Math.min(remainingMs + 250, MAX_TIMEOUT_MS);
    const timer = window.setTimeout(() => {
      if (Date.now() >= expiryMs) {
        markExpired();
      }
    }, delay);

    return () => window.clearTimeout(timer);
  }, [vipStatus?.vipGranted, vipStatus?.vipExpiresAtIso]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setIsCoAdmin(false);
        setVipStatus(null);
        setPreferences(getGuestPreferences());
        setMigrationSummary(getGuestMigrationSummary());
        setMigrationPromptOpen(false);
        return;
      }

      try {
        const providerId = nextUser.providerData[0]?.providerId || 'password';
        await ensureUserPrivateProfile({
          uid: nextUser.uid,
          displayName:
            (nextUser.displayName || '').trim() ||
            nextUser.email?.split('@')[0] ||
            'Football Member',
          email: nextUser.email || '',
          authProvider: providerId.includes('google') ? 'google' : 'password',
        });

        const [coAdminExists, memberAccount, cloudPrefs] = await Promise.all([
          checkIsCoAdminDoc(nextUser.uid),
          loadMyMemberAccount(nextUser.uid),
          loadCloudPreferences(nextUser.uid),
        ]);
        setIsCoAdmin(coAdminExists);
        setVipStatus(buildVipStatus(memberAccount));
        if (cloudPrefs) {
          setPreferences(cloudPrefs);
        } else {
          const guestPrefs = getGuestPreferences();
          await saveCloudPreferences(nextUser.uid, guestPrefs);
          setPreferences(guestPrefs);
        }

        const summary = getGuestMigrationSummary();
        setMigrationSummary(summary);
        if (summary.hasAnyData) {
          setMigrationPromptOpen(true);
        }
      } catch (err: any) {
        console.error('Post-login sync notice:', err?.message);
      }
    });

    return unsubscribe;
  }, [buildVipStatus]);

  const signInWithGoogle = useCallback(async () => {
    googleProvider.setCustomParameters({ prompt: 'select_account' });
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'auth/popup-closed-by-user') {
        throw new Error('Google sign-in window was closed before finishing. Tap the button again to choose your account.');
      }
      if (code === 'auth/popup-blocked') {
        throw new Error('Your browser blocked the Google sign-in window. Please allow popups for this site and tap Continue with Google again.');
      }
      if (code === 'auth/network-request-failed') {
        throw new Error('You appear to be offline. Connect to the Internet to sign in with Google.');
      }
      if (code === 'auth/account-exists-with-different-credential') {
        throw new Error('An account already exists with this email using a password sign-in method.');
      }
      throw err;
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  const signUpWithEmail = useCallback(
    async (name: string, email: string, password: string) => {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      if (name.trim()) {
        await updateProfile(cred.user, { displayName: name.trim().slice(0, 80) });
      }
      await sendEmailVerification(cred.user).catch(() => {});
    },
    [],
  );

  const sendRecoveryEmail = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
    setSyncStatusMessage(null);
  }, []);

  const updatePreferences = useCallback(
    async (partial: Partial<LocalPreferences>) => {
      const next: LocalPreferences = {
        ...preferences,
        ...partial,
      };
      setPreferences(next);
      if (!user) {
        saveGuestPreferences(next);
        setMigrationSummary(getGuestMigrationSummary());
        return;
      }
      try {
        await saveCloudPreferences(user.uid, next);
        setSyncStatusMessage('Preferences backed up to cloud.');
      } catch {
        saveGuestPreferences(next);
        setSyncStatusMessage('Saved locally while offline; cloud backup will resume when online.');
      }
    },
    [preferences, user],
  );

  const migrateGuestData = useCallback(
    async (overwriteCloudPrefs: boolean) => {
      if (!user) return;
      setMigrating(true);
      try {
        await migrateGuestRecordsToCloud({
          uid: user.uid,
          guestPrefs: getGuestPreferences(),
          guestConversations: getGuestConversations(),
          guestFeedback: getGuestFeedbackHistory(),
          overwritePrefsIfMissingOnly: !overwriteCloudPrefs,
        });
        await ensureUserPrivateProfile({
          uid: user.uid,
          displayName: user.displayName || 'Football Member',
          email: user.email || '',
          authProvider: user.providerData[0]?.providerId?.includes('google')
            ? 'google'
            : 'password',
          migratedFromGuest: true,
        });
        const refreshed = await loadCloudPreferences(user.uid);
        if (refreshed) setPreferences(refreshed);
        clearAllGuestLocalData();
        setMigrationSummary(getGuestMigrationSummary());
        setMigrationPromptOpen(false);
        setSyncStatusMessage('Local guest data migrated safely to your account.');
      } finally {
        setMigrating(false);
      }
    },
    [user],
  );

  const dismissMigrationPrompt = useCallback(() => {
    setMigrationPromptOpen(false);
  }, []);

  const deleteAllPersonalData = useCallback(
    async (contactEmail: string, reason: string) => {
      await submitDeletionRequestAndPurgeUser({
        requesterType: user ? 'user' : 'guest',
        requesterUid: user ? user.uid : 'guest',
        contactEmail: contactEmail || user?.email || '',
        reason: reason || 'User requested personal data deletion',
      });
      clearAllGuestLocalData();
      setPreferences(getGuestPreferences());
      setMigrationSummary(getGuestMigrationSummary());
      if (user) {
        setSyncStatusMessage('Your cloud data has been deleted and your deletion request was logged.');
      } else {
        setSyncStatusMessage('Local guest data cleared and deletion request logged.');
      }
    },
    [user],
  );

  return (
    <AppAuthContext.Provider
      value={{
        authReady,
        user,
        isAdmin,
        isPrimaryAdmin,
        vipStatus,
        refreshVipStatus,
        guestId,
        preferences,
        migrationSummary,
        migrationPromptOpen,
        migrating,
        syncStatusMessage,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        sendRecoveryEmail,
        signOutUser,
        updatePreferences,
        migrateGuestData,
        dismissMigrationPrompt,
        deleteAllPersonalData,
      }}
    >
      {children}
    </AppAuthContext.Provider>
  );
}

export function useAppAuth() {
  const ctx = useContext(AppAuthContext);
  if (!ctx) {
    throw new Error('useAppAuth must be used inside AppAuthProvider.');
  }
  return ctx;
}
