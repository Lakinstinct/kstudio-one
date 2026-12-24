/**
 * Meshsmith renderer.
 *
 * Pure maths plus a plain pixel buffer, so the same code draws the on-screen
 * preview, the exported PNG and a headless render in a test. Ported from the
 * standalone Meshsmith tool (Lakinstinct/meshsmith); the control set, ranges,
 * steps and defaults are the ones measured there and are unchanged.
 *
 * Nothing in this file touches the network or uploads anything: the photo is
 * read through a canvas on this device and only colours come out of it.
 */

export type StyleId = 'sharp' | 'soft' | 'mesh-static' | 'mesh-grid' | 'simple';

export interface Style {
  id: StyleId;
  name: string;
  power: number;
  layout: 'mesh' | 'grid' | 'line';
  warp: boolean;
}

export const STYLES: readonly Style[] = [
  { id: 'sharp', name: 'Sharp Bezier', power: 3.4, layout: 'mesh', warp: true },
  { id: 'soft', name: 'Soft Bezier', power: 1.45, layout: 'mesh', warp: true },
  { id: 'mesh-static', name: 'Mesh Static', power: 2.6, layout: 'grid', warp: false },
  { id: 'mesh-grid', name: 'Mesh Grid', power: 2.2, layout: 'grid', warp: true },
  { id: 'simple', name: 'Simple', power: 1.9, layout: 'line', warp: true },
];

export const SHAPES = [
  'Simplex Noise',
  'Circular',
  'Value Noise',
  'Worley Noise',
  'FBM Noise',
  'Voronoi Noise',
  'Domain Warping',
  'Waves',
  'Smooth Noise',
  'Oval',
  'Rows',
  'Columns',
  'Flat',
  'Gravity',
] as const;

export type Shape = (typeof SHAPES)[number];

export const PRESETS: readonly (readonly string[])[] = [
  ['#EB4679', '#051681', '#EE7F7D', '#265BC9', '#C25EA5', '#7961D3'],
  ['#92B3C9', '#C6D1D1', '#7B8E54', '#F66E56', '#F96656', '#F3F4EC'],
  ['#2483A5', '#E0B94B', '#477459', '#C45408', '#6E9091', '#EFE3D1', '#E4D5B9'],
  ['#0F2F65', '#E687D8', '#347BD1', '#6890E2', '#07265C', '#A88BDF'],
];

export const MAX_COLOURS = 10;
export const MAX_EXPORT = 8192;
export const PREVIEW_MAX = 648;

/** Ranges the sliders and the API both enforce. Mirrored in functions/api/meshsmith/[[path]].js. */
export const LIMITS = {
  warp: { min: 0, max: 1.5, step: 0.01 },
  warpSize: { min: 0, max: 3, step: 0.01 },
  noise: { min: 0, max: 0.15, step: 0.001 },
  width: { min: 1, max: 10000 },
  height: { min: 1, max: 10000 },
  scale: { min: 1, max: 4 },
} as const;

export interface Point {
  x: number;
  y: number;
}

export interface GradientSpec {
  colours: string[];
  points: Point[];
  style: StyleId;
  shape: Shape;
  warp: number;
  warpSize: number;
  noise: number;
  seed: number;
  width: number;
  height: number;
  scale: number;
}

export const DEFAULT_SPEC: GradientSpec = {
  colours: [...PRESETS[0]!],
  points: [],
  style: 'sharp',
  shape: 'Rows',
  warp: 0.4,
  warpSize: 1,
  noise: 0.08,
  seed: 4211,
  width: 648,
  height: 648,
  scale: 1,
};

/* ---------------- colour helpers ---------------- */

export function hexToRgb(hex: string): [number, number, number] {
  let h = String(hex || '').replace('#', '');
  if (h.length === 3) h = h[0]! + h[0]! + h[1]! + h[1]! + h[2]! + h[2]!;
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return [0, 0, 0];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const p = (v: number): string => {
    const s = Math.max(0, Math.min(255, Math.round(v))).toString(16);
    return s.length === 1 ? `0${s}` : s;
  };
  return `#${p(r)}${p(g)}${p(b)}`;
}

