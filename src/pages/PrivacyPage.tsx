import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Lock,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { SectionHeading } from '../components/SectionHeading';
import { APP_CONFIG } from '../config/appConfig';
import { useAppAuth } from '../context/AppAuthContext';
import type { PageRoute } from '../types/football';

interface PrivacyPageProps {
  onNavigate: (route: PageRoute) => void;
}

export function PrivacyPage({ onNavigate }: PrivacyPageProps) {
  const { user, guestId, deleteAllPersonalData, syncStatusMessage } = useAppAuth();
  const [contactEmail, setContactEmail] = useState(user?.email || '');
  const [reason, setReason] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleDelete = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setDoneMessage(null);

    if (confirmText.trim().toUpperCase() !== 'DELETE') {
      setError('Type DELETE in the confirmation box to proceed.');
      return;
    }

    setBusy(true);
    try {
      await deleteAllPersonalData(
        contactEmail.trim() || user?.email || '',
        reason.trim() || 'User-initiated personal data deletion request',
      );
      setConfirmText('');
      setReason('');
      setDoneMessage(
        user
          ? 'Your cloud profile, preferences, assistant conversations, and feedback records have been purged, local device data was cleared, and your deletion request was logged.'
          : 'All local guest data on this device has been erased and your deletion request was logged.',
      );
    } catch (err: any) {
      setError(err?.message || 'Unable to process data deletion right now.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeading title="PRIVACY & DATA CONTROL" />

      <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
          <ShieldCheck className="w-4 h-4" />
          <span>How Your Data Is Handled</span>
        </div>

        <div className="space-y-2.5 text-xs sm:text-sm text-white/85 leading-relaxed">
          <div className="bg-[#080808] border border-[#DDAA18]/40 rounded-xl p-3.5 space-y-1">
            <p className="text-[#DDAA18] font-bold flex items-center gap-2">
              <Database className="w-4 h-4 shrink-0" />
              <span>Guest Local Persistence (No Account Required)</span>
            </p>
            <p className="text-white/75 text-xs">
              When browsing as a guest ({guestId}), your league preferences, assistant chats,
              and local message logs stay stored only in your browser&apos;s local storage on
              this device.
            </p>
          </div>

          <div className="bg-[#080808] border border-[#DDAA18]/40 rounded-xl p-3.5 space-y-1">
            <p className="text-[#DDAA18] font-bold flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>Private Conversations & User Isolation</span>
            </p>
            <p className="text-white/75 text-xs">
              Registered user profiles, preferences, and assistant conversations are strictly
              isolated to your verified account ID. Other users cannot view your chats, email,
              or feedback submissions.
            </p>
          </div>

          <div className="bg-[#080808] border border-[#DDAA18]/40 rounded-xl p-3.5 space-y-1">
            <p className="text-[#DDAA18] font-bold">
              What Information Is Sent When Contacting the Administrator
            </p>
            <p className="text-white/75 text-xs">
              Only when you explicitly check the consent box do we record and forward your
              chosen display name (or guest identifier), optional contact email, message
              category, submission timestamp, and message text (plus conversation context if
              you escalate an assistant chat) to{' '}
              <strong className="text-[#DDAA18]">{APP_CONFIG.adminEmail}</strong>.
            </p>
          </div>
        </div>
      </div>

      <div className="bg-[#292929] border-[1.5px] border-red-500/70 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-red-500/20 border border-red-500/60 flex items-center justify-center shrink-0">
            <Trash2 className="w-5 h-5 text-red-400" />
          </div>
          <div>
            <h3 className="text-white font-extrabold text-sm uppercase tracking-wider">
              Delete My Personal Data
            </h3>
            <p className="text-white/75 text-xs mt-0.5 leading-relaxed">
              Clear all local guest storage{user ? ' and purge your cloud profile, synced preferences, conversations, and submitted feedback records' : ''} while logging a formal deletion audit record.
            </p>
          </div>
        </div>

        <form onSubmit={handleDelete} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="del-email"
                className="block text-xs font-bold text-[#DDAA18] mb-1"
              >
                Optional Contact Email (For Deletion Confirmation)
              </label>
              <input
                id="del-email"
                type="email"
                maxLength={254}
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="Optional confirmation email"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-sm focus:outline-none focus:border-[#DDAA18]"
              />
            </div>

            <div>
              <label
                htmlFor="del-reason"
                className="block text-xs font-bold text-[#DDAA18] mb-1"
              >
                Reason (Optional)
              </label>
              <input
                id="del-reason"
                type="text"
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Optional note"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-sm focus:outline-none focus:border-[#DDAA18]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="del-confirm"
              className="block text-xs font-bold text-red-300 mb-1"
            >
              Type DELETE to confirm permanent removal
            </label>
            <input
              id="del-confirm"
              type="text"
              required
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="DELETE"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#080808] border border-red-500/60 text-white text-sm focus:outline-none focus:border-red-400"
            />
          </div>

          {error ? (
            <div className="bg-red-950/70 border border-red-500/60 rounded-xl p-3 text-xs text-red-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          ) : null}

          {doneMessage || syncStatusMessage ? (
            <div className="bg-[#080808] border border-[#42B874] rounded-xl p-3.5 text-xs text-[#42B874] flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{doneMessage || syncStatusMessage}</span>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="submit"
              disabled={busy}
              className="min-h-[46px] px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-extrabold text-xs uppercase tracking-wider inline-flex items-center gap-2 transition cursor-pointer disabled:opacity-60"
            >
              <Trash2 className="w-4 h-4" />
              <span>{busy ? 'Deleting Data...' : 'Delete My Personal Data'}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('account')}
              className="text-xs font-bold text-[#DDAA18] underline cursor-pointer"
            >
              Manage Optional Account & Sync
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
