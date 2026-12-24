import { useEffect, useState } from 'react';
import { Download, Sparkles, X } from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import {
  dismissUpdateVersion,
  fetchLatestGitHubRelease,
  isNewerVersion,
  readCachedRelease,
  readDismissedUpdateVersion,
  type ReleaseInfo,
} from '../utils/appUpdateChecker';

export function AppUpdateBanner() {
  const [update, setUpdate] = useState<ReleaseInfo | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let active = true;
    const dismissedVersion = readDismissedUpdateVersion();

    const applyIfNewer = (info: ReleaseInfo | null) => {
      if (!active || !info) return;
      if (!isNewerVersion(info.version, APP_CONFIG.appVersion)) return;
      if (dismissedVersion === info.version) return;
      setUpdate(info);
    };

    const cached = readCachedRelease();
    if (cached) {
      applyIfNewer(cached);
      return () => {
        active = false;
      };
    }

    const controller = new AbortController();
    const runCheck = (bypassCache = false) => {
      void fetchLatestGitHubRelease({ bypassCache, signal: controller.signal })
        .then(applyIfNewer)
        .catch(() => {
          // Silently ignore offline / rate-limit errors.
        });
    };

    const timer = window.setTimeout(() => runCheck(false), 1800);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        runCheck(false);
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      controller.abort();
    };
  }, []);

  if (!update || dismissed) return null;

  const handleDismiss = () => {
    setDismissed(true);
    dismissUpdateVersion(update.version);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 z-[55] w-[calc(100%-1.5rem)] max-w-md bg-[#141414] border-2 border-[#DDAA18] rounded-2xl p-3.5 shadow-2xl"
    >
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-[#DDAA18] flex items-center justify-center shrink-0">
          <Sparkles className="w-5 h-5 text-[#080808]" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#DDAA18] truncate">
              New Update Available · v{update.version}
            </p>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Dismiss update notification"
              className="min-w-[28px] min-h-[28px] rounded-lg flex items-center justify-center text-white/60 hover:text-white cursor-pointer shrink-0 -mr-1 -mt-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-xs text-white/85 leading-snug">
            {update.summary ||
              `You're on v${APP_CONFIG.appVersion}. Download the latest Android APK${update.sizeLabel ? ` (${update.sizeLabel})` : ''} for new features and fixes.`}
          </p>
          <div className="flex items-center gap-2 pt-1.5">
            <a
              href={update.downloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-[11px] uppercase tracking-wider inline-flex items-center gap-1.5 hover:brightness-110 transition"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>
                Update APK{update.sizeLabel ? ` (${update.sizeLabel})` : ''}
              </span>
            </a>
            <button
              type="button"
              onClick={handleDismiss}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#292929] border border-white/15 text-white/80 hover:text-white font-bold text-[11px] uppercase cursor-pointer transition"
            >
              Later
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