/** Accepts `abc`, `#abc`, `aabbcc`, `#AABBCC`. Returns `#AABBCC`, or null. */
export function normaliseHex(value: string): string | null {
  const v = String(value || '').trim().replace('#', '');
  if (/^[0-9a-fA-F]{3}$/.test(v)) return `#${v[0]!}${v[0]!}${v[1]!}${v[1]!}${v[2]!}${v[2]!}`.toUpperCase();
  if (/^[0-9a-fA-F]{6}$/.test(v)) return `#${v.toUpperCase()}`;
  return null;
}

export const luminance = (c: readonly number[]): number => 0.2126 * (c[0] ?? 0) + 0.7152 * (c[1] ?? 0) + 0.0722 * (c[2] ?? 0);

export const saturation = (c: readonly number[]): number => {
  const mx = Math.max(c[0] ?? 0, c[1] ?? 0, c[2] ?? 0);
  const mn = Math.min(c[0] ?? 0, c[1] ?? 0, c[2] ?? 0);
  return mx === 0 ? 0 : (mx - mn) / mx;
};

export function mulberry32(a: number): () => number {
  let s = a | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------- deterministic noise ---------------- */

function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 362437);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

const smooth = (t: number): number => t * t * (3 - 2 * t);

function vnoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = smooth(xf);
  const v = smooth(yf);
  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function grad(ix: number, iy: number, seed: number): [number, number] {
  const a = hash2(ix, iy, seed) * Math.PI * 2;
  return [Math.cos(a), Math.sin(a)];
}

function perlin(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const xf = x - x0;
  const yf = y - y0;
  const u = smooth(xf);
  const v = smooth(yf);
  const g00 = grad(x0, y0, seed);
  const g10 = grad(x0 + 1, y0, seed);
  const g01 = grad(x0, y0 + 1, seed);
  const g11 = grad(x0 + 1, y0 + 1, seed);
  const n00 = g00[0] * xf + g00[1] * yf;
  const n10 = g10[0] * (xf - 1) + g10[1] * yf;
  const n01 = g01[0] * xf + g01[1] * (yf - 1);
  const n11 = g11[0] * (xf - 1) + g11[1] * (yf - 1);
  const nx0 = n00 * (1 - u) + n10 * u;
  const nx1 = n01 * (1 - u) + n11 * u;
  return (nx0 * (1 - v) + nx1 * v) * 1.4;
}

function fbm(x: number, y: number, seed: number, oct: number): number {
  let sum = 0;
  let amp = 0.5;
  let f = 1;
  for (let i = 0; i < oct; i++) {
    sum += perlin(x * f, y * f, seed + i * 31) * amp;
    amp *= 0.5;
    f *= 2.02;
  }
  return sum;
}

function worley(x: number, y: number, seed: number): [number, number] {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let best = 9;
  let second = 9;
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = xi + ox;
      const cy = yi + oy;
      const px = cx + hash2(cx, cy, seed);
      const py = cy + hash2(cx, cy, seed + 91);
      const d = Math.sqrt((px - x) * (px - x) + (py - y) * (py - y));
      if (d < best) {
        second = best;
        best = d;
      } else if (d < second) second = d;
    }
  }
  return [best, second - best];
}

