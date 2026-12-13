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
  ensureUserPrivateProfile,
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

interface AppAuthContextValue {
  authReady: boolean;
  user: User | null;
  isAdmin: boolean;
  isPrimaryAdmin: boolean;
  vipStatus: { vipGranted: boolean; vipTierNote: string } | null;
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
  const [vipStatus, setVipStatus] = useState<{ vipGranted: boolean; vipTierNote: string } | null>(
    null,
  );

  const isPrimaryAdmin = Boolean(
    user &&
      user.emailVerified &&
      user.email?.toLowerCase() === APP_CONFIG.adminEmail.toLowerCase(),
  );
  const isAdmin = Boolean(
    user && user.emailVerified && (isPrimaryAdmin || isCoAdmin),
  );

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
        setVipStatus(
          memberAccount
            ? {
                vipGranted: memberAccount.vipGranted,
                vipTierNote: memberAccount.vipTierNote,
              }
            : null,
        );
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
  }, []);

  const signInWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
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
