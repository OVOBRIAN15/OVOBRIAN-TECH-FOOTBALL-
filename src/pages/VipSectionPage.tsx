import { ArrowLeft, Send } from 'lucide-react';
import { SectionHeading } from '../components/SectionHeading';
import { APP_CONFIG } from '../config/appConfig';

interface VipSectionPageProps {
  title: string;
  badge: string;
  onBack: () => void;
  onContact: () => void;
}

export function VipSectionPage({
  title,
  badge,
  onBack,
  onContact,
}: VipSectionPageProps) {
  return (
    <div className="space-y-5">
      <SectionHeading title={title} />

      <div className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-white font-extrabold text-base">{title}</span>
          <span className="bg-[#DDAA18] text-[#080808] font-extrabold text-[11px] uppercase tracking-wider px-3 py-0.5 rounded-full">
            {badge}
          </span>
        </div>

        <p className="text-white/80 text-sm leading-relaxed">
          This dedicated <strong className="text-[#DDAA18]">{title}</strong> page is set up and
          ready for its page-by-page content.
        </p>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#080808] border border-[#DDAA18] text-[#DDAA18] font-bold text-xs uppercase tracking-wider inline-flex items-center gap-2 hover:bg-[#1a1a1a] transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </button>

          <button
            type="button"
            onClick={onContact}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase tracking-wider inline-flex items-center gap-2 hover:brightness-110 transition cursor-pointer"
          >
            <span>Contact Us</span>
          </button>

          <a
            href={APP_CONFIG.telegramUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#42B874] text-white font-extrabold text-xs uppercase tracking-wider inline-flex items-center gap-2 hover:brightness-110 transition"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Telegram</span>
          </a>
        </div>
      </div>
    </div>
  );
}