/** Warp field for the 14 shapes. Same maths as the standalone tool. */
export function warpAt(shape: Shape, warp: number, warpSize: number, seed: number, u: number, v: number): [number, number] {
  if (shape === 'Flat') return [0, 0];
  const amp = warp * 0.24;
  if (amp === 0) return [0, 0];
  const f = 0.6 + warpSize * 1.5;
  const s = seed;
  const cx = u - 0.5;
  const cy = v - 0.5;
  let dx = 0;
  let dy = 0;
  let d = 0;

  if (shape === 'Simplex Noise') {
    dx = perlin(u * f * 3.1, v * f * 3.1, s) * amp;
    dy = perlin(u * f * 3.1 + 11.3, v * f * 3.1 + 7.7, s + 3) * amp;
  } else if (shape === 'Value Noise') {
    dx = (vnoise(u * f * 3.4, v * f * 3.4, s) - 0.5) * 2 * amp;
    dy = (vnoise(u * f * 3.4 + 17.1, v * f * 3.4 + 5.3, s + 5) - 0.5) * 2 * amp;
  } else if (shape === 'Smooth Noise') {
    dx = perlin(u * f * 1.15, v * f * 1.15, s) * amp * 1.4;
    dy = perlin(u * f * 1.15 + 3.9, v * f * 1.15 + 9.1, s + 2) * amp * 1.4;
  } else if (shape === 'FBM Noise') {
    dx = fbm(u * f * 2.2, v * f * 2.2, s, 4) * amp * 1.1;
    dy = fbm(u * f * 2.2 + 6.3, v * f * 2.2 + 2.7, s + 13, 4) * amp * 1.1;
  } else if (shape === 'Worley Noise') {
    const w = worley(u * f * 3.2, v * f * 3.2, s);
    dx = (w[0] - 0.5) * amp * 1.2;
    dy = (w[1] - 0.35) * amp * 1.2;
  } else if (shape === 'Voronoi Noise') {
    const w = worley(u * f * 2.6, v * f * 2.6, s + 7);
    dx = (w[1] - 0.3) * amp * 1.6;
    dy = (w[0] - 0.4) * amp * 1.6;
  } else if (shape === 'Domain Warping') {
    const q1 = fbm(u * f * 2, v * f * 2, s, 2);
    const q2 = fbm(u * f * 2 + 5.2, v * f * 2 + 1.3, s + 11, 2);
    dx = fbm(u * f * 2 + 4 * q1, v * f * 2 + 4 * q2, s + 23, 2) * amp * 1.2;
    dy = fbm(u * f * 2 + 4 * q2 + 3.1, v * f * 2 + 4 * q1 + 1.7, s + 41, 2) * amp * 1.2;
  } else if (shape === 'Circular') {
    d = Math.sqrt(cx * cx + cy * cy) + 1e-6;
    const ring = Math.sin(d * f * 9) * amp;
    dx = (cx / d) * ring;
    dy = (cy / d) * ring;
  } else if (shape === 'Oval') {
    const ex = cx * 1.7;
    const ey = cy * 0.75;
    d = Math.sqrt(ex * ex + ey * ey) + 1e-6;
    const orr = Math.sin(d * f * 8) * amp;
    dx = (ex / d) * orr;
    dy = (ey / d) * orr;
  } else if (shape === 'Waves') {
    dx = Math.sin((v * f * 2.2 + u * 0.7) * Math.PI * 2) * amp * 0.9;
    dy = Math.cos((u * f * 1.8 + v * 0.5) * Math.PI * 2) * amp * 0.9;
  } else if (shape === 'Rows') {
    dy = Math.sin((v * f * 4 + 0.15) * Math.PI * 2) * amp;
  } else if (shape === 'Columns') {
    dx = Math.sin((u * f * 4 + 0.15) * Math.PI * 2) * amp;
  } else if (shape === 'Gravity') {
    d = Math.sqrt(cx * cx + cy * cy) + 1e-6;
    const pull = (1 - Math.min(1, d * 1.6)) * amp * 1.6;
    dx = -(cx / d) * pull;
    dy = -(cy / d) * pull;
  }
  return [dx, dy];
}

/* ---------------- point layouts ---------------- */

