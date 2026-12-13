import type { HomeSection } from '../types/football';

export const HOME_SECTIONS: HomeSection[] = [
  {
    id: 'free-tips',
    title: 'FREE TIPS',
    cards: [
      {
        id: 'daily-free-tips',
        title: 'Daily Free Tips',
        badge: 'FREE',
        icon: 'soccer',
        section: 'FREE TIPS',
        description: 'Daily Free Tips page ready for matchday content.',
      },
      {
        id: 'winning-history',
        title: 'Winning History',
        badge: 'FREE',
        icon: 'history',
        section: 'FREE TIPS',
        description: 'Historical match results and verified final scorelines.',
      },
      {
        id: 'faqs',
        title: "FAQ'S",
        badge: 'FREE',
        icon: 'faq',
        section: 'FREE TIPS',
        description: 'Frequently asked questions.',
      },
    ],
  },
  {
    id: 'premium-tips',
    title: 'Premium Tips',
    cards: [
      {
        id: 'sure-odds-vip',
        title: '10+ Sure Odds VIP',
        badge: 'VIP',
        icon: 'badge-check',
        section: 'Premium Tips',
        description: '10+ Sure Odds VIP dedicated section.',
      },
      {
        id: 'highstakers-vip',
        title: 'Highstakers VIP',
        badge: 'VIP',
        icon: 'trending',
        section: 'Premium Tips',
        description: 'Highstakers VIP dedicated section.',
      },
      {
        id: 'contact-us',
        title: 'CONTACT US',
        badge: 'VIP',
        icon: 'contact',
        section: 'Premium Tips',
        description: 'Contact support via Telegram or email.',
      },
    ],
  },
  {
    id: 'exclusive-fixed-vip',
    title: 'Exclusive Fixed VIP',
    cards: [
      {
        id: 'fixed-draws-vip',
        title: 'Fixed Draws VIP',
        badge: 'VIP',
        icon: 'soccer',
        section: 'Exclusive Fixed VIP',
        description: 'Fixed Draws VIP dedicated section.',
      },
      {
        id: 'fixed-cs-vip',
        title: 'Fixed CS VIP',
        badge: 'VIP',
        icon: 'lock',
        section: 'Exclusive Fixed VIP',
        description: 'Fixed CS VIP dedicated section.',
      },
      {
        id: 'fixed-ht-ft-vip',
        title: 'Fixed Ht/Ft VIP',
        badge: 'VIP',
        icon: 'clock',
        section: 'Exclusive Fixed VIP',
        description: 'Fixed Ht/Ft VIP dedicated section.',
      },
      {
        id: 'tycoons-vip',
        title: "Tycoon's VIP",
        badge: 'VIP',
        icon: 'crown',
        section: 'Exclusive Fixed VIP',
        description: "Tycoon's VIP dedicated section.",
      },
    ],
  },
];
