export interface DailyFreeTipItem {
  id: string;
  country: string;
  countryCode: 'ES' | 'AT' | 'BE' | 'IR' | 'SA';
  time: string;
  homeTeam: string;
  awayTeam: string;
  tip: string;
  odd: string;
  status: 'pending' | 'won';
}

export interface DailyFreeTipGroup {
  date: string;
  totalOdds: string;
  tips: DailyFreeTipItem[];
}

export const DAILY_FREE_TIPS_GROUPS: DailyFreeTipGroup[] = [
  {
    date: '13/12/2026',
    totalOdds: '2.84',
    tips: [
      {
        id: 'tip-20261213-1',
        country: 'SPAIN',
        countryCode: 'ES',
        time: '16:00',
        homeTeam: 'Atl Madrid',
        awayTeam: 'Valencia',
        tip: 'TIP: Home',
        odd: '1.40',
        status: 'pending',
      },
      {
        id: 'tip-20261213-2',
        country: 'AUSTRIA',
        countryCode: 'AT',
        time: '19:00',
        homeTeam: 'LASK',
        awayTeam: 'Austria Vienna',
        tip: 'TIP: Home',
        odd: '1.45',
        status: 'pending',
      },
      {
        id: 'tip-20261213-3',
        country: 'BELGIUM',
        countryCode: 'BE',
        time: '20:30',
        homeTeam: 'KV Mechelen',
        awayTeam: 'Royale Union SG',
        tip: 'TIP: Away',
        odd: '1.40',
        status: 'pending',
      },
    ],
  },
  {
    date: '12/12/2026',
    totalOdds: '2.83',
    tips: [
      {
        id: 'tip-20261212-1',
        country: 'IRAN',
        countryCode: 'IR',
        time: '15:45',
        homeTeam: 'Esteghlal FC',
        awayTeam: 'Shams Azar Qazvin',
        tip: 'TIP: Over 1.5',
        odd: '1.40',
        status: 'won',
      },
      {
        id: 'tip-20261212-2',
        country: 'SAUDI ARABIA',
        countryCode: 'SA',
        time: '19:00',
        homeTeam: 'Al Nassr',
        awayTeam: 'Al shabab',
        tip: 'TIP: Over 2.5',
        odd: '1.50',
        status: 'won',
      },
    ],
  },
];
