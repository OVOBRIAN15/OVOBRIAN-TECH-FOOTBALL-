import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';

export type AppTheme = 'dark' | 'emerald' | 'cobalt' | 'light' | 'cream';

export interface ThemeOptionMeta {
  id: AppTheme;
  label: string;
  shortLabel: string;
  tone: 'Dark' | 'Light';
  metaColor: string;
  swatches: [string, string, string];
}

export const APP_THEME_OPTIONS: ThemeOptionMeta[] = [
  {
    id: 'dark',
    label: 'Night Gold',
    shortLabel: 'Night Gold',
    tone: 'Dark',
    metaColor: '#080808',
    swatches: ['#080808', '#292929', '#DDAA18'],
  },
  {
    id: 'emerald',
    label: 'Stadium Turf',
    shortLabel: 'Turf',
    tone: 'Dark',
    metaColor: '#06180E',
    swatches: ['#06180E', '#0E2A1B', '#42B874'],
  },
  {
    id: 'cobalt',
    label: 'Champions Night',
    shortLabel: 'Champions',
    tone: 'Dark',
    metaColor: '#070E1E',
    swatches: ['#070E1E', '#121E36', '#60A5FA'],
  },
  {
    id: 'light',
    label: 'Pitch Daylight',
    shortLabel: 'Daylight',
    tone: 'Light',
    metaColor: '#1E7022',
    swatches: ['#F3F6F2', '#FFFFFF', '#43A842'],
  },
  {
    id: 'cream',
    label: 'Matchday Paper',
    shortLabel: 'Paper',
    tone: 'Light',
    metaColor: '#92400E',
    swatches: ['#F7F2E7', '#FFFDF8', '#B45309'],
  },
];

interface ThemeContextValue {
  theme: AppTheme;
  themeMeta: ThemeOptionMeta;
  isDark: boolean;
  setTheme: (next: AppTheme) => void;
  toggleTheme: () => void;
}

const THEME_STORAGE_KEY = 'ovobrian_theme_v1';

const ThemeContext = createContext<ThemeContextValue | null>(null);

function isValidTheme(val: unknown): val is AppTheme {
  return (
    val === 'dark' ||
    val === 'emerald' ||
    val === 'cobalt' ||
    val === 'light' ||
    val === 'cream'
  );
}

function readInitialTheme(): AppTheme {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (isValidTheme(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage read failure
  }
  return 'dark';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<AppTheme>(readInitialTheme);

  const themeMeta =
    APP_THEME_OPTIONS.find((item) => item.id === theme) ?? APP_THEME_OPTIONS[0];
  const isDark = themeMeta.tone === 'Dark';

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.dataset.theme = theme;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', themeMeta.metaColor);
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage write error
    }
  }, [theme, isDark, themeMeta.metaColor]);

  const setTheme = useCallback((next: AppTheme) => {
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const idx = APP_THEME_OPTIONS.findIndex((item) => item.id === prev);
      const nextIdx = idx === -1 ? 0 : (idx + 1) % APP_THEME_OPTIONS.length;
      return APP_THEME_OPTIONS[nextIdx].id;
    });
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        themeMeta,
        isDark,
        setTheme,
        toggleTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside ThemeProvider.');
  }
  return ctx;
}
