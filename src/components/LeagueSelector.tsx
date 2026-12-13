import { SUPPORTED_LEAGUES } from '../config/appConfig';

interface LeagueSelectorProps {
  value: string;
  onChange: (leagueCode: string) => void;
  includeAll?: boolean;
}

export function LeagueSelector({
  value,
  onChange,
  includeAll = false,
}: LeagueSelectorProps) {
  const options = includeAll
    ? [{ code: 'all', shortName: 'All Leagues' }, ...SUPPORTED_LEAGUES]
    : SUPPORTED_LEAGUES;

  return (
    <div
      className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
      role="tablist"
      aria-label="Select football competition"
    >
      {options.map((league) => {
        const active = value === league.code;
        return (
          <button
            key={league.code}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(league.code)}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-extrabold tracking-wide whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              active
                ? 'bg-[#DDAA18] text-[#080808]'
                : 'bg-[#292929] text-[#DDAA18] border border-[#DDAA18]/45 hover:border-[#DDAA18]'
            }`}
          >
            {league.shortName}
          </button>
        );
      })}
    </div>
  );
}
