import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  LayoutGrid,
  Link2,
  Megaphone,
  Save,
  Sliders,
  Ticket,
  Trash2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { useAppPublicConfig } from '../../context/AppPublicConfigContext';
import {
  adminDeleteAnnouncement,
  adminSaveAnnouncement,
  adminSavePublicAppSettings,
  loadAllAnnouncementsForAdmin,
  type AppAnnouncementRecord,
} from '../../services/cloudSyncService';
import { AdminBookmakerCodesPanel } from './AdminBookmakerCodesPanel';
import { AdminCmsPanel } from './AdminCmsPanel';
import { AdminNotificationsPanel } from './AdminNotificationsPanel';

interface AdminAppControlsPanelProps {
  user: User;
  adminToken: string;
}

type ControlsSubTab =
  | 'notifications'
  | 'bookmaker-codes'
  | 'announcements'
  | 'cms'
  | 'cards-faqs'
  | 'links';

export function AdminAppControlsPanel({ user, adminToken }: AdminAppControlsPanelProps) {
  const { settings, refreshPublicConfig } = useAppPublicConfig();
  const [subTab, setSubTab] = useState<ControlsSubTab>('notifications');

  const [announcements, setAnnouncements] = useState<AppAnnouncementRecord[]>([]);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [level, setLevel] = useState<'info' | 'warning' | 'urgent'>('info');
  const [active, setActive] = useState(true);
  const [savingAnn, setSavingAnn] = useState(false);

  const [telegramUrl, setTelegramUrl] = useState(settings.telegramUrl);
  const [telegramHandle, setTelegramHandle] = useState(settings.telegramHandle);
  const [contactEmail, setContactEmail] = useState(settings.contactEmail);
  const [contactHours, setContactHours] = useState(settings.contactHours);
  const [officeLocation, setOfficeLocation] = useState(settings.officeLocation);
  const [mtnMomoNumber, setMtnMomoNumber] = useState(settings.mtnMomoNumber);
  const [airtelMoneyNumber, setAirtelMoneyNumber] = useState(settings.airtelMoneyNumber);
  const [mtnAccountName, setMtnAccountName] = useState(settings.mtnAccountName);
  const [airtelAccountName, setAirtelAccountName] = useState(settings.airtelAccountName);
  const [vipDailyUgx, setVipDailyUgx] = useState(String(settings.vipDailyUgx));
  const [vipWeeklyUgx, setVipWeeklyUgx] = useState(String(settings.vipWeeklyUgx));
  const [vipMonthlyUgx, setVipMonthlyUgx] = useState(String(settings.vipMonthlyUgx));
  const [vipLifetimeUgx, setVipLifetimeUgx] = useState(String(settings.vipLifetimeUgx));
  const [referralBonusDays, setReferralBonusDays] = useState(String(settings.referralBonusDays));
  const [memberEmailReceiptsEnabled, setMemberEmailReceiptsEnabled] = useState(
    Boolean(settings.memberEmailReceiptsEnabled),
  );
  const [savingSettings, setSavingSettings] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setTelegramUrl(settings.telegramUrl);
    setTelegramHandle(settings.telegramHandle);
    setContactEmail(settings.contactEmail);
    setContactHours(settings.contactHours);
    setOfficeLocation(settings.officeLocation);
    setMtnMomoNumber(settings.mtnMomoNumber);
    setAirtelMoneyNumber(settings.airtelMoneyNumber);
    setMtnAccountName(settings.mtnAccountName);
    setAirtelAccountName(settings.airtelAccountName);
    setVipDailyUgx(String(settings.vipDailyUgx));
    setVipWeeklyUgx(String(settings.vipWeeklyUgx));
    setVipMonthlyUgx(String(settings.vipMonthlyUgx));
    setVipLifetimeUgx(String(settings.vipLifetimeUgx));
    setReferralBonusDays(String(settings.referralBonusDays));
    setMemberEmailReceiptsEnabled(Boolean(settings.memberEmailReceiptsEnabled));
  }, [settings]);

  const loadAnnouncements = useCallback(async () => {
    try {
      const list = await loadAllAnnouncementsForAdmin();
      setAnnouncements(list);
    } catch (err: any) {
      setError(err?.message || 'Could not load announcements.');
    }
  }, []);

  useEffect(() => {
    void loadAnnouncements();
  }, [loadAnnouncements]);

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSavingAnn(true);
    try {
      await adminSaveAnnouncement({
        title,
        message,
        level,
        active,
        authorLabel: 'Administrator',
      });
      setTitle('');
      setMessage('');
      setNotice('Global announcement published.');
      await Promise.all([loadAnnouncements(), refreshPublicConfig()]);
    } catch (err: any) {
      setError(err?.message || 'Could not publish announcement.');
    } finally {
      setSavingAnn(false);
    }
  };

  const handleToggleAnnouncement = async (item: AppAnnouncementRecord) => {
    setError(null);
    setNotice(null);
    try {
      await adminSaveAnnouncement({
        id: item.id,
        title: item.title,
        message: item.message,
        level: item.level,
        active: !item.active,
        authorLabel: item.authorLabel,
      });
      setNotice(item.active ? 'Announcement paused.' : 'Announcement activated.');
      await Promise.all([loadAnnouncements(), refreshPublicConfig()]);
    } catch (err: any) {
      setError(err?.message || 'Could not toggle announcement.');
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    setError(null);
    setNotice(null);
    try {
      await adminDeleteAnnouncement(id);
      setNotice('Announcement deleted.');
      await Promise.all([loadAnnouncements(), refreshPublicConfig()]);
    } catch (err: any) {
      setError(err?.message || 'Could not delete announcement.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSavingSettings(true);
    try {
      await adminSavePublicAppSettings({
        telegramUrl,
        telegramHandle,
        contactEmail,
        contactHours,
        officeLocation,
        mtnMomoNumber,
        airtelMoneyNumber,
        mtnAccountName,
        airtelAccountName,
        momoAccountName: `${mtnAccountName.trim()} / ${airtelAccountName.trim()}`,
        vipDailyUgx: Number(vipDailyUgx),
        vipWeeklyUgx: Number(vipWeeklyUgx),
        vipMonthlyUgx: Number(vipMonthlyUgx),
        vipLifetimeUgx: Number(vipLifetimeUgx),
        referralBonusDays: Number(referralBonusDays),
        memberEmailReceiptsEnabled,
      });
      await refreshPublicConfig();
      setNotice('App links, Mobile Money numbers, referral rewards, and email receipt settings updated.');
    } catch (err: any) {
      setError(err?.message || 'Could not save app settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-[#292929] border border-[#DDAA18]/60 rounded-2xl p-2 flex flex-wrap gap-1.5">
        {(
          [
            { id: 'notifications', label: 'Notifications', icon: Bell },
            { id: 'bookmaker-codes', label: 'Booking Codes', icon: Ticket },
            { id: 'announcements', label: 'Banners', icon: Megaphone },
            { id: 'cms', label: 'Welcome Photo & CMS', icon: Sliders },
            { id: 'cards-faqs', label: 'Cards & FAQs', icon: LayoutGrid },
            { id: 'links', label: 'Links & Contact', icon: Link2 },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const isCurrent = subTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-[11px] font-extrabold uppercase inline-flex items-center gap-1.5 transition cursor-pointer ${
                isCurrent
                  ? 'bg-[#DDAA18] text-[#080808]'
                  : 'bg-[#080808] text-white/80 border border-white/15 hover:border-[#DDAA18]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {error ? (
        <div className="bg-red-950/60 border border-red-500/60 rounded-xl p-3 text-xs text-red-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      ) : null}

      {notice ? (
        <div className="bg-[#080808] border border-[#42B874] rounded-xl p-3 text-xs text-[#42B874] flex items-center gap-2 font-bold">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      ) : null}

      {subTab === 'notifications' ? <AdminNotificationsPanel /> : null}

      {subTab === 'bookmaker-codes' ? <AdminBookmakerCodesPanel /> : null}

      {subTab === 'cms' ? (
        <AdminCmsPanel user={user} adminToken={adminToken} section="cms" />
      ) : null}

      {subTab === 'cards-faqs' ? (
        <AdminCmsPanel user={user} adminToken={adminToken} section="cards-faqs" />
      ) : null}

      {subTab === 'announcements' ? (
        <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
            <Megaphone className="w-4 h-4" />
            <span>Publish Global App Announcement / Alert</span>
          </div>

          <form onSubmit={handlePublishAnnouncement} className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                required
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Announcement title (e.g. Weekend Champions Tips Live)"
                className="sm:col-span-2 min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs"
              />
              <select
                aria-label="Alert level"
                value={level}
                onChange={(e) => setLevel(e.target.value as any)}
                className="min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs font-bold"
              >
                <option value="info">Gold Info Banner</option>
                <option value="warning">Amber Notice</option>
                <option value="urgent">Urgent Red Alert</option>
              </select>
            </div>

            <textarea
              rows={2}
              required
              maxLength={600}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write the broadcast message shown to all users..."
              className="w-full px-3 py-2 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs text-white/85 cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="w-4 h-4 accent-[#DDAA18]"
                />
                <span>Display immediately</span>
              </label>

              <button
                type="submit"
                disabled={savingAnn}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase cursor-pointer disabled:opacity-60"
              >
                {savingAnn ? 'Publishing...' : 'Publish Alert'}
              </button>
            </div>
          </form>

          {announcements.length > 0 ? (
            <div className="space-y-2 pt-2 border-t border-white/10">
              {announcements.map((item) => (
                <div
                  key={item.id}
                  className="bg-[#080808] border border-white/15 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[#DDAA18] font-extrabold">{item.title}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                          item.active ? 'bg-[#43A842]/20 text-[#42B874]' : 'bg-white/10 text-white/60'
                        }`}
                      >
                        {item.active ? 'Active' : 'Paused'}
                      </span>
                    </div>
                    <p className="text-white/75 text-xs mt-0.5">{item.message}</p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleToggleAnnouncement(item)}
                      className="px-2.5 py-1 rounded-lg bg-[#292929] border border-[#DDAA18]/50 text-[#DDAA18] font-bold text-[11px] uppercase cursor-pointer"
                    >
                      {item.active ? 'Pause' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteAnnouncement(item.id)}
                      className="px-2.5 py-1 rounded-lg bg-red-950/60 border border-red-500/60 text-red-300 font-bold text-[11px] uppercase inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {subTab === 'links' ? (
        <form
          onSubmit={handleSaveSettings}
          className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 space-y-3"
        >
          <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
            <Link2 className="w-4 h-4" />
            <span>App Links & Support Contact Details</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                Official Telegram URL (https://...)
              </label>
              <input
                type="url"
                required
                maxLength={300}
                value={telegramUrl}
                onChange={(e) => setTelegramUrl(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                Telegram Handle
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={telegramHandle}
                onChange={(e) => setTelegramHandle(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                Support Contact Email
              </label>
              <input
                type="email"
                required
                maxLength={254}
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                Support Desk Hours
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={contactHours}
                onChange={(e) => setContactHours(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/45 text-white text-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                Operations / Office Location
              </label>
              <input
                type="text"
                required
                maxLength={160}
                value={officeLocation}
                onChange={(e) => setOfficeLocation(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs"
              />
            </div>

            <div className="sm:col-span-2 pt-2 border-t border-white/10">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#DDAA18]">
                Mobile Money & All-Access VIP Pass Pricing (UGX)
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                MTN MoMo Number
              </label>
              <input
                type="text"
                required
                maxLength={32}
                value={mtnMomoNumber}
                onChange={(e) => setMtnMomoNumber(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                Airtel Money Number
              </label>
              <input
                type="text"
                required
                maxLength={32}
                value={airtelMoneyNumber}
                onChange={(e) => setAirtelMoneyNumber(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                MTN Registered Name
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={mtnAccountName}
                onChange={(e) => setMtnAccountName(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                Airtel Registered Name
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={airtelAccountName}
                onChange={(e) => setAirtelAccountName(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs"
              />
            </div>

            <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                  Daily VIP (UGX)
                </label>
                <input
                  type="number"
                  required
                  min={1000}
                  max={5000000}
                  step={500}
                  value={vipDailyUgx}
                  onChange={(e) => setVipDailyUgx(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                  Weekly VIP (UGX)
                </label>
                <input
                  type="number"
                  required
                  min={1000}
                  max={5000000}
                  step={500}
                  value={vipWeeklyUgx}
                  onChange={(e) => setVipWeeklyUgx(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                  Monthly VIP (UGX)
                </label>
                <input
                  type="number"
                  required
                  min={1000}
                  max={5000000}
                  step={500}
                  value={vipMonthlyUgx}
                  onChange={(e) => setVipMonthlyUgx(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                  Lifetime VIP (UGX)
                </label>
                <input
                  type="number"
                  required
                  min={1000}
                  max={5000000}
                  step={500}
                  value={vipLifetimeUgx}
                  onChange={(e) => setVipLifetimeUgx(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs tabular-nums"
                />
              </div>
            </div>

            <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/10">
              <div>
                <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                  Referral Reward (Bonus VIP Days)
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  step={1}
                  value={referralBonusDays}
                  onChange={(e) => setReferralBonusDays(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs tabular-nums"
                />
                <p className="text-[10px] text-white/55 mt-1">
                  Days added to the inviter automatically when a referred friend is approved.
                </p>
              </div>

              <div className="bg-[#080808] border border-white/15 rounded-xl p-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-extrabold text-[#DDAA18] uppercase">
                    Member Email Approval Receipts
                  </p>
                  <p className="text-[10px] text-white/65 leading-snug mt-0.5">
                    Keep OFF while using <span className="font-mono">onboarding@resend.dev</span>. Switch ON after verifying your custom domain at resend.com/domains.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={memberEmailReceiptsEnabled}
                  onChange={(e) => setMemberEmailReceiptsEnabled(e.target.checked)}
                  aria-label="Enable member email approval receipts"
                  className="w-5 h-5 mt-0.5 accent-[#42B874] shrink-0 cursor-pointer"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingSettings}
              className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingSettings ? 'Saving...' : 'Save App Details'}</span>
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
