import {
  Activity,
  BadgeCheck,
  Clock,
  Crown,
  HelpCircle,
  History,
  Lock,
  Radio,
  Send,
  Target,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import type { HomeCardItem, HomeIconKey } from '../types/football';

interface FeatureCardProps {
  item: HomeCardItem;
  onSelect: (id: HomeCardItem['id']) => void;
  className?: string;
}

function SoccerBallIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="#080808"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="w-7 h-7 sm:w-8 sm:h-8"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.5" />
      <polygon points="12 7.2 16.2 10.2 14.6 15.1 9.4 15.1 7.8 10.2" fill="#080808" />
      <line x1="12" y1="2.5" x2="12" y2="7.2" />
      <line x1="21" y1="9.2" x2="16.2" y2="10.2" />
      <line x1="17.6" y1="19.6" x2="14.6" y2="15.1" />
      <line x1="6.4" y1="19.6" x2="9.4" y2="15.1" />
      <line x1="3" y1="9.2" x2="7.8" y2="10.2" />
    </svg>
  );
}

function renderCardIcon(icon: HomeIconKey) {
  const iconClass = 'w-6 h-6 sm:w-7 sm:h-7 text-[#080808] stroke-[2.25]';

  switch (icon) {
    case 'soccer':
      return <SoccerBallIcon />;
    case 'history':
      return <History className={iconClass} />;
    case 'faq':
      return <HelpCircle className={iconClass} />;
    case 'badge-check':
      return (
        <BadgeCheck
          className="w-7 h-7 sm:w-8 sm:h-8 text-[#DDAA18] fill-[#080808] stroke-[2.2]"
        />
      );
    case 'trending':
      return <TrendingUp className={iconClass} />;
    case 'contact':
      return (
        <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#080808] flex items-center justify-center">
          <Send className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#DDAA18] -translate-x-[1px] translate-y-[0.5px] fill-[#DDAA18]" />
        </span>
      );
    case 'lock':
      return <Lock className="w-6 h-6 sm:w-7 sm:h-7 text-[#080808] fill-[#080808]" />;
    case 'clock':
      return <Clock className={iconClass} />;
    case 'crown':
      return <Crown className={iconClass} />;
    case 'target':
      return <Target className={iconClass} />;
    case 'activity':
      return <Activity className={iconClass} />;
    case 'radio':
      return <Radio className={iconClass} />;
    case 'trophy':
      return <Trophy className={iconClass} />;
  }
}

export function FeatureCard({ item, onSelect, className = '' }: FeatureCardProps) {
  const displayBadge = APP_CONFIG.freeAccessMode && item.badge === 'VIP' ? 'FREE' : item.badge;
  return (
    <button
      type="button"
      onClick={() => onSelect(item.id)}
      aria-label={`${item.title} (${displayBadge})`}
      className={`group w-full min-h-[144px] sm:min-h-[172px] bg-[#292929] hover:bg-[#323232] active:scale-[0.97] border-[1.5px] border-[#DDAA18] rounded-[18px] px-1.5 py-2.5 sm:px-4 sm:py-4 flex flex-col items-center justify-between gap-2 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DDAA18] focus-visible:ring-offset-2 focus-visible:ring-offset-[#080808] cursor-pointer ${className}`}
    >
      <div className="w-11 h-11 sm:w-14 sm:h-14 bg-[#DDAA18] rounded-2xl flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105">
        {renderCardIcon(item.icon)}
      </div>

      <span className="text-[#DDAA18] font-bold text-[11px] sm:text-sm text-center leading-[1.25] tracking-tight flex items-center justify-center min-h-[30px] sm:min-h-[36px] px-0.5 break-words w-full">
        {item.title}
      </span>

      <span className="bg-[#DDAA18] text-[#080808] font-extrabold text-[9.5px] sm:text-[11px] tracking-wider uppercase px-2.5 sm:px-3.5 py-0.5 rounded-full min-w-[50px] text-center leading-tight whitespace-nowrap">
        {displayBadge}
      </span>
    </button>
  );
}
