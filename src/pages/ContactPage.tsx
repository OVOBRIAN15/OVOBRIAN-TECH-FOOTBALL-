import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Clock, Mail, MapPin, MessageCircle, Phone, RefreshCw, Send } from 'lucide-react';
import { SectionHeading } from '../components/SectionHeading';
import { APP_CONFIG } from '../config/appConfig';
import { useAppAuth } from '../context/AppAuthContext';
import { useAppPublicConfig } from '../context/AppPublicConfigContext';
import { updateFeedbackEmailStatus } from '../services/cloudSyncService';
import {
  dispatchEmailNotification,
  submitCommunicationMessage,
} from '../services/communicationService';
import {
  getGuestFeedbackHistory,
  saveGuestFeedbackHistory,
} from '../services/localGuestStore';
import type { PageRoute } from '../types/football';

interface ContactPageProps {
  onNavigate?: (route: PageRoute) => void;
}

export function ContactPage({ onNavigate }: ContactPageProps) {
  const { user, guestId } = useAppAuth();
  const { settings, siteContent } = useAppPublicConfig();
  const [name, setName] = useState(user?.displayName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [message, setMessage] = useState('');
  const [consentGiven, setConsentGiven] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [submittedResult, setSubmittedResult] = useState<{
    recordId: string;
    emailSent: boolean;
    emailError?: string;
    senderName: string;
    senderType: 'guest' | 'user';
    voluntaryEmail: string;
    messageText: string;
    submittedAt: string;
  } | null>(null);

  useEffect(() => {
    if (user?.displayName && !name) setName(user.displayName);
    if (user?.email && !email) setEmail(user.email);
  }, [user, name, email]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim() || !message.trim()) {
      setError('Please enter your name (or guest label) and message.');
      return;
    }
    if (!consentGiven) {
      setError('Please check the consent box before submitting your message.');
      return;
    }

    const cleanName = name.trim();
    const cleanEmail = email.trim();
    const cleanMessage = message.trim();
    const nowIso = new Date().toISOString();

    setSubmitting(true);
    try {
      const result = await submitCommunicationMessage({
        user,
        guestId,
        senderName: cleanName,
        voluntaryEmail: cleanEmail,
        category: 'question',
        subject: 'Direct Contact Inquiry',
        message: cleanMessage,
        consentGiven: true,
      });
      setSubmittedResult({
        recordId: result.recordId,
        emailSent: result.emailSent,
        emailError: result.emailError,
        senderName: cleanName,
        senderType: user ? 'user' : 'guest',
        voluntaryEmail: cleanEmail,
        messageText: cleanMessage,
        submittedAt: nowIso,
      });
      setMessage('');
      setConsentGiven(false);
    } catch (err: any) {
      setError(err?.message || 'Unable to submit message right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetryEmail = async () => {
    if (!submittedResult) return;
    setRetrying(true);
    try {
      const res = await dispatchEmailNotification({
        messageId: submittedResult.recordId,
        senderName: submittedResult.senderName,
        senderType: submittedResult.senderType,
        voluntaryEmail: submittedResult.voluntaryEmail,
        category: 'question',
        subject: 'Direct Contact Inquiry',
        message: submittedResult.messageText,
        conversationExcerpt: '',
        submittedAt: submittedResult.submittedAt,
        consentGiven: true,
      });

      if (user) {
        await updateFeedbackEmailStatus({
          id: submittedResult.recordId,
          emailDeliveryStatus: res.sent ? 'sent' : 'failed',
          emailDeliveryError: res.error || '',
        }).catch(() => {});
      } else {
        const updated = getGuestFeedbackHistory().map((g) =>
          g.id === submittedResult.recordId
            ? {
                ...g,
                emailDeliveryStatus: res.sent ? ('sent' as const) : ('failed' as const),
                emailDeliveryError: res.error || '',
              }
            : g,
        );
        saveGuestFeedbackHistory(updated);
      }

      setSubmittedResult((prev) =>
        prev
          ? {
              ...prev,
              emailSent: res.sent,
              emailError: res.error,
            }
          : null,
      );
    } finally {
      setRetrying(false);
    }
  };

  const adminDisplayEmail = siteContent.publicAdminContactEmail || APP_CONFIG.adminEmail;

  return (
    <div className="space-y-5">
      <SectionHeading title={`CONTACT ${siteContent.brandName}`} />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <a
          href={settings.telegramUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 flex items-center gap-3.5 hover:bg-[#323232] transition-colors"
        >
          <div className="w-11 h-11 rounded-xl bg-[#DDAA18] flex items-center justify-center shrink-0">
            <Send className="w-5 h-5 text-[#080808]" />
          </div>
          <div className="min-w-0">
            <p className="text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
              Official Telegram
            </p>
            <p className="text-white font-semibold text-sm truncate mt-0.5">
              {settings.telegramHandle}
            </p>
          </div>
        </a>

        <a
          href={`mailto:${settings.contactEmail}`}
          className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 flex items-center gap-3.5 hover:bg-[#323232] transition-colors"
        >
          <div className="w-11 h-11 rounded-xl bg-[#DDAA18] flex items-center justify-center shrink-0">
            <Mail className="w-5 h-5 text-[#080808]" />
          </div>
          <div className="min-w-0">
            <p className="text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
              Support Email
            </p>
            <p className="text-white font-semibold text-sm truncate mt-0.5">
              {settings.contactEmail}
            </p>
          </div>
        </a>

        <div className="bg-[#292929] border-[1.5px] border-[#DDAA18]/60 rounded-2xl p-4 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#DDAA18] flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5 text-[#080808]" />
          </div>
          <div className="min-w-0">
            <p className="text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
              Desk Hours
            </p>
            <p className="text-white/90 font-medium text-sm mt-0.5">
              {settings.contactHours}
            </p>
          </div>
        </div>

        <div className="bg-[#292929] border-[1.5px] border-[#DDAA18]/60 rounded-2xl p-4 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#DDAA18] flex items-center justify-center shrink-0">
            <MapPin className="w-5 h-5 text-[#080808]" />
          </div>
          <div className="min-w-0">
            <p className="text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
              Operations
            </p>
            <p className="text-white/90 font-medium text-sm mt-0.5">
              {settings.officeLocation}
            </p>
          </div>
        </div>

        <div className="sm:col-span-2 bg-[#292929] border-[1.5px] border-[#42B874] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3.5">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#42B874] flex items-center justify-center shrink-0">
              <Phone className="w-5 h-5 text-[#080808]" />
            </div>
            <div className="min-w-0">
              <p className="text-[#42B874] font-extrabold text-xs uppercase tracking-wider">
                Direct Assistance (Call / WhatsApp)
              </p>
              <p className="text-white font-bold text-sm tabular-nums mt-0.5">
                {APP_CONFIG.supportPhone}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={APP_CONFIG.supportWhatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#42B874] text-[#080808] font-extrabold text-xs uppercase inline-flex items-center gap-1.5 hover:brightness-110 transition"
            >
              <MessageCircle className="w-4 h-4" />
              <span>WhatsApp</span>
            </a>
            <a
              href={`tel:${APP_CONFIG.supportPhone}`}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#080808] border border-[#DDAA18] text-[#DDAA18] font-extrabold text-xs uppercase inline-flex items-center gap-1.5 hover:bg-[#161616] transition"
            >
              <Phone className="w-4 h-4" />
              <span>Call Now</span>
            </a>
          </div>
        </div>
      </div>

      <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[#DDAA18] font-extrabold text-sm uppercase tracking-wider">
            Send a Direct Message
          </h3>
          {onNavigate ? (
            <button
              type="button"
              onClick={() => onNavigate('feedback')}
              className="text-xs font-bold text-[#DDAA18] underline cursor-pointer"
            >
              Open Full Feedback & Replies Log
            </button>
          ) : null}
        </div>

        {submittedResult ? (
          <div className="bg-[#080808] border border-[#DDAA18] rounded-xl p-4 flex items-start gap-3">
            <CheckCircle2
              className={`w-5 h-5 shrink-0 mt-0.5 ${
                submittedResult.emailSent ? 'text-[#42B874]' : 'text-[#DDAA18]'
              }`}
            />
            <div className="space-y-1.5">
              <p className="text-[#DDAA18] font-bold text-sm">
                Message Saved (Ref: {submittedResult.recordId})
              </p>
              <p className="text-white/80 text-xs leading-relaxed">
                {submittedResult.emailSent
                  ? `Saved in the database and forwarded by email to ${adminDisplayEmail}.`
                  : `Saved safely in the database. Email forwarding did not complete: ${submittedResult.emailError || 'Email service not configured.'}`}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                {!submittedResult.emailSent ? (
                  <button
                    type="button"
                    disabled={retrying}
                    onClick={() => void handleRetryEmail()}
                    className="px-3 py-1.5 rounded-lg bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${retrying ? 'animate-spin' : ''}`} />
                    <span>{retrying ? 'Retrying...' : 'Retry Email'}</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setSubmittedResult(null)}
                  className="text-[#DDAA18] underline text-xs font-bold cursor-pointer"
                >
                  Send another inquiry
                </button>
                {onNavigate ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('feedback')}
                    className="text-white/80 underline text-xs font-bold cursor-pointer"
                  >
                    View Message History & Retry
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label
                htmlFor="contact-name"
                className="block text-xs font-bold text-[#DDAA18] mb-1.5"
              >
                Your Name (or Guest Label)
              </label>
              <input
                id="contact-name"
                type="text"
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={`Guest (${guestId.slice(0, 10)})`}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#080808] border border-[#DDAA18]/50 focus:border-[#DDAA18] focus:outline-none text-white text-sm placeholder:text-white/40"
              />
            </div>

            <div>
              <label
                htmlFor="contact-email"
                className="block text-xs font-bold text-[#DDAA18] mb-1.5"
              >
                Email Address (Optional, for Replies)
              </label>
              <input
                id="contact-email"
                type="email"
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com (optional)"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#080808] border border-[#DDAA18]/50 focus:border-[#DDAA18] focus:outline-none text-white text-sm placeholder:text-white/40"
              />
            </div>

            <div>
              <label
                htmlFor="contact-message"
                className="block text-xs font-bold text-[#DDAA18] mb-1.5"
              >
                Message
              </label>
              <textarea
                id="contact-message"
                required
                rows={4}
                maxLength={2500}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Ask about football data, fixtures, or technical feedback..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080808] border border-[#DDAA18]/50 focus:border-[#DDAA18] focus:outline-none text-white text-sm placeholder:text-white/40"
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
                I consent to saving my name/guest ID, optional email, timestamp, and message
                in the database and forwarding it to{' '}
                <strong className="text-[#DDAA18]">{adminDisplayEmail}</strong>.
              </span>
            </label>

            {error ? (
              <div className="bg-red-950/60 border border-red-500/60 rounded-xl p-3 text-xs text-red-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-sm uppercase tracking-wider hover:brightness-110 active:scale-[0.99] transition cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Saving & Forwarding...' : 'Submit Message'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
