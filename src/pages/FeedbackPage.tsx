import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Edit3,
  MessageCircle,
  MessageSquarePlus,
  Pin,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { SectionHeading } from '../components/SectionHeading';
import { useAppAuth } from '../context/AppAuthContext';
import { useAppPublicConfig } from '../context/AppPublicConfigContext';
import {
  createPublicComment,
  deletePublicComment,
  loadMyCloudFeedback,
  loadVisiblePublicComments,
  updateFeedbackEmailStatus,
  userUpdatePublicComment,
  type CloudFeedbackRecord,
  type PublicCommentRecord,
  type PublicCommentTopic,
} from '../services/cloudSyncService';
import {
  dispatchEmailNotification,
  submitCommunicationMessage,
} from '../services/communicationService';
import {
  getGuestFeedbackHistory,
  saveGuestFeedbackHistory,
  type FeedbackCategory,
} from '../services/localGuestStore';

const CATEGORIES: Array<{ value: FeedbackCategory; label: string }> = [
  { value: 'comment', label: 'Comment' },
  { value: 'suggestion', label: 'Suggestion' },
  { value: 'problem', label: 'Report a Problem' },
  { value: 'question', label: 'Ask a Question' },
  { value: 'feedback', label: 'General Feedback' },
];

const COMMENT_TOPICS: Array<{ value: PublicCommentTopic; label: string }> = [
  { value: 'general', label: 'General' },
  { value: 'tips', label: 'Match Tips' },
  { value: 'match', label: 'Match Discussion' },
  { value: 'app', label: 'App Experience' },
];

