import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { FootballMatch, SlipSelection } from '../types/football';

const SLIP_STORAGE_KEY = 'ovobrian_custom_slip_v1';
const STAKE_STORAGE_KEY = 'ovobrian_custom_slip_stake_v1';

interface BetSlipContextValue {
  items: SlipSelection[];
  poolMatches: FootballMatch[];
  stake: number;
  isOpen: boolean;
  combinedOdds: number;
  potentialReturn: number;
  openSlip: () => void;
  closeSlip: () => void;
  hasSelection: (key: string) => boolean;
  toggleSelection: (item: SlipSelection) => void;
  replaceSlipWithGenerated: (selections: SlipSelection[]) => void;
  registerMatchPool: (matches: FootballMatch[]) => void;
  removeSelection: (key: string) => void;
  clearSlip: () => void;
  setStake: (next: number) => void;
}

const BetSlipContext = createContext<BetSlipContextValue | null>(null);

function loadStoredItems(): SlipSelection[] {
  try {
    const raw = window.localStorage.getItem(SLIP_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadStoredStake(): number {
  try {
    const raw = window.localStorage.getItem(STAKE_STORAGE_KEY);
    const num = Number(raw);
    return Number.isFinite(num) && num > 0 ? num : 5000;
  } catch {
    return 5000;
  }
}

export function BetSlipProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<SlipSelection[]>(() => loadStoredItems());
  const [poolMatches, setPoolMatches] = useState<FootballMatch[]>([]);
  const [stake, setStakeState] = useState<number>(() => loadStoredStake());
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(SLIP_STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage quota issues
    }
  }, [items]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STAKE_STORAGE_KEY, String(stake));
    } catch {
      // Ignore storage quota issues
    }
  }, [stake]);

  const openSlip = useCallback(() => setIsOpen(true), []);
  const closeSlip = useCallback(() => setIsOpen(false), []);

  const hasSelection = useCallback(
    (key: string) => items.some((item) => item.key === key),
    [items],
  );

  const toggleSelection = useCallback((nextItem: SlipSelection) => {
    setItems((prev) => {
      const exists = prev.some((it) => it.key === nextItem.key);
      if (exists) {
        return prev.filter((it) => it.key !== nextItem.key);
      }
      return [...prev, nextItem];
    });
  }, []);

  const replaceSlipWithGenerated = useCallback((selections: SlipSelection[]) => {
    setItems(selections);
  }, []);

  const registerMatchPool = useCallback((matches: FootballMatch[]) => {
    if (!Array.isArray(matches) || matches.length === 0) return;
    setPoolMatches((prev) => {
      const merged = new Map<string, FootballMatch>();
      for (const m of prev) {
        if (m?.id && m.status?.state !== 'post') {
          merged.set(`${m.leagueCode}-${m.id}`, m);
        }
      }
      for (const m of matches) {
        if (m?.id && m.status?.state !== 'post' && !m.isCustom) {
          merged.set(`${m.leagueCode}-${m.id}`, m);
        }
      }
      return Array.from(merged.values()).slice(0, 80);
    });
  }, []);

  const removeSelection = useCallback((key: string) => {
    setItems((prev) => prev.filter((it) => it.key !== key));
  }, []);

  const clearSlip = useCallback(() => {
    setItems([]);
  }, []);

  const setStake = useCallback((next: number) => {
    if (!Number.isFinite(next) || next < 0) {
      setStakeState(0);
      return;
    }
    setStakeState(Math.min(50000000, Math.round(next)));
  }, []);

  const combinedOdds = useMemo(() => {
    if (items.length === 0) return 0;
    return items.reduce((acc, item) => {
      const val = parseFloat(item.odd);
      return acc * (Number.isFinite(val) && val > 1 ? val : 1);
    }, 1);
  }, [items]);

  const potentialReturn = useMemo(() => {
    return stake * combinedOdds;
  }, [stake, combinedOdds]);

  return (
    <BetSlipContext.Provider
      value={{
        items,
        poolMatches,
        stake,
        isOpen,
        combinedOdds,
        potentialReturn,
        openSlip,
        closeSlip,
        hasSelection,
        toggleSelection,
        replaceSlipWithGenerated,
        registerMatchPool,
        removeSelection,
        clearSlip,
        setStake,
      }}
    >
      {children}
    </BetSlipContext.Provider>
  );
}

export function useBetSlip() {
  const ctx = useContext(BetSlipContext);
  if (!ctx) {
    throw new Error('useBetSlip must be used inside BetSlipProvider.');
  }
  return ctx;
}
