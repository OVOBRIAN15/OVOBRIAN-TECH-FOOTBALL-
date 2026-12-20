import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  FeedbackCategory,
  LocalAssistantMessage,
  LocalConversation,
  LocalFeedbackRecord,
  LocalPreferences,
} from './localGuestStore';
import {
  generateSafeId,
  getLocalSavedSlips,
  getLocalTipsterPicks,
  saveLocalSavedSlips,
  saveLocalTipsterPicks,
} from './localGuestStore';
import type {
  BookmakerCodeRecord,
  MatchChatMessage,
  SavedSlipLeg,
  SavedSlipRecord,
  SharedSlipRecord,
  SlipSelection,
  TipsterLeaderboardEntry,
  TipsterPickRecord,
  UgandaBookmakerId,
} from '../types/football';

export interface CloudFeedbackRecord {
  id: string;
  senderType: 'guest' | 'user';
  senderUid: string;
  guestId: string;
  senderName: string;
  voluntaryEmail: string;
  category: FeedbackCategory;
  subject: string;
  message: string;
  conversationExcerpt: string;
  consentGiven: boolean;
  status: 'new' | 'in_review' | 'resolved';
  emailDeliveryStatus: 'pending' | 'sent' | 'failed';
  emailDeliveryError: string;
  adminReply: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export type VipPlanId = 'daily' | 'weekly' | 'monthly' | 'lifetime';
export type MobileMoneyNetwork = 'mtn' | 'airtel';
export type VipPaymentStatus = 'pending' | 'approved' | 'rejected';

export interface VipPassPlanDefinition {
  id: VipPlanId;
  label: string;
  shortLabel: string;
  durationDays: number;
  defaultUgx: number;
  subtitle: string;
}

export const VIP_ALL_ACCESS_PLANS: VipPassPlanDefinition[] = [
  {
    id: 'daily',
    label: 'Daily All-Access VIP',
    shortLabel: 'Daily (24h)',
    durationDays: 1,
    defaultUgx: 2500,
    subtitle: '24-hour pass · All 6 VIP rooms',
  },
  {
    id: 'weekly',
    label: 'Weekly All-Access VIP',
    shortLabel: 'Weekly (7d)',
    durationDays: 7,
    defaultUgx: 10000,
    subtitle: '7-day pass · Best matchweek value',
  },
  {
    id: 'monthly',
    label: 'Monthly All-Access VIP',
    shortLabel: 'Monthly (30d)',
    durationDays: 30,
    defaultUgx: 40000,
    subtitle: '30-day pass · Full month coverage',
  },
  {
    id: 'lifetime',
    label: 'Lifetime All-Access VIP',
    shortLabel: 'Lifetime',
    durationDays: 0,
    defaultUgx: 85000,
    subtitle: 'One-time fee · Never expires',
  },
];

export const DEFAULT_MOMO_CONFIG = {
  mtnMomoNumber: '+256788572454',
  airtelMoneyNumber: '+256704699385',
  mtnAccountName: 'Harriet Kobusinge',
  airtelAccountName: 'Kunihira Jacklin',
  momoAccountName: 'Harriet Kobusinge / Kunihira Jacklin',
  vipDailyUgx: 2500,
  vipWeeklyUgx: 10000,
  vipMonthlyUgx: 40000,
  vipLifetimeUgx: 85000,
  memberEmailReceiptsEnabled: false,
  referralBonusDays: 1,
} as const;

export function deriveReferralCode(uid: string): string {
  const clean = String(uid || '').trim();
  if (!clean) return '';
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i += 1) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  let val = hash >>> 0;
  for (let i = 0; i < 6; i += 1) {
    out += alphabet[val % alphabet.length];
    val = Math.floor(val / alphabet.length) || ((val + i * 17 + clean.charCodeAt(i % clean.length)) >>> 0);
  }
  return `REF-${out}`;
}

export function isVipExpiringWithinHours(
  vipGranted: boolean,
  vipExpiresAtIso?: string,
  hours = 24,
): boolean {
  if (!vipGranted) return false;
  const raw = String(vipExpiresAtIso || '').trim();
  if (!raw) return false;
  const ts = Date.parse(raw);
  if (!Number.isFinite(ts)) return false;
  const remaining = ts - Date.now();
  return remaining > 0 && remaining <= hours * 3_600_000;
}

export function isVipPassActive(vipGranted: boolean, vipExpiresAtIso?: string): boolean {
  if (!vipGranted) return false;
  const raw = String(vipExpiresAtIso || '').trim();
  if (!raw) return true;
  const ts = Date.parse(raw);
  return Number.isFinite(ts) && ts > Date.now();
}

export interface VipCountdownParts {
  isLifetime: boolean;
  isExpired: boolean;
  remainingMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  formatted: string;
}

