import { useCallback, useState } from 'react';

/** Per-module defaults. Each module starts from these; Settings > module edits them. */
export interface ModuleDefaults {
  wm: { size: number; opacity: number; rotation: number; color: string; pos: string; mode: 'single' | 'tile'; logoSize: number; gap: number };
  fl: { tpl: 'single' | 'polaroid' | 'strip' | 'grid'; color: string; margin: number; radius: number; caption: string; captionColor: string; shadow: boolean };
  po: { tpl: 'cinema' | 'minimal' | 'festive'; accent: string };
  id: { org: string; role: string; color: string; back: string };
  bg: { feather: number; padding: number; autoCrop: boolean; format: 'png' | 'webp'; bgMode: 'none' | 'color' | 'gradient' | 'blur'; bgColor: string };
  vec: { preset: 'logo' | 'photo' | 'lineart'; colors: number; maxSide: number };
}
export const DEFAULT_MODULES: ModuleDefaults = {
  wm: { size: 5, opacity: 60, rotation: 0, color: '#ffffff', pos: 'br', mode: 'single', logoSize: 12, gap: 8 },
  fl: { tpl: 'polaroid', color: '#ffffff', margin: 40, radius: 8, caption: 'Our day', captionColor: '#222222', shadow: false },
  po: { tpl: 'cinema', accent: '#f5b942' },
  id: { org: 'Your Organisation', role: 'Role / Class', color: '#1b5fd1', back: 'Organisation name and phone number' },
  bg: { feather: 2, padding: 8, autoCrop: false, format: 'png', bgMode: 'none', bgColor: '#FFFFFF' },
  vec: { preset: 'logo', colors: 8, maxSide: 800 },
};

export interface Settings {
  watermarkText: string;
  passportCountry: string;
  passportPaper: string;
  posterSize: string;
  rememberRecent: boolean;
  bgModel: string;
  passportAutoCrop: boolean;
  passportAutoAlign: boolean;
  passportAutoColour: boolean;
  passportGap: number;
  passportMargin: number | null;
  motion: 'system' | 'full' | 'reduce';
  passportBg: string;
  mod: ModuleDefaults;
}
export const DEFAULT_SETTINGS: Settings = { watermarkText: '© KStudio', passportCountry: 'inp', passportPaper: '4x6', posterSize: 'portrait', rememberRecent: true, bgModel: 'u2net_human', passportAutoCrop: true, passportAutoAlign: true, passportAutoColour: true, passportGap: 1, passportMargin: null, motion: 'system', passportBg: '#ffffff', mod: DEFAULT_MODULES };
const KEY = 'kstudio-pro.settings.v1';

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    const saved = (raw ? JSON.parse(raw) : {}) as Partial<Settings>;
    const mod = { ...DEFAULT_MODULES } as Record<string, unknown>;
    for (const k of Object.keys(DEFAULT_MODULES) as (keyof ModuleDefaults)[]) mod[k] = { ...DEFAULT_MODULES[k], ...(saved.mod?.[k] ?? {}) };
    return { ...DEFAULT_SETTINGS, ...saved, mod: mod as unknown as ModuleDefaults };
  } catch {
    return DEFAULT_SETTINGS;
  }
}
/**
 * The desktop also keeps settings in its database. The UI stays synchronous, so
 * the database copy is read once at start-up into localStorage, and every save
 * writes through to it. Nothing above this file has to know.
 */
let persist: ((json: string) => void) | null = null;

export function setSettingsPersister(fn: ((json: string) => void) | null): void {
  persist = fn;
}

export function saveSettings(s: Settings): void {
  const json = JSON.stringify(s);
  try {
    localStorage.setItem(KEY, json);
  } catch {
    /* storage blocked: settings last for this session only */
  }
  persist?.(json);
}

/**
 * Called once by the desktop entry point before the first paint. If the database
 * has a copy, it wins. If it has none, whatever is in localStorage is written up
 * so a first run after an update does not lose the settings that were there.
 */
export function hydrateSettings(json: string | null): void {
  if (json) {
    try {
      localStorage.setItem(KEY, json);
    } catch {
      /* the database copy still has it */
    }
    return;
  }
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) persist?.(raw);
  } catch {
    /* nothing to carry over */
  }
}
/** Same rule as the live tool: Full always animates, Reduced never, System follows the device. Sets html[data-motion]. */
export function applyMotion(m: Settings['motion']): void {
  if (typeof document === 'undefined') return;
  const sys = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.documentElement.dataset.motion = m === 'reduce' || (m === 'system' && sys) ? 'reduce' : 'full';
}
applyMotion(loadSettings().motion);

/** Patch one module's defaults. */
export const patchMod = <K extends keyof ModuleDefaults>(s: Settings, k: K, patch: Partial<ModuleDefaults[K]>): Partial<Settings> => ({ mod: { ...s.mod, [k]: { ...s.mod[k], ...patch } } });

export function useSettings(): [Settings, (patch: Partial<Settings>) => void] {
  const [s, setS] = useState(loadSettings);
  const update = useCallback((patch: Partial<Settings>) => {
    setS((cur) => {
      const next = { ...cur, ...patch };
      saveSettings(next);
      applyMotion(next.motion);
      return next;
    });
  }, []);
  return [s, update];
}
