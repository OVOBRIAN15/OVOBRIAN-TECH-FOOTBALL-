import type { User } from 'firebase/auth';
import {
  createFeedbackInFirestore,
  updateFeedbackEmailStatus,
} from './cloudSyncService';
import {
  generateSafeId,
  getGuestFeedbackHistory,
  saveGuestFeedbackHistory,
  type FeedbackCategory,
  type LocalFeedbackRecord,
} from './localGuestStore';

export interface SubmitCommunicationParams {
  user: User | null;
  guestId: string;
  senderName: string;
  voluntaryEmail: string;
  category: FeedbackCategory;
  subject: string;
  message: string;
  conversationExcerpt?: string;
  consentGiven: boolean;
}

export interface SubmitCommunicationResult {
  recordId: string;
  savedToDatabase: boolean;
  emailSent: boolean;
  emailConfigured: boolean;
  emailError?: string;
}

export async function dispatchEmailNotification(params: {
  messageId: string;
  senderName: string;
  senderType: 'guest' | 'user';
  voluntaryEmail: string;
  category: FeedbackCategory;
  subject: string;
  message: string;
  conversationExcerpt: string;
  submittedAt: string;
  consentGiven: boolean;
}): Promise<{ sent: boolean; configured: boolean; error?: string }> {
  try {
    const res = await fetch('/api/email/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = await res.json().catch(() => ({}));
    return {
      sent: Boolean(res.ok && data?.sent),
      configured: data?.configured !== false,
      error: typeof data?.error === 'string' ? data.error : undefined,
    };
  } catch (err: any) {
    return {
      sent: false,
      configured: true,
      error: err?.message || 'Network error while reaching email service.',
    };
  }
}

export async function submitCommunicationMessage(
  params: SubmitCommunicationParams,
): Promise<SubmitCommunicationResult> {
  if (!params.consentGiven) {
    throw new Error('Please confirm consent before sending your message.');
  }

  const cleanMessage = params.message.trim();
  if (!cleanMessage) {
    throw new Error('Please enter a message before submitting.');
  }

  const recordId = generateSafeId('msg');
  const nowIso = new Date().toISOString();
  const senderType = params.user ? 'user' : 'guest';
  const senderUid = params.user ? params.user.uid : 'guest';
  const cleanName =
    params.senderName.trim() ||
    params.user?.displayName?.trim() ||
    `Guest (${params.guestId.slice(0, 12)})`;
  const cleanEmail = (params.voluntaryEmail || params.user?.email || '').trim();
  const cleanSubject = params.subject.trim() || `${params.category.toUpperCase()} Submission`;
  const excerpt = (params.conversationExcerpt || '').trim();

  // 1. Save in Firestore BEFORE attempting email delivery
  await createFeedbackInFirestore({
    id: recordId,
    senderType,
    senderUid,
    guestId: params.guestId,
    senderName: cleanName,
    voluntaryEmail: cleanEmail,
    category: params.category,
    subject: cleanSubject,
    message: cleanMessage,
    conversationExcerpt: excerpt,
    consentGiven: true,
  });

  // 2. Attempt real email notification to tumusiimeryanpro@gmail.com
  const emailResult = await dispatchEmailNotification({
    messageId: recordId,
    senderName: cleanName,
    senderType,
    voluntaryEmail: cleanEmail,
    category: params.category,
    subject: params.subject.trim(),
    message: params.message.trim(),
    conversationExcerpt: excerpt,
    submittedAt: nowIso,
    consentGiven: true,
  });

  // 3. Persist real delivery status (never simulated)
  if (params.user) {
    await updateFeedbackEmailStatus({
      id: recordId,
      emailDeliveryStatus: emailResult.sent ? 'sent' : 'failed',
      emailDeliveryError: emailResult.error || '',
    }).catch(() => {});
  } else {
    const existing = getGuestFeedbackHistory();
    const localItem: LocalFeedbackRecord = {
      id: recordId,
      senderName: cleanName,
      voluntaryEmail: cleanEmail,
      category: params.category,
      subject: params.subject.trim(),
      message: params.message.trim(),
      conversationExcerpt: excerpt,
      consentGiven: true,
      status: 'new',
      emailDeliveryStatus: emailResult.sent ? 'sent' : 'failed',
      emailDeliveryError: emailResult.error || '',
      adminReply: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    saveGuestFeedbackHistory([localItem, ...existing]);
  }

  return {
    recordId,
    savedToDatabase: true,
    emailSent: emailResult.sent,
    emailConfigured: emailResult.configured,
    emailError: emailResult.error,
  };
}
