import { Bot, Home, Layers, Radio, Trophy } from 'lucide-react';
import { useAppPublicConfig } from '../context/AppPublicConfigContext';
import { useBetSlip } from '../context/BetSlipContext';
import type { PageRoute } from '../types/football';

interface MobileBottomNavProps {
  currentRoute: PageRoute;
  hasSelectedMatch: boolean;
  onNavigate: (route: PageRoute) => void;
}

export function MobileBottomNav({
  currentRoute,
  hasSelectedMatch,
  onNavigate,
}: MobileBottomNavProps) {
  const { siteContent } = useAppPublicConfig();
  const { items, openSlip } = useBetSlip();

  const isRouteActive = (r: PageRoute) => !hasSelectedMatch && currentRoute === r;

  return (
    <nav
      aria-label="Mobile navigation bar"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 h-14 bg-[#080808]/95 border-t border-[#DDAA18]/45 backdrop-blur-md grid grid-cols-5 items-center px-1 shadow-[0_-6px_20px_rgba(0,0,0,0.4)]"
    >
      <button
        type="button"
        onClick={() => onNavigate('home')}
        className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition cursor-pointer ${
          isRouteActive('home')
            ? 'text-[#DDAA18]'
            : 'text-white/70 hover:text-white'
        }`}
      >
        <Home className="w-4 h-4" />
        <span className="text-[10px] font-extrabold tracking-tight">Home</span>
      </button>

      <button
        type="button"
        onClick={() => onNavigate('daily-free-tips')}
        className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition cursor-pointer ${
          isRouteActive('daily-free-tips')
            ? 'text-[#DDAA18]'
            : 'text-white/70 hover:text-white'
        }`}
      >
        <Trophy className="w-4 h-4" />
        <span className="text-[10px] font-extrabold tracking-tight">Tips</span>
      </button>

      <button
        type="button"
        onClick={() => onNavigate('live-tracker')}
        className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition cursor-pointer ${
          isRouteActive('live-tracker')
            ? 'text-[#DDAA18]'
            : 'text-white/70 hover:text-white'
        }`}
      >
        <Radio className="w-4 h-4" />
        <span className="text-[10px] font-extrabold tracking-tight">Live</span>
      </button>

      {siteContent.betSlipEnabled ? (
        <button
          type="button"
          onClick={openSlip}
          className="relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl text-[#DDAA18] cursor-pointer"
        >
          <span className="relative inline-flex">
            <Layers className="w-4 h-4" />
            {items.length > 0 ? (
              <span className="absolute -top-1.5 -right-2.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#43A842] text-white text-[9px] font-extrabold flex items-center justify-center tabular-nums">
                {items.length}
              </span>
            ) : null}
          </span>
          <span className="text-[10px] font-extrabold tracking-tight">Slip</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => onNavigate('tipster-leaderboard')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition cursor-pointer ${
            isRouteActive('tipster-leaderboard')
              ? 'text-[#DDAA18]'
              : 'text-white/70 hover:text-white'
          }`}
        >
          <Trophy className="w-4 h-4" />
          <span className="text-[10px] font-extrabold tracking-tight">Board</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => onNavigate('assistant')}
        className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition cursor-pointer ${
          isRouteActive('assistant')
            ? 'text-[#DDAA18]'
            : 'text-white/70 hover:text-white'
        }`}
      >
        <Bot className="w-4 h-4" />
        <span className="text-[10px] font-extrabold tracking-tight">AI</span>
      </button>
    </nav>
  );
}