export function layoutPoints(colours: readonly string[], style: StyleId, seed: number): Point[] {
  const n = colours.length;
  const def = styleById(style);
  const rnd = mulberry32(seed);
  const pts: Point[] = [];
  if (def.layout === 'line') {
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0.5 : i / (n - 1);
      pts.push({ x: 0.1 + 0.8 * t, y: 0.12 + 0.76 * t });
    }
  } else if (def.layout === 'grid') {
    const cols = Math.ceil(Math.sqrt(n));
    const rows = Math.ceil(n / cols);
    for (let i = 0; i < n; i++) {
      const gx = cols === 1 ? 0.5 : (i % cols) / (cols - 1);
      const gy = rows === 1 ? 0.5 : Math.floor(i / cols) / (rows - 1);
      const jx = def.id === 'mesh-grid' ? (rnd() - 0.5) * 0.12 : 0;
      const jy = def.id === 'mesh-grid' ? (rnd() - 0.5) * 0.12 : 0;
      pts.push({ x: 0.12 + 0.76 * (gx + jx), y: 0.12 + 0.76 * (gy + jy) });
    }
  } else {
    const g = Math.ceil(Math.sqrt(n));
    const r = Math.ceil(n / g);
    for (let i = 0; i < n; i++) {
      const cx = g === 1 ? 0.5 : (i % g) / (g - 1);
      const cy = r === 1 ? 0.5 : Math.floor(i / g) / (r - 1);
      pts.push({ x: 0.08 + 0.84 * (cx + (rnd() - 0.5) * 0.4), y: 0.08 + 0.84 * (cy + (rnd() - 0.5) * 0.4) });
    }
  }
  return pts.map((p) => ({ x: Math.max(0.06, Math.min(0.94, p.x)), y: Math.max(0.07, Math.min(0.93, p.y)) }));
}

export const styleById = (id: string): Style => STYLES.find((s) => s.id === id) ?? STYLES[0]!;

/* ---------------- render ---------------- */

/**
 * Renders the gradient into a raw RGBA buffer. No DOM: usable in a worker or a test.
 * Rows y0..y1 only, so a very large export can be painted in bands instead of
 * allocating one buffer of the whole image.
 */
export function renderPixels(spec: GradientSpec, W: number, H: number, y0 = 0, y1 = H): Uint8ClampedArray<ArrayBuffer> {
  const from = Math.max(0, Math.min(H, Math.round(y0)));
  const to = Math.max(from, Math.min(H, Math.round(y1)));
  const buf: Uint8ClampedArray<ArrayBuffer> = new Uint8ClampedArray(W * (to - from) * 4);
  const def = styleById(spec.style);
  const cols = spec.colours.map(hexToRgb);
  const pts = (spec.points.length === spec.colours.length ? spec.points : layoutPoints(spec.colours, spec.style, spec.seed)).map((p, i) => ({
    x: p.x,
    y: p.y,
    c: cols[i] ?? [0, 0, 0],
  }));
  const power = def.power;
  const useWarp = def.warp;
  const grain = spec.noise;
  let k = 0;
  for (let y = from; y < to; y++) {
    const v = H === 1 ? 0 : y / (H - 1);
    for (let x = 0; x < W; x++) {
      const u = W === 1 ? 0 : x / (W - 1);
      let su = u;
      let sv = v;
      if (useWarp) {
        const w = warpAt(spec.shape, spec.warp, spec.warpSize, spec.seed, u, v);
        su = u + w[0];
        sv = v + w[1];
      }
      let r = 0;
      let g = 0;
      let b = 0;
      let wsum = 0;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i]!;
        const dx = su - p.x;
        const dy = sv - p.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 1e-7) {
          r = p.c[0];
          g = p.c[1];
          b = p.c[2];
          wsum = 1;
          break;
        }
        const wt = 1 / Math.pow(d2, power / 2);
        r += p.c[0] * wt;
        g += p.c[1] * wt;
        b += p.c[2] * wt;
        wsum += wt;
      }
      r /= wsum;
      g /= wsum;
      b /= wsum;
      if (grain > 0) {
        const nz = (hash2(x, y, spec.seed + 91) - 0.5) * 150 * grain;
        r += nz;
        g += nz;
        b += nz;
      }
      buf[k] = r < 0 ? 0 : r > 255 ? 255 : r;
      buf[k + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      buf[k + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
      buf[k + 3] = 255;
      k += 4;
    }
  }
  return buf;
}

