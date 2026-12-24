import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, PageHeader, Slider, Toggle, useToast } from '@kstudio/ui';
import { alphaBounds, canvasBlob, ctx2d, drawCover, makeCanvas, windowToZoomPan, type Src } from '../../lib/draw';
import { Field, FilePick, inputCls, Layout, PickButton, Stage, useBitmaps, useExporter, usePreview } from '../../lib/kit';
import { colourCorrect, edgeColour, faceWindow, levelImage, type ColourInfo } from '../../lib/autofix';
import { detectFace, type Face } from '../../lib/face';
import { StageLoading } from '../../lib/DotField';
import { PrinterOverlay, type PrintJob } from '../../lib/PrinterOverlay';
import { ModelPicker } from '../../lib/ModelPicker';
import { useSettings } from '../../lib/settings';
import { usePlatform } from '../../platform/types';
import { messageOf } from '../../lib/files';

/** Sizes in mm (width × height). */
export const PRESETS: Record<string, { label: string; w: number; h: number }> = {
  inp: { label: 'India passport 35×45 mm', w: 35, h: 45 },
  in: { label: 'India 51×51 mm (2×2 in)', w: 51, h: 51 },
  us: { label: 'USA 51×51 mm (2×2 in)', w: 51, h: 51 },
  uk: { label: 'UK / Schengen 35×45 mm', w: 35, h: 45 },
  cn: { label: 'China 33×48 mm', w: 33, h: 48 },
  ca: { label: 'Canada 50×70 mm', w: 50, h: 70 },
  sa: { label: 'Saudi Arabia 40×60 mm', w: 40, h: 60 },
  my: { label: 'Malaysia 35×50 mm', w: 35, h: 50 },
  au: { label: 'Australia 35×45 mm', w: 35, h: 45 },
};
export const PAPERS: Record<string, { label: string; w: number; h: number }> = {
  '4x6': { label: '4×6 in', w: 101.6, h: 152.4 },
  '5x7': { label: '5×7 in', w: 127, h: 177.8 },
  a5: { label: 'A5', w: 148, h: 210 },
  a4: { label: 'A4', w: 210, h: 297 },
  a3: { label: 'A3', w: 297, h: 420 },
};
const DPI = 300;
export const mmToPx = (mm: number) => Math.round((mm / 25.4) * DPI);

interface P { country: string; bg: string; zoom: number; panX: number; panY: number; bright: number; contrast: number; sat: number; rot?: number }
export function renderPhoto(c: HTMLCanvasElement, src: Src, p: P, scale: number): void {
  const pr = PRESETS[p.country] ?? PRESETS.in!;
  const w = Math.round(mmToPx(pr.w) * scale), h = Math.round(mmToPx(pr.h) * scale);
  c.width = w; c.height = h;
  const g = ctx2d(c);
  g.fillStyle = p.bg; g.fillRect(0, 0, w, h);
  g.filter = `brightness(${p.bright}%) contrast(${p.contrast}%) saturate(${p.sat}%)`;
  if (p.rot) { g.translate(w / 2, h / 2); g.rotate((p.rot * Math.PI) / 180); g.translate(-w / 2, -h / 2); }
  drawCover(g, src, 0, 0, w, h, p.zoom, p.panX, p.panY);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.filter = 'none';
}

/** True-size layout (never shrink-to-fit). Picks the paper orientation that fits the most photos. */
/** Default page margin per paper, from printer documents (see docs): 5 mm, A3 6 mm. */
export const defaultMarginMm = (paper: string) => (paper === 'a3' ? 6 : 5);

