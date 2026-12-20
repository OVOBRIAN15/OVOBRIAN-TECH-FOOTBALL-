import type { FootballMatch } from '../types/football';

export function CountryFlag({ code }: { code: FootballMatch['countryCode'] | string }) {
  switch (code) {
    case 'GB':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="16" fill="#012169" />
          <path d="M0 0L24 16M24 0L0 16" stroke="#FFFFFF" strokeWidth="2.8" />
          <path d="M0 0L24 16M24 0L0 16" stroke="#C8102E" strokeWidth="1.4" />
          <path d="M12 0V16M0 8H24" stroke="#FFFFFF" strokeWidth="4.4" />
          <path d="M12 0V16M0 8H24" stroke="#C8102E" strokeWidth="2.4" />
        </svg>
      );
    case 'ES':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="16" fill="#C60B1E" />
          <rect y="4" width="24" height="8" fill="#FFC400" />
        </svg>
      );
    case 'IT':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="8" height="16" fill="#009246" />
          <rect x="8" width="8" height="16" fill="#FFFFFF" />
          <rect x="16" width="8" height="16" fill="#CE2B37" />
        </svg>
      );
    case 'DE':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="5.33" fill="#000000" />
          <rect y="5.33" width="24" height="5.34" fill="#DD0000" />
          <rect y="10.67" width="24" height="5.33" fill="#FFCE00" />
        </svg>
      );
    case 'FR':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="8" height="16" fill="#0055A4" />
          <rect x="8" width="8" height="16" fill="#FFFFFF" />
          <rect x="16" width="8" height="16" fill="#EF4135" />
        </svg>
      );
    case 'SA':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="16" fill="#006C35" />
          <path d="M5 10H19" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M7 6.5H17" stroke="#FFFFFF" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );
    case 'NL':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="5.33" fill="#AE1C28" />
          <rect y="5.33" width="24" height="5.34" fill="#FFFFFF" />
          <rect y="10.67" width="24" height="5.33" fill="#21468B" />
        </svg>
      );
    case 'PT':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="9.5" height="16" fill="#006600" />
          <rect x="9.5" width="14.5" height="16" fill="#FF0000" />
          <circle cx="9.5" cy="8" r="2.8" fill="#FFCC00" />
        </svg>
      );
    case 'US':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="16" fill="#B22234" />
          <rect y="2.5" width="24" height="2" fill="#FFFFFF" />
          <rect y="6.5" width="24" height="2" fill="#FFFFFF" />
          <rect y="10.5" width="24" height="2" fill="#FFFFFF" />
          <rect width="11" height="9" fill="#3C3B6E" />
        </svg>
      );
    case 'UG':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="2.66" fill="#000000" />
          <rect y="2.66" width="24" height="2.67" fill="#FCDC04" />
          <rect y="5.33" width="24" height="2.67" fill="#D90000" />
          <rect y="8" width="24" height="2.66" fill="#000000" />
          <rect y="10.66" width="24" height="2.67" fill="#FCDC04" />
          <rect y="13.33" width="24" height="2.67" fill="#D90000" />
          <circle cx="12" cy="8" r="2.5" fill="#FFFFFF" />
          <circle cx="12" cy="8" r="1.1" fill="#D90000" />
        </svg>
      );
    case 'AF':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="16" fill="#14532D" />
          <polygon points="12,3 17,8 12,13 7,8" fill="#FACC15" />
          <circle cx="12" cy="8" r="2" fill="#B91C1C" />
        </svg>
      );
    case 'TR':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="16" fill="#E30A17" />
          <circle cx="9.5" cy="8" r="4" fill="#FFFFFF" />
          <circle cx="10.8" cy="8" r="3.1" fill="#E30A17" />
          <circle cx="14.5" cy="8" r="1.2" fill="#FFFFFF" />
        </svg>
      );
    case 'BE':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="8" height="16" fill="#000000" />
          <rect x="8" width="8" height="16" fill="#FDDA24" />
          <rect x="16" width="8" height="16" fill="#EF3340" />
        </svg>
      );
    case 'BR':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="16" fill="#009739" />
          <polygon points="12,2 21,8 12,14 3,8" fill="#FEDD00" />
          <circle cx="12" cy="8" r="3" fill="#012169" />
        </svg>
      );
    case 'CH':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="16" fill="#D52B1E" />
          <rect x="10.2" y="3.2" width="3.6" height="9.6" fill="#FFFFFF" />
          <rect x="7.2" y="6.2" width="9.6" height="3.6" fill="#FFFFFF" />
        </svg>
      );
    case 'AT':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="5.33" fill="#ED2939" />
          <rect y="5.33" width="24" height="5.34" fill="#FFFFFF" />
          <rect y="10.67" width="24" height="5.33" fill="#ED2939" />
        </svg>
      );
    case 'GR':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="16" fill="#0D5EAF" />
          <rect y="2" width="24" height="2" fill="#FFFFFF" />
          <rect y="6" width="24" height="2" fill="#FFFFFF" />
          <rect y="10" width="24" height="2" fill="#FFFFFF" />
          <rect y="14" width="24" height="2" fill="#FFFFFF" />
          <rect width="9" height="9" fill="#0D5EAF" />
          <rect x="3.5" width="2" height="9" fill="#FFFFFF" />
          <rect y="3.5" width="9" height="2" fill="#FFFFFF" />
        </svg>
      );
    case 'DK':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="16" fill="#C60C30" />
          <rect x="7" width="3" height="16" fill="#FFFFFF" />
          <rect y="6.5" width="24" height="3" fill="#FFFFFF" />
        </svg>
      );
    case 'NO':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="16" fill="#BA0C2F" />
          <rect x="6.5" width="4" height="16" fill="#FFFFFF" />
          <rect y="6" width="24" height="4" fill="#FFFFFF" />
          <rect x="7.5" width="2" height="16" fill="#00205B" />
          <rect y="7" width="24" height="2" fill="#00205B" />
        </svg>
      );
    case 'SE':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="16" fill="#006AA7" />
          <rect x="7" width="3" height="16" fill="#FECC00" />
          <rect y="6.5" width="24" height="3" fill="#FECC00" />
        </svg>
      );
    case 'AR':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="5.33" fill="#74ACDF" />
          <rect y="5.33" width="24" height="5.34" fill="#FFFFFF" />
          <rect y="10.67" width="24" height="5.33" fill="#74ACDF" />
          <circle cx="12" cy="8" r="1.8" fill="#F6B40E" />
        </svg>
      );
    case 'MX':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="8" height="16" fill="#006847" />
          <rect x="8" width="8" height="16" fill="#FFFFFF" />
          <rect x="16" width="8" height="16" fill="#CE1126" />
          <circle cx="12" cy="8" r="1.8" fill="#8C6239" />
        </svg>
      );
    case 'CO':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="8" fill="#FCD116" />
          <rect y="8" width="24" height="4" fill="#003893" />
          <rect y="12" width="24" height="4" fill="#CE1126" />
        </svg>
      );
    case 'CL':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="8" fill="#FFFFFF" />
          <rect y="8" width="24" height="8" fill="#D52B1E" />
          <rect width="9" height="8" fill="#0039A6" />
          <circle cx="4.5" cy="4" r="1.6" fill="#FFFFFF" />
        </svg>
      );
    case 'JP':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="16" fill="#FFFFFF" />
          <circle cx="12" cy="8" r="4" fill="#BC002D" />
        </svg>
      );
    case 'AU':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="16" fill="#00008B" />
          <rect width="10" height="7" fill="#012169" />
          <path d="M5 0V7M0 3.5H10" stroke="#FFFFFF" strokeWidth="1.5" />
          <path d="M5 0V7M0 3.5H10" stroke="#C8102E" strokeWidth="0.8" />
          <circle cx="18" cy="5" r="1" fill="#FFFFFF" />
          <circle cx="16" cy="9" r="1" fill="#FFFFFF" />
          <circle cx="20" cy="9" r="1" fill="#FFFFFF" />
          <circle cx="18" cy="12" r="1" fill="#FFFFFF" />
        </svg>
      );
    case 'ZA':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="8" fill="#E03C31" />
          <rect y="8" width="24" height="8" fill="#001489" />
          <polygon points="0,0 10,8 0,16" fill="#007749" />
          <rect x="8" y="6.5" width="16" height="3" fill="#007749" />
          <polygon points="0,2.5 6.5,8 0,13.5" fill="#000000" />
        </svg>
      );
    case 'CN':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="16" fill="#DE2910" />
          <circle cx="5.5" cy="5" r="2" fill="#FFDE00" />
          <circle cx="9.5" cy="3" r="0.7" fill="#FFDE00" />
          <circle cx="10.5" cy="5" r="0.7" fill="#FFDE00" />
          <circle cx="9.5" cy="7" r="0.7" fill="#FFDE00" />
        </svg>
      );
    case 'IN':
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="5.33" fill="#FF9933" />
          <rect y="5.33" width="24" height="5.34" fill="#FFFFFF" />
          <rect y="10.67" width="24" height="5.33" fill="#138808" />
          <circle cx="12" cy="8" r="1.7" fill="#000080" />
        </svg>
      );
    case 'EU':
    default:
      return (
        <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
          <rect width="24" height="16" fill="#003399" />
          <circle
            cx="12"
            cy="8"
            r="4.2"
            fill="none"
            stroke="#FFCC00"
            strokeWidth="1.4"
            strokeDasharray="1.5 2"
          />
        </svg>
      );
  }
}
