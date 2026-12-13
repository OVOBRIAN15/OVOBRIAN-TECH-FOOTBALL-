import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Link2,
  Megaphone,
  Save,
  Trash2,
} from 'lucide-react';
import { useAppPublicConfig } from '../../context/AppPublicConfigContext';
import {
  adminDeleteAnnouncement,
  adminSaveAnnouncement,
  adminSavePublicAppSettings,
  loadAllAnnouncementsForAdmin,
  type AppAnnouncementRecord,
} from '../../services/cloudSyncService';

export function AdminAppControlsPanel() {
  const { settings, refreshPublicConfig } = useAppPublicConfig();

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
  const [savingSettings, setSavingSettings] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setTelegramUrl(settings.telegramUrl);
    setTelegramHandle(settings.telegramHandle);
    setContactEmail(settings.contactEmail);
    setContactHours(settings.contactHours);
    setOfficeLocation(settings.officeLocation);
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
      });
      await refreshPublicConfig();
      setNotice('App links & support contact details updated across the app.');
    } catch (err: any) {
      setError(err?.message || 'Could not save app settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-4">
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

      {/* Global Broadcast Announcements */}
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

      {/* App Links & Support Contact Details */}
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
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/50 text-white text-xs"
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
    </div>
  );
}
