import { useEffect, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Download,
  MessageCircle,
  MessageSquarePlus,
  Phone,
  RefreshCw,
  Send,
  Smartphone,
} from 'lucide-react';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { SectionHeading } from '../components/SectionHeading';
import { APP_CONFIG } from '../config/appConfig';
import { useAppPublicConfig } from '../context/AppPublicConfigContext';
import { useGoalAlerts } from '../context/GoalAlertContext';
import type { PageRoute } from '../types/football';
import {
  fetchLatestGitHubRelease,
  isNewerVersion,
  type ReleaseInfo,
} from '../utils/appUpdateChecker';

interface AppDownloadsSupportPageProps {
  onNavigate?: (route: PageRoute) => void;
}

export function AppDownloadsSupportPage({
  onNavigate,
}: AppDownloadsSupportPageProps) {
  const { settings, siteContent } = useAppPublicConfig();
  const { nativePushStatus, nativePushDetail, requestNativeAndroidPush } = useGoalAlerts();
  const [updateCheckStatus, setUpdateCheckStatus] = useState<
    'idle' | 'checking' | 'latest' | 'available' | 'error'
  >('idle');
  const [latestRelease, setLatestRelease] = useState<ReleaseInfo | null>(null);
  const [availableUpdate, setAvailableUpdate] = useState<ReleaseInfo | null>(
    null,
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchLatestGitHubRelease({ signal: controller.signal })
      .then((info) => {
        if (!info) return;
        setLatestRelease(info);
        if (isNewerVersion(info.version, APP_CONFIG.appVersion)) {
          setAvailableUpdate(info);
          setUpdateCheckStatus('available');
        }
      })
      .catch(() => {
        // Fallback to APP_CONFIG.apkLatestDownloadUrl silently
      });
    return () => controller.abort();
  }, []);

  const handleCheckForUpdates = async () => {
    setUpdateCheckStatus('checking');
    try {
      const info = await fetchLatestGitHubRelease({ bypassCache: true });
      if (!info) {
        setUpdateCheckStatus('error');
        return;
      }
      if (isNewerVersion(info.version, APP_CONFIG.appVersion)) {
        setAvailableUpdate(info);
        setUpdateCheckStatus('available');
      } else {
        setAvailableUpdate(null);
        setUpdateCheckStatus('latest');
      }
    } catch {
      setUpdateCheckStatus('error');
    }
  };

  return (
    <div className="space-y-4">
      <SectionHeading title="APP & SUPPORT" />

      <section className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Smartphone className="w-4 h-4 text-[#DDAA18] shrink-0" />
            <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[#DDAA18] truncate">
              Install &amp; Updates
            </h2>
          </div>
          <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-[#080808] border border-[#DDAA18]/50 text-[#DDAA18] shrink-0 tabular-nums">
            v{APP_CONFIG.appVersion}
          </span>
        </div>

        <div className="space-y-2.5">
          <PWAInstallButton fullWidth />

          <a
            href={latestRelease?.downloadUrl || APP_CONFIG.apkLatestDownloadUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[48px] px-3 sm:px-4 py-2.5 rounded-xl flex items-center justify-between gap-2 bg-[#141414] border border-[#DDAA18]/65 hover:border-[#DDAA18] hover:bg-[#1e1e1e] text-[#DDAA18] font-extrabold text-[11px] sm:text-sm uppercase tracking-wide transition-colors"
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <Download className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap">Download Android APK</span>
            </span>
            <span className="text-[10px] sm:text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-[#DDAA18]/15 border border-[#DDAA18]/40 text-[#DDAA18] shrink-0 tabular-nums">
              v{latestRelease?.version || APP_CONFIG.appVersion}
            </span>
          </a>

          {updateCheckStatus === 'available' && availableUpdate ? (
            <a
              href={availableUpdate.downloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl flex items-center justify-between gap-2 bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase tracking-wider hover:brightness-110 transition"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Update Ready · v{availableUpdate.version}</span>
              </span>
              <span className="shrink-0">
                {availableUpdate.sizeLabel || 'Download'}
              </span>
            </a>
          ) : (
            <button
              type="button"
              disabled={updateCheckStatus === 'checking'}
              onClick={() => void handleCheckForUpdates()}
              className="w-full min-h-[44px] px-4 py-2 rounded-xl flex items-center justify-center gap-2 bg-[#141414] border border-white/15 hover:border-[#DDAA18]/60 text-white/85 hover:text-[#DDAA18] font-bold text-xs uppercase tracking-wider transition cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`w-4 h-4 shrink-0 ${
                  updateCheckStatus === 'checking' ? 'animate-spin' : ''
                }`}
              />
              <span>
                {updateCheckStatus === 'checking'
                  ? 'Checking GitHub...'
                  : updateCheckStatus === 'latest'
                    ? `Up to date (v${APP_CONFIG.appVersion})`
                    : updateCheckStatus === 'error'
                      ? 'Could not check — Retry'
                      : 'Check for Updates'}
              </span>
            </button>
          )}
          {nativePushStatus !== 'web' ? (
            <div className="bg-[#141414] border border-[#42B874]/45 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-extrabold text-[#42B874] uppercase inline-flex items-center gap-1.5">
                  <BellRing className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Android Goal Push:{' '}
                    {nativePushStatus === 'registered'
                      ? 'Active'
                      : nativePushStatus === 'registering'
                        ? 'Connecting...'
                        : 'Needs Setup'}
                  </span>
                </p>
                {nativePushDetail ? (
                  <p className="text-[10px] text-white/65 leading-snug mt-0.5">
                    {nativePushDetail}
                  </p>
                ) : null}
              </div>
              {nativePushStatus !== 'registered' && nativePushStatus !== 'registering' ? (
                <button
                  type="button"
                  onClick={() => void requestNativeAndroidPush()}
                  className="px-2.5 py-1 rounded-lg bg-[#DDAA18] text-[#080808] text-[10px] font-extrabold uppercase shrink-0 cursor-pointer"
                >
                  Enable
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>

      <section className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl p-4 space-y-3">
        <div className="flex items-center gap-2">
          <MessageCircle className="w-4 h-4 text-[#42B874] shrink-0" />
          <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[#DDAA18]">
            Assistance Desk
          </h2>
        </div>

        <div className="bg-[#141414] border border-[#DDAA18]/40 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-extrabold text-[#DDAA18] uppercase tracking-wider">
              Call or WhatsApp
            </p>
            <a
              href={`tel:${APP_CONFIG.supportPhone}`}
              className="text-sm font-extrabold text-white hover:text-[#DDAA18] tabular-nums inline-flex items-center gap-1.5 mt-0.5"
            >
              <Phone className="w-3.5 h-3.5 text-[#42B874]" />
              <span>{APP_CONFIG.supportPhone}</span>
            </a>
          </div>
          <a
            href={APP_CONFIG.supportWhatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="WhatsApp Assistance"
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#42B874] text-[#080808] font-extrabold text-xs uppercase inline-flex items-center gap-1.5 shrink-0 hover:brightness-105 transition"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Chat</span>
          </a>
        </div>

        {siteContent.showTelegramButton ? (
          <a
            href={settings.telegramUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[48px] px-4 py-2.5 rounded-xl flex items-center justify-center gap-2.5 text-white font-extrabold text-xs sm:text-sm tracking-wider uppercase bg-gradient-to-r from-[#42B874] via-[#8CB53F] to-[#DDAA18] hover:brightness-105 transition"
          >
            <Send className="w-4 h-4" />
            <span>{siteContent.telegramButtonLabel}</span>
          </a>
        ) : null}

        {onNavigate ? (
          <button
            type="button"
            onClick={() => onNavigate('feedback')}
            className="w-full min-h-[42px] px-4 py-2 rounded-xl flex items-center justify-center gap-2 bg-[#141414] border border-white/15 hover:border-[#DDAA18]/60 text-white/85 hover:text-[#DDAA18] font-bold text-xs uppercase tracking-wider transition cursor-pointer"
          >
            <MessageSquarePlus className="w-4 h-4" />
            <span>Open Feedback &amp; Support</span>
          </button>
        ) : null}
      </section>
    </div>
  );
}
