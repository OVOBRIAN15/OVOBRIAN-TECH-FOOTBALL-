import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  fullWidth?: boolean;
  isGreenHeader?: boolean;
}

export function PWAInstallButton({
  compact = false,
  fullWidth = false,
  isGreenHeader = false,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        aria-label="Install OVOBRIAN TECH FOOTBALL app for offline access"
        className={`${fullWidth ? 'w-full justify-center' : ''} min-h-[36px] min-w-[36px] ${
          compact ? 'px-2 sm:px-2.5' : 'px-2.5'
        } py-1.5 rounded-xl font-extrabold text-[11px] uppercase tracking-wider inline-flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0 ${
          isGreenHeader
            ? 'bg-[#080808] text-[#DDAA18] border border-[#DDAA18]/70 hover:brightness-110'
            : 'bg-[#DDAA18] text-[#080808] hover:brightness-110'
        }`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className={compact ? 'hidden sm:inline' : ''}>
          {compact ? 'Install' : 'Install App'}
        </span>
      </button>
    );
  }

  const handleOpenGuide = () => setShowGuide(true);

  return (
    <>
      <button
        type="button"
        onClick={handleOpenGuide}
        aria-label="How to save app for offline use"
        className={`${fullWidth ? 'w-full justify-center' : ''} min-h-[36px] min-w-[36px] ${
          compact ? 'px-2 sm:px-2.5' : 'px-2.5'
        } py-1.5 rounded-xl font-extrabold text-[11px] uppercase tracking-wider inline-flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0 ${
          isGreenHeader
            ? 'bg-[#080808]/85 text-white border border-white/30 hover:bg-[#080808]'
            : 'bg-[#292929] text-[#DDAA18] border border-[#DDAA18]/45 hover:border-[#DDAA18]'
        }`}
      >
        <Smartphone className="w-3.5 h-3.5 shrink-0" />
        <span className={compact ? 'hidden sm:inline' : ''}>
          {compact ? 'Offline' : isIOS ? 'Install on iPhone' : 'Save Offline App'}
        </span>
      </button>

      {showGuide ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Install Offline App"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#161616] border-[1.5px] border-[#DDAA18] p-5 shadow-2xl space-y-3.5 text-left">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[#DDAA18] font-extrabold text-sm uppercase tracking-wider">
                <Smartphone className="w-4 h-4" />
                <span>Open App Offline Anytime</span>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-white/70 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="bg-[#080808] border border-white/10 rounded-xl p-3.5 text-xs text-white/85 space-y-2 leading-relaxed">
                <p>
                  1. Tap the <strong className="text-[#DDAA18]">Share</strong> icon in Safari at the bottom of your screen.
                </p>
                <p>
                  2. Scroll down and tap <strong className="text-[#DDAA18]">Add to Home Screen</strong>.
                </p>
                <p className="text-[#42B874] font-semibold">
                  Once added, OVOBRIAN FC opens from your phone even without Internet using your cached matches and daily reports.
                </p>
              </div>
            ) : (
              <div className="bg-[#080808] border border-white/10 rounded-xl p-3.5 text-xs text-white/85 space-y-2 leading-relaxed">
                <p>
                  1. Open your browser menu (<strong className="text-[#DDAA18]">⋮</strong>) and tap{' '}
                  <strong className="text-[#DDAA18]">Install app</strong> or{' '}
                  <strong className="text-[#DDAA18]">Add to Home screen</strong>.
                </p>
                <p className="text-[#42B874] font-semibold">
                  Offline caching is active right now — previously loaded tips, daily performance recaps, and FAQs stay readable with zero data connection.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[42px] rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase tracking-wider cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
