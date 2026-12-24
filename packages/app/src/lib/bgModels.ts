/** Model choices shown in the UI. The web engine (apps/web/src/engine/models.ts) holds the URLs, hashes and input specs for the same ids. */
export interface BgModelChoice { id: string; label: string; note: string; group: 'main' | 'optional'; unavailable?: boolean }
export const BG_MODELS: BgModelChoice[] = [
  { id: 'u2net_human', label: 'U2Net Human', note: 'Default. People. 176 MB download on first use.', group: 'main' },
  { id: 'u2net', label: 'U2Net Full', note: 'General objects. 176 MB download on first use.', group: 'main' },
  { id: 'modnet_q8', label: 'MODNet Q8', note: 'Small and fast, built in. Portraits.', group: 'main' },
  { id: 'isnet', label: 'ISNet General', note: 'Sharper edges. 179 MB download on first use.', group: 'optional' },
  { id: 'modnet_refined', label: 'Refined MODNet', note: 'Portraits, 26 MB, built in.', group: 'optional' },
  { id: 'birefnet_lite', label: 'BiRefNet-lite', note: 'Not available: the half-precision model did not finish in the browser engine within 90 s.', group: 'optional', unavailable: true },
  { id: 'ben2', label: 'BEN2', note: 'Not available: the half-precision model did not finish in the browser engine within 90 s.', group: 'optional', unavailable: true },
];
export const DEFAULT_BG_MODEL = 'u2net_human';
