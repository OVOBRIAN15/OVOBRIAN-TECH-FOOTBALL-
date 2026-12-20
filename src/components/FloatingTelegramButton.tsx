import { Send } from 'lucide-react';
import { useAppPublicConfig } from '../context/AppPublicConfigContext';

export function FloatingTelegramButton() {
  const { settings, siteContent } = useAppPublicConfig();

  if (!siteContent.showTelegramButton) return null;

  return (
    <div className="fixed bottom-[68px] md:bottom-6 left-1/2 -translate-x-1/2 z-30 pointer-events-none px-4 w-full flex justify-center">
      <a
        href={settings.telegramUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={siteContent.telegramButtonLabel || 'Join Telegram channel'}
        className="pointer-events-auto inline-flex items-center justify-center gap-3 min-h-[48px] px-6 sm:px-8 py-3 rounded-2xl text-white font-extrabold text-sm sm:text-base tracking-wider uppercase shadow-[0_10px_28px_rgba(0,0,0,0.75)] active:scale-[0.97] transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white whitespace-nowrap shrink-0 bg-gradient-to-r from-[#42B874] via-[#8CB53F] to-[#DDAA18]"
      >
        <span className="w-6 h-6 rounded-full bg-white flex items-center justify-center shrink-0">
          <Send className="w-3.5 h-3.5 text-[#42B874] -translate-x-[1px] translate-y-[0.5px] fill-[#42B874]" />
        </span>
        <span>{siteContent.telegramButtonLabel}</span>
      </a>
    </div>
  );
}
