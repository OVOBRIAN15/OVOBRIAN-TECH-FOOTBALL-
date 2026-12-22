import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

export type CollapsibleTone = 'dark' | 'charcoal' | 'surface';

interface CollapsibleSectionProps {
  title: string;
  icon?: ReactNode;
  badge?: ReactNode;
  defaultOpen?: boolean;
  tone?: CollapsibleTone;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}

const TONE_CONTAINER: Record<CollapsibleTone, string> = {
  dark: 'bg-[#080808] border border-[#DDAA18]/60 text-white',
  charcoal: 'bg-[#292929] border-[1.5px] border-[#DDAA18]/60 text-white',
  surface: 'bg-[#181818] border border-[#DDAA18]/45 text-white',
};

const TONE_DIVIDER: Record<CollapsibleTone, string> = {
  dark: 'border-white/10',
  charcoal: 'border-white/10',
  surface: 'border-white/10',
};

export function CollapsibleSection({
  title,
  icon,
  badge,
  defaultOpen = false,
  tone = 'charcoal',
  className = '',
  bodyClassName = 'space-y-3',
  children,
}: CollapsibleSectionProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section
      className={`rounded-2xl shadow-sm overflow-hidden ${TONE_CONTAINER[tone]} ${className}`}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="w-full min-h-[46px] px-3.5 sm:px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-white/[0.04] transition"
      >
        <span className="flex items-center gap-2 min-w-0">
          {icon ? <span className="shrink-0 flex items-center">{icon}</span> : null}
          <span className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[#DDAA18] truncate">
            {title}
          </span>
          {badge !== undefined && badge !== null ? (
            <span className="px-2 py-0.5 rounded-md bg-white/10 text-white/85 text-[10px] font-bold tabular-nums whitespace-nowrap shrink-0">
              {badge}
            </span>
          ) : null}
        </span>

        <span
          aria-hidden="true"
          className="w-7 h-7 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center shrink-0 text-[#DDAA18]"
        >
          <ChevronDown
            className={`w-4 h-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          />
        </span>
      </button>

      {open ? (
        <div
          className={`px-3.5 sm:px-4 pb-3.5 sm:pb-4 pt-3 border-t ${TONE_DIVIDER[tone]} ${bodyClassName}`}
        >
          {children}
        </div>
      ) : null}
    </section>
  );
}
