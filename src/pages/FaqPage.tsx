import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { SectionHeading } from '../components/SectionHeading';
import { useAppPublicConfig } from '../context/AppPublicConfigContext';

export interface FaqItem {
  question: string;
  answer: string;
}

export const DEFAULT_FAQ_ITEMS: FaqItem[] = [
  {
    question: 'What is OVOBRIAN TECH FOOTBALL?',
    answer:
      'OVOBRIAN TECH FOOTBALL is a mobile-first football intelligence and match data platform. It brings together upcoming fixtures, verified match results, statistical previews, club performance trends, head-to-head history, and live league standings in one streamlined interface.',
  },
  {
    question: 'Where does the football match and statistical data come from?',
    answer:
      'All fixtures, live scoreboards, standings, boxscore metrics, and club schedules are fetched directly from real football data feeds across major competitions including the Premier League, La Liga, Serie A, Bundesliga, Ligue 1, and UEFA Champions League.',
  },
  {
    question: 'Does Featured Match Analysis provide betting tips or odds?',
    answer:
      'No. Featured Match Analysis focuses strictly on football data—such as league rank, recent five-match form, scoring rate, defensive solidity, and goal difference—without betting recommendations or gambling advice.',
  },
  {
    question: 'What does Winning History display?',
    answer:
      'Winning History is an archive of verified recent match results and final scorelines across supported competitions. You can tap any completed fixture to inspect full match statistics such as possession, shots on target, corners, and goal timelines.',
  },
  {
    question: 'How do Team Comparison and Match History work?',
    answer:
      'In Team Comparison, select any competition and two clubs to compare league rank, points per game, win rate, goals scored, and goals conceded side by side. In Match History, you can inspect previous meetings and recent schedules between selected clubs.',
  },
  {
    question: 'How do I join the Telegram community?',
    answer:
      'Tap the floating JOIN TELEGRAM button at the bottom of the screen or open the side navigation menu to reach our official Telegram channel for matchday updates and football analysis alerts.',
  },
];

export function FaqPage() {
  const { faqs } = useAppPublicConfig();
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const items: Array<{ id: string; question: string; answer: string }> =
    faqs.length > 0
      ? faqs.map((f) => ({ id: f.id, question: f.question, answer: f.answer }))
      : DEFAULT_FAQ_ITEMS.map((f, idx) => ({ id: `def-${idx}`, ...f }));

  return (
    <div className="space-y-5">
      <SectionHeading title="FREQUENTLY ASKED QUESTIONS" />

      <div className="space-y-3">
        {items.map((item, idx) => {
          const isOpen = openIndex === idx;
          return (
            <div
              key={item.id}
              className="bg-[#292929] border-[1.5px] border-[#DDAA18]/75 rounded-2xl overflow-hidden"
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenIndex(isOpen ? null : idx)}
                className="w-full min-h-[54px] px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[#323232] transition-colors"
              >
                <span className="text-[#DDAA18] font-bold text-sm sm:text-base leading-snug">
                  {item.question}
                </span>
                <ChevronDown
                  className={`w-5 h-5 text-[#DDAA18] shrink-0 transition-transform duration-150 ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isOpen ? (
                <div className="px-4 pb-4 pt-1 border-t border-white/10 text-white/85 text-sm leading-relaxed whitespace-pre-wrap">
                  {item.answer}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
