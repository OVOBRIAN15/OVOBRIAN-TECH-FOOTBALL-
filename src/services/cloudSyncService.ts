import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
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
import { generateSafeId } from './localGuestStore';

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

export interface MemberAccountRecord {
  uid: string;
  displayName: string;
  email: string;
  authProvider: 'google' | 'password';
  vipGranted: boolean;
  vipTierNote: string;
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
    if (!memberSnap.exists()) {
      await setDoc(memberRef, {
        uid: params.uid,
        displayName: cleanName,
        email: cleanEmail,
        authProvider: params.authProvider,
        vipGranted: false,
        vipTierNote: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(memberRef, {
        displayName: cleanName,
        email: cleanEmail,
        authProvider: params.authProvider,
        updatedAt: serverTimestamp(),
      });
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
}): Promise<void> {
  const path = `memberAccounts/${params.uid}`;
  try {
    await updateDoc(doc(db, 'memberAccounts', params.uid), {
      vipGranted: Boolean(params.vipGranted),
      vipTierNote: params.vipTierNote.trim().slice(0, 200),
      updatedAt: serverTimestamp(),
    });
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
      updatedAtIso: timestampToIso(d.updatedAt),
    };
  } catch {
    return null;
  }
}

export async function adminSavePublicAppSettings(params: {
  telegramUrl: string;
  telegramHandle: string;
  contactEmail: string;
  contactHours: string;
  officeLocation: string;
}): Promise<void> {
  const path = 'appConfig/publicSettings';
  const ref = doc(db, 'appConfig', 'publicSettings');
  try {
    const existingSnap = await getDoc(ref);
    const payload = {
      telegramUrl: params.telegramUrl.trim().slice(0, 300),
      telegramHandle: params.telegramHandle.trim().slice(0, 80),
      contactEmail: params.contactEmail.trim().slice(0, 254),
      contactHours: params.contactHours.trim().slice(0, 120),
      officeLocation: params.officeLocation.trim().slice(0, 160),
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
}): Promise<void> {
  const path = `memberAccounts/${params.uid}`;
  try {
    await updateDoc(doc(db, 'memberAccounts', params.uid), {
      displayName: (params.displayName.trim() || 'Football Member').slice(0, 80),
      email: params.email.trim().slice(0, 254),
      vipGranted: Boolean(params.vipGranted),
      vipTierNote: params.vipTierNote.trim().slice(0, 200),
      updatedAt: serverTimestamp(),
    });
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

