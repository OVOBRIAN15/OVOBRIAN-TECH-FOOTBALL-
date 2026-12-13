import { AlertTriangle, Megaphone, X } from 'lucide-react';
import { useAppPublicConfig } from '../context/AppPublicConfigContext';

export function GlobalAnnouncementsBanner({ compact = false }: { compact?: boolean }) {
  const { announcements, dismissedIds, dismissAnnouncement, siteContent } = useAppPublicConfig();

  if (!siteContent.announcementBannerEnabled) return null;

  const visible = announcements.filter((a) => a.active && !dismissedIds.has(a.id));
  if (visible.length === 0) return null;

  return (
    <div className={compact ? 'space-y-2 mb-3' : 'space-y-2.5'}>
      {visible.map((item) => {
        const isUrgent = item.level === 'urgent';
        const isWarning = item.level === 'warning';
        return (
          <div
            key={item.id}
            role="status"
            className={`rounded-2xl border-[1.5px] px-3.5 py-3 flex items-start justify-between gap-3 shadow-sm ${
              isUrgent
                ? 'bg-red-950/90 border-red-400 text-white'
                : isWarning
                  ? 'bg-[#292929] border-[#FFA81D] text-white'
                  : 'bg-[#292929] border-[#DDAA18] text-white'
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                  isUrgent
                    ? 'bg-red-500 text-white'
                    : isWarning
                      ? 'bg-[#FFA81D] text-[#080808]'
                      : 'bg-[#DDAA18] text-[#080808]'
                }`}
              >
                {isUrgent || isWarning ? (
                  <AlertTriangle className="w-4 h-4" />
                ) : (
                  <Megaphone className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <p
                  className={`font-extrabold text-xs uppercase tracking-wider ${
                    isUrgent
                      ? 'text-red-200'
                      : isWarning
                        ? 'text-[#FFA81D]'
                        : 'text-[#DDAA18]'
                  }`}
                >
                  {item.title}
                </p>
                <p className="text-xs text-white/90 mt-0.5 leading-relaxed whitespace-pre-wrap">
                  {item.message}
                </p>
              </div>
            </div>

            <button
              type="button"
              aria-label="Dismiss announcement"
              onClick={() => dismissAnnouncement(item.id)}
              className="min-w-[30px] min-h-[30px] rounded-lg flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
