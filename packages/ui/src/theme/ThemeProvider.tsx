import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  THEME_ORDER,
  applyTheme,
  readPref,
  resolveTheme,
  writePref,
  type ResolvedTheme,
  type ThemePref,
} from './theme';

interface ThemeContextValue {
  pref: ThemePref;
  resolved: ResolvedTheme;
  setPref: (pref: ThemePref) => void;
  /** System → Light → Dark → System */
  cycle: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [pref, setPrefState] = useState<ThemePref>(readPref);
  const [resolved, setResolved] = useState<ResolvedTheme>(() => resolveTheme(readPref()));

  useEffect(() => {
    setResolved(applyTheme(pref));
    if (pref !== 'system') return;
    // Follow the OS live while in System mode.
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setResolved(applyTheme('system'));
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [pref]);

  const setPref = useCallback((next: ThemePref) => {
    writePref(next);
    setPrefState(next);
  }, []);

  const cycle = useCallback(() => {
    const i = THEME_ORDER.indexOf(pref);
    setPref(THEME_ORDER[(i + 1) % THEME_ORDER.length] ?? 'system');
  }, [pref, setPref]);

  const value = useMemo(() => ({ pref, resolved, setPref, cycle }), [pref, resolved, setPref, cycle]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
}