export function computeVipCountdownParts(
  vipExpiresAtIso?: string,
  nowMs = Date.now(),
): VipCountdownParts {
  const raw = String(vipExpiresAtIso || '').trim();
  if (!raw) {
    return {
      isLifetime: true,
      isExpired: false,
      remainingMs: Number.POSITIVE_INFINITY,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      formatted: 'Lifetime · Never expires',
    };
  }
  const ts = Date.parse(raw);
  if (!Number.isFinite(ts)) {
    return {
      isLifetime: true,
      isExpired: false,
      remainingMs: Number.POSITIVE_INFINITY,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      formatted: 'Lifetime · Never expires',
    };
  }
  const ms = Math.max(0, ts - nowMs);
  if (ms <= 0) {
    return {
      isLifetime: false,
      isExpired: true,
      remainingMs: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      formatted: '00h : 00m : 00s',
    };
  }
  const totalSec = Math.floor(ms / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const formatted =
    days >= 1
      ? `${days}d ${pad2(hours)}h ${pad2(minutes)}m ${pad2(seconds)}s`
      : `${pad2(hours)}h ${pad2(minutes)}m ${pad2(seconds)}s`;
  return {
    isLifetime: false,
    isExpired: false,
    remainingMs: ms,
    days,
    hours,
    minutes,
    seconds,
    formatted,
  };
}

export function computeVipRemainingText(vipExpiresAtIso?: string): string {
  const raw = String(vipExpiresAtIso || '').trim();
  if (!raw) return 'Lifetime · Never expires';
  const ts = Date.parse(raw);
  if (!Number.isFinite(ts)) return 'Lifetime · Never expires';
  const ms = ts - Date.now();
  if (ms <= 0) return 'Expired';
  const days = Math.floor(ms / 86_400_000);
  const hours = Math.floor((ms % 86_400_000) / 3_600_000);
  const mins = Math.max(1, Math.floor((ms % 3_600_000) / 60_000));
  if (days >= 1) return `${days}d ${hours}h remaining`;
  if (hours >= 1) return `${hours}h ${mins}m remaining`;
  return `${mins}m remaining`;
}

export interface MemberAccountRecord {
  uid: string;
  displayName: string;
  email: string;
  authProvider: 'google' | 'password';
  vipGranted: boolean;
  vipTierNote: string;
  vipExpiresAtIso: string;
  referralCode?: string;
  referralsCount?: number;
  referralBonusDaysEarned?: number;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface VipPaymentRequestRecord {
  id: string;
  uid: string;
  userName: string;
  userEmail: string;
  planId: VipPlanId;
  planLabel: string;
  durationDays: number;
  amountUgx: number;
  network: MobileMoneyNetwork;
  payerPhone: string;
  transactionId: string;
  notes: string;
  status: VipPaymentStatus;
  adminNote: string;
  expiresAtIso: string;
  referralCodeUsed?: string;
  referralRewarded?: boolean;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface AppAnnouncementRecord {
  id: string;
  title: string;
  message: string;
  level: 'info' | 'warning' | 'urgent';
  active: boolean;
  authorLabel: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface PublicAppSettingsRecord {
  id: string;
  telegramUrl: string;
  telegramHandle: string;
  contactEmail: string;
  contactHours: string;
  officeLocation: string;
  mtnMomoNumber: string;
  airtelMoneyNumber: string;
  mtnAccountName: string;
  airtelAccountName: string;
  momoAccountName: string;
  vipDailyUgx: number;
  vipWeeklyUgx: number;
  vipMonthlyUgx: number;
  vipLifetimeUgx: number;
  memberEmailReceiptsEnabled: boolean;
  referralBonusDays: number;
  updatedAtIso: string;
}

export interface AdminRoleRecord {
  uid: string;
  email: string;
  createdAtIso: string;
}

function timestampToIso(val: any): string {
  if (val && typeof val.toDate === 'function') {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export async function ensureUserPrivateProfile(params: {
  uid: string;
  displayName: string;
  email: string;
  authProvider: 'google' | 'password';
  migratedFromGuest?: boolean;
}) {
  const path = `users/${params.uid}/private/profile`;
  const ref = doc(db, 'users', params.uid, 'private', 'profile');
  const cleanName = (params.displayName || 'Football Member').slice(0, 80);
  const cleanEmail = (params.email || '').slice(0, 254);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: params.uid,
        displayName: cleanName,
        email: cleanEmail,
        authProvider: params.authProvider,
        migratedFromGuest: Boolean(params.migratedFromGuest),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (params.migratedFromGuest) {
      await updateDoc(ref, {
        migratedFromGuest: true,
        updatedAt: serverTimestamp(),
      });
    }

    const memberRef = doc(db, 'memberAccounts', params.uid);
    const memberSnap = await getDoc(memberRef);
    const myRefCode = deriveReferralCode(params.uid);
    if (!memberSnap.exists()) {
      await setDoc(memberRef, {
        uid: params.uid,
        displayName: cleanName,
        email: cleanEmail,
        authProvider: params.authProvider,
        vipGranted: false,
        vipTierNote: '',
        referralCode: myRefCode,
        referralsCount: 0,
        referralBonusDaysEarned: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existingData = memberSnap.data();
      const updatePayload: Record<string, unknown> = {
        displayName: cleanName,
        email: cleanEmail,
        authProvider: params.authProvider,
        updatedAt: serverTimestamp(),
      };
      if (!existingData?.referralCode && myRefCode) {
        updatePayload.referralCode = myRefCode;
      }
      await updateDoc(memberRef, updatePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function checkIsCoAdminDoc(uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function loadMyMemberAccount(uid: string): Promise<MemberAccountRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'memberAccounts', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      uid: String(d.uid || uid),
      displayName: String(d.displayName || 'Football Member'),
      email: String(d.email || ''),
      authProvider: d.authProvider === 'google' ? 'google' : 'password',
      vipGranted: Boolean(d.vipGranted),
      vipTierNote: String(d.vipTierNote || ''),
      vipExpiresAtIso: typeof d.vipExpiresAtIso === 'string' ? d.vipExpiresAtIso : '',
      referralCode: typeof d.referralCode === 'string' && d.referralCode ? d.referralCode : deriveReferralCode(String(d.uid || uid)),
      referralsCount: typeof d.referralsCount === 'number' ? d.referralsCount : 0,
      referralBonusDaysEarned: typeof d.referralBonusDaysEarned === 'number' ? d.referralBonusDaysEarned : 0,
      createdAtIso: timestampToIso(d.createdAt),
      updatedAtIso: timestampToIso(d.updatedAt),
    };
  } catch {
    return null;
  }
}

export async function loadCloudPreferences(uid: string): Promise<LocalPreferences | null> {
  const path = `users/${uid}/preferences/settings`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'preferences', 'settings'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      favoriteLeague: String(data.favoriteLeague || 'eng.1'),
      favoriteTeams: Array.isArray(data.favoriteTeams) ? data.favoriteTeams.slice(0, 10) : [],
      dismissedAccountBanner: Boolean(data.dismissedAccountBanner),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCloudPreferences(
  uid: string,
  prefs: LocalPreferences,
): Promise<void> {
  const path = `users/${uid}/preferences/settings`;
  const ref = doc(db, 'users', uid, 'preferences', 'settings');
  try {
    const snap = await getDoc(ref);
    const payload = {
      favoriteLeague: prefs.favoriteLeague.slice(0, 32),
      favoriteTeams: prefs.favoriteTeams.slice(0, 10),
      dismissedAccountBanner: Boolean(prefs.dismissedAccountBanner),
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, { uid, ...payload });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadCloudConversations(uid: string): Promise<LocalConversation[]> {
  const path = `users/${uid}/conversations`;
  try {
    const q = query(
      collection(db, 'users', uid, 'conversations'),
      orderBy('updatedAt', 'desc'),
      limit(20),
    );
    const snap = await getDocs(q);
    const result: LocalConversation[] = [];
    for (const convDoc of snap.docs) {
      const c = convDoc.data();
      const msgSnap = await getDocs(
        query(
          collection(db, 'users', uid, 'conversations', convDoc.id, 'messages'),
          orderBy('createdAt', 'asc'),
          limit(50),
        ),
      );
      const messages: LocalAssistantMessage[] = msgSnap.docs.map((mDoc) => {
        const md = mDoc.data();
        return {
          id: String(md.id || mDoc.id),
          role: (md.role === 'assistant' || md.role === 'admin' ? md.role : 'user'),
          content: String(md.content || ''),
          createdAt: timestampToIso(md.createdAt),
        };
      });
      result.push({
        id: String(c.id || convDoc.id),
        title: String(c.title || 'Football Conversation'),
        lastMessagePreview: String(c.lastMessagePreview || ''),
        escalated: Boolean(c.escalated),
        createdAt: timestampToIso(c.createdAt),
        updatedAt: timestampToIso(c.updatedAt),
        messages,
      });
    }
    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudConversationTurn(params: {
  uid: string;
  conversationId: string;
  title: string;
  escalated?: boolean;
  newMessages: LocalAssistantMessage[];
}) {
  const convPath = `users/${params.uid}/conversations/${params.conversationId}`;
  const convRef = doc(db, 'users', params.uid, 'conversations', params.conversationId);
  const lastMsg = params.newMessages[params.newMessages.length - 1];
  const preview = lastMsg ? lastMsg.content.slice(0, 240) : '';

  try {
    const existing = await getDoc(convRef);
    if (!existing.exists()) {
      await setDoc(convRef, {
        id: params.conversationId,
        uid: params.uid,
        title: params.title.slice(0, 120) || 'Football Chat',
        lastMessagePreview: preview,
        escalated: Boolean(params.escalated),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(convRef, {
        title: params.title.slice(0, 120) || existing.data().title,
        lastMessagePreview: lastMsg
          ? preview
          : String(existing.data().lastMessagePreview || ''),
        escalated: params.escalated ?? Boolean(existing.data().escalated),
        updatedAt: serverTimestamp(),
      });
    }

    for (const msg of params.newMessages) {
      const msgRef = doc(
        db,
        'users',
        params.uid,
        'conversations',
        params.conversationId,
        'messages',
        msg.id,
      );
      await setDoc(msgRef, {
        id: msg.id,
        uid: params.uid,
        role: msg.role,
        content: msg.content.slice(0, 4000),
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, convPath);
  }
}

export async function createFeedbackInFirestore(params: {
  id: string;
  senderType: 'guest' | 'user';
  senderUid: string;
  guestId: string;
  senderName: string;
  voluntaryEmail: string;
  category: FeedbackCategory;
  subject: string;
  message: string;
  conversationExcerpt: string;
  consentGiven: boolean;
}): Promise<void> {
  const path = `feedbackMessages/${params.id}`;
  try {
    await setDoc(doc(db, 'feedbackMessages', params.id), {
      id: params.id,
      senderType: params.senderType,
      senderUid: params.senderUid,
      guestId: params.guestId.slice(0, 64),
      senderName: params.senderName.slice(0, 80),
      voluntaryEmail: params.voluntaryEmail.slice(0, 254),
      category: params.category,
      subject: params.subject.slice(0, 120),
      message: params.message.slice(0, 2500),
      conversationExcerpt: params.conversationExcerpt.slice(0, 4000),
      consentGiven: params.consentGiven,
      status: 'new',
      emailDeliveryStatus: 'pending',
      emailDeliveryError: '',
      adminReply: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFeedbackEmailStatus(params: {
  id: string;
  emailDeliveryStatus: 'sent' | 'failed';
  emailDeliveryError?: string;
}): Promise<void> {
  const path = `feedbackMessages/${params.id}`;
  try {
    await updateDoc(doc(db, 'feedbackMessages', params.id), {
      emailDeliveryStatus: params.emailDeliveryStatus,
      emailDeliveryError: (params.emailDeliveryError || '').slice(0, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadMyCloudFeedback(uid: string): Promise<CloudFeedbackRecord[]> {
  const path = 'feedbackMessages';
  try {
    const q = query(
      collection(db, 'feedbackMessages'),
      where('senderUid', '==', uid),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapFeedbackDoc(d.id, d.data()))
      .sort((a, b) => Date.parse(b.createdAtIso) - Date.parse(a.createdAtIso));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadAllFeedbackForAdmin(): Promise<CloudFeedbackRecord[]> {
  const path = 'feedbackMessages';
  try {
    const q = query(
      collection(db, 'feedbackMessages'),
      orderBy('createdAt', 'desc'),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapFeedbackDoc(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminUpdateFeedbackMessage(params: {
  id: string;
  status: 'new' | 'in_review' | 'resolved';
  adminReply: string;
}): Promise<void> {
  const path = `feedbackMessages/${params.id}`;
  try {
    await updateDoc(doc(db, 'feedbackMessages', params.id), {
      status: params.status,
      adminReply: params.adminReply.slice(0, 2500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminDeleteFeedbackMessage(id: string): Promise<void> {
  const path = `feedbackMessages/${id}`;
  try {
    await deleteDoc(doc(db, 'feedbackMessages', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function mapFeedbackDoc(id: string, d: any): CloudFeedbackRecord {
  return {
    id: String(d.id || id),
    senderType: d.senderType === 'user' ? 'user' : 'guest',
    senderUid: String(d.senderUid || ''),
    guestId: String(d.guestId || ''),
    senderName: String(d.senderName || 'Guest'),
    voluntaryEmail: String(d.voluntaryEmail || ''),
    category: (d.category || 'feedback') as FeedbackCategory,
    subject: String(d.subject || ''),
    message: String(d.message || ''),
    conversationExcerpt: String(d.conversationExcerpt || ''),
    consentGiven: Boolean(d.consentGiven),
    status: (d.status || 'new') as 'new' | 'in_review' | 'resolved',
    emailDeliveryStatus: (d.emailDeliveryStatus || 'pending') as 'pending' | 'sent' | 'failed',
    emailDeliveryError: String(d.emailDeliveryError || ''),
    adminReply: String(d.adminReply || ''),
    createdAtIso: timestampToIso(d.createdAt),
    updatedAtIso: timestampToIso(d.updatedAt),
  };
}

export async function migrateGuestRecordsToCloud(params: {
  uid: string;
  guestPrefs: LocalPreferences;
  guestConversations: LocalConversation[];
  guestFeedback: LocalFeedbackRecord[];
  overwritePrefsIfMissingOnly: boolean;
}) {
  const existingCloudPrefs = await loadCloudPreferences(params.uid);
  if (!existingCloudPrefs || !params.overwritePrefsIfMissingOnly) {
    await saveCloudPreferences(params.uid, params.guestPrefs);
  }

  for (const conv of params.guestConversations) {
    const safeConvId = /^[a-zA-Z0-9_-]{1,128}$/.test(conv.id)
      ? conv.id
      : generateSafeId('conv');
    const safeMessages = conv.messages
      .filter((m) => typeof m.content === 'string' && m.content.trim().length > 0)
      .map((m) => ({
        ...m,
        id: /^[a-zA-Z0-9_-]{1,128}$/.test(m.id) ? m.id : generateSafeId('msg'),
      }));
    if (safeMessages.length === 0) continue;
    await saveCloudConversationTurn({
      uid: params.uid,
      conversationId: safeConvId,
      title: (conv.title || '').trim() || 'Football Chat',
      escalated: conv.escalated,
      newMessages: safeMessages,
    });
  }

  for (const fb of params.guestFeedback) {
    const cleanMsg = (fb.message || '').trim();
    if (!cleanMsg) continue;
    const migratedId = generateSafeId('mig');
    await setDoc(doc(db, 'feedbackMessages', migratedId), {
      id: migratedId,
      senderType: 'user',
      senderUid: params.uid,
      guestId: 'migrated',
      senderName: (fb.senderName || '').trim().slice(0, 80) || 'Member',
      voluntaryEmail: (fb.voluntaryEmail || '').trim().slice(0, 254),
      category: fb.category,
      subject: (fb.subject || '').trim().slice(0, 120) || 'Migrated Note',
      message: cleanMsg.slice(0, 2500),
      conversationExcerpt: (fb.conversationExcerpt || '').slice(0, 4000),
      consentGiven: true,
      status: 'new',
      emailDeliveryStatus: fb.emailDeliveryStatus || 'pending',
      emailDeliveryError: (fb.emailDeliveryError || '').slice(0, 300),
      adminReply: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
}

export async function submitDeletionRequestAndPurgeUser(params: {
  requesterType: 'guest' | 'user';
  requesterUid: string;
  contactEmail: string;
  reason: string;
}): Promise<void> {
  const reqId = generateSafeId('del');
  const reqPath = `dataDeletionRequests/${reqId}`;
  try {
    await setDoc(doc(db, 'dataDeletionRequests', reqId), {
      id: reqId,
      requesterType: params.requesterType,
      requesterUid: params.requesterUid,
      contactEmail: params.contactEmail.slice(0, 254),
      reason: params.reason.slice(0, 500),
      status: 'requested',
      createdAt: serverTimestamp(),
    });

    if (params.requesterType === 'user') {
      const uid = params.requesterUid;
      const convSnap = await getDocs(query(collection(db, 'users', uid, 'conversations'), limit(50)));
      for (const conv of convSnap.docs) {
        const msgs = await getDocs(
          query(collection(db, 'users', uid, 'conversations', conv.id, 'messages'), limit(100)),
        );
        for (const m of msgs.docs) {
          await deleteDoc(m.ref);
        }
        await deleteDoc(conv.ref);
      }

      const fbSnap = await getDocs(
        query(collection(db, 'feedbackMessages'), where('senderUid', '==', uid), limit(50)),
      );
      for (const fb of fbSnap.docs) {
        await deleteDoc(fb.ref);
      }

      await deleteDoc(doc(db, 'users', uid, 'preferences', 'settings')).catch(() => {});
      await deleteDoc(doc(db, 'users', uid, 'private', 'profile')).catch(() => {});
      await deleteDoc(doc(db, 'memberAccounts', uid)).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, reqPath);
  }
}

export async function loadDeletionRequestsForAdmin() {
  const path = 'dataDeletionRequests';
  try {
    const q = query(
      collection(db, 'dataDeletionRequests'),
      orderBy('createdAt', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        requesterType: String(data.requesterType || 'guest'),
        requesterUid: String(data.requesterUid || ''),
        contactEmail: String(data.contactEmail || ''),
        reason: String(data.reason || ''),
        status: (data.status === 'completed' ? 'completed' : 'requested') as 'requested' | 'completed',
        createdAtIso: timestampToIso(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminMarkDeletionCompleted(id: string) {
  const path = `dataDeletionRequests/${id}`;
  try {
    await updateDoc(doc(db, 'dataDeletionRequests', id), {
      status: 'completed',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadAllMemberAccountsForAdmin(): Promise<MemberAccountRecord[]> {
  const path = 'memberAccounts';
  try {
    const q = query(
      collection(db, 'memberAccounts'),
      orderBy('updatedAt', 'desc'),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: String(data.uid || d.id),
        displayName: String(data.displayName || 'Football Member'),
        email: String(data.email || ''),
        authProvider: data.authProvider === 'google' ? 'google' : 'password',
        vipGranted: Boolean(data.vipGranted),
        vipTierNote: String(data.vipTierNote || ''),
        vipExpiresAtIso: typeof data.vipExpiresAtIso === 'string' ? data.vipExpiresAtIso : '',
        referralCode:
          typeof data.referralCode === 'string' && data.referralCode
            ? data.referralCode
            : deriveReferralCode(String(data.uid || d.id)),
        referralsCount: typeof data.referralsCount === 'number' ? data.referralsCount : 0,
        referralBonusDaysEarned:
          typeof data.referralBonusDaysEarned === 'number' ? data.referralBonusDaysEarned : 0,
        createdAtIso: timestampToIso(data.createdAt),
        updatedAtIso: timestampToIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminSetMemberVipStatus(params: {
  uid: string;
  vipGranted: boolean;
  vipTierNote: string;
  vipExpiresAtIso?: string;
}): Promise<void> {
  const path = `memberAccounts/${params.uid}`;
  try {
    const payload: Record<string, unknown> = {
      vipGranted: Boolean(params.vipGranted),
      vipTierNote: params.vipTierNote.trim().slice(0, 200),
      updatedAt: serverTimestamp(),
    };
    if (!params.vipGranted) {
      payload.vipExpiresAtIso = '';
    } else if (typeof params.vipExpiresAtIso === 'string') {
      payload.vipExpiresAtIso = params.vipExpiresAtIso.trim().slice(0, 64);
    }
    await updateDoc(doc(db, 'memberAccounts', params.uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadActivePublicAnnouncements(): Promise<AppAnnouncementRecord[]> {
  try {
    const q = query(
      collection(db, 'appAnnouncements'),
      where('active', '==', true),
      limit(10),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          title: String(data.title || ''),
          message: String(data.message || ''),
          level: (data.level === 'warning' || data.level === 'urgent' ? data.level : 'info') as
            | 'info'
            | 'warning'
            | 'urgent',
          active: Boolean(data.active),
          authorLabel: String(data.authorLabel || 'Admin'),
          createdAtIso: timestampToIso(data.createdAt),
          updatedAtIso: timestampToIso(data.updatedAt),
        };
      })
      .sort((a, b) => Date.parse(b.updatedAtIso) - Date.parse(a.updatedAtIso));
  } catch {
    return [];
  }
}

export async function loadAllAnnouncementsForAdmin(): Promise<AppAnnouncementRecord[]> {
  const path = 'appAnnouncements';
  try {
    const q = query(
      collection(db, 'appAnnouncements'),
      orderBy('updatedAt', 'desc'),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        title: String(data.title || ''),
        message: String(data.message || ''),
        level: (data.level === 'warning' || data.level === 'urgent' ? data.level : 'info') as
          | 'info'
          | 'warning'
          | 'urgent',
        active: Boolean(data.active),
        authorLabel: String(data.authorLabel || 'Admin'),
        createdAtIso: timestampToIso(data.createdAt),
        updatedAtIso: timestampToIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminSaveAnnouncement(params: {
  id?: string;
  title: string;
  message: string;
  level: 'info' | 'warning' | 'urgent';
  active: boolean;
  authorLabel?: string;
}): Promise<string> {
  const id = params.id || generateSafeId('ann');
  const path = `appAnnouncements/${id}`;
  const ref = doc(db, 'appAnnouncements', id);
  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        id,
        title: params.title.trim().slice(0, 120),
        message: params.message.trim().slice(0, 600),
        level: params.level,
        active: Boolean(params.active),
        authorLabel: (params.authorLabel || 'Administrator').slice(0, 60),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        title: params.title.trim().slice(0, 120),
        message: params.message.trim().slice(0, 600),
        level: params.level,
        active: Boolean(params.active),
        authorLabel: (params.authorLabel || 'Administrator').slice(0, 60),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminDeleteAnnouncement(id: string): Promise<void> {
  const path = `appAnnouncements/${id}`;
  try {
    await deleteDoc(doc(db, 'appAnnouncements', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadPublicAppSettings(): Promise<PublicAppSettingsRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'appConfig', 'publicSettings'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      id: String(d.id || 'publicSettings'),
      telegramUrl: String(d.telegramUrl || ''),
      telegramHandle: String(d.telegramHandle || ''),
      contactEmail: String(d.contactEmail || ''),
      contactHours: String(d.contactHours || ''),
      officeLocation: String(d.officeLocation || ''),
      mtnMomoNumber: String(d.mtnMomoNumber || DEFAULT_MOMO_CONFIG.mtnMomoNumber),
      airtelMoneyNumber: String(d.airtelMoneyNumber || DEFAULT_MOMO_CONFIG.airtelMoneyNumber),
      mtnAccountName: String(d.mtnAccountName || DEFAULT_MOMO_CONFIG.mtnAccountName),
      airtelAccountName: String(d.airtelAccountName || DEFAULT_MOMO_CONFIG.airtelAccountName),
      momoAccountName: String(d.momoAccountName || DEFAULT_MOMO_CONFIG.momoAccountName),
      vipDailyUgx:
        typeof d.vipDailyUgx === 'number' && d.vipDailyUgx >= 1000
          ? d.vipDailyUgx
          : DEFAULT_MOMO_CONFIG.vipDailyUgx,
      vipWeeklyUgx:
        typeof d.vipWeeklyUgx === 'number' && d.vipWeeklyUgx >= 1000
          ? d.vipWeeklyUgx
          : DEFAULT_MOMO_CONFIG.vipWeeklyUgx,
      vipMonthlyUgx:
        typeof d.vipMonthlyUgx === 'number' && d.vipMonthlyUgx >= 1000
          ? d.vipMonthlyUgx
          : DEFAULT_MOMO_CONFIG.vipMonthlyUgx,
      vipLifetimeUgx:
        typeof d.vipLifetimeUgx === 'number' && d.vipLifetimeUgx >= 1000
          ? d.vipLifetimeUgx
          : DEFAULT_MOMO_CONFIG.vipLifetimeUgx,
      memberEmailReceiptsEnabled: Boolean(d.memberEmailReceiptsEnabled),
      referralBonusDays:
        typeof d.referralBonusDays === 'number' && d.referralBonusDays >= 0 && d.referralBonusDays <= 30
          ? Math.round(d.referralBonusDays)
          : DEFAULT_MOMO_CONFIG.referralBonusDays,
      updatedAtIso: timestampToIso(d.updatedAt),
    };
  } catch {
    return null;
  }
}

function clampUgx(value: number | undefined, fallback: number): number {
  const num = Math.round(Number(value));
  if (!Number.isFinite(num) || num < 1000) return fallback;
  return Math.min(5_000_000, num);
}

export async function adminSavePublicAppSettings(params: {
  telegramUrl: string;
  telegramHandle: string;
  contactEmail: string;
  contactHours: string;
  officeLocation: string;
  mtnMomoNumber?: string;
  airtelMoneyNumber?: string;
  mtnAccountName?: string;
  airtelAccountName?: string;
  momoAccountName?: string;
  vipDailyUgx?: number;
  vipWeeklyUgx?: number;
  vipMonthlyUgx?: number;
  vipLifetimeUgx?: number;
  memberEmailReceiptsEnabled?: boolean;
  referralBonusDays?: number;
}): Promise<void> {
  const path = 'appConfig/publicSettings';
  const ref = doc(db, 'appConfig', 'publicSettings');
  try {
    const existingSnap = await getDoc(ref);
    const cleanBonusDays = Math.max(
      0,
      Math.min(30, Math.round(Number(params.referralBonusDays ?? DEFAULT_MOMO_CONFIG.referralBonusDays))),
    );
    const payload = {
      telegramUrl: params.telegramUrl.trim().slice(0, 300),
      telegramHandle: params.telegramHandle.trim().slice(0, 80),
      contactEmail: params.contactEmail.trim().slice(0, 254),
      contactHours: params.contactHours.trim().slice(0, 120),
      officeLocation: params.officeLocation.trim().slice(0, 160),
      mtnMomoNumber: (params.mtnMomoNumber?.trim() || DEFAULT_MOMO_CONFIG.mtnMomoNumber).slice(0, 32),
      airtelMoneyNumber: (params.airtelMoneyNumber?.trim() || DEFAULT_MOMO_CONFIG.airtelMoneyNumber).slice(0, 32),
      mtnAccountName: (params.mtnAccountName?.trim() || DEFAULT_MOMO_CONFIG.mtnAccountName).slice(0, 80),
      airtelAccountName: (params.airtelAccountName?.trim() || DEFAULT_MOMO_CONFIG.airtelAccountName).slice(0, 80),
      momoAccountName: (
        params.momoAccountName?.trim() ||
        `${params.mtnAccountName?.trim() || DEFAULT_MOMO_CONFIG.mtnAccountName} / ${params.airtelAccountName?.trim() || DEFAULT_MOMO_CONFIG.airtelAccountName}`
      ).slice(0, 80),
      vipDailyUgx: clampUgx(params.vipDailyUgx, DEFAULT_MOMO_CONFIG.vipDailyUgx),
      vipWeeklyUgx: clampUgx(params.vipWeeklyUgx, DEFAULT_MOMO_CONFIG.vipWeeklyUgx),
      vipMonthlyUgx: clampUgx(params.vipMonthlyUgx, DEFAULT_MOMO_CONFIG.vipMonthlyUgx),
      vipLifetimeUgx: clampUgx(params.vipLifetimeUgx, DEFAULT_MOMO_CONFIG.vipLifetimeUgx),
      memberEmailReceiptsEnabled: Boolean(params.memberEmailReceiptsEnabled),
      referralBonusDays: cleanBonusDays,
      updatedAt: serverTimestamp(),
    };
    if (!existingSnap.exists()) {
      await setDoc(ref, { id: 'publicSettings', ...payload });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadAllFirestoreAdmins(): Promise<AdminRoleRecord[]> {
  const path = 'admins';
  try {
    const snap = await getDocs(query(collection(db, 'admins'), limit(30)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: String(data.uid || d.id),
        email: String(data.email || ''),
        createdAtIso: timestampToIso(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminAddFirestoreAdmin(params: {
  uid: string;
  email: string;
}): Promise<void> {
  const path = `admins/${params.uid}`;
  try {
    await setDoc(doc(db, 'admins', params.uid), {
      uid: params.uid,
      email: params.email.trim().toLowerCase().slice(0, 254),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminRemoveFirestoreAdmin(uid: string): Promise<void> {
  const path = `admins/${uid}`;
  try {
    await deleteDoc(doc(db, 'admins', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adminUpdateMemberAccount(params: {
  uid: string;
  displayName: string;
  email: string;
  vipGranted: boolean;
  vipTierNote: string;
  vipExpiresAtIso?: string;
}): Promise<void> {
  const path = `memberAccounts/${params.uid}`;
  try {
    const payload: Record<string, unknown> = {
      displayName: (params.displayName.trim() || 'Football Member').slice(0, 80),
      email: params.email.trim().slice(0, 254),
      vipGranted: Boolean(params.vipGranted),
      vipTierNote: params.vipTierNote.trim().slice(0, 200),
      updatedAt: serverTimestamp(),
    };
    if (!params.vipGranted) {
      payload.vipExpiresAtIso = '';
    } else if (typeof params.vipExpiresAtIso === 'string') {
      payload.vipExpiresAtIso = params.vipExpiresAtIso.trim().slice(0, 64);
    }
    await updateDoc(doc(db, 'memberAccounts', params.uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminDeleteMemberAccount(uid: string): Promise<void> {
  const path = `memberAccounts/${uid}`;
  try {
    await deleteDoc(doc(db, 'memberAccounts', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adminUpdateFeedbackFull(params: {
  id: string;
  status: 'new' | 'in_review' | 'resolved';
  adminReply: string;
  subject: string;
  message: string;
  category: FeedbackCategory;
}): Promise<void> {
  const path = `feedbackMessages/${params.id}`;
  try {
    await updateDoc(doc(db, 'feedbackMessages', params.id), {
      status: params.status,
      adminReply: params.adminReply.slice(0, 2500),
      subject: params.subject.trim().slice(0, 120) || 'Support Inquiry',
      message: params.message.trim().slice(0, 2500) || '(Empty)',
      category: params.category,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface PublicSiteContentRecord {
  id: string;
  brandName: string;
  homeHeaderTitle: string;
  telegramButtonLabel: string;
  showTelegramButton: boolean;
  publicAdminContactEmail: string;
  assistantEnabled: boolean;
  assistantTitle: string;
  assistantSubtitle: string;
  commentsEnabled: boolean;
  notificationsEnabled: boolean;
  announcementBannerEnabled: boolean;
  betSlipEnabled: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  updatedAtIso: string;
}

export async function loadPublicSiteContent(): Promise<PublicSiteContentRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'appConfig', 'siteContent'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      id: String(d.id || 'siteContent'),
      brandName: String(d.brandName || 'OVOBRIAN TECH FOOTBALL'),
      homeHeaderTitle: String(d.homeHeaderTitle || 'WELCOME'),
      telegramButtonLabel: String(d.telegramButtonLabel || 'JOIN TELEGRAM'),
      showTelegramButton: d.showTelegramButton !== false,
      publicAdminContactEmail: String(d.publicAdminContactEmail || 'tumusiimeryanpro@gmail.com'),
      assistantEnabled: d.assistantEnabled !== false,
      assistantTitle: String(d.assistantTitle || 'Ask Anything About Football or This App'),
      assistantSubtitle: String(
        d.assistantSubtitle || 'Optional assistant — works for both guests and signed-in accounts.',
      ),
      commentsEnabled: d.commentsEnabled !== false,
      notificationsEnabled: d.notificationsEnabled !== false,
      announcementBannerEnabled: d.announcementBannerEnabled !== false,
      betSlipEnabled: d.betSlipEnabled !== false,
      maintenanceMode: Boolean(d.maintenanceMode),
      maintenanceMessage: String(
        d.maintenanceMessage ||
          'We are performing quick scheduled updates. Please check back in a few minutes.',
      ),
      updatedAtIso: timestampToIso(d.updatedAt),
    };
  } catch {
    return null;
  }
}

export async function adminSaveSiteContent(
  params: Omit<PublicSiteContentRecord, 'id' | 'updatedAtIso'>,
): Promise<void> {
  const path = 'appConfig/siteContent';
  const ref = doc(db, 'appConfig', 'siteContent');
  try {
    const snap = await getDoc(ref);
    const payload = {
      brandName: (params.brandName.trim() || 'OVOBRIAN TECH FOOTBALL').slice(0, 120),
      homeHeaderTitle: (params.homeHeaderTitle.trim() || 'WELCOME').slice(0, 60),
      telegramButtonLabel: (params.telegramButtonLabel.trim() || 'JOIN TELEGRAM').slice(0, 60),
      showTelegramButton: Boolean(params.showTelegramButton),
      publicAdminContactEmail: (
        params.publicAdminContactEmail.trim() || 'tumusiimeryanpro@gmail.com'
      ).slice(0, 254),
      assistantEnabled: Boolean(params.assistantEnabled),
      assistantTitle: (
        params.assistantTitle.trim() || 'Ask Anything About Football or This App'
      ).slice(0, 120),
      assistantSubtitle: (
        params.assistantSubtitle.trim() ||
        'Optional assistant — works for both guests and signed-in accounts.'
      ).slice(0, 200),
      commentsEnabled: Boolean(params.commentsEnabled),
      notificationsEnabled: Boolean(params.notificationsEnabled),
      announcementBannerEnabled: Boolean(params.announcementBannerEnabled),
      betSlipEnabled: Boolean(params.betSlipEnabled),
      maintenanceMode: Boolean(params.maintenanceMode),
      maintenanceMessage: (
        params.maintenanceMessage.trim() ||
        'We are performing quick scheduled updates. Please check back in a few minutes.'
      ).slice(0, 400),
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, { id: 'siteContent', ...payload });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface FaqItemRecord {
  id: string;
  question: string;
  answer: string;
  sortOrder: number;
  visible: boolean;
  updatedAtIso: string;
}

export async function loadPublicFaqs(): Promise<FaqItemRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'faqs'), where('visible', '==', true), limit(50)),
    );
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          question: String(data.question || ''),
          answer: String(data.answer || ''),
          sortOrder: Number(data.sortOrder ?? 0),
          visible: Boolean(data.visible),
          updatedAtIso: timestampToIso(data.updatedAt),
        };
      })
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch {
    return [];
  }
}

export async function loadAllFaqsForAdmin(): Promise<FaqItemRecord[]> {
  const path = 'faqs';
  try {
    const snap = await getDocs(query(collection(db, 'faqs'), limit(80)));
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          question: String(data.question || ''),
          answer: String(data.answer || ''),
          sortOrder: Number(data.sortOrder ?? 0),
          visible: Boolean(data.visible),
          updatedAtIso: timestampToIso(data.updatedAt),
        };
      })
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminSaveFaq(params: {
  id?: string;
  question: string;
  answer: string;
  sortOrder: number;
  visible: boolean;
}): Promise<string> {
  const id = params.id && /^[a-zA-Z0-9_-]{1,128}$/.test(params.id) ? params.id : generateSafeId('faq');
  const path = `faqs/${id}`;
  const ref = doc(db, 'faqs', id);
  try {
    const existingSnap = await getDoc(ref);
    const payload = {
      question: params.question.trim().slice(0, 240),
      answer: params.answer.trim().slice(0, 2000),
      sortOrder: Math.max(0, Math.min(9999, Math.round(Number(params.sortOrder) || 0))),
      visible: Boolean(params.visible),
      updatedAt: serverTimestamp(),
    };
    if (!existingSnap.exists()) {
      await setDoc(ref, { id, ...payload });
    } else {
      await updateDoc(ref, payload);
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminDeleteFaq(id: string): Promise<void> {
  const path = `faqs/${id}`;
  try {
    await deleteDoc(doc(db, 'faqs', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface HomeCardConfigRecord {
  id: string;
  sectionTitle: string;
  title: string;
  badge: string;
  description: string;
  visible: boolean;
  updatedAtIso: string;
}

export async function loadPublicHomeCards(): Promise<HomeCardConfigRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'homeCards'), where('visible', '==', true), limit(40)),
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        sectionTitle: String(data.sectionTitle || ''),
        title: String(data.title || ''),
        badge: String(data.badge || ''),
        description: String(data.description || ''),
        visible: Boolean(data.visible),
        updatedAtIso: timestampToIso(data.updatedAt),
      };
    });
  } catch {
    return [];
  }
}

export async function loadAllHomeCardsForAdmin(): Promise<HomeCardConfigRecord[]> {
  const path = 'homeCards';
  try {
    const snap = await getDocs(query(collection(db, 'homeCards'), limit(40)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        sectionTitle: String(data.sectionTitle || ''),
        title: String(data.title || ''),
        badge: String(data.badge || ''),
        description: String(data.description || ''),
        visible: Boolean(data.visible),
        updatedAtIso: timestampToIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminSaveHomeCard(params: {
  id: string;
  sectionTitle: string;
  title: string;
  badge: string;
  description: string;
  visible: boolean;
}): Promise<void> {
  const id = params.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const path = `homeCards/${id}`;
  const ref = doc(db, 'homeCards', id);
  try {
    const existingSnap = await getDoc(ref);
    const payload = {
      sectionTitle: (params.sectionTitle.trim() || 'SECTION').slice(0, 80),
      title: (params.title.trim() || 'Card').slice(0, 80),
      badge: (params.badge.trim() || 'FREE').slice(0, 30),
      description: params.description.trim().slice(0, 300),
      visible: Boolean(params.visible),
      updatedAt: serverTimestamp(),
    };
    if (!existingSnap.exists()) {
      await setDoc(ref, { id, ...payload });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminDeleteHomeCard(id: string): Promise<void> {
  const path = `homeCards/${id}`;
  try {
    await deleteDoc(doc(db, 'homeCards', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface AppNotificationRecord {
  id: string;
  targetType: 'all' | 'vip' | 'user';
  targetUid: string;
  title: string;
  message: string;
  level: 'info' | 'warning' | 'urgent';
  actionRoute: string;
  active: boolean;
  senderLabel: string;
  createdAtIso: string;
  updatedAtIso: string;
}

function mapNotificationDoc(id: string, d: any): AppNotificationRecord {
  return {
    id: String(d.id || id),
    targetType: d.targetType === 'vip' || d.targetType === 'user' ? d.targetType : 'all',
    targetUid: String(d.targetUid || 'all'),
    title: String(d.title || ''),
    message: String(d.message || ''),
    level: d.level === 'warning' || d.level === 'urgent' ? d.level : 'info',
    actionRoute: String(d.actionRoute || ''),
    active: Boolean(d.active),
    senderLabel: String(d.senderLabel || 'Administrator'),
    createdAtIso: timestampToIso(d.createdAt),
    updatedAtIso: timestampToIso(d.updatedAt),
  };
}

export async function loadActiveNotificationsForUser(
  uid: string | null,
  isVip: boolean,
): Promise<AppNotificationRecord[]> {
  try {
    const queries = [
      getDocs(
        query(
          collection(db, 'notifications'),
          where('active', '==', true),
          where('targetType', '==', 'all'),
          limit(20),
        ),
      ),
    ];

    if (uid) {
      queries.push(
        getDocs(
          query(
            collection(db, 'notifications'),
            where('active', '==', true),
            where('targetUid', '==', uid),
            limit(20),
          ),
        ),
      );
      if (isVip) {
        queries.push(
          getDocs(
            query(
              collection(db, 'notifications'),
              where('active', '==', true),
              where('targetType', '==', 'vip'),
              limit(20),
            ),
          ),
        );
      }
    }

    const settled = await Promise.allSettled(queries);
    const byId = new Map<string, AppNotificationRecord>();
    for (const res of settled) {
      if (res.status !== 'fulfilled') continue;
      for (const docSnap of res.value.docs) {
        const mapped = mapNotificationDoc(docSnap.id, docSnap.data());
        byId.set(mapped.id, mapped);
      }
    }
    return Array.from(byId.values()).sort(
      (a, b) => Date.parse(b.createdAtIso) - Date.parse(a.createdAtIso),
    );
  } catch {
    return [];
  }
}

export async function loadAllNotificationsForAdmin(): Promise<AppNotificationRecord[]> {
  const path = 'notifications';
  try {
    const snap = await getDocs(
      query(collection(db, 'notifications'), orderBy('updatedAt', 'desc'), limit(60)),
    );
    return snap.docs.map((d) => mapNotificationDoc(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminSaveNotification(params: {
  id?: string;
  targetType: 'all' | 'vip' | 'user';
  targetUid?: string;
  title: string;
  message: string;
  level: 'info' | 'warning' | 'urgent';
  actionRoute?: string;
  active: boolean;
  senderLabel?: string;
}): Promise<string> {
  const id =
    params.id && /^[a-zA-Z0-9_-]{1,128}$/.test(params.id)
      ? params.id
      : generateSafeId('notif');
  const path = `notifications/${id}`;
  const ref = doc(db, 'notifications', id);
  const safeTargetUid =
    params.targetType === 'user' && params.targetUid && /^[a-zA-Z0-9_-]{1,128}$/.test(params.targetUid)
      ? params.targetUid
      : params.targetType;
  try {
    const existingSnap = await getDoc(ref);
    const payload = {
      targetType: params.targetType,
      targetUid: safeTargetUid,
      title: params.title.trim().slice(0, 120),
      message: params.message.trim().slice(0, 600),
      level: params.level,
      actionRoute: (params.actionRoute || '').trim().slice(0, 40),
      active: Boolean(params.active),
      senderLabel: (params.senderLabel || 'Administrator').trim().slice(0, 60),
      updatedAt: serverTimestamp(),
    };
    if (!existingSnap.exists()) {
      await setDoc(ref, { id, ...payload, createdAt: serverTimestamp() });
    } else {
      await updateDoc(ref, payload);
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminDeleteNotification(id: string): Promise<void> {
  const path = `notifications/${id}`;
  try {
    await deleteDoc(doc(db, 'notifications', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export type PublicCommentTopic = 'general' | 'tips' | 'match' | 'app';

export interface PublicCommentRecord {
  id: string;
  authorType: 'guest' | 'user';
  authorUid: string;
  authorName: string;
  topic: PublicCommentTopic;
  content: string;
  adminReply: string;
  adminRepliedBy: string;
  pinned: boolean;
  hidden: boolean;
  createdAtIso: string;
  updatedAtIso: string;
}

function mapPublicCommentDoc(id: string, d: any): PublicCommentRecord {
  return {
    id: String(d.id || id),
    authorType: d.authorType === 'user' ? 'user' : 'guest',
    authorUid: String(d.authorUid || 'guest'),
    authorName: String(d.authorName || 'Supporter'),
    topic: (
      d.topic === 'tips' || d.topic === 'match' || d.topic === 'app' ? d.topic : 'general'
    ) as PublicCommentTopic,
    content: String(d.content || ''),
    adminReply: String(d.adminReply || ''),
    adminRepliedBy: String(d.adminRepliedBy || ''),
    pinned: Boolean(d.pinned),
    hidden: Boolean(d.hidden),
    createdAtIso: timestampToIso(d.createdAt),
    updatedAtIso: timestampToIso(d.updatedAt),
  };
}

export async function loadVisiblePublicComments(): Promise<PublicCommentRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'publicComments'), where('hidden', '==', false), limit(60)),
    );
    return snap.docs
      .map((d) => mapPublicCommentDoc(d.id, d.data()))
      .sort((a, b) => {
        const pinDiff = Number(b.pinned) - Number(a.pinned);
        return pinDiff !== 0 ? pinDiff : Date.parse(b.createdAtIso) - Date.parse(a.createdAtIso);
      });
  } catch {
    return [];
  }
}

export async function loadAllPublicCommentsForAdmin(): Promise<PublicCommentRecord[]> {
  const path = 'publicComments';
  try {
    const snap = await getDocs(
      query(collection(db, 'publicComments'), orderBy('createdAt', 'desc'), limit(100)),
    );
    return snap.docs.map((d) => mapPublicCommentDoc(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createPublicComment(params: {
  uid: string | null;
  authorName: string;
  topic: PublicCommentTopic;
  content: string;
}): Promise<string> {
  const id = generateSafeId('cmt');
  const path = `publicComments/${id}`;
  try {
    await setDoc(doc(db, 'publicComments', id), {
      id,
      authorType: params.uid ? 'user' : 'guest',
      authorUid: params.uid || 'guest',
      authorName: (params.authorName.trim() || 'Football Fan').slice(0, 80),
      topic: params.topic,
      content: params.content.trim().slice(0, 1500),
      adminReply: '',
      adminRepliedBy: '',
      pinned: false,
      hidden: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function adminUpdatePublicComment(params: {
  id: string;
  authorName: string;
  topic: PublicCommentTopic;
  content: string;
  adminReply: string;
  adminRepliedBy: string;
  pinned: boolean;
  hidden: boolean;
}): Promise<void> {
  const path = `publicComments/${params.id}`;
  try {
    await updateDoc(doc(db, 'publicComments', params.id), {
      authorName: (params.authorName.trim() || 'Football Fan').slice(0, 80),
      topic: params.topic,
      content: params.content.trim().slice(0, 1500),
      adminReply: params.adminReply.trim().slice(0, 2000),
      adminRepliedBy: params.adminReply.trim()
        ? (params.adminRepliedBy.trim() || 'Administrator').slice(0, 80)
        : '',
      pinned: Boolean(params.pinned),
      hidden: Boolean(params.hidden),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function userUpdatePublicComment(params: {
  id: string;
  content: string;
}): Promise<void> {
  const path = `publicComments/${params.id}`;
  try {
    await updateDoc(doc(db, 'publicComments', params.id), {
      content: params.content.trim().slice(0, 1500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePublicComment(id: string): Promise<void> {
  const path = `publicComments/${id}`;
  try {
    await deleteDoc(doc(db, 'publicComments', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adminLoadMemberConversations(uid: string): Promise<LocalConversation[]> {
  return loadCloudConversations(uid);
}

export async function adminReplyToConversation(params: {
  uid: string;
  conversationId: string;
  content: string;
}): Promise<void> {
  const cleanContent = params.content.trim().slice(0, 4000);
  if (!cleanContent) return;
  const msgId = generateSafeId('admmsg');
  const convPath = `users/${params.uid}/conversations/${params.conversationId}`;
  try {
    await setDoc(
      doc(db, 'users', params.uid, 'conversations', params.conversationId, 'messages', msgId),
      {
        id: msgId,
        uid: params.uid,
        role: 'admin',
        content: cleanContent,
        createdAt: serverTimestamp(),
      },
    );
    await updateDoc(doc(db, 'users', params.uid, 'conversations', params.conversationId), {
      lastMessagePreview: `Admin: ${cleanContent}`.slice(0, 240),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, convPath);
  }
}

export async function adminDeleteConversation(uid: string, conversationId: string): Promise<void> {
  const convPath = `users/${uid}/conversations/${conversationId}`;
  try {
    const msgs = await getDocs(
      query(collection(db, 'users', uid, 'conversations', conversationId, 'messages'), limit(100)),
    );
    for (const m of msgs.docs) {
      await deleteDoc(m.ref);
    }
    await deleteDoc(doc(db, 'users', uid, 'conversations', conversationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, convPath);
  }
}

function sanitizeLegForFirestore(leg: SlipSelection): SlipSelection {
  return {
    key: String(leg.key || generateSafeId('leg')).slice(0, 120),
    matchId: String(leg.matchId || 'custom').slice(0, 64),
    leagueCode: String(leg.leagueCode || 'eng.1').slice(0, 32),
    leagueName: String(leg.leagueName || 'Football').slice(0, 80),
    category: String(leg.category || 'daily-free-tips').slice(0, 40),
    categoryLabel: String(leg.categoryLabel || 'Match Pick').slice(0, 40),
    homeName: String(leg.homeName || 'Home').slice(0, 80),
    awayName: String(leg.awayName || 'Away').slice(0, 80),
    date: String(leg.date || '').slice(0, 64),
    tip: String(leg.tip || 'TIP: Home Win').slice(0, 80),
    odd: String(leg.odd || '1.50').slice(0, 16),
    confidence: Math.max(0, Math.min(100, Math.round(Number(leg.confidence) || 70))),
    marketKind:
      leg.marketKind === 'btts' || leg.marketKind === 'over25' ? leg.marketKind : 'primary',
  };
}

function mapBookmakerCodeDoc(id: string, d: any): BookmakerCodeRecord {
  const legsRaw = Array.isArray(d.legs) ? d.legs : [];
  const legs: SlipSelection[] = legsRaw.slice(0, 20).map((l: any) => sanitizeLegForFirestore(l));
  return {
    id: String(d.id || id),
    bookmakerId: (
      ['betpawa', 'fortebet', 'gsb', 'kagwirawo', '1xbet', 'bongobongo'].includes(d.bookmakerId)
        ? d.bookmakerId
        : 'betpawa'
    ) as UgandaBookmakerId,
    bookmakerName: String(d.bookmakerName || 'betPawa Uganda'),
    bookingCode: String(d.bookingCode || ''),
    category: String(d.category || 'daily-free-tips'),
    title: String(d.title || 'Matchday Ticket'),
    totalOdds: String(d.totalOdds || '1.00'),
    legsCount: Number(d.legsCount ?? legs.length),
    legs,
    notes: String(d.notes || ''),
    active: Boolean(d.active),
    authorLabel: String(d.authorLabel || 'Administrator'),
    createdAtIso: timestampToIso(d.createdAt),
    updatedAtIso: timestampToIso(d.updatedAt),
  };
}

export async function loadActiveBookmakerCodes(): Promise<BookmakerCodeRecord[]> {
  try {
    const q = query(
      collection(db, 'bookmakerCodes'),
      where('active', '==', true),
      limit(40),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapBookmakerCodeDoc(d.id, d.data()))
      .sort((a, b) => Date.parse(b.updatedAtIso) - Date.parse(a.updatedAtIso));
  } catch {
    return [];
  }
}

export async function loadAllBookmakerCodesForAdmin(): Promise<BookmakerCodeRecord[]> {
  const path = 'bookmakerCodes';
  try {
    const q = query(
      collection(db, 'bookmakerCodes'),
      orderBy('updatedAt', 'desc'),
      limit(60),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapBookmakerCodeDoc(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminSaveBookmakerCode(params: {
  id?: string;
  bookmakerId: UgandaBookmakerId;
  bookmakerName: string;
  bookingCode: string;
  category: string;
  title: string;
  totalOdds: string;
  legs: SlipSelection[];
  notes: string;
  active: boolean;
  authorLabel?: string;
}): Promise<string> {
  const id =
    params.id && /^[a-zA-Z0-9_-]{1,128}$/.test(params.id)
      ? params.id
      : generateSafeId('bkc');
  const path = `bookmakerCodes/${id}`;
  const ref = doc(db, 'bookmakerCodes', id);
  const cleanLegs = params.legs.slice(0, 20).map((l) => sanitizeLegForFirestore(l));
  if (cleanLegs.length === 0) {
    throw new Error('Attach at least 1 match selection inside the booking code.');
  }
  const computedOdds =
    params.totalOdds.trim() ||
    cleanLegs
      .reduce((acc, l) => acc * (Number.parseFloat(l.odd) || 1), 1)
      .toFixed(2);

  try {
    const existingSnap = await getDoc(ref);
    const payload = {
      bookmakerId: params.bookmakerId,
      bookmakerName: (params.bookmakerName.trim() || params.bookmakerId).slice(0, 60),
      bookingCode: params.bookingCode.trim().slice(0, 40),
      category: params.category.trim().slice(0, 40) || 'daily-free-tips',
      title: (params.title.trim() || `${params.bookmakerName} Ticket`).slice(0, 100),
      totalOdds: computedOdds.slice(0, 20),
      legsCount: cleanLegs.length,
      legs: cleanLegs,
      notes: params.notes.trim().slice(0, 240),
      active: Boolean(params.active),
      authorLabel: (params.authorLabel || 'Administrator').trim().slice(0, 60),
      updatedAt: serverTimestamp(),
    };
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        id,
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, payload);
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminDeleteBookmakerCode(id: string): Promise<void> {
  const path = `bookmakerCodes/${id}`;
  try {
    await deleteDoc(doc(db, 'bookmakerCodes', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function generateSlipShortCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `OVB-${suffix}`;
}

export async function createSharedSlipCode(params: {
  uid: string | null;
  authorLabel?: string;
  bookmakerId: UgandaBookmakerId | 'all';
  title: string;
  combinedOdds: string;
  legs: SlipSelection[];
  isPublic?: boolean;
}): Promise<SharedSlipRecord> {
  const code = generateSlipShortCode();
  const path = `sharedSlips/${code}`;
  const cleanLegs = params.legs.slice(0, 15).map((l) => sanitizeLegForFirestore(l));
  if (cleanLegs.length === 0) {
    throw new Error('Add at least one match to generate an app slip code.');
  }
  const creatorType = params.uid ? 'user' : 'guest';
  const creatorUid = params.uid || 'guest';
  const cleanAuthor = (params.authorLabel || (params.uid ? 'Member' : 'Guest')).trim().slice(0, 50);
  const cleanTitle = (params.title.trim() || `Ovobrian ${cleanLegs.length}-Leg Ticket`).slice(0, 100);
  const cleanOdds = (params.combinedOdds.trim() || '1.00').slice(0, 20);
  const isPublic = Boolean(params.isPublic);

  try {
    await setDoc(doc(db, 'sharedSlips', code), {
      code,
      creatorType,
      creatorUid,
      authorLabel: cleanAuthor,
      bookmakerId: params.bookmakerId,
      title: cleanTitle,
      legsCount: cleanLegs.length,
      combinedOdds: cleanOdds,
      legs: cleanLegs,
      isPublic,
      upvotes: 0,
      createdAt: serverTimestamp(),
    });
    return {
      code,
      creatorType,
      creatorUid,
      authorLabel: cleanAuthor,
      bookmakerId: params.bookmakerId,
      title: cleanTitle,
      legsCount: cleanLegs.length,
      combinedOdds: cleanOdds,
      legs: cleanLegs,
      isPublic,
      upvotes: 0,
      createdAtIso: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadSharedSlipByCode(rawCode: string): Promise<SharedSlipRecord | null> {
  const cleanCode = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (cleanCode.length < 6 || cleanCode.length > 24) {
    return null;
  }
  const path = `sharedSlips/${cleanCode}`;
  try {
    const snap = await getDoc(doc(db, 'sharedSlips', cleanCode));
    if (!snap.exists()) return null;
    const d = snap.data();
    const legs = Array.isArray(d.legs)
      ? d.legs.slice(0, 15).map((l: any) => sanitizeLegForFirestore(l))
      : [];
    return {
      code: String(d.code || cleanCode),
      creatorType: d.creatorType === 'user' ? 'user' : 'guest',
      creatorUid: String(d.creatorUid || 'guest'),
      authorLabel: String(d.authorLabel || (d.creatorType === 'user' ? 'Member' : 'Guest')),
      bookmakerId: (d.bookmakerId || 'all') as UgandaBookmakerId | 'all',
      title: String(d.title || 'Shared Accumulator'),
      legsCount: Number(d.legsCount ?? legs.length),
      combinedOdds: String(d.combinedOdds || '1.00'),
      legs,
      isPublic: Boolean(d.isPublic),
      upvotes: Number(d.upvotes ?? 0),
      createdAtIso: timestampToIso(d.createdAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function loadPublicSlipLeaderboard(): Promise<SharedSlipRecord[]> {
  try {
    const q = query(
      collection(db, 'sharedSlips'),
      where('isPublic', '==', true),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        const legs = Array.isArray(d.legs)
          ? d.legs.slice(0, 15).map((l: any) => sanitizeLegForFirestore(l))
          : [];
        return {
          code: String(d.code || docSnap.id),
          creatorType: d.creatorType === 'user' ? 'user' : 'guest',
          creatorUid: String(d.creatorUid || 'guest'),
          authorLabel: String(d.authorLabel || 'Punters Hub'),
          bookmakerId: (d.bookmakerId || 'all') as UgandaBookmakerId | 'all',
          title: String(d.title || 'Public Slip'),
          legsCount: Number(d.legsCount ?? legs.length),
          combinedOdds: String(d.combinedOdds || '1.00'),
          legs,
          isPublic: true,
          upvotes: Number(d.upvotes ?? 0),
          createdAtIso: timestampToIso(d.createdAt),
        } as SharedSlipRecord;
      })
      .sort(
        (a, b) =>
          (b.upvotes ?? 0) - (a.upvotes ?? 0) ||
          Date.parse(b.createdAtIso) - Date.parse(a.createdAtIso),
      );
  } catch {
    return [];
  }
}

export async function upvoteSharedSlipCode(code: string): Promise<void> {
  const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!cleanCode) return;
  try {
    await updateDoc(doc(db, 'sharedSlips', cleanCode), {
      upvotes: increment(1),
    });
  } catch {
    // Ignore non-fatal upvote contention
  }
}

export async function loadSavedSlips(uid: string | null): Promise<SavedSlipRecord[]> {
  const local = getLocalSavedSlips();
  if (!uid) return local;
  try {
    const q = query(
      collection(db, 'users', uid, 'savedSlips'),
      orderBy('createdAt', 'desc'),
      limit(40),
    );
    const snap = await getDocs(q);
    const cloud: SavedSlipRecord[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      const legs: SavedSlipLeg[] = Array.isArray(d.legs)
        ? d.legs.map((l: any) => ({
            ...sanitizeLegForFirestore(l),
            outcome:
              l.outcome === 'won' || l.outcome === 'lost' ? l.outcome : ('pending' as const),
            finalScore: typeof l.finalScore === 'string' ? l.finalScore : undefined,
          }))
        : [];
      return {
        id: String(d.id || docSnap.id),
        title: String(d.title || 'Saved Slip'),
        bookmakerId: (d.bookmakerId || 'betpawa') as UgandaBookmakerId,
        stakeUgx: Number(d.stakeUgx || 5000),
        combinedOdds: String(d.combinedOdds || '1.00'),
        potentialPayoutUgx: Number(d.potentialPayoutUgx || 0),
        legsCount: Number(d.legsCount ?? legs.length),
        legs,
        status: d.status === 'won' || d.status === 'lost' ? d.status : 'pending',
        settledAtIso: d.settledAtIso ? String(d.settledAtIso) : undefined,
        createdAtIso: timestampToIso(d.createdAt),
        updatedAtIso: timestampToIso(d.updatedAt),
      };
    });
    return cloud.length > 0 ? cloud : local;
  } catch {
    return local;
  }
}

export async function saveUserSlipRecord(params: {
  uid: string | null;
  bookmakerId: UgandaBookmakerId;
  title: string;
  stakeUgx: number;
  combinedOdds: string;
  legs: SlipSelection[];
}): Promise<SavedSlipRecord> {
  const id = generateSafeId('slp');
  const nowIso = new Date().toISOString();
  const cleanLegs: SavedSlipLeg[] = params.legs.slice(0, 20).map((l) => ({
    ...sanitizeLegForFirestore(l),
    outcome: 'pending',
  }));
  const numOdds = Number.parseFloat(params.combinedOdds) || 1;
  const record: SavedSlipRecord = {
    id,
    title: (params.title.trim() || `${cleanLegs.length}-Leg Uganda Ticket`).slice(0, 100),
    bookmakerId: params.bookmakerId,
    stakeUgx: Math.max(0, Math.round(params.stakeUgx)),
    combinedOdds: params.combinedOdds,
    potentialPayoutUgx: Math.round(params.stakeUgx * numOdds),
    legsCount: cleanLegs.length,
    legs: cleanLegs,
    status: 'pending',
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };

  const nextLocal = [record, ...getLocalSavedSlips().filter((s) => s.id !== id)];
  saveLocalSavedSlips(nextLocal);

  if (params.uid) {
    try {
      await setDoc(doc(db, 'users', params.uid, 'savedSlips', id), {
        ...record,
        uid: params.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Keep local fallback when offline
    }
  }
  return record;
}

export async function updateSavedSlipSettlement(params: {
  uid: string | null;
  slip: SavedSlipRecord;
}): Promise<void> {
  const nextLocal = getLocalSavedSlips().map((s) => (s.id === params.slip.id ? params.slip : s));
  saveLocalSavedSlips(nextLocal);

  if (params.uid) {
    try {
      await updateDoc(doc(db, 'users', params.uid, 'savedSlips', params.slip.id), {
        status: params.slip.status,
        legs: params.slip.legs,
        settledAtIso: params.slip.settledAtIso || new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Keep local settlement if offline
    }
  }
}

export async function loadTipsterPicks(): Promise<TipsterPickRecord[]> {
  const local = getLocalTipsterPicks();
  try {
    const q = query(collection(db, 'tipsterPicks'), orderBy('createdAt', 'desc'), limit(60));
    const snap = await getDocs(q);
    const cloud: TipsterPickRecord[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: String(d.id || docSnap.id),
        uid: String(d.uid || 'guest'),
        authorName: String(d.authorName || 'Tipster'),
        matchId: String(d.matchId || ''),
        leagueCode: String(d.leagueCode || 'eng.1'),
        leagueName: String(d.leagueName || 'Football'),
        homeName: String(d.homeName || 'Home'),
        awayName: String(d.awayName || 'Away'),
        matchDateIso: String(d.matchDateIso || ''),
        tip: String(d.tip || ''),
        odd: String(d.odd || '1.50'),
        confidence: Number(d.confidence ?? 70),
        outcome: d.outcome === 'won' || d.outcome === 'lost' ? d.outcome : 'pending',
        finalScore: typeof d.finalScore === 'string' ? d.finalScore : undefined,
        createdAtIso: timestampToIso(d.createdAt),
      };
    });
    return cloud.length > 0 ? cloud : local;
  } catch {
    return local;
  }
}

export async function publishTipsterPick(params: {
  uid: string;
  authorName: string;
  matchId: string;
  leagueCode: string;
  leagueName: string;
  homeName: string;
  awayName: string;
  matchDateIso: string;
  tip: string;
  odd: string;
  confidence: number;
}): Promise<TipsterPickRecord> {
  const id = generateSafeId('tpk');
  const record: TipsterPickRecord = {
    id,
    uid: params.uid,
    authorName: (params.authorName.trim() || 'Football Tipster').slice(0, 50),
    matchId: params.matchId.slice(0, 64),
    leagueCode: params.leagueCode.slice(0, 32),
    leagueName: params.leagueName.slice(0, 80),
    homeName: params.homeName.slice(0, 80),
    awayName: params.awayName.slice(0, 80),
    matchDateIso: params.matchDateIso.slice(0, 64),
    tip: params.tip.slice(0, 80),
    odd: params.odd.slice(0, 16),
    confidence: Math.max(0, Math.min(100, Math.round(params.confidence))),
    outcome: 'pending',
    createdAtIso: new Date().toISOString(),
  };

  saveLocalTipsterPicks([record, ...getLocalTipsterPicks()]);

  try {
    await setDoc(doc(db, 'tipsterPicks', id), {
      ...record,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Keep local pick when offline or guest
  }
  return record;
}

export async function updateTipsterPickSettlement(
  pick: TipsterPickRecord,
): Promise<void> {
  saveLocalTipsterPicks(
    getLocalTipsterPicks().map((p) => (p.id === pick.id ? pick : p)),
  );
  try {
    await updateDoc(doc(db, 'tipsterPicks', pick.id), {
      outcome: pick.outcome,
      finalScore: pick.finalScore || '',
    });
  } catch {
    // Ignore permission issues for cross-user settlement updates
  }
}

export function computeTipsterLeaderboard(
  picks: TipsterPickRecord[],
): TipsterLeaderboardEntry[] {
  const byUser = new Map<string, TipsterPickRecord[]>();
  for (const p of picks) {
    const arr = byUser.get(p.uid) ?? [];
    arr.push(p);
    byUser.set(p.uid, arr);
  }
  const entries: TipsterLeaderboardEntry[] = [];
  for (const [uid, list] of byUser.entries()) {
    const sorted = [...list].sort(
      (a, b) => Date.parse(b.createdAtIso) - Date.parse(a.createdAtIso),
    );
    const settled = sorted.filter((p) => p.outcome === 'won' || p.outcome === 'lost');
    const won = settled.filter((p) => p.outcome === 'won');
    let streak = 0;
    for (const p of settled) {
      if (p.outcome === 'won') streak += 1;
      else break;
    }
    const avgOdd =
      list.length > 0
        ? Number(
            (
              list.reduce((s, p) => s + (Number.parseFloat(p.odd) || 1.5), 0) /
              list.length
            ).toFixed(2),
          )
        : 0;
    entries.push({
      uid,
      authorName: sorted[0]?.authorName || 'Tipster',
      totalPicks: list.length,
      settledPicks: settled.length,
      wonPicks: won.length,
      accuracyPct:
        settled.length > 0 ? Math.round((won.length / settled.length) * 100) : 0,
      avgOdd,
      streak,
      updatedAtIso: sorted[0]?.createdAtIso || new Date().toISOString(),
    });
  }
  return entries.sort(
    (a, b) =>
      b.accuracyPct - a.accuracyPct ||
      b.wonPicks - a.wonPicks ||
      b.totalPicks - a.totalPicks,
  );
}

function mapVipPaymentRequestDoc(id: string, d: any): VipPaymentRequestRecord {
  const planId: VipPlanId =
    d.planId === 'daily' || d.planId === 'monthly' || d.planId === 'lifetime'
      ? d.planId
      : 'weekly';
  const network: MobileMoneyNetwork = d.network === 'airtel' ? 'airtel' : 'mtn';
  const status: VipPaymentStatus =
    d.status === 'approved' || d.status === 'rejected' ? d.status : 'pending';
  return {
    id: String(d.id || id),
    uid: String(d.uid || ''),
    userName: String(d.userName || 'Member'),
    userEmail: String(d.userEmail || ''),
    planId,
    planLabel: String(d.planLabel || 'All-Access VIP Pass'),
    durationDays: planId === 'lifetime' ? 0 : Number(d.durationDays || 7),
    amountUgx: Number(d.amountUgx || 0),
    network,
    payerPhone: String(d.payerPhone || ''),
    transactionId: String(d.transactionId || ''),
    notes: String(d.notes || ''),
    status,
    adminNote: String(d.adminNote || ''),
    expiresAtIso: typeof d.expiresAtIso === 'string' ? d.expiresAtIso : '',
    referralCodeUsed: typeof d.referralCodeUsed === 'string' ? d.referralCodeUsed : '',
    referralRewarded: Boolean(d.referralRewarded),
    createdAtIso: timestampToIso(d.createdAt),
    updatedAtIso: timestampToIso(d.updatedAt),
  };
}

export async function submitVipPaymentRequest(params: {
  uid: string;
  userName: string;
  userEmail: string;
  planId: VipPlanId;
  planLabel: string;
  durationDays: number;
  amountUgx: number;
  network: MobileMoneyNetwork;
  payerPhone: string;
  transactionId: string;
  notes?: string;
  referralCodeUsed?: string;
}): Promise<VipPaymentRequestRecord> {
  const cleanPhone = params.payerPhone.trim().slice(0, 32);
  const cleanTx = params.transactionId.trim().slice(0, 64);
  if (cleanPhone.length < 6) {
    throw new Error('Enter the Mobile Money phone number you used to send payment.');
  }
  if (cleanTx.length < 4) {
    throw new Error('Enter the Mobile Money Transaction ID / Reference from your SMS.');
  }
  const id = generateSafeId('vippay');
  const path = `vipPaymentRequests/${id}`;
  const cleanAmount = clampUgx(params.amountUgx, DEFAULT_MOMO_CONFIG.vipWeeklyUgx);
  const cleanDays =
    params.planId === 'lifetime'
      ? 0
      : Math.max(1, Math.min(365, Math.round(Number(params.durationDays) || 7)));
  const cleanUserName = (params.userName.trim() || 'Member').slice(0, 80);
  const cleanEmail = params.userEmail.trim().slice(0, 254);
  const cleanPlanLabel = (params.planLabel.trim() || 'All-Access VIP Pass').slice(0, 80);
  const cleanNotes = (params.notes || '').trim().slice(0, 240);
  const cleanRefCode = (params.referralCodeUsed || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\-]/g, '')
    .slice(0, 24);
  const ownRefCode = deriveReferralCode(params.uid);
  const effectiveRefCode = cleanRefCode && cleanRefCode !== ownRefCode ? cleanRefCode : '';

  try {
    await setDoc(doc(db, 'vipPaymentRequests', id), {
      id,
      uid: params.uid,
      userName: cleanUserName,
      userEmail: cleanEmail,
      planId: params.planId,
      planLabel: cleanPlanLabel,
      durationDays: cleanDays,
      amountUgx: cleanAmount,
      network: params.network,
      payerPhone: cleanPhone,
      transactionId: cleanTx,
      notes: cleanNotes,
      status: 'pending',
      adminNote: '',
      expiresAtIso: '',
      referralCodeUsed: effectiveRefCode,
      referralRewarded: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const nowIso = new Date().toISOString();
    return {
      id,
      uid: params.uid,
      userName: cleanUserName,
      userEmail: cleanEmail,
      planId: params.planId,
      planLabel: cleanPlanLabel,
      durationDays: cleanDays,
      amountUgx: cleanAmount,
      network: params.network,
      payerPhone: cleanPhone,
      transactionId: cleanTx,
      notes: cleanNotes,
      status: 'pending',
      adminNote: '',
      expiresAtIso: '',
      referralCodeUsed: effectiveRefCode,
      referralRewarded: false,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadMyVipPaymentRequests(uid: string): Promise<VipPaymentRequestRecord[]> {
  const path = 'vipPaymentRequests';
  try {
    const q = query(
      collection(db, 'vipPaymentRequests'),
      where('uid', '==', uid),
      limit(25),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapVipPaymentRequestDoc(d.id, d.data()))
      .sort((a, b) => Date.parse(b.createdAtIso) - Date.parse(a.createdAtIso));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadAllVipPaymentRequestsForAdmin(): Promise<VipPaymentRequestRecord[]> {
  const path = 'vipPaymentRequests';
  try {
    const q = query(
      collection(db, 'vipPaymentRequests'),
      orderBy('createdAt', 'desc'),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapVipPaymentRequestDoc(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminApproveVipPaymentRequest(params: {
  request: VipPaymentRequestRecord;
  adminNote?: string;
  overrideDurationDays?: number;
  referralBonusDays?: number;
}): Promise<{ expiresAtIso: string; rewardedReferrerName?: string; rewardedBonusDays?: number }> {
  const req = params.request;
  const isLifetime = req.planId === 'lifetime' || req.durationDays === 0;
  const days = isLifetime
    ? 0
    : Math.max(
        1,
        Math.min(365, Math.round(Number(params.overrideDurationDays ?? req.durationDays) || 7)),
      );
  const bonusDays = Math.max(
    0,
    Math.min(30, Math.round(Number(params.referralBonusDays ?? DEFAULT_MOMO_CONFIG.referralBonusDays))),
  );
  const existingMember = await loadMyMemberAccount(req.uid);
  const existingExpMs = existingMember?.vipExpiresAtIso
    ? Date.parse(existingMember.vipExpiresAtIso)
    : Number.NaN;
  const startMs =
    existingMember?.vipGranted && Number.isFinite(existingExpMs) && existingExpMs > Date.now()
      ? existingExpMs
      : Date.now();
  const expiresAtIso = isLifetime
    ? ''
    : new Date(startMs + days * 86_400_000).toISOString();
  const cleanAdminNote = (
    params.adminNote?.trim() || `Verified via ${req.network.toUpperCase()} (${req.transactionId})`
  ).slice(0, 240);

  let rewardedReferrerName: string | undefined;
  let rewardedBonusDays: number | undefined;
  const refCodeUsed = (req.referralCodeUsed || '').trim().toUpperCase();
  const shouldRewardReferral = Boolean(refCodeUsed && !req.referralRewarded && bonusDays > 0);

  const reqPath = `vipPaymentRequests/${req.id}`;
  try {
    await updateDoc(doc(db, 'vipPaymentRequests', req.id), {
      status: 'approved',
      adminNote: cleanAdminNote,
      expiresAtIso,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, reqPath);
  }

  await adminSetMemberVipStatus({
    uid: req.uid,
    vipGranted: true,
    vipTierNote: isLifetime
      ? `${req.planLabel} · Never Expires`
      : `${req.planLabel} · All VIP Rooms`,
    vipExpiresAtIso: expiresAtIso,
  });

  if (shouldRewardReferral) {
    try {
      const qRef = query(
        collection(db, 'memberAccounts'),
        where('referralCode', '==', refCodeUsed),
        limit(1),
      );
      const refSnap = await getDocs(qRef);
      if (!refSnap.empty) {
        const inviterDoc = refSnap.docs[0];
        const inviterData = inviterDoc.data();
        const inviterUid = String(inviterData.uid || inviterDoc.id);
        if (inviterUid && inviterUid !== req.uid) {
          const inviterIsLifetime =
            Boolean(inviterData.vipGranted) &&
            !String(inviterData.vipExpiresAtIso || '').trim();
          const invExpMs =
            typeof inviterData.vipExpiresAtIso === 'string' && inviterData.vipExpiresAtIso
              ? Date.parse(inviterData.vipExpiresAtIso)
              : Number.NaN;
          const invStartMs =
            inviterData.vipGranted && Number.isFinite(invExpMs) && invExpMs > Date.now()
              ? invExpMs
              : Date.now();
          const newInviterExpiry = inviterIsLifetime
            ? ''
            : new Date(invStartMs + bonusDays * 86_400_000).toISOString();
          const prevCount = typeof inviterData.referralsCount === 'number' ? inviterData.referralsCount : 0;
          const prevDays =
            typeof inviterData.referralBonusDaysEarned === 'number'
              ? inviterData.referralBonusDaysEarned
              : 0;
          const newCount = prevCount + 1;
          const milestoneExtraDays = newCount === 5 ? 3 : newCount === 10 ? 7 : 0;
          const totalBonusDays = bonusDays + milestoneExtraDays;
          const newInviterExpiryFinal = inviterIsLifetime
            ? ''
            : new Date(invStartMs + totalBonusDays * 86_400_000).toISOString();
          const newTotalDaysEarned = prevDays + totalBonusDays;
          const totalMilestoneDays = computeReferralMilestoneBonusDays(newCount);

          await updateDoc(doc(db, 'memberAccounts', inviterUid), {
            vipGranted: true,
            vipTierNote:
              typeof inviterData.vipTierNote === 'string' && inviterData.vipTierNote
                ? inviterData.vipTierNote
                : 'Referral Bonus VIP · All VIP Rooms',
            vipExpiresAtIso: newInviterExpiryFinal,
            referralsCount: newCount,
            referralBonusDaysEarned: newTotalDaysEarned,
            updatedAt: serverTimestamp(),
          });
          await setDoc(doc(db, 'referralLeaderboard', inviterUid), {
            uid: inviterUid,
            displayName: formatLeaderboardFirstName(String(inviterData.displayName || 'Member')),
            referralCode: refCodeUsed.slice(0, 24),
            referralsCount: newCount,
            referralBonusDaysEarned: newTotalDaysEarned,
            milestoneBonusDaysEarned: totalMilestoneDays,
            updatedAt: serverTimestamp(),
          }).catch(() => {});
          await updateDoc(doc(db, 'vipPaymentRequests', req.id), {
            referralRewarded: true,
            updatedAt: serverTimestamp(),
          });
          rewardedReferrerName = String(inviterData.displayName || 'Member');
          rewardedBonusDays = totalBonusDays;
          const milestoneText =
            milestoneExtraDays > 0
              ? ` Includes +${milestoneExtraDays} milestone bonus days for reaching ${newCount} referrals!`
              : '';
          await adminSaveNotification({
            targetType: 'user',
            targetUid: inviterUid,
            title: inviterIsLifetime
              ? `Referral Credited: ${req.userName} Upgraded!`
              : milestoneExtraDays > 0
                ? `Milestone Bonus: +${totalBonusDays} VIP Days (${newCount} Referrals)!`
                : `Referral Reward: +${bonusDays} Bonus VIP Day${bonusDays === 1 ? '' : 's'}!`,
            message: inviterIsLifetime
              ? `${req.userName} upgraded using your invite code (${refCodeUsed}). Your Lifetime VIP stays active forever.${milestoneText}`
              : `${req.userName} upgraded using your invite code (${refCodeUsed}).${milestoneText} Your VIP access is now extended until ${new Date(newInviterExpiryFinal).toLocaleDateString()}.`,
            level: 'info',
            actionRoute: 'referral-leaderboard',
            active: true,
            senderLabel: 'VIP Rewards',
          }).catch(() => {});
        }
      }
    } catch {
      // Non-blocking: main buyer VIP approval already succeeded
    }
  }

  await adminSaveNotification({
    targetType: 'user',
    targetUid: req.uid,
    title: 'All-Access VIP Pass Activated',
    message: isLifetime
      ? `Your ${req.planLabel} (UGX ${req.amountUgx.toLocaleString()}) is now active forever. All 6 VIP rooms are unlocked!`
      : `Your ${req.planLabel} (UGX ${req.amountUgx.toLocaleString()}) is now active until ${new Date(expiresAtIso).toLocaleDateString()}. All VIP sections are unlocked.`,
    level: 'info',
    actionRoute: 'sure-odds-vip',
    active: true,
    senderLabel: 'VIP Desk',
  }).catch(() => {});

  return { expiresAtIso, rewardedReferrerName, rewardedBonusDays };
}

export async function adminDeclineVipPaymentRequest(params: {
  request: VipPaymentRequestRecord;
  adminNote: string;
}): Promise<void> {
  const req = params.request;
  const cleanNote = (
    params.adminNote.trim() || 'Transaction ID could not be matched. Please check and resubmit.'
  ).slice(0, 240);
  const reqPath = `vipPaymentRequests/${req.id}`;

  try {
    await updateDoc(doc(db, 'vipPaymentRequests', req.id), {
      status: 'rejected',
      adminNote: cleanNote,
      expiresAtIso: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, reqPath);
  }

  await adminSaveNotification({
    targetType: 'user',
    targetUid: req.uid,
    title: 'VIP Payment Verification Needed',
    message: `Your ${req.planLabel} reference (${req.transactionId}) was declined: ${cleanNote}`,
    level: 'warning',
    actionRoute: 'account',
    active: true,
    senderLabel: 'VIP Desk',
  }).catch(() => {});
}

export async function adminDeleteVipPaymentRequest(id: string): Promise<void> {
  const path = `vipPaymentRequests/${id}`;
  try {
    await deleteDoc(doc(db, 'vipPaymentRequests', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface ReferralLeaderboardRecord {
  uid: string;
  displayName: string;
  referralCode: string;
  referralsCount: number;
  referralBonusDaysEarned: number;
  milestoneBonusDaysEarned: number;
  updatedAtMs: number;
}

export function formatLeaderboardFirstName(rawName: string): string {
  const clean = String(rawName || '').trim().replace(/\s+/g, ' ');
  if (!clean) return 'Member';
  const firstToken = clean.split(/[\s@._\-]+/)[0] || 'Member';
  return firstToken.slice(0, 40);
}

export function computeReferralMilestoneBonusDays(referralsCount: number): number {
  let bonus = 0;
  if (referralsCount >= 5) bonus += 3;
  if (referralsCount >= 10) bonus += 7;
  return bonus;
}

export async function loadReferralLeaderboard(maxEntries = 50): Promise<ReferralLeaderboardRecord[]> {
  const path = 'referralLeaderboard';
  try {
    const qRef = query(
      collection(db, path),
      orderBy('referralsCount', 'desc'),
      limit(Math.min(100, Math.max(1, maxEntries))),
    );
    const snap = await getDocs(qRef);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        uid: String(d.uid || docSnap.id),
        displayName: String(d.displayName || 'Member'),
        referralCode: String(d.referralCode || ''),
        referralsCount: typeof d.referralsCount === 'number' ? d.referralsCount : 0,
        referralBonusDaysEarned:
          typeof d.referralBonusDaysEarned === 'number' ? d.referralBonusDaysEarned : 0,
        milestoneBonusDaysEarned:
          typeof d.milestoneBonusDaysEarned === 'number' ? d.milestoneBonusDaysEarned : 0,
        updatedAtMs: (() => {
          const parsed = Date.parse(timestampToIso(d.updatedAt));
          return Number.isFinite(parsed) ? parsed : 0;
        })(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminSyncReferralLeaderboard(
  members: MemberAccountRecord[],
): Promise<number> {
  const eligible = members.filter(
    (m) => (m.referralsCount ?? 0) > 0 && Boolean(m.referralCode || m.uid),
  );
  let synced = 0;
  for (const m of eligible) {
    const refCount = Math.max(0, Math.min(10000, m.referralsCount ?? 0));
    const bonusDays = Math.max(0, Math.min(10000, m.referralBonusDaysEarned ?? 0));
    const refCode = (m.referralCode || deriveReferralCode(m.uid)).slice(0, 24);
    const path = `referralLeaderboard/${m.uid}`;
    try {
      await setDoc(doc(db, 'referralLeaderboard', m.uid), {
        uid: m.uid,
        displayName: formatLeaderboardFirstName(m.displayName),
        referralCode: refCode,
        referralsCount: refCount,
        referralBonusDaysEarned: bonusDays,
        milestoneBonusDaysEarned: computeReferralMilestoneBonusDays(refCount),
        updatedAt: serverTimestamp(),
      });
      synced += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }
  return synced;
}

export async function adminDeleteReferralLeaderboardEntry(uid: string): Promise<void> {
  const path = `referralLeaderboard/${uid}`;
  try {
    await deleteDoc(doc(db, 'referralLeaderboard', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeMyVipPaymentRequests(
  uid: string,
  onUpdate: (items: VipPaymentRequestRecord[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const path = 'vipPaymentRequests';
  const qRef = query(
    collection(db, path),
    where('uid', '==', uid),
    limit(10),
  );
  return onSnapshot(
    qRef,
    (snap) => {
      const list = snap.docs
        .map((docSnap) => mapVipPaymentRequestDoc(docSnap.id, docSnap.data()))
        .sort((a, b) => Date.parse(b.createdAtIso) - Date.parse(a.createdAtIso));
      onUpdate(list);
    },
    (err) => {
      onError?.(err);
    },
  );
}

export interface PromoCodeRecord {
  code: string;
  discountPercent: number;
  active: boolean;
  note: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export function normalizePromoCode(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_\-]/g, '')
    .slice(0, 24);
}

export async function validatePromoCode(rawCode: string): Promise<PromoCodeRecord | null> {
  const code = normalizePromoCode(rawCode);
  if (code.length < 3) return null;
  const path = `promoCodes/${code}`;
  try {
    const snap = await getDoc(doc(db, 'promoCodes', code));
    if (!snap.exists()) return null;
    const d = snap.data();
    if (!d.active) return null;
    return {
      code: String(d.code || snap.id),
      discountPercent: Math.max(1, Math.min(90, Number(d.discountPercent) || 0)),
      active: Boolean(d.active),
      note: String(d.note || ''),
      createdAtIso: timestampToIso(d.createdAt),
      updatedAtIso: timestampToIso(d.updatedAt),
    };
  } catch {
    return null;
  }
}

export async function loadAllPromoCodesForAdmin(): Promise<PromoCodeRecord[]> {
  const path = 'promoCodes';
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          code: String(d.code || docSnap.id),
          discountPercent: Math.max(1, Math.min(90, Number(d.discountPercent) || 0)),
          active: Boolean(d.active),
          note: String(d.note || ''),
          createdAtIso: timestampToIso(d.createdAt),
          updatedAtIso: timestampToIso(d.updatedAt),
        };
      })
      .sort((a, b) => Date.parse(b.updatedAtIso) - Date.parse(a.updatedAtIso));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminSavePromoCode(params: {
  code: string;
  discountPercent: number;
  active: boolean;
  note: string;
}): Promise<PromoCodeRecord> {
  const code = normalizePromoCode(params.code);
  if (code.length < 3) {
    throw new Error('Promo code must be at least 3 characters (letters, numbers, dash, or underscore).');
  }
  const discountPercent = Math.max(1, Math.min(90, Math.round(Number(params.discountPercent) || 0)));
  const note = String(params.note || '').trim().slice(0, 120);
  const path = `promoCodes/${code}`;
  const ref = doc(db, 'promoCodes', code);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        discountPercent,
        active: Boolean(params.active),
        note,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        code,
        discountPercent,
        active: Boolean(params.active),
        note,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return {
      code,
      discountPercent,
      active: Boolean(params.active),
      note,
      createdAtIso: new Date().toISOString(),
      updatedAtIso: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminDeletePromoCode(code: string): Promise<void> {
  const clean = normalizePromoCode(code);
  const path = `promoCodes/${clean}`;
  try {
    await deleteDoc(doc(db, 'promoCodes', clean));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function sanitizeChatRoomId(raw: string): string {
  const clean = String(raw || 'match-lounge')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 64);
  return clean || 'match-lounge';
}

function mapMatchChatDoc(id: string, data: Record<string, any>): MatchChatMessage {
  const createdAtIso =
    data.createdAt && typeof data.createdAt.toDate === 'function'
      ? data.createdAt.toDate().toISOString()
      : new Date().toISOString();
  return {
    id: String(data.id || id),
    roomId: String(data.roomId || 'match-lounge'),
    authorType: data.authorType === 'user' ? 'user' : 'guest',
    authorUid: String(data.authorUid || 'guest'),
    authorName: String(data.authorName || 'Fan'),
    isVip: Boolean(data.isVip),
    text: String(data.text || ''),
    createdAtIso,
  };
}

export function subscribeMatchChatMessages(
  roomId: string,
  onChange: (messages: MatchChatMessage[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const safeRoom = sanitizeChatRoomId(roomId);
  const q = query(
    collection(db, 'matchChatMessages'),
    where('roomId', '==', safeRoom),
    limit(80),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapMatchChatDoc(d.id, d.data() as Record<string, any>))
        .sort((a, b) => Date.parse(a.createdAtIso) - Date.parse(b.createdAtIso));
      onChange(list);
    },
    (error) => {
      if (onError) onError(error);
    },
  );
}

export async function sendMatchChatMessage(params: {
  roomId: string;
  uid: string | null;
  authorName: string;
  isAdminSender?: boolean;
  text: string;
}): Promise<MatchChatMessage> {
  const safeRoom = sanitizeChatRoomId(params.roomId);
  const text = String(params.text || '').trim().slice(0, 360);
  if (!text) {
    throw new Error('Please write a message first.');
  }
  const authorName = String(params.authorName || 'Football Fan').trim().slice(0, 40) || 'Football Fan';
  const id = generateSafeId('mc');
  const isUser = Boolean(params.uid);
  const authorUid = isUser ? String(params.uid) : 'guest';
  const authorType: 'user' | 'guest' = isUser ? 'user' : 'guest';
  const isVip = Boolean(isUser && params.isAdminSender);
  const path = `matchChatMessages/${id}`;
  try {
    await setDoc(doc(db, 'matchChatMessages', id), {
      id,
      roomId: safeRoom,
      authorType,
      authorUid,
      authorName,
      isVip,
      text,
      createdAt: serverTimestamp(),
    });
    return {
      id,
      roomId: safeRoom,
      authorType,
      authorUid,
      authorName,
      isVip,
      text,
      createdAtIso: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteMatchChatMessage(messageId: string): Promise<void> {
  const clean = String(messageId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!clean) return;
  const path = `matchChatMessages/${clean}`;
  try {
    await deleteDoc(doc(db, 'matchChatMessages', clean));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
