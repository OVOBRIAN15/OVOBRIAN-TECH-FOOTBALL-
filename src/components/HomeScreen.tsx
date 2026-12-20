import { useEffect, useMemo, useState } from 'react';
import { BellRing, User, X } from 'lucide-react';
import { useAppPublicConfig } from '../context/AppPublicConfigContext';
import { HOME_SECTIONS } from '../data/homeSections';
import type { HomeCardItem, PageRoute } from '../types/football';
import { FeatureCard } from './FeatureCard';
import { GlobalAnnouncementsBanner } from './GlobalAnnouncementsBanner';
import { SectionHeading } from './SectionHeading';

interface HomeScreenProps {
  onNavigate: (route: PageRoute) => void;
}

const DEFAULT_WELCOME_PORTRAIT =
  '/assets/aistudio/file_00000000a5e082118f74dfd3481aefb9_4b53ad8c.png';
const PUSH_PROMPT_DISMISSED_KEY = 'ovobrian_push_prompt_dismissed_v1';

export function HomeScreen({ onNavigate }: HomeScreenProps) {
  const {
    homeCardConfigs,
    siteContent,
    runtimeConfig,
    pushSupported,
    pushSubscribed,
    pushBusy,
    enableAutomaticPushPopups,
  } = useAppPublicConfig();
  const [imgFailed, setImgFailed] = useState(false);
  const [pushBannerDismissed, setPushBannerDismissed] = useState(() => {
    try {
      return localStorage.getItem(PUSH_PROMPT_DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [pushBannerFeedback, setPushBannerFeedback] = useState<string | null>(null);

  useEffect(() => {
    setImgFailed(false);
  }, [runtimeConfig.welcomeImageVersion, runtimeConfig.hasWelcomeImage]);

  const welcomeSrc = imgFailed
    ? null
    : runtimeConfig.hasWelcomeImage
      ? `/api/app/welcome-image?v=${encodeURIComponent(runtimeConfig.welcomeImageVersion || '1')}`
      : DEFAULT_WELCOME_PORTRAIT;

  const showPushOptIn =
    pushSupported &&
    !pushSubscribed &&
    !pushBannerDismissed &&
    typeof window !== 'undefined' &&
    'Notification' in window &&
    window.Notification.permission === 'default';

  const handleEnableHomePush = async () => {
    const res = await enableAutomaticPushPopups();
    if (res === 'subscribed') {
      setPushBannerFeedback('Daily screen pop-ups active — even when the app is closed!');
    } else if (res === 'permission_denied') {
      setPushBannerDismissed(true);
    }
  };

  const handleDismissHomePush = () => {
    setPushBannerDismissed(true);
    try {
      localStorage.setItem(PUSH_PROMPT_DISMISSED_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  };

  const resolvedSections = useMemo(() => {
    const configById = new Map(homeCardConfigs.map((c) => [c.id, c]));
    return HOME_SECTIONS.map((section) => {
      const cards: HomeCardItem[] = [];
      let overriddenSectionTitle = section.title;

      for (const baseCard of section.cards) {
        const ov = configById.get(baseCard.id);
        if (ov) {
          if (!ov.visible) continue;
          if (ov.sectionTitle) overriddenSectionTitle = ov.sectionTitle;
          cards.push({
            ...baseCard,
            title: ov.title || baseCard.title,
            badge: ov.badge || baseCard.badge,
            description: ov.description || baseCard.description,
            section: ov.sectionTitle || baseCard.section,
          });
        } else {
          cards.push(baseCard);
        }
      }

      return {
        ...section,
        title: overriddenSectionTitle,
        cards,
      };
    }).filter((sec) => sec.cards.length > 0);
  }, [homeCardConfigs]);

  return (
    <main className="max-w-5xl w-full mx-auto px-3.5 sm:px-6 pt-3 pb-36 md:pb-28 space-y-6 sm:space-y-8">
      <div className="flex flex-col items-center justify-center pt-1 pb-0.5">
        {runtimeConfig.welcomeImageEnabled ? (
          <div className="w-[74px] h-[74px] sm:w-[84px] sm:h-[84px] rounded-full border-2 border-[#DDAA18] ring-4 ring-[#DDAA18]/15 bg-white overflow-hidden flex items-center justify-center shadow-[0_6px_22px_rgba(221,170,24,0.24)] mb-2.5">
            {welcomeSrc ? (
              <img
                src={welcomeSrc}
                alt={siteContent.brandName}
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover object-top"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-gradient-to-b from-[#292929] to-[#111111]">
                <User className="w-8 h-8 sm:w-9 sm:h-9 text-[#DDAA18]" />
              </div>
            )}
          </div>
        ) : null}

        <h1 className="text-[#DDAA18] font-extrabold text-base sm:text-2xl tracking-[0.14em] sm:tracking-[0.24em] leading-snug uppercase text-center text-balance px-2 max-w-full">
          {siteContent.homeHeaderTitle}
        </h1>
      </div>

      <GlobalAnnouncementsBanner />

      {showPushOptIn || pushBannerFeedback ? (
        <div className="bg-[#181818] border border-[#DDAA18]/60 rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#DDAA18]/15 border border-[#DDAA18]/40 flex items-center justify-center shrink-0">
              <BellRing className="w-4 h-4 text-[#DDAA18]" />
            </div>
            <p className="text-xs text-white/90 leading-snug">
              {pushBannerFeedback ? (
                <span className="text-[#42B874] font-bold">{pushBannerFeedback}</span>
              ) : (
                <>
                  <span className="text-[#DDAA18] font-extrabold">Daily Pop-Up Alerts:</span>{' '}
                  Get automatic daily prediction results on your screen even when the app is closed.
                </>
              )}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {!pushBannerFeedback ? (
              <button
                type="button"
                disabled={pushBusy}
                onClick={() => void handleEnableHomePush()}
                className="px-3 py-1.5 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-[11px] uppercase cursor-pointer disabled:opacity-60"
              >
                {pushBusy ? '...' : 'Turn On'}
              </button>
            ) : null}
            <button
              type="button"
              onClick={handleDismissHomePush}
              aria-label="Dismiss pop-up notification prompt"
              className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-white/60 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : null}

      {resolvedSections.map((section) => (
        <section key={section.id} aria-labelledby={`section-${section.id}`}>
          <div id={`section-${section.id}`}>
            <SectionHeading title={section.title} />
          </div>
          <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
            {section.cards.map((card, index) => {
              const isCenteredLoneFourth =
                section.cards.length === 4 && index === 3 ? 'col-start-2' : '';
              return (
                <FeatureCard
                  key={card.id}
                  item={card}
                  onSelect={onNavigate}
                  className={isCenteredLoneFourth}
                />
              );
            })}
          </div>
        </section>
      ))}
    </main>
  );
}
