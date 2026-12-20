import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  HelpCircle,
  ImagePlus,
  LayoutGrid,
  Plus,
  RotateCcw,
  Save,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { SUPPORTED_LEAGUES } from '../../config/appConfig';
import { useAppPublicConfig } from '../../context/AppPublicConfigContext';
import { HOME_SECTIONS } from '../../data/homeSections';
import { DEFAULT_FAQ_ITEMS } from '../../pages/FaqPage';
import {
  adminDeleteFaq,
  adminDeleteHomeCard,
  adminSaveFaq,
  adminSaveHomeCard,
  adminSaveSiteContent,
  loadAllFaqsForAdmin,
  loadAllHomeCardsForAdmin,
  type FaqItemRecord,
  type HomeCardConfigRecord,
} from '../../services/cloudSyncService';

interface AdminCmsPanelProps {
  user: User;
  adminToken: string;
  section: 'cms' | 'cards-faqs';
}

export function AdminCmsPanel({ user, adminToken, section }: AdminCmsPanelProps) {
  const { siteContent, runtimeConfig, refreshPublicConfig } = useAppPublicConfig();

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Branding & Feature Flags state
  const [brandName, setBrandName] = useState(siteContent.brandName);
  const [homeHeaderTitle, setHomeHeaderTitle] = useState(siteContent.homeHeaderTitle);
  const [telegramButtonLabel, setTelegramButtonLabel] = useState(siteContent.telegramButtonLabel);
  const [showTelegramButton, setShowTelegramButton] = useState(siteContent.showTelegramButton);
  const [publicAdminContactEmail, setPublicAdminContactEmail] = useState(
    siteContent.publicAdminContactEmail,
  );
  const [assistantTitle, setAssistantTitle] = useState(siteContent.assistantTitle);
  const [assistantSubtitle, setAssistantSubtitle] = useState(siteContent.assistantSubtitle);
  const [assistantEnabled, setAssistantEnabled] = useState(siteContent.assistantEnabled);
  const [commentsEnabled, setCommentsEnabled] = useState(siteContent.commentsEnabled);
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    siteContent.notificationsEnabled,
  );
  const [announcementBannerEnabled, setAnnouncementBannerEnabled] = useState(
    siteContent.announcementBannerEnabled,
  );
  const [betSlipEnabled, setBetSlipEnabled] = useState(siteContent.betSlipEnabled);
  const [maintenanceMode, setMaintenanceMode] = useState(siteContent.maintenanceMode);
  const [maintenanceMessage, setMaintenanceMessage] = useState(siteContent.maintenanceMessage);
  const [savingCms, setSavingCms] = useState(false);

  // Welcome Circular Portrait & Server Runtime Controls
  const [welcomeImageEnabled, setWelcomeImageEnabled] = useState(runtimeConfig.welcomeImageEnabled);
  const [hasWelcomeImage, setHasWelcomeImage] = useState(runtimeConfig.hasWelcomeImage);
  const [imgVersion, setImgVersion] = useState(runtimeConfig.welcomeImageVersion || String(Date.now()));
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [assistantSystemNotes, setAssistantSystemNotes] = useState('');
  const [quickPrompts, setQuickPrompts] = useState<string[]>(runtimeConfig.assistantQuickPrompts);
  const [newPromptInput, setNewPromptInput] = useState('');
  const [disabledLeagues, setDisabledLeagues] = useState<string[]>(runtimeConfig.disabledLeagues);
  const [savingRuntime, setSavingRuntime] = useState(false);

  // Home Cards state
  const [homeCardsMap, setHomeCardsMap] = useState<Record<string, HomeCardConfigRecord>>({});
  const [cardDrafts, setCardDrafts] = useState<
    Record<
      string,
      { sectionTitle: string; title: string; badge: string; description: string; visible: boolean }
    >
  >({});
  const [savingCardId, setSavingCardId] = useState<string | null>(null);

  // FAQs state
  const [faqs, setFaqs] = useState<FaqItemRecord[]>([]);
  const [faqDrafts, setFaqDrafts] = useState<
    Record<string, { question: string; answer: string; sortOrder: string; visible: boolean }>
  >({});
  const [newFaqQ, setNewFaqQ] = useState('');
  const [newFaqA, setNewFaqA] = useState('');
  const [newFaqOrder, setNewFaqOrder] = useState('10');
  const [savingFaq, setSavingFaq] = useState(false);

  useEffect(() => {
    setBrandName(siteContent.brandName);
    setHomeHeaderTitle(siteContent.homeHeaderTitle);
    setTelegramButtonLabel(siteContent.telegramButtonLabel);
    setShowTelegramButton(siteContent.showTelegramButton);
    setPublicAdminContactEmail(siteContent.publicAdminContactEmail);
    setAssistantTitle(siteContent.assistantTitle);
    setAssistantSubtitle(siteContent.assistantSubtitle);
    setAssistantEnabled(siteContent.assistantEnabled);
    setCommentsEnabled(siteContent.commentsEnabled);
    setNotificationsEnabled(siteContent.notificationsEnabled);
    setAnnouncementBannerEnabled(siteContent.announcementBannerEnabled);
    setBetSlipEnabled(siteContent.betSlipEnabled);
    setMaintenanceMode(siteContent.maintenanceMode);
    setMaintenanceMessage(siteContent.maintenanceMessage);
  }, [siteContent]);

  const loadRuntimeConfig = useCallback(async () => {
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/runtime-config', {
        headers: {
          Authorization: `Bearer ${idToken}`,
          'X-Admin-Session': adminToken,
        },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data) {
        setAssistantSystemNotes(String(data.assistantSystemNotes || ''));
        if (Array.isArray(data.assistantQuickPrompts)) {
          setQuickPrompts(data.assistantQuickPrompts);
        }
        if (Array.isArray(data.disabledLeagues)) {
          setDisabledLeagues(data.disabledLeagues);
        }
        setWelcomeImageEnabled(Boolean(data.welcomeImageEnabled));
        setHasWelcomeImage(Boolean(data.hasWelcomeImage));
      }
    } catch {
      // Ignore transient load errors
    }
  }, [user, adminToken]);

  const loadCardsAndFaqs = useCallback(async () => {
    try {
      const [cardRows, faqRows] = await Promise.all([
        loadAllHomeCardsForAdmin(),
        loadAllFaqsForAdmin(),
      ]);
      const byId: Record<string, HomeCardConfigRecord> = {};
      for (const c of cardRows) byId[c.id] = c;
      setHomeCardsMap(byId);

      const nextCardDrafts: typeof cardDrafts = {};
      for (const sec of HOME_SECTIONS) {
        for (const base of sec.cards) {
          const ov = byId[base.id];
          nextCardDrafts[base.id] = {
            sectionTitle: ov?.sectionTitle || sec.title,
            title: ov?.title || base.title,
            badge: ov?.badge || base.badge,
            description: ov?.description || base.description,
            visible: ov ? ov.visible : true,
          };
        }
      }
      setCardDrafts(nextCardDrafts);

      setFaqs(faqRows);
      const nextFaqDrafts: typeof faqDrafts = {};
      for (const f of faqRows) {
        nextFaqDrafts[f.id] = {
          question: f.question,
          answer: f.answer,
          sortOrder: String(f.sortOrder),
          visible: f.visible,
        };
      }
      setFaqDrafts(nextFaqDrafts);
    } catch (err: any) {
      setError(err?.message || 'Could not load Home Cards & FAQs.');
    }
  }, []);

  useEffect(() => {
    if (section === 'cms') {
      void loadRuntimeConfig();
    } else {
      void loadCardsAndFaqs();
    }
  }, [section, loadRuntimeConfig, loadCardsAndFaqs]);

  const handleSaveSiteContent = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSavingCms(true);
    try {
      const idToken = await user.getIdToken();
      await Promise.all([
        adminSaveSiteContent({
          brandName,
          homeHeaderTitle,
          telegramButtonLabel,
          showTelegramButton,
          publicAdminContactEmail,
          assistantEnabled,
          assistantTitle,
          assistantSubtitle,
          commentsEnabled,
          notificationsEnabled,
          announcementBannerEnabled,
          betSlipEnabled,
          maintenanceMode,
          maintenanceMessage,
        }),
        fetch('/api/admin/runtime-config', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
            'X-Admin-Session': adminToken,
          },
          body: JSON.stringify({ assistantEnabled }),
        }),
      ]);
      await refreshPublicConfig();
      setNotice('Live site branding and feature controls updated everywhere.');
    } catch (err: any) {
      setError(err?.message || 'Could not save site content.');
    } finally {
      setSavingCms(false);
    }
  };

  const handleUploadWelcomePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setError('Portrait image must be under 4 MB.');
      return;
    }

    setUploadingPhoto(true);
    setError(null);
    setNotice(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read selected image file.'));
        reader.readAsDataURL(file);
      });

      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/welcome-image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          'X-Admin-Session': adminToken,
        },
        body: JSON.stringify({ dataUrl }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Failed to upload portrait.');
      setHasWelcomeImage(true);
      setWelcomeImageEnabled(true);
      setImgVersion(String(data?.updatedAt || Date.now()));
      await refreshPublicConfig();
      setNotice('Home screen circular Welcome portrait uploaded and activated.');
    } catch (err: any) {
      setError(err?.message || 'Could not upload portrait image.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleDeleteWelcomePhoto = async () => {
    setUploadingPhoto(true);
    setError(null);
    setNotice(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/welcome-image', {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'X-Admin-Session': adminToken,
        },
      });
      if (!res.ok) throw new Error('Could not delete portrait image.');
      setHasWelcomeImage(false);
      await refreshPublicConfig();
      setNotice('Custom Welcome portrait removed (showing gold default emblem).');
    } catch (err: any) {
      setError(err?.message || 'Failed to remove portrait.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveRuntimeConfig = async () => {
    setSavingRuntime(true);
    setError(null);
    setNotice(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/runtime-config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          'X-Admin-Session': adminToken,
        },
        body: JSON.stringify({
          assistantEnabled,
          assistantSystemNotes,
          assistantQuickPrompts: quickPrompts,
          disabledLeagues,
          welcomeImageEnabled,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not update server controls.');
      await refreshPublicConfig();
      setNotice('AI assistant instructions, quick prompts, and league filters saved.');
    } catch (err: any) {
      setError(err?.message || 'Failed to save runtime settings.');
    } finally {
      setSavingRuntime(false);
    }
  };

  const handleSaveCard = async (cardId: string) => {
    const draft = cardDrafts[cardId];
    if (!draft) return;
    setSavingCardId(cardId);
    setError(null);
    setNotice(null);
    try {
      await adminSaveHomeCard({ id: cardId, ...draft });
      await Promise.all([loadCardsAndFaqs(), refreshPublicConfig()]);
      setNotice(`Saved Home card "${draft.title}".`);
    } catch (err: any) {
      setError(err?.message || 'Could not save Home card.');
    } finally {
      setSavingCardId(null);
    }
  };

  const handleResetCard = async (cardId: string) => {
    setSavingCardId(cardId);
    setError(null);
    setNotice(null);
    try {
      await adminDeleteHomeCard(cardId);
      await Promise.all([loadCardsAndFaqs(), refreshPublicConfig()]);
      setNotice('Restored Home card to default settings.');
    } catch (err: any) {
      setError(err?.message || 'Could not reset Home card.');
    } finally {
      setSavingCardId(null);
    }
  };

  const handleCreateFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFaqQ.trim() || !newFaqA.trim()) return;
    setSavingFaq(true);
    setError(null);
    setNotice(null);
    try {
      await adminSaveFaq({
        question: newFaqQ,
        answer: newFaqA,
        sortOrder: Number(newFaqOrder) || 10,
        visible: true,
      });
      setNewFaqQ('');
      setNewFaqA('');
      await Promise.all([loadCardsAndFaqs(), refreshPublicConfig()]);
      setNotice('Published new FAQ item.');
    } catch (err: any) {
      setError(err?.message || 'Could not publish FAQ.');
    } finally {
      setSavingFaq(false);
    }
  };

  const handleSaveFaqItem = async (id: string) => {
    const d = faqDrafts[id];
    if (!d) return;
    setSavingFaq(true);
    setError(null);
    setNotice(null);
    try {
      await adminSaveFaq({
        id,
        question: d.question,
        answer: d.answer,
        sortOrder: Number(d.sortOrder) || 0,
        visible: d.visible,
      });
      await Promise.all([loadCardsAndFaqs(), refreshPublicConfig()]);
      setNotice('Saved FAQ changes.');
    } catch (err: any) {
      setError(err?.message || 'Could not update FAQ.');
    } finally {
      setSavingFaq(false);
    }
  };

  const handleDeleteFaqItem = async (id: string) => {
    setSavingFaq(true);
    setError(null);
    try {
      await adminDeleteFaq(id);
      await Promise.all([loadCardsAndFaqs(), refreshPublicConfig()]);
      setNotice('FAQ removed.');
    } catch (err: any) {
      setError(err?.message || 'Could not delete FAQ.');
    } finally {
      setSavingFaq(false);
    }
  };

  const handleImportDefaultFaqs = async () => {
    setSavingFaq(true);
    setError(null);
    setNotice(null);
    try {
      for (let i = 0; i < DEFAULT_FAQ_ITEMS.length; i += 1) {
        const item = DEFAULT_FAQ_ITEMS[i];
        await adminSaveFaq({
          question: item.question,
          answer: item.answer,
          sortOrder: (i + 1) * 10,
          visible: true,
        });
      }
      await Promise.all([loadCardsAndFaqs(), refreshPublicConfig()]);
      setNotice('Imported all default FAQ entries for editing.');
    } catch (err: any) {
      setError(err?.message || 'Could not import default FAQs.');
    } finally {
      setSavingFaq(false);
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

      {section === 'cms' ? (
        <>
          {/* Circular Welcome Portrait Manager */}
          <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
                <ImagePlus className="w-4 h-4" />
                <span>Home Screen Circular Welcome Portrait</span>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-white/85 cursor-pointer">
                <input
                  type="checkbox"
                  checked={welcomeImageEnabled}
                  onChange={(e) => setWelcomeImageEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[#DDAA18]"
                />
                <span className="font-bold">Show above WELCOME</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div className="w-20 h-20 rounded-full border-2 border-[#DDAA18] bg-white overflow-hidden flex items-center justify-center shrink-0">
                <img
                  src={
                    hasWelcomeImage
                      ? `/api/app/welcome-image?v=${encodeURIComponent(imgVersion)}`
                      : '/assets/aistudio/file_00000000a5e082118f74dfd3481aefb9_4b53ad8c.png'
                  }
                  alt="Home Welcome portrait preview"
                  className="w-full h-full object-cover object-top"
                />
              </div>

              <div className="flex-1 min-w-[200px] space-y-2">
                <p className="text-xs text-white/75 leading-relaxed">
                  Upload any PNG, JPEG, or WebP portrait photo (under 4 MB) to display inside the
                  centered circular emblem directly above "{homeHeaderTitle || 'WELCOME'}" on the
                  Home screen.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase inline-flex items-center gap-1.5 cursor-pointer">
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>{uploadingPhoto ? 'Uploading...' : 'Upload Portrait Photo'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={uploadingPhoto}
                      onChange={handleUploadWelcomePhoto}
                      className="hidden"
                    />
                  </label>
                  {hasWelcomeImage ? (
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={() => void handleDeleteWelcomePhoto()}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-red-950/60 border border-red-500/60 text-red-300 font-bold text-xs uppercase inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove Photo</span>
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          </div>

          {/* Live App Branding, Feature Toggles & Maintenance Mode */}
          <form
            onSubmit={handleSaveSiteContent}
            className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 space-y-3"
          >
            <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
              <Sliders className="w-4 h-4" />
              <span>App Branding, Feature Switches & Maintenance</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                  Brand Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/45 text-white text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                  Home Hero Title
                </label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={homeHeaderTitle}
                  onChange={(e) => setHomeHeaderTitle(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/45 text-white text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                  Floating Telegram Button Label
                </label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={telegramButtonLabel}
                  onChange={(e) => setTelegramButtonLabel(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/45 text-white text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                  Public Admin Contact Email
                </label>
                <input
                  type="email"
                  required
                  maxLength={254}
                  value={publicAdminContactEmail}
                  onChange={(e) => setPublicAdminContactEmail(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/45 text-white text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                  Assistant Page Headline
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={assistantTitle}
                  onChange={(e) => setAssistantTitle(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/45 text-white text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                  Assistant Page Subtitle
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={assistantSubtitle}
                  onChange={(e) => setAssistantSubtitle(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/45 text-white text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 text-xs">
              {[
                { label: 'Show Telegram Button', val: showTelegramButton, set: setShowTelegramButton },
                { label: 'Football Assistant On', val: assistantEnabled, set: setAssistantEnabled },
                { label: 'Public Comments On', val: commentsEnabled, set: setCommentsEnabled },
                { label: 'Notification Bell On', val: notificationsEnabled, set: setNotificationsEnabled },
                {
                  label: 'Announcement Banners On',
                  val: announcementBannerEnabled,
                  set: setAnnouncementBannerEnabled,
                },
                { label: 'Custom Bet Slip On', val: betSlipEnabled, set: setBetSlipEnabled },
              ].map((sw) => (
                <label
                  key={sw.label}
                  className="flex items-center gap-2 bg-[#080808] border border-white/15 rounded-xl px-3 py-2 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={sw.val}
                    onChange={(e) => sw.set(e.target.checked)}
                    className="w-4 h-4 accent-[#DDAA18]"
                  />
                  <span className="text-white/90 font-semibold">{sw.label}</span>
                </label>
              ))}
            </div>

            <div className="bg-[#080808] border border-amber-500/40 rounded-xl p-3 space-y-2">
              <label className="inline-flex items-center gap-2 text-xs text-amber-300 font-extrabold cursor-pointer">
                <input
                  type="checkbox"
                  checked={maintenanceMode}
                  onChange={(e) => setMaintenanceMode(e.target.checked)}
                  className="w-4 h-4 accent-amber-500"
                />
                <span>Enable Maintenance Mode (pauses public app for regular visitors)</span>
              </label>
              {maintenanceMode ? (
                <textarea
                  rows={2}
                  maxLength={400}
                  value={maintenanceMessage}
                  onChange={(e) => setMaintenanceMessage(e.target.value)}
                  placeholder="Maintenance message shown to visitors..."
                  className="w-full px-3 py-2 rounded-lg bg-[#292929] border border-amber-500/40 text-white text-xs"
                />
              ) : null}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingCms}
                className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingCms ? 'Saving...' : 'Save Branding & Switches'}</span>
              </button>
            </div>
          </form>

          {/* AI Assistant Instructions, Quick Prompts & League Visibility */}
          <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
              <Bot className="w-4 h-4" />
              <span>AI Assistant Brain & League Filters</span>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#DDAA18] mb-1">
                Custom Admin Instructions for AI Assistant
              </label>
              <textarea
                rows={3}
                maxLength={2000}
                value={assistantSystemNotes}
                onChange={(e) => setAssistantSystemNotes(e.target.value)}
                placeholder="Optional custom instructions appended to the AI assistant prompt (e.g., today's promos, VIP guidance, tone notes)..."
                className="w-full px-3 py-2 rounded-xl bg-[#080808] border border-[#DDAA18]/45 text-white text-xs"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-[11px] font-bold text-[#DDAA18]">
                Quick Prompt Suggestions ({quickPrompts.length}/8)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {quickPrompts.map((p, idx) => (
                  <span
                    key={`${idx}-${p}`}
                    className="inline-flex items-center gap-1.5 bg-[#080808] border border-white/20 rounded-full px-3 py-1 text-[11px] text-white"
                  >
                    <span>{p}</span>
                    <button
                      type="button"
                      aria-label={`Remove prompt ${p}`}
                      onClick={() =>
                        setQuickPrompts((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-red-300 hover:text-red-200 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
              {quickPrompts.length < 8 ? (
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={140}
                    value={newPromptInput}
                    onChange={(e) => setNewPromptInput(e.target.value)}
                    placeholder="Add a quick prompt button..."
                    className="flex-1 min-h-[36px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18]/40 text-white text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const clean = newPromptInput.trim();
                      if (!clean) return;
                      setQuickPrompts((prev) => [...prev, clean].slice(0, 8));
                      setNewPromptInput('');
                    }}
                    className="min-h-[36px] px-3 rounded-xl bg-[#080808] border border-[#DDAA18] text-[#DDAA18] text-xs font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </div>
              ) : null}
            </div>

            <div className="space-y-2 pt-1">
              <label className="block text-[11px] font-bold text-[#DDAA18]">
                Active Leagues Shown in App
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-xs">
                {SUPPORTED_LEAGUES.map((lg) => {
                  const enabled = !disabledLeagues.includes(lg.code);
                  return (
                    <label
                      key={lg.code}
                      className="flex items-center gap-2 bg-[#080808] border border-white/15 rounded-xl px-2.5 py-1.5 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setDisabledLeagues((prev) => prev.filter((c) => c !== lg.code));
                          } else {
                            setDisabledLeagues((prev) =>
                              prev.includes(lg.code) ? prev : [...prev, lg.code],
                            );
                          }
                        }}
                        className="w-3.5 h-3.5 accent-[#DDAA18]"
                      />
                      <span className="text-white/90 truncate">{lg.shortName}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                disabled={savingRuntime}
                onClick={() => void handleSaveRuntimeConfig()}
                className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingRuntime ? 'Saving...' : 'Save Portrait, AI & League Settings'}</span>
              </button>
            </div>
          </div>
        </>
      ) : (
        <>
          {/* Home Cards & Section Headings Editor */}
          <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
              <LayoutGrid className="w-4 h-4" />
              <span>Home Screen Cards & Section Labels</span>
            </div>

            <div className="space-y-3">
              {HOME_SECTIONS.flatMap((sec) => sec.cards).map((base) => {
                const draft = cardDrafts[base.id];
                if (!draft) return null;
                const hasOverride = Boolean(homeCardsMap[base.id]);
                const busy = savingCardId === base.id;

                return (
                  <div
                    key={base.id}
                    className="bg-[#080808] border border-white/15 rounded-xl p-3 space-y-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[#DDAA18] font-extrabold uppercase">
                        Card ID: {base.id}
                      </span>
                      <label className="inline-flex items-center gap-2 text-white/90 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.visible}
                          onChange={(e) =>
                            setCardDrafts((prev) => ({
                              ...prev,
                              [base.id]: { ...draft, visible: e.target.checked },
                            }))
                          }
                          className="w-4 h-4 accent-[#DDAA18]"
                        />
                        <span className="font-bold">Visible on Home Screen</span>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        maxLength={80}
                        value={draft.sectionTitle}
                        onChange={(e) =>
                          setCardDrafts((prev) => ({
                            ...prev,
                            [base.id]: { ...draft, sectionTitle: e.target.value },
                          }))
                        }
                        placeholder="Section heading"
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#292929] border border-white/15 text-white text-xs"
                      />
                      <input
                        type="text"
                        maxLength={80}
                        value={draft.title}
                        onChange={(e) =>
                          setCardDrafts((prev) => ({
                            ...prev,
                            [base.id]: { ...draft, title: e.target.value },
                          }))
                        }
                        placeholder="Card title"
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#292929] border border-white/15 text-white text-xs"
                      />
                      <input
                        type="text"
                        maxLength={30}
                        value={draft.badge}
                        onChange={(e) =>
                          setCardDrafts((prev) => ({
                            ...prev,
                            [base.id]: { ...draft, badge: e.target.value },
                          }))
                        }
                        placeholder="Badge (FREE / VIP)"
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#292929] border border-white/15 text-white text-xs"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <input
                        type="text"
                        maxLength={300}
                        value={draft.description}
                        onChange={(e) =>
                          setCardDrafts((prev) => ({
                            ...prev,
                            [base.id]: { ...draft, description: e.target.value },
                          }))
                        }
                        placeholder="Card description"
                        className="flex-1 min-w-[200px] min-h-[34px] px-2.5 rounded-lg bg-[#292929] border border-white/15 text-white text-xs"
                      />
                      <div className="flex items-center gap-1.5">
                        {hasOverride ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleResetCard(base.id)}
                            className="min-h-[34px] px-2.5 rounded-lg bg-[#292929] border border-white/25 text-white/80 text-[11px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reset</span>
                          </button>
                        ) : null}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSaveCard(base.id)}
                          className="min-h-[34px] px-3 rounded-lg bg-[#DDAA18] text-[#080808] text-[11px] font-extrabold uppercase inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Save className="w-3 h-3" />
                          <span>Save Card</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* FAQs Manager */}
          <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-xs uppercase tracking-wider">
                <HelpCircle className="w-4 h-4" />
                <span>Frequently Asked Questions Manager ({faqs.length})</span>
              </div>

              {faqs.length === 0 ? (
                <button
                  type="button"
                  disabled={savingFaq}
                  onClick={() => void handleImportDefaultFaqs()}
                  className="min-h-[34px] px-3 py-1 rounded-xl bg-[#080808] border border-[#DDAA18] text-[#DDAA18] text-[11px] font-extrabold uppercase cursor-pointer"
                >
                  Import Default FAQs
                </button>
              ) : null}
            </div>

            <form onSubmit={handleCreateFaq} className="bg-[#080808] border border-white/15 rounded-xl p-3 space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input
                  type="text"
                  required
                  maxLength={240}
                  value={newFaqQ}
                  onChange={(e) => setNewFaqQ(e.target.value)}
                  placeholder="New FAQ question..."
                  className="sm:col-span-3 min-h-[36px] px-3 rounded-lg bg-[#292929] border border-white/15 text-white text-xs"
                />
                <input
                  type="number"
                  min={0}
                  max={9999}
                  value={newFaqOrder}
                  onChange={(e) => setNewFaqOrder(e.target.value)}
                  placeholder="Order"
                  className="min-h-[36px] px-3 rounded-lg bg-[#292929] border border-white/15 text-white text-xs"
                />
              </div>
              <textarea
                rows={2}
                required
                maxLength={2000}
                value={newFaqA}
                onChange={(e) => setNewFaqA(e.target.value)}
                placeholder="Write the answer..."
                className="w-full px-3 py-2 rounded-lg bg-[#292929] border border-white/15 text-white text-xs"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingFaq}
                  className="min-h-[36px] px-3.5 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-[11px] uppercase inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add FAQ</span>
                </button>
              </div>
            </form>

            {faqs.length > 0 ? (
              <div className="space-y-2.5">
                {faqs.map((f) => {
                  const d = faqDrafts[f.id] || {
                    question: f.question,
                    answer: f.answer,
                    sortOrder: String(f.sortOrder),
                    visible: f.visible,
                  };
                  return (
                    <div
                      key={f.id}
                      className="bg-[#080808] border border-white/15 rounded-xl p-3 space-y-2 text-xs"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                        <input
                          type="text"
                          maxLength={240}
                          value={d.question}
                          onChange={(e) =>
                            setFaqDrafts((prev) => ({
                              ...prev,
                              [f.id]: { ...d, question: e.target.value },
                            }))
                          }
                          className="sm:col-span-3 min-h-[34px] px-2.5 rounded-lg bg-[#292929] border border-white/15 text-white text-xs font-bold"
                        />
                        <input
                          type="number"
                          min={0}
                          max={9999}
                          value={d.sortOrder}
                          onChange={(e) =>
                            setFaqDrafts((prev) => ({
                              ...prev,
                              [f.id]: { ...d, sortOrder: e.target.value },
                            }))
                          }
                          className="min-h-[34px] px-2.5 rounded-lg bg-[#292929] border border-white/15 text-white text-xs"
                        />
                      </div>
                      <textarea
                        rows={2}
                        maxLength={2000}
                        value={d.answer}
                        onChange={(e) =>
                          setFaqDrafts((prev) => ({
                            ...prev,
                            [f.id]: { ...d, answer: e.target.value },
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#292929] border border-white/15 text-white text-xs"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-2 text-white/85 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={d.visible}
                            onChange={(e) =>
                              setFaqDrafts((prev) => ({
                                ...prev,
                                [f.id]: { ...d, visible: e.target.checked },
                              }))
                            }
                            className="w-4 h-4 accent-[#DDAA18]"
                          />
                          <span>Visible on FAQ page</span>
                        </label>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={savingFaq}
                            onClick={() => void handleSaveFaqItem(f.id)}
                            className="min-h-[32px] px-3 rounded-lg bg-[#DDAA18] text-[#080808] font-extrabold text-[11px] uppercase inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Save className="w-3 h-3" />
                            <span>Save</span>
                          </button>
                          <button
                            type="button"
                            disabled={savingFaq}
                            onClick={() => void handleDeleteFaqItem(f.id)}
                            className="min-h-[32px] px-2.5 rounded-lg bg-red-950/60 border border-red-500/60 text-red-300 font-bold text-[11px] uppercase inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
