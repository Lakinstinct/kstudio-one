export type ThemePref = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

/** Keep in sync with the boot script in vite-plugin-theme-boot.js. */
export const THEME_STORAGE_KEY = 'ks-pref';
export const THEME_ORDER: readonly ThemePref[] = ['system', 'light', 'dark'];
export const THEME_LABEL: Record<ThemePref, string> = { system: 'System', light: 'Light', dark: 'Dark' };

const META_COLOR: Record<ResolvedTheme, string> = { light: '#F8F3EA', dark: '#000000' };

export function readPref(): ThemePref {
  try {
    const v = localStorage.getItem(THEME_STORAGE_KEY);
    if (v === 'light' || v === 'dark' || v === 'system') return v;
  } catch {
    /* storage unavailable (private mode): fall through to system */
  }
  return 'system';
}

export function writePref(pref: ThemePref): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, pref);
  } catch {
    /* ignore */
  }
}

export function resolveTheme(pref: ThemePref): ResolvedTheme {
  if (pref === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return pref;
}

/** Applies the theme to <html>. The boot script does the same thing before first paint. */
export function applyTheme(pref: ThemePref): ResolvedTheme {
  const resolved = resolveTheme(pref);
  const el = document.documentElement;
  el.dataset.theme = resolved;
  el.dataset.pref = pref;
  document
    .querySelectorAll('meta[name="theme-color"]')
    .forEach((m) => m.setAttribute('content', META_COLOR[resolved]));
  return resolved;
}