export function previewDims(width: number, height: number): { w: number; h: number } {
  const longest = Math.max(width, height);
  if (longest <= PREVIEW_MAX) return { w: Math.max(1, width), h: Math.max(1, height) };
  const f = PREVIEW_MAX / longest;
  return { w: Math.max(1, Math.round(width * f)), h: Math.max(1, Math.round(height * f)) };
}

/* ---------------- palette from a photo (k-means, on this device) ---------------- */

export interface PaletteRead {
  colours: string[];
  /** How many colours came out of the photo; the rest are shades of those. */
  read: number;
}

/** Reads up to k colours from a decoded image. The image stays in this tab. */
export function extractPalette(image: ImageBitmap | HTMLCanvasElement, k = 6): PaletteRead | null {
  const S = 72;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  g.drawImage(image, 0, 0, S, S);
  const data = g.getImageData(0, 0, S, S).data;
  const pixels: [number, number, number][] = [];
  for (let i = 0; i < data.length; i += 4) {
    if ((data[i + 3] ?? 0) < 160) continue;
    const p: [number, number, number] = [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0];
    const lum = luminance(p);
    if (lum > 246 || lum < 9) continue;
    pixels.push(p);
  }
  if (!pixels.length) return null;
  const kk = Math.min(k, Math.max(2, pixels.length));

  const vivid = pixels.filter((q) => saturation(q) > 0.18);
  const pool = vivid.length >= kk ? vivid : pixels;
  const rnd = mulberry32(20261224);
  const centres: number[][] = [];
  for (let s = 0; s < kk; s++) centres.push([...(pool[Math.floor(rnd() * pool.length)] ?? pixels[0]!)]);

  for (let it = 0; it < 12; it++) {
    const sums: number[][] = [];
    const counts: number[] = [];
    for (let j = 0; j < kk; j++) {
      sums.push([0, 0, 0]);
      counts.push(0);
    }
    for (const px of pixels) {
      let best = 0;
      let bestD = Infinity;
      for (let m = 0; m < kk; m++) {
        const cm = centres[m]!;
        const dr = px[0] - (cm[0] ?? 0);
        const dg = px[1] - (cm[1] ?? 0);
        const db = px[2] - (cm[2] ?? 0);
        const dd = dr * dr + dg * dg + db * db;
        if (dd < bestD) {
          bestD = dd;
          best = m;
        }
      }
      const sm = sums[best]!;
      sm[0] = (sm[0] ?? 0) + px[0];
      sm[1] = (sm[1] ?? 0) + px[1];
      sm[2] = (sm[2] ?? 0) + px[2];
      counts[best] = (counts[best] ?? 0) + 1;
    }
    for (let n = 0; n < kk; n++) {
      const cn = counts[n] ?? 0;
      if (!cn) continue;
      const sm = sums[n]!;
      centres[n] = [(sm[0] ?? 0) / cn, (sm[1] ?? 0) / cn, (sm[2] ?? 0) / cn];
    }
  }

  const out: number[][] = [];
  for (const cc of centres) {
    const dup = out.some((o) => Math.abs((o[0] ?? 0) - (cc[0] ?? 0)) + Math.abs((o[1] ?? 0) - (cc[1] ?? 0)) + Math.abs((o[2] ?? 0) - (cc[2] ?? 0)) < 24);
    if (!dup) out.push(cc);
  }
  out.sort((a, b) => luminance(a) - luminance(b));
  if (!out.length) return null;
  const read = out.length;
  const shades = [1.55, 0.52, 1.95, 0.34, 1.25, 0.72];
  let guard = 0;
  while (out.length < 3 && guard < 6) {
    const src = out[guard % read]!;
    const up = shades[guard % shades.length] ?? 1;
    out.push([(src[0] ?? 0) * up + 6, (src[1] ?? 0) * up + 6, (src[2] ?? 0) * up + 6]);
    guard++;
  }
  out.sort((a, b) => luminance(a) - luminance(b));
  return { colours: out.slice(0, MAX_COLOURS).map((cc) => rgbToHex(cc[0] ?? 0, cc[1] ?? 0, cc[2] ?? 0)), read };
}