export function FeedbackPage() {
  const { user, guestId } = useAppAuth();
  const { siteContent } = useAppPublicConfig();

  const [modeTab, setModeTab] = useState<'comments' | 'private'>('comments');

  // Public Community Comments state
  const [comments, setComments] = useState<PublicCommentRecord[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentAuthor, setCommentAuthor] = useState(user?.displayName || '');
  const [commentTopic, setCommentTopic] = useState<PublicCommentTopic>('general');
  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [commentNotice, setCommentNotice] = useState<string | null>(null);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState('');

  // Private support message state
  const [category, setCategory] = useState<FeedbackCategory>('feedback');
  const [senderName, setSenderName] = useState(user?.displayName || '');
  const [voluntaryEmail, setVoluntaryEmail] = useState(user?.email || '');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [consentGiven, setConsentGiven] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitFeedback, setSubmitFeedback] = useState<{
    recordId: string;
    emailSent: boolean;
    messageText: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [history, setHistory] = useState<CloudFeedbackRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  useEffect(() => {
    if (user?.displayName && !senderName) setSenderName(user.displayName);
    if (user?.displayName && !commentAuthor) setCommentAuthor(user.displayName);
    if (user?.email && !voluntaryEmail) setVoluntaryEmail(user.email);
  }, [user, senderName, commentAuthor, voluntaryEmail]);

  const loadComments = useCallback(async () => {
    setLoadingComments(true);
    try {
      const list = await loadVisiblePublicComments();
      setComments(list);
    } finally {
      setLoadingComments(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      if (user) {
        const cloudItems = await loadMyCloudFeedback(user.uid);
        setHistory(cloudItems);
      } else {
        const localItems = getGuestFeedbackHistory().map((item) => ({
          id: item.id,
          senderType: 'guest' as const,
          senderUid: 'guest',
          guestId,
          senderName: item.senderName,
          voluntaryEmail: item.voluntaryEmail,
          category: item.category,
          subject: item.subject,
          message: item.message,
          conversationExcerpt: item.conversationExcerpt,
          consentGiven: item.consentGiven,
          status: item.status,
          emailDeliveryStatus: item.emailDeliveryStatus,
          emailDeliveryError: item.emailDeliveryError,
          adminReply: item.adminReply,
          createdAtIso: item.createdAt,
          updatedAtIso: item.updatedAt,
        }));
        setHistory(localItems);
      }
    } catch (err: any) {
      setHistory([]);
      setError(err?.message || 'Unable to load message history.');
    } finally {
      setLoadingHistory(false);
    }
  }, [user, guestId]);

  useEffect(() => {
    void Promise.all([loadComments(), loadHistory()]);
  }, [loadComments, loadHistory]);

  const handlePostComment = async (e: FormEvent) => {
    e.preventDefault();
    setCommentError(null);
    setCommentNotice(null);
    if (!siteContent.commentsEnabled) {
      setCommentError('Public comments are currently paused by the administrator.');
      return;
    }
    if (!commentText.trim()) {
      setCommentError('Please write a comment before posting.');
      return;
    }
    setPostingComment(true);
    try {
      await createPublicComment({
        uid: user?.uid ?? null,
        authorName: commentAuthor.trim() || `Supporter ${guestId.slice(0, 6)}`,
        topic: commentTopic,
        content: commentText.trim(),
      });
      setCommentText('');
      setCommentNotice('Comment posted! The administrator can respond right below your comment.');
      await loadComments();
    } catch (err: any) {
      setCommentError(err?.message || 'Could not post comment right now.');
    } finally {
      setPostingComment(false);
    }
  };

  const handleSaveCommentEdit = async (id: string) => {
    if (!editingContent.trim()) return;
    setCommentError(null);
    try {
      await userUpdatePublicComment({ id, content: editingContent.trim() });
      setEditingCommentId(null);
      setEditingContent('');
      await loadComments();
    } catch (err: any) {
      setCommentError(err?.message || 'Could not update comment.');
    }
  };

  const handleDeleteOwnComment = async (id: string) => {
    setCommentError(null);
    try {
      await deletePublicComment(id);
      await loadComments();
    } catch (err: any) {
      setCommentError(err?.message || 'Could not delete comment.');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitFeedback(null);

    if (!message.trim()) {
      setError('Please enter a message before submitting.');
      return;
    }

    if (!consentGiven) {
      setError('Please check the consent box so we can save and forward your message.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await submitCommunicationMessage({
        user,
        guestId,
        senderName: senderName.trim() || `Guest ${guestId.slice(0, 10)}`,
        voluntaryEmail: voluntaryEmail.trim(),
        category,
        subject: subject.trim() || `${category.toUpperCase()} Submission`,
        message: message.trim(),
        consentGiven: true,
      });

      setSubmitFeedback({
        recordId: result.recordId,
        emailSent: result.emailSent,
        messageText: result.emailSent
          ? `Saved in database (Ref: ${result.recordId}) and email notification delivered to ${siteContent.publicAdminContactEmail}.`
          : `Saved safely in database (Ref: ${result.recordId}). Email notification was not delivered: ${result.emailError || 'Unavailable'}`,
      });

      setSubject('');
      setMessage('');
      setConsentGiven(false);
      await loadHistory();
    } catch (err: any) {
      setError(err?.message || 'Unable to submit message right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetryEmail = async (item: CloudFeedbackRecord) => {
    setRetryingId(item.id);
    try {
      const res = await dispatchEmailNotification({
        messageId: item.id,
        senderName: item.senderName,
        senderType: item.senderType,
        voluntaryEmail: item.voluntaryEmail,
        category: item.category,
        subject: item.subject,
        message: item.message,
        conversationExcerpt: item.conversationExcerpt,
        submittedAt: item.createdAtIso,
        consentGiven: true,
      });

      if (user) {
        await updateFeedbackEmailStatus({
          id: item.id,
          emailDeliveryStatus: res.sent ? 'sent' : 'failed',
          emailDeliveryError: res.error || '',
        });
      } else {
        const local = getGuestFeedbackHistory().map((g) =>
          g.id === item.id
            ? {
                ...g,
                emailDeliveryStatus: res.sent ? ('sent' as const) : ('failed' as const),
                emailDeliveryError: res.error || '',
              }
            : g,
        );
        saveGuestFeedbackHistory(local);
      }
      await loadHistory();
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeading title="COMMENTS, FEEDBACK & SUPPORT" />

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setModeTab('comments')}
          className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-extrabold uppercase inline-flex items-center justify-center gap-2 cursor-pointer transition ${
            modeTab === 'comments'
              ? 'bg-[#DDAA18] text-[#080808]'
              : 'bg-[#292929] border border-[#DDAA18]/45 text-white/85 hover:border-[#DDAA18]'
          }`}
        >
          <MessageCircle className="w-4 h-4" />
          <span>Public Comments ({comments.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setModeTab('private')}
          className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-extrabold uppercase inline-flex items-center justify-center gap-2 cursor-pointer transition ${
            modeTab === 'private'
              ? 'bg-[#DDAA18] text-[#080808]'
              : 'bg-[#292929] border border-[#DDAA18]/45 text-white/85 hover:border-[#DDAA18]'
          }`}
        >
          <MessageSquarePlus className="w-4 h-4" />
          <span>Private Admin Support</span>
        </button>
      </div>

      {modeTab === 'comments' ? (
        <div className="space-y-4">
          <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
                <MessageCircle className="w-4 h-4" />
                <span>Post a Public Comment</span>
              </div>
              <button
                type="button"
                onClick={() => void loadComments()}
                className="text-xs font-bold text-[#DDAA18] inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingComments ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            {!siteContent.commentsEnabled ? (
              <div className="bg-[#080808] border border-[#FFA81D]/60 rounded-xl p-3 text-xs text-white/80">
                New public comments are currently paused by the administrator. Use Private Admin Support to reach us directly.
              </div>
            ) : (
              <form onSubmit={handlePostComment} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="cmt-name" className="block text-xs font-bold text-[#DDAA18] mb-1">
                      Display Name
                    </label>
                    <input
                      id="cmt-name"
                      type="text"
                      maxLength={80}
                      value={commentAuthor}
                      onChange={(e) => setCommentAuthor(e.target.value)}
                      placeholder={`Supporter (${guestId.slice(0, 6)})`}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-sm focus:outline-none focus:border-[#DDAA18]"
                    />
                  </div>
                  <div>
                    <label htmlFor="cmt-topic" className="block text-xs font-bold text-[#DDAA18] mb-1">
                      Topic
                    </label>
                    <select
                      id="cmt-topic"
                      value={commentTopic}
                      onChange={(e) => setCommentTopic(e.target.value as PublicCommentTopic)}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-sm font-semibold focus:outline-none focus:border-[#DDAA18]"
                    >
                      {COMMENT_TOPICS.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="cmt-body" className="block text-xs font-bold text-[#DDAA18] mb-1">
                    Your Comment
                  </label>
                  <textarea
                    id="cmt-body"
                    rows={3}
                    maxLength={1500}
                    required
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Share thoughts on today's matches, tips, or app features..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-sm focus:outline-none focus:border-[#DDAA18]"
                  />
                </div>

                {commentError ? (
                  <div className="bg-red-950/60 border border-red-500/60 rounded-xl p-3 text-xs text-red-200 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{commentError}</span>
                  </div>
                ) : null}

                {commentNotice ? (
                  <div className="bg-[#080808] border border-[#42B874] rounded-xl p-3 text-xs text-[#42B874] flex items-center gap-2 font-bold">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{commentNotice}</span>
                  </div>
                ) : null}

                <button
                  type="submit"
                  disabled={postingComment}
                  className="w-full min-h-[44px] rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 hover:brightness-110 transition cursor-pointer disabled:opacity-60"
                >
                  <Send className="w-4 h-4" />
                  <span>{postingComment ? 'Posting...' : 'Post Comment'}</span>
                </button>
              </form>
            )}
          </div>

          <div className="space-y-3">
            {comments.length === 0 ? (
              <div className="bg-[#292929] border border-[#DDAA18]/40 rounded-2xl p-5 text-center text-xs text-white/70">
                {loadingComments
                  ? 'Loading comments...'
                  : 'No public comments yet. Be the first to leave a comment!'}
              </div>
            ) : (
              comments.map((c) => {
                const isOwner = Boolean(user && c.authorUid === user.uid);
                const isEditing = editingCommentId === c.id;

                return (
                  <div
                    key={c.id}
                    className={`bg-[#292929] border-[1.5px] rounded-2xl p-4 space-y-2.5 ${
                      c.pinned ? 'border-[#FFA81D]' : 'border-[#DDAA18]/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-white font-extrabold text-xs sm:text-sm">
                          {c.authorName}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-[#080808] border border-[#DDAA18]/40 text-[#DDAA18] font-bold uppercase text-[10px]">
                          {c.topic}
                        </span>
                        {c.pinned ? (
                          <span className="px-2 py-0.5 rounded-full bg-[#FFA81D] text-[#080808] font-extrabold uppercase text-[10px] inline-flex items-center gap-1">
                            <Pin className="w-3 h-3" />
                            Pinned
                          </span>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 text-white/60">
                          <Clock className="w-3 h-3 text-[#DDAA18]" />
                          {new Date(c.createdAtIso).toLocaleString()}
                        </span>
                        {isOwner ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCommentId(c.id);
                                setEditingContent(c.content);
                              }}
                              aria-label="Edit comment"
                              className="text-[#DDAA18] hover:underline font-bold inline-flex items-center gap-0.5 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteOwnComment(c.id)}
                              aria-label="Delete comment"
                              className="text-red-300 hover:underline font-bold inline-flex items-center gap-0.5 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Delete</span>
                            </button>
                          </>
                        ) : null}
                      </div>
                    </div>

                    {isEditing ? (
                      <div className="space-y-2">
                        <textarea
                          rows={2}
                          value={editingContent}
                          onChange={(e) => setEditingContent(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-[#080808] border border-[#DDAA18] text-white text-xs"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => void handleSaveCommentEdit(c.id)}
                            className="px-3 py-1 rounded-lg bg-[#DDAA18] text-[#080808] font-extrabold text-[11px] uppercase cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingCommentId(null)}
                            className="px-3 py-1 rounded-lg bg-[#080808] text-white/75 text-[11px] font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-white/90 text-xs sm:text-sm whitespace-pre-wrap leading-relaxed">
                        {c.content}
                      </p>
                    )}

                    {c.adminReply ? (
                      <div className="bg-[#080808] border border-[#42B874]/70 rounded-xl p-3 space-y-1">
                        <div className="flex items-center gap-1.5 text-[#42B874] font-extrabold text-[11px] uppercase">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>{c.adminRepliedBy || 'Administrator'} Reply</span>
                        </div>
                        <p className="text-white text-xs sm:text-sm whitespace-pre-wrap">
                          {c.adminReply}
                        </p>
                      </div>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
              <MessageSquarePlus className="w-4 h-4" />
              <span>Send a Private Message to the Administrator</span>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="fb-category"
                    className="block text-xs font-bold text-[#DDAA18] mb-1"
                  >
                    Category
                  </label>
                  <select
                    id="fb-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as FeedbackCategory)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-sm font-semibold focus:outline-none focus:border-[#DDAA18]"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="fb-name"
                    className="block text-xs font-bold text-[#DDAA18] mb-1"
                  >
                    Your Name (or Guest Label)
                  </label>
                  <input
                    id="fb-name"
                    type="text"
                    maxLength={80}
                    value={senderName}
                    onChange={(e) => setSenderName(e.target.value)}
                    placeholder={`Guest (${guestId.slice(0, 10)})`}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-sm focus:outline-none focus:border-[#DDAA18]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="fb-email"
                    className="block text-xs font-bold text-[#DDAA18] mb-1"
                  >
                    Contact Email (Optional, for Replies)
                  </label>
                  <input
                    id="fb-email"
                    type="email"
                    maxLength={254}
                    value={voluntaryEmail}
                    onChange={(e) => setVoluntaryEmail(e.target.value)}
                    placeholder="Optional reply email"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-sm focus:outline-none focus:border-[#DDAA18]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="fb-subject"
                    className="block text-xs font-bold text-[#DDAA18] mb-1"
                  >
                    Subject
                  </label>
                  <input
                    id="fb-subject"
                    type="text"
                    required
                    maxLength={120}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Short summary"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-sm focus:outline-none focus:border-[#DDAA18]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="fb-message"
                  className="block text-xs font-bold text-[#DDAA18] mb-1"
                >
                  Message
                </label>
                <textarea
                  id="fb-message"
                  required
                  rows={4}
                  maxLength={2500}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Write your private message, suggestion, question, or issue report..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-sm focus:outline-none focus:border-[#DDAA18]"
                />
              </div>

              <label className="flex items-start gap-2.5 bg-[#080808] border border-[#DDAA18]/40 rounded-xl p-3 cursor-pointer text-xs text-white/85 leading-relaxed">
                <input
                  type="checkbox"
                  checked={consentGiven}
                  onChange={(e) => setConsentGiven(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#DDAA18] shrink-0"
                />
                <span>
                  I consent to saving my message (with my name/guest identifier, optional
                  contact email, category, and timestamp) in the database and forwarding it to{' '}
                  <strong className="text-[#DDAA18]">
                    {siteContent.publicAdminContactEmail}
                  </strong>{' '}
                  for review and reply.
                </span>
              </label>

              {error ? (
                <div className="bg-red-950/60 border border-red-500/60 rounded-xl p-3 text-xs text-red-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              ) : null}

              {submitFeedback ? (
                <div
                  className={`rounded-xl p-3.5 text-xs flex items-start gap-2.5 border ${
                    submitFeedback.emailSent
                      ? 'bg-[#080808] border-[#42B874] text-[#42B874]'
                      : 'bg-[#080808] border-[#DDAA18] text-[#DDAA18]'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{submitFeedback.messageText}</span>
                </div>
              ) : null}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs sm:text-sm uppercase tracking-wider inline-flex items-center justify-center gap-2 hover:brightness-110 transition cursor-pointer disabled:opacity-60"
              >
                <Send className="w-4 h-4" />
                <span>{submitting ? 'Saving & Sending...' : 'Submit Message'}</span>
              </button>
            </form>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
                {user ? 'Your Account Messages & Admin Replies' : 'Your Local Submission Log'}
              </h3>
              <button
                type="button"
                onClick={() => void loadHistory()}
                className="text-xs font-bold text-[#DDAA18] inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingHistory ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            {history.length === 0 ? (
              <div className="bg-[#292929] border border-[#DDAA18]/40 rounded-2xl p-4 text-xs text-white/70">
                No messages submitted yet from this {user ? 'account' : 'device'}.
              </div>
            ) : (
              history.map((item) => (
                <div
                  key={item.id}
                  className="bg-[#292929] border-[1.5px] border-[#DDAA18]/60 rounded-2xl p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#DDAA18] text-[#080808] font-extrabold uppercase">
                      {item.category.replace('_', ' ')}
                    </span>
                    <span className="inline-flex items-center gap-1 text-white/65">
                      <Clock className="w-3 h-3 text-[#DDAA18]" />
                      {new Date(item.createdAtIso).toLocaleString()}
                    </span>
                  </div>

                  <div>
                    <p className="text-white font-bold text-sm">{item.subject}</p>
                    <p className="text-white/80 text-xs mt-1 whitespace-pre-wrap">
                      {item.message}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px]">
                    <span className="text-[#DDAA18] font-bold uppercase">
                      Status: {item.status.replace('_', ' ')} · Email:{' '}
                      {item.emailDeliveryStatus}
                    </span>

                    {item.emailDeliveryStatus === 'failed' ? (
                      <button
                        type="button"
                        disabled={retryingId === item.id}
                        onClick={() => void handleRetryEmail(item)}
                        className="px-3 py-1 rounded-lg bg-[#DDAA18] text-[#080808] font-extrabold uppercase cursor-pointer disabled:opacity-60"
                      >
                        {retryingId === item.id ? 'Retrying...' : 'Retry Email'}
                      </button>
                    ) : null}
                  </div>

                  {item.adminReply ? (
                    <div className="bg-[#080808] border border-[#42B874]/60 rounded-xl p-3 space-y-1">
                      <p className="text-[#42B874] font-extrabold text-[11px] uppercase">
                        Administrator Response
                      </p>
                      <p className="text-white text-xs whitespace-pre-wrap">
                        {item.adminReply}
                      </p>
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
