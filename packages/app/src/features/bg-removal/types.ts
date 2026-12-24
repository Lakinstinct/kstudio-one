export const MAX_IMAGES = 10;
export const MAX_FILE_MB = 50;

export type ItemState = 'loading' | 'ready' | 'error' | 'done';
export type Phase = 'select' | 'working' | 'done';
export type BgMode = 'none' | 'color' | 'gradient' | 'blur';
export type ExportFormat = 'png' | 'webp';

export interface BgItem {
  id: string;
  file: File;
  name: string;
  bytes: number;
  /** Object URL of the original, or null when the browser cannot decode it (HEIC, TIFF). */
  previewUrl: string | null;
  state: ItemState;
  error?: string;
  resultBlob?: Blob;
  resultUrl?: string;
}

export interface EditSettings {
  /** Edge softening in px. */
  feather: number;
  /** Halo trim in px. TODO: needs the real matte, see compose.ts. */
  fringe: number;
  bgMode: BgMode;
  bgColor: string;
  /** Percent of the subject's longest side. */
  padding: number;
  autoCrop: boolean;
  format: ExportFormat;
}

export const DEFAULT_EDIT: EditSettings = {
  feather: 2,
  fringe: 0,
  bgMode: 'none',
  bgColor: '#FFFFFF',
  padding: 8,
  autoCrop: false,
  format: 'png',
};

export interface BgState {
  phase: Phase;
  items: BgItem[];
  /** Validation or run message shown above the tray. Empty when there is none. */
  notice: string;
  /** Items finished (success or error) during the current run. */
  progress: number;
  /** Index of the item shown in the editor. */
  current: number;
  edit: EditSettings;
}

export const withDefaults = (d: Partial<EditSettings>): EditSettings => ({ ...DEFAULT_EDIT, ...d });
export const initialState: BgState = { phase: 'select', items: [], notice: '', progress: 0, current: 0, edit: DEFAULT_EDIT };

/** The unlock rule: Remove stays disabled until EVERY photo has loaded. */
export const canRun = (items: readonly BgItem[]): boolean => items.length > 0 && items.every((i) => i.state === 'ready');
export const loadedCount = (items: readonly BgItem[]): number => items.filter((i) => i.state !== 'loading').length;