/* ---------------- spec plumbing ---------------- */

export function specFromPalette(colours: string[], base: Partial<GradientSpec> = {}): GradientSpec {
  const seed = base.seed ?? Math.floor(Math.random() * 100000);
  const style = base.style ?? 'sharp';
  return {
    ...DEFAULT_SPEC,
    ...base,
    colours: colours.slice(0, MAX_COLOURS),
    seed,
    points: layoutPoints(colours.slice(0, MAX_COLOURS), style, seed),
  };
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));

/** Normalises anything the API or a saved record hands back into a drawable spec. */
export function sanitiseSpec(input: unknown): { spec: GradientSpec; errors: string[] } {
  const errors: string[] = [];
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;

  const coloursIn = Array.isArray(raw.colours) ? raw.colours : Array.isArray(raw.palette) ? raw.palette : [];
  const colours = (coloursIn as unknown[])
    .map((c) => (typeof c === 'string' ? normaliseHex(c) : null))
    .filter((c): c is string => !!c)
    .slice(0, MAX_COLOURS);
  if (!colours.length) {
    errors.push('colours: give 1 to 10 hex colours, for example ["#EB4679", "#051681"].');
    colours.push(...DEFAULT_SPEC.colours);
  }

  const style = typeof raw.style === 'string' && STYLES.some((s) => s.id === raw.style) ? (raw.style as StyleId) : DEFAULT_SPEC.style;
  if (raw.style !== undefined && style !== raw.style) errors.push(`style: use one of ${STYLES.map((s) => s.id).join(', ')}.`);

  const shape = typeof raw.shape === 'string' && (SHAPES as readonly string[]).includes(raw.shape) ? (raw.shape as Shape) : DEFAULT_SPEC.shape;
  if (raw.shape !== undefined && shape !== raw.shape) errors.push(`shape: use one of ${SHAPES.join(', ')}.`);

  const num = (key: keyof typeof LIMITS, fallback: number, round = false): number => {
    const v = raw[key];
    if (!isNum(v)) return fallback;
    const r = LIMITS[key];
    const out = clamp(round ? Math.round(v) : v, r.min, r.max);
    if (out !== v) errors.push(`${key}: kept inside ${r.min} to ${r.max}.`);
    return out;
  };

  const seed = isNum(raw.seed) ? Math.abs(Math.round(raw.seed)) : Math.floor(Math.random() * 100000);
  const width = num('width', DEFAULT_SPEC.width, true);
  const height = num('height', DEFAULT_SPEC.height, true);
  const scale = num('scale', DEFAULT_SPEC.scale, true);

  const pointsIn = Array.isArray(raw.points) ? raw.points : [];
  const points: Point[] =
    pointsIn.length === colours.length
      ? (pointsIn as unknown[]).map((p) => {
          const o = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
          return { x: clamp(isNum(o.x) ? o.x : 0.5, 0, 1), y: clamp(isNum(o.y) ? o.y : 0.5, 0, 1) };
        })
      : layoutPoints(colours, style, seed);

  return {
    spec: {
      colours,
      points,
      style,
      shape,
      warp: num('warp', DEFAULT_SPEC.warp),
      warpSize: num('warpSize', DEFAULT_SPEC.warpSize),
      noise: num('noise', DEFAULT_SPEC.noise),
      seed,
      width,
      height,
      scale,
    },
    errors,
  };
}

/** Stable fingerprint of the settings, so a saved gradient can be matched later. */
export function specKey(spec: GradientSpec): string {
  const round = (v: number): number => Math.round(v * 1000) / 1000;
  return [
    spec.colours.join(','),
    spec.style,
    spec.shape,
    round(spec.warp),
    round(spec.warpSize),
    round(spec.noise),
    spec.seed,
    spec.width,
    spec.height,
    spec.scale,
    spec.points.map((p) => `${round(p.x)}:${round(p.y)}`).join(';'),
  ].join('|');
}
