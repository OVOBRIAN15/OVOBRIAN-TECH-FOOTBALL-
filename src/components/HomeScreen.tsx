import { useMemo } from 'react';
import { useAppPublicConfig } from '../context/AppPublicConfigContext';
import { HOME_SECTIONS } from '../data/homeSections';
import type { HomeCardItem, PageRoute } from '../types/football';
import { FeatureCard } from './FeatureCard';
import { GlobalAnnouncementsBanner } from './GlobalAnnouncementsBanner';
import { SectionHeading } from './SectionHeading';

interface HomeScreenProps {
  onNavigate: (route: PageRoute) => void;
}

export function HomeScreen({ onNavigate }: HomeScreenProps) {
  const { homeCardConfigs } = useAppPublicConfig();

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
    <main className="max-w-5xl mx-auto px-3.5 sm:px-6 pt-3 pb-28 space-y-6 sm:space-y-8">
      <GlobalAnnouncementsBanner />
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