export function sheetLayout(paper: string, country: string, copies: number | null, gapMm = 1, marginMm = 5) {
  const pp = PAPERS[paper] ?? PAPERS['4x6']!, pr = PRESETS[country] ?? PRESETS.in!;
  const pw = mmToPx(pr.w), ph = mmToPx(pr.h), gap = mmToPx(gapMm), margin = mmToPx(marginMm);
  const fit = (W: number, H: number) => ({ cols: Math.max(0, Math.floor((W - 2 * margin + gap) / (pw + gap))), rows: Math.max(0, Math.floor((H - 2 * margin + gap) / (ph + gap))) });
  const P = { W: mmToPx(pp.w), H: mmToPx(pp.h) }, Ls = { W: P.H, H: P.W };
  const fp = fit(P.W, P.H), fl = fit(Ls.W, Ls.H);
  const land = fl.cols * fl.rows > fp.cols * fp.rows;
  const { W, H } = land ? Ls : P;
  const { cols, rows } = land ? fl : fp;
  const max = cols * rows;
  const n = Math.min(copies ?? max, max);
  // Centre what is actually printed, same gap on both axes.
  const usedCols = Math.min(cols, Math.max(n, 1)), usedRows = Math.max(1, Math.ceil(n / Math.max(cols, 1)));
  const gridW = usedCols * pw + Math.max(0, usedCols - 1) * gap, gridH = usedRows * ph + Math.max(0, usedRows - 1) * gap;
  const x0 = Math.round((W - gridW) / 2), y0 = Math.round((H - gridH) / 2);
  const mmOf = (v: number) => Math.round((v / 300) * 25.4 * 10) / 10;
  const marginX = mmOf(x0), marginY = mmOf(y0);
  return { W, H, pw, ph, gap, margin, cols, rows, max, n, x0, y0, marginX, marginY, landscape: land, paperMm: pp };
}

export function renderSheet(c: HTMLCanvasElement, single: HTMLCanvasElement, paper: string, country: string, copies: number | null, scale: number, gapMm = 1, marginMm = 5): void {
  const L = sheetLayout(paper, country, copies, gapMm, marginMm);
  c.width = Math.round(L.W * scale); c.height = Math.round(L.H * scale);
  const g = ctx2d(c);
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < L.n; i++) {
    const x = (L.x0 + (i % L.cols) * (L.pw + L.gap)) * scale, y = (L.y0 + Math.floor(i / L.cols) * (L.ph + L.gap)) * scale;
    g.drawImage(single, x, y, L.pw * scale, L.ph * scale);
    g.strokeStyle = '#999'; g.lineWidth = Math.max(1, 2 * scale); g.strokeRect(x, y, L.pw * scale, L.ph * scale);
  }
}

const STEPS = ['Upload', 'Size', 'Crop & colour', 'Background', 'Print layout', 'Download'] as const;

/** Prints the sheet at true size: the page size is forced to the chosen paper. */
function printSheet(url: string, wMm: number, hMm: number): void {
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.append(f);
  const d = f.contentDocument!;
  d.open();
  d.write(`<!doctype html><title>KStudio One print</title><style>@page{size:${wMm}mm ${hMm}mm;margin:0}html,body{margin:0}img{width:${wMm}mm;height:${hMm}mm;display:block}</style><img src="${url}">`);
  d.close();
  const img = d.querySelector('img')!;
  const go = () => { f.contentWindow?.focus(); f.contentWindow?.print(); window.setTimeout(() => f.remove(), 60_000); };
  if (img.complete) go(); else img.onload = go;
}

export const PASSPORT_SHORTCUTS: [string, string][] = [
  ['Drag (mouse or finger)', 'move the photo'],
  ['Scroll wheel or two-finger pinch', 'zoom'],
  ['Arrow keys', 'move (hold Shift for bigger steps)'],
  ['+ and -', 'zoom in and out'],
  ['[ and ]', 'rotate 0.1 degrees'],
  ['A', 'run auto crop, alignment and colour again'],
  ['0', 'reset crop and rotation'],
  ['Tab', 'focus the photo first, then press the keys above'],
];

const clampMm = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v * 10) / 10)) : d);

/** Presets plus a custom value in mm. */
function MmField({ label, value, presets, max, onChange, testId }: { label: string; value: number; presets: number[]; max: number; onChange: (v: number) => void; testId: string }) {
  const [custom, setCustom] = useState(!presets.includes(value));
  const sel = custom ? 'custom' : String(value);
  return (
    <Field label={label}>
      <div className="flex gap-2">
        <select className={inputCls} value={sel} data-testid={`${testId}-select`} onChange={(e) => { if (e.target.value === 'custom') setCustom(true); else { setCustom(false); onChange(Number(e.target.value)); } }}>
          {presets.map((v) => <option key={v} value={v}>{v} mm</option>)}
          <option value="custom">Custom</option>
        </select>
        {custom && <input type="number" min={0} max={max} step={0.5} className={inputCls} aria-label={`${label} in mm`} data-testid={`${testId}-custom`} value={value} onChange={(e) => onChange(clampMm(Number(e.target.value), 0, max, value))} />}
      </div>
    </Field>
  );
}

function LabeledToggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <div className="flex min-h-tap items-center justify-between gap-3"><span className="text-callout">{label}</span><Toggle checked={checked} onChange={onChange} label={label} /></div>;
}

export function PassportScreen() {
  const platform = usePlatform();
  const toast = useToast();
  const [settings, setSettings] = useSettings();
  const { items, add, clear } = useBitmaps();
  const [step, setStep] = useState(0);
  const [cut, setCut] = useState<ImageBitmap | null>(null);
  const [useCut, setUseCut] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copies, setCopies] = useState<number | null>(null); // null = maximum that fits
  const [p, setP] = useState(() => ({ bg: settings.passportBg || '#ffffff', zoom: 1, panX: 0, panY: 0, bright: 100, contrast: 100, sat: 100, rot: 0 }));
  const [work, setWork] = useState<HTMLCanvasElement | null>(null);
  const [face, setFace] = useState<Face | null>(null);
  const [autoMsg, setAutoMsg] = useState('');
  const [autoInfo, setAutoInfo] = useState<{ roll: number; headPct: number; colour: ColourInfo | null } | null>(null);
  const [showOrig, setShowOrig] = useState(false);
  const [job, setJob] = useState<PrintJob | null>(null);
  const [rerun, setRerun] = useState(0);
  const manualCrop = useRef(false);
  const country = settings.passportCountry in PRESETS ? settings.passportCountry : 'inp';
  const paper = settings.passportPaper in PAPERS ? settings.passportPaper : '4x6';
  const orig = items[0];
  const aCrop = settings.passportAutoCrop, aAlign = settings.passportAutoAlign, aColour = settings.passportAutoColour;
  const origId = orig?.bmp;
  useEffect(() => {
    if (!orig) { setWork(null); setFace(null); setAutoInfo(null); setAutoMsg(''); return; }
    let dead = false;
    void (async () => {
      let s: Src = orig.bmp;
      const f0 = await detectFace(s);
      let f = f0, roll = 0;
      if (aAlign && f0 && Math.abs(f0.rollDeg) > 0.5) {
        roll = f0.rollDeg;
        s = levelImage(s, roll, edgeColour(s));
        f = (await detectFace(s)) ?? f0;
      }
      let colour: ColourInfo | null = null;
      if (aColour) { const r = colourCorrect(s, f); s = r.canvas; colour = r.info; }
      if (dead) return;
      const w: Src = s;
      setWork(w === orig.bmp ? null : (w as HTMLCanvasElement));
      setFace(f);
      let headPct = 0;
      if (aCrop && !manualCrop.current) {
        if (f) {
          const win = faceWindow(f, { w: pr.w, h: pr.h }, { w: w.width, h: w.height });
          headPct = win.headPct;
          setP((cur) => ({ ...cur, ...windowToZoomPan({ w: w.width, h: w.height }, { w: pr.w, h: pr.h }, { sx: win.sx, sy: win.sy, sw: win.sw }) }));
        } else setP((cur) => ({ ...cur, zoom: 1, panX: 0, panY: 0 }));
      }
      setAutoInfo({ roll, headPct, colour });
      setAutoMsg(f ? (f.faces > 1 ? `${f.faces} faces found. Using the largest.` : '') : 'No face found. Using a centred crop, no levelling.');
    })();
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [origId, aCrop, aAlign, aColour, country, rerun]);
  const base: Src | undefined = !showOrig && work ? work : orig?.bmp;
  const src: Src | undefined = useCut && cut && !showOrig ? cut : base;
  const params = useMemo<P>(() => ({ ...p, country }), [p, country]);
  const pr = PRESETS[country]!;
  const gapMm = clampMm(settings.passportGap, 0, 20, 1), marginMm = clampMm(settings.passportMargin, 0, 30, defaultMarginMm(paper));
  const L = sheetLayout(paper, country, copies, gapMm, marginMm);
  const sheetView = step >= 4;
  const full = sheetView ? { w: L.W, h: L.H } : { w: mmToPx(pr.w), h: mmToPx(pr.h) };
  const ref = usePreview((c, s) => {
    if (!src) return;
    if (!sheetView) return renderPhoto(c, src, params, s);
    const one = makeCanvas(mmToPx(pr.w) * s, mmToPx(pr.h) * s);
    renderPhoto(one, src, params, s);
    renderSheet(c, one, paper, country, copies, s, gapMm, marginMm);
  }, [src, params, sheetView, paper, copies, country, gapMm, marginMm], src ? full : null);

  // Canvas adjustment in step 3: mouse and touch drag to move, wheel and pinch to zoom, keyboard on the focused canvas.
  const pRef = useRef(p); pRef.current = p;
  const srcRef = useRef<Src | undefined>(undefined); srcRef.current = src;
  useEffect(() => {
    const c = ref.current;
    if (step !== 2 || !c) return;
    const upd = (f: (cur: typeof p) => typeof p) => { manualCrop.current = true; setP(f(pRef.current)); };
    const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
    const geom = () => {
      const S = srcRef.current; if (!S) return null;
      const k0 = Math.max(pr.w / S.width, pr.h / S.height);
      const sw = pr.w / k0 / pRef.current.zoom, sh = sw * (pr.h / pr.w);
      return { S, sw, sh, rx: (S.width - sw) / 2, ry: (S.height - sh) / 2 };
    };
    const pts = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    const down = (e: PointerEvent) => { c.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); c.focus(); if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a!.x - b!.x, a!.y - b!.y); } };
    const move = (e: PointerEvent) => {
      const prev = pts.get(e.pointerId); if (!prev) return;
      const cur = { x: e.clientX, y: e.clientY }; pts.set(e.pointerId, cur);
      const g = geom(); if (!g) return;
      if (pts.size === 2) {
        const [a, b] = [...pts.values()]; const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
        if (pinch > 0) upd((q) => ({ ...q, zoom: clamp(q.zoom * (d / pinch), 1, 4) }));
        pinch = d; return;
      }
      const r = c.getBoundingClientRect();
      const kx = g.sw / r.width, ky = g.sh / r.height;
      upd((q) => ({ ...q, panX: g.rx > 0 ? clamp(q.panX - ((cur.x - prev.x) * kx) / g.rx, -1, 1) : 0, panY: g.ry > 0 ? clamp(q.panY - ((cur.y - prev.y) * ky) / g.ry, -1, 1) : 0 }));
    };
    const up = (e: PointerEvent) => { pts.delete(e.pointerId); pinch = 0; };
    const wheel = (e: WheelEvent) => { e.preventDefault(); upd((q) => ({ ...q, zoom: clamp(q.zoom * (e.deltaY < 0 ? 1.05 : 1 / 1.05), 1, 4) })); };
    const key = (e: KeyboardEvent) => {
      const big = e.shiftKey ? 5 : 1, g = geom();
      const mv = (dx: number, dy: number) => g && upd((q) => ({ ...q, panX: g.rx > 0 ? clamp(q.panX + (dx * big * 0.02), -1, 1) : 0, panY: g.ry > 0 ? clamp(q.panY + (dy * big * 0.02), -1, 1) : 0 }));
      let hit = true;
      if (e.key === 'ArrowLeft') mv(-1, 0); else if (e.key === 'ArrowRight') mv(1, 0); else if (e.key === 'ArrowUp') mv(0, -1); else if (e.key === 'ArrowDown') mv(0, 1);
      else if (e.key === '+' || e.key === '=') upd((q) => ({ ...q, zoom: clamp(q.zoom + 0.05 * big, 1, 4) }));
      else if (e.key === '-' || e.key === '_') upd((q) => ({ ...q, zoom: clamp(q.zoom - 0.05 * big, 1, 4) }));
      else if (e.key === '[') upd((q) => ({ ...q, rot: clamp((q.rot ?? 0) - 0.1 * big, -15, 15) }));
      else if (e.key === ']') upd((q) => ({ ...q, rot: clamp((q.rot ?? 0) + 0.1 * big, -15, 15) }));
      else if (e.key === '0') upd((q) => ({ ...q, zoom: 1, panX: 0, panY: 0, rot: 0 }));
      else if (e.key.toLowerCase() === 'a') { manualCrop.current = false; setRerun((n) => n + 1); }
      else hit = false;
      if (hit) e.preventDefault();
    };
    c.tabIndex = 0; c.style.touchAction = 'none'; c.style.cursor = 'grab'; c.setAttribute('aria-label', 'Photo crop. Drag to move, scroll or pinch to zoom, arrow keys to move, plus and minus to zoom.');
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move); c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', wheel, { passive: false }); c.addEventListener('keydown', key);
    return () => { c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', up); c.removeEventListener('pointercancel', up); c.removeEventListener('wheel', wheel); c.removeEventListener('keydown', key); c.removeAttribute('tabindex'); c.style.touchAction = ''; c.style.cursor = ''; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, !!orig, pr.w, pr.h]);
  const exportFile = useExporter('passport');
  const reset = () => { manualCrop.current = false; setCut(null); setUseCut(false); setStep(0); };

  const removeBg = async () => {
    if (!orig) return;
    setBusy(true);
    try {
      const f = await (async () => { const inp: Src = work ?? orig.bmp; const c = makeCanvas(inp.width, inp.height); ctx2d(c).drawImage(inp, 0, 0); return new File([await canvasBlob(c)], 'photo.png', { type: 'image/png' }); })();
      const bmp = await createImageBitmap(await platform.removeBackground(f));
      setCut(bmp); setUseCut(true);
      if (!(aCrop && face && !manualCrop.current)) autoFrame(bmp);
    } catch (e) {
      toast(messageOf(e, 'The background could not be removed.'));
    } finally { setBusy(false); }
  };
  /** Approximate framing from the cut-out (top of head near the top edge). Not face detection. */
  const autoFrame = (bmp: ImageBitmap) => {
    const b = alphaBounds(bmp);
    if (!b) return toast('Could not find the subject to frame.');
    const sh = (b.y1 - b.y0) / 0.94;
    const sw = sh * (pr.w / pr.h);
    const sx = Math.max(0, Math.min(bmp.width - sw, b.cx - sw / 2));
    const sy = Math.max(0, Math.min(bmp.height - sh, b.y0 - 0.06 * sh));
    setP((cur) => ({ ...cur, ...windowToZoomPan({ w: bmp.width, h: bmp.height }, { w: pr.w, h: pr.h }, { sx, sy, sw }) }));
  };

  const single = () => { const c = makeCanvas(mmToPx(pr.w), mmToPx(pr.h)); renderPhoto(c, src!, params, 1); return c; };
  const sheet = () => { const c = makeCanvas(L.W, L.H); renderSheet(c, single(), paper, country, copies, 1, gapMm, marginMm); return c; };
  const doPhoto = async () => { if (src) await exportFile(`passport-${country}.png`, await canvasBlob(single())); };
  const doSheet = async () => { if (src) await exportFile(`passport-sheet-${country}-${paper}.png`, await canvasBlob(sheet())); };
  const doPrint = async () => {
    if (!src) return;
    const c = sheet();
    const blob = await canvasBlob(c);
    const url = URL.createObjectURL(blob);
    const reduce = document.documentElement.dataset.motion === 'reduce';
    const phone = window.matchMedia('(pointer: coarse)').matches;
    const label = `${paper.toUpperCase()} sheet · ${L.paperMm.w} × ${L.paperMm.h} mm`;
    setJob({ src: url, ratio: c.width / c.height, label, phase: 'feed' });
    await new Promise((r) => setTimeout(r, reduce ? 150 : 1900));
    setJob((j) => (j ? { ...j, phase: 'sent' } : j));
    printSheet(url, L.landscape ? L.paperMm.h : L.paperMm.w, L.landscape ? L.paperMm.w : L.paperMm.h);
    window.setTimeout(() => { setJob((j) => (j && j.src === url ? null : j)); URL.revokeObjectURL(url); }, phone ? 6000 : 2500);
  };

  const canNext = step === 0 ? !!orig : step === 3 ? !busy : true;
  const nav = (
    <div className="mt-2 flex gap-2">
      <Button onClick={() => setStep(step - 1)} disabled={step === 0}>Back</Button>
      {step < STEPS.length - 1 && <Button variant="primary" data-testid="next" onClick={() => setStep(step + 1)} disabled={!canNext}>{step === 3 && !cut ? 'Skip' : 'Next'}</Button>}
    </div>
  );

  return (
    <>
      {job && <PrinterOverlay job={job} onClose={() => setJob(null)} />}
      <PageHeader title="Passport Studio" subtitle="Exact-size ID photos and print sheets at 300 DPI. Everything stays on this device." />
      <ol className="mb-4 flex flex-wrap gap-2" aria-label="Steps" data-testid="steps">
        {STEPS.map((label, i) => (
          <li key={label}>
            <button type="button" aria-current={i === step ? 'step' : undefined} disabled={i > 0 && !orig} onClick={() => setStep(i)} className={`flex min-h-tap items-center gap-2 rounded-full px-3 text-callout ${i === step ? 'bg-blue text-white' : 'bg-fill text-label-2'}`}>
              <b className="tabular-nums">{i + 1}</b>{label}
            </button>
          </li>
        ))}
      </ol>
      <Layout
        stage={<Stage canvasRef={ref} overlay={busy ? <StageLoading label="Removing background" /> : undefined} empty={!src ? <FilePick label="Choose a photo" onFiles={(f) => { setCut(null); setUseCut(false); void add(f.slice(0, 1), 1).then(() => setStep(1)); }} /> : undefined} />}
        panel={
          <>
            <b className="text-headline" data-testid="step-title">{step + 1}. {STEPS[step]}</b>
            {step === 0 && (orig ? <><p className="text-callout text-label-2">{orig.name}, {orig.bmp.width}×{orig.bmp.height}px</p><div className="flex gap-2"><PickButton label="Change photo" onFiles={(f) => { reset(); void add(f.slice(0, 1), 1); }} /><Button onClick={() => { clear(); reset(); }}>Clear</Button></div></> : <p className="text-callout text-label-2">Choose a photo on the left. JPG, PNG, WebP, TIFF or HEIC.</p>)}
            {step === 1 && (
              <>
                <Field label="Photo size"><select className={inputCls} value={country} onChange={(e) => { setSettings({ passportCountry: e.target.value }); setP((c) => ({ ...c, zoom: 1, panX: 0, panY: 0 })); }}>{Object.entries(PRESETS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
                <p className="text-footnote text-label-2">The crop template in the next step follows this size: {pr.w}×{pr.h} mm, {mmToPx(pr.w)}×{mmToPx(pr.h)} px.</p>
              </>
            )}
            {step === 2 && (
              <>
                <LabeledToggle checked={aCrop} onChange={(v) => { manualCrop.current = false; setSettings({ passportAutoCrop: v }); }} label="Auto crop to the size template (face based)" />
                <LabeledToggle checked={aAlign} onChange={(v) => setSettings({ passportAutoAlign: v })} label="Auto alignment (level the eye line)" />
                <LabeledToggle checked={aColour} onChange={(v) => setSettings({ passportAutoColour: v })} label="Auto colour (exposure and white balance)" />
                <p className="text-footnote text-label-2" data-testid="auto-status">
                  {autoMsg || (autoInfo ? `Tilt corrected: ${aAlign ? autoInfo.roll.toFixed(1) : '0.0'}°. ${aCrop && autoInfo.headPct ? `Head fills about ${Math.round(autoInfo.headPct * 100)}% of the photo height (estimate).` : ''} ${aColour && autoInfo.colour ? `Exposure ${Math.round(autoInfo.colour.meanBefore * 100)}% to ${Math.round(autoInfo.colour.meanAfter * 100)}%.` : ''}` : 'Looking for a face…')}
                </p>
                <div className="flex gap-2">
                  <Button onClick={() => { manualCrop.current = false; setP({ ...p, zoom: 1, panX: 0, panY: 0, rot: 0, bright: 100, contrast: 100, sat: 100 }); setRerun((n) => n + 1); }}>Run auto again</Button>
                  <Button data-testid="compare" onPointerDown={() => setShowOrig(true)} onPointerUp={() => setShowOrig(false)} onPointerLeave={() => setShowOrig(false)}>Hold to see original</Button>
                </div>
                <details className="text-footnote text-label-2" data-testid="shortcuts"><summary className="min-h-tap cursor-pointer py-2">Keyboard, mouse and touch</summary><ul className="list-disc pl-5">{PASSPORT_SHORTCUTS.map(([k, d]) => <li key={k}><b>{k}</b>: {d}</li>)}</ul></details>
                <Slider label="Extra rotation" value={p.rot ?? 0} min={-15} max={15} step={0.1} display={`${(p.rot ?? 0).toFixed(1)}°`} onChange={(rot) => setP({ ...p, rot })} />
                <Slider label="Zoom" value={p.zoom} min={1} max={4} step={0.02} display={`${p.zoom.toFixed(2)}×`} onChange={(zoom) => { manualCrop.current = true; setP({ ...p, zoom }); }} />
                <Slider label="Move left/right" value={p.panX} min={-1} max={1} step={0.02} display={p.panX.toFixed(2)} onChange={(panX) => { manualCrop.current = true; setP({ ...p, panX }); }} />
                <Slider label="Move up/down" value={p.panY} min={-1} max={1} step={0.02} display={p.panY.toFixed(2)} onChange={(panY) => { manualCrop.current = true; setP({ ...p, panY }); }} />
                <Slider label="Brightness" value={p.bright} min={50} max={150} display={`${p.bright}%`} onChange={(bright) => setP({ ...p, bright })} />
                <Slider label="Contrast" value={p.contrast} min={50} max={150} display={`${p.contrast}%`} onChange={(contrast) => setP({ ...p, contrast })} />
                <Slider label="Colour" value={p.sat} min={0} max={200} display={`${p.sat}%`} onChange={(sat) => setP({ ...p, sat })} />
                <Button onClick={() => { manualCrop.current = true; setP({ ...p, zoom: 1, panX: 0, panY: 0, rot: 0, bright: 100, contrast: 100, sat: 100 }); }}>Reset crop and colour</Button>
              </>
            )}
            {step === 3 && (
              <>
                <ModelPicker disabled={busy} />
                <Button variant="primary" disabled={!orig || busy} onClick={() => void removeBg()}>{busy ? 'Removing background…' : cut ? 'Redo background removal' : 'Remove background and frame'}</Button>
                {cut && <LabeledToggle checked={useCut} onChange={setUseCut} label="Use cut-out with background colour" />}
                <Field label="Background colour"><input type="color" value={p.bg} onChange={(e) => setP({ ...p, bg: e.target.value })} /></Field>
                <p className="text-footnote text-label-2">Framing uses the face found in step 3 when auto crop is on. Skip this step to keep the original background.</p>
              </>
            )}
            {step === 4 && (
              <>
                <Field label="Paper"><select className={inputCls} value={paper} onChange={(e) => { setSettings({ passportPaper: e.target.value }); setCopies(null); }}>{Object.entries(PAPERS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
                <MmField label="Gap between photos" value={gapMm} presets={[0, 1, 2, 3, 5]} max={20} testId="gap" onChange={(v) => { setSettings({ passportGap: v }); setCopies(null); }} />
                <MmField label="Page margin" value={marginMm} presets={[0, 3, 5, 6, 10]} max={30} testId="margin" onChange={(v) => { setSettings({ passportMargin: v }); setCopies(null); }} />
                <Button onClick={() => { setSettings({ passportPaper: '4x6', passportGap: 0, passportMargin: 0 }); setCopies(null); }}>Photo lab 4x6 (edge to edge)</Button>
                <p className="text-footnote text-label-2">Default margin is 5 mm (A3 6 mm). Home printers cannot print closer than about 3.4 mm at the sides and 3 to 5 mm at the top and bottom (Canon, Epson and HP manuals). Use 0 only for a print shop. Borderless printing enlarges and crops the photo, so true size is not kept.</p>
                <Slider label="Photos on the sheet" value={L.n} min={1} max={Math.max(1, L.max)} display={`${L.n} of ${L.max}`} onChange={(v) => setCopies(v >= L.max ? null : v)} />
                <p className="text-footnote text-label-2" data-testid="layout-info">{L.n} photo{L.n === 1 ? '' : 's'} at true size ({pr.w}×{pr.h} mm), {L.cols}×{L.rows} grid, paper {L.landscape ? 'landscape' : 'portrait'}. The grid is centred. Margins: {L.marginX} mm left and right, {L.marginY} mm top and bottom. Maximum by default; reduce if you want fewer.</p>
              </>
            )}
            {step === 5 && (
              <>
                <p className="text-callout text-label-2" data-testid="final-info">{L.n} photos on {PAPERS[paper]!.label} paper, {L.landscape ? 'landscape' : 'portrait'}, true size.</p>
                <Button variant="primary" disabled={!src} onClick={() => void doSheet()}>Download print sheet (PNG)</Button>
                <Button disabled={!src} onClick={() => void doPhoto()}>Download single photo (PNG)</Button>
                <Button disabled={!src} onClick={() => void doPrint()}>Print at true size</Button>
              </>
            )}
            {nav}
          </>
        }
      />
    </>
  );
}
