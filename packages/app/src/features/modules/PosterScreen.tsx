import { useMemo, useState } from 'react';
import { Button, PageHeader, PillTabs, Slider } from '@kstudio/ui';
import { canvasBlob, ctx2d, drawCover, FONT, makeCanvas, wrapText, type Src } from '../../lib/draw';
import { Field, FilePick, inputCls, Layout, PickButton, Stage, useBitmaps, useExporter, usePreview } from '../../lib/kit';
import { useSettings } from '../../lib/settings';

export const POSTER_SIZES = {
  portrait: { label: 'Portrait 1080×1350', w: 1080, h: 1350 },
  story: { label: 'Story 1080×1920', w: 1080, h: 1920 },
  a4: { label: 'A4 print 2480×3508', w: 2480, h: 3508 },
  a3: { label: 'A3 print 3508×4961', w: 3508, h: 4961 },
  landscape: { label: 'Landscape 1920×1080', w: 1920, h: 1080 },
} as const;
export type PosterSize = keyof typeof POSTER_SIZES;
type Tpl = 'cinema' | 'minimal' | 'festive';
interface P { title: string; subtitle: string; detail: string; tpl: Tpl; accent: string; zoom: number; panX: number; panY: number; size: PosterSize }

export function renderPoster(c: HTMLCanvasElement, photo: Src, p: P, scale: number): void {
  const { w: fw, h: fh } = POSTER_SIZES[p.size];
  const w = Math.round(fw * scale), h = Math.round(fh * scale);
  c.width = w; c.height = h;
  const g = ctx2d(c);
  const u = w / 1080; // design unit
  g.fillStyle = '#0b0b0f';
  g.fillRect(0, 0, w, h);
  if (p.tpl === 'minimal') {
    g.fillStyle = '#f6f2ea';
    g.fillRect(0, 0, w, h);
    const m = 60 * u;
    const ph = h * 0.68;
    drawCover(g, photo, m, m, w - 2 * m, ph, p.zoom, p.panX, p.panY);
    g.fillStyle = '#17161a';
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.font = `800 ${86 * u}px ${FONT}`;
    let y = m + ph + 120 * u;
    for (const l of wrapText(g, p.title, w - 2 * m)) { g.fillText(l, m, y); y += 96 * u; }
    g.fillStyle = p.accent; g.fillRect(m, y - 50 * u, 120 * u, 8 * u);
    g.fillStyle = '#4b4a52'; g.font = `500 ${38 * u}px ${FONT}`;
    y += 20 * u; for (const l of wrapText(g, p.subtitle, w - 2 * m)) { g.fillText(l, m, y); y += 48 * u; }
    g.font = `600 ${30 * u}px ${FONT}`; g.fillStyle = '#17161a'; g.fillText(p.detail, m, h - 50 * u);
    return;
  }
  drawCover(g, photo, 0, 0, w, h, p.zoom, p.panX, p.panY);
  const grad = g.createLinearGradient(0, h * 0.35, 0, h);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, p.tpl === 'festive' ? 'rgba(60,8,20,0.92)' : 'rgba(0,0,0,0.88)');
  g.fillStyle = grad; g.fillRect(0, 0, w, h);
  if (p.tpl === 'festive') {
    g.strokeStyle = p.accent; g.lineWidth = 10 * u; g.strokeRect(36 * u, 36 * u, w - 72 * u, h - 72 * u);
    g.lineWidth = 3 * u; g.strokeRect(58 * u, 58 * u, w - 116 * u, h - 116 * u);
  }
  const m = 90 * u;
  g.textBaseline = 'alphabetic';
  g.textAlign = p.tpl === 'festive' ? 'center' : 'left';
  const x = p.tpl === 'festive' ? w / 2 : m;
  const maxW = w - 2 * m;
  g.font = `${p.tpl === 'festive' ? 700 : 800} ${(p.tpl === 'festive' ? 104 : 96) * u}px ${FONT}`;
  const tl = wrapText(g, p.title, maxW);
  g.font = `500 ${40 * u}px ${FONT}`;
  const sl = wrapText(g, p.subtitle, maxW);
  const blockH = tl.length * 108 * u + sl.length * 52 * u + 90 * u;
  let y = h - m - 40 * u - blockH + 100 * u;
  g.fillStyle = '#fff'; g.font = `${p.tpl === 'festive' ? 700 : 800} ${(p.tpl === 'festive' ? 104 : 96) * u}px ${FONT}`;
  g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 24 * u;
  for (const l of tl) { g.fillText(l, x, y); y += 108 * u; }
  g.shadowBlur = 0;
  g.fillStyle = p.accent; g.fillRect(p.tpl === 'festive' ? w / 2 - 70 * u : x, y - 70 * u, 140 * u, 8 * u);
  g.fillStyle = 'rgba(255,255,255,0.88)'; g.font = `500 ${40 * u}px ${FONT}`;
  for (const l of sl) { g.fillText(l, x, y + 10 * u); y += 52 * u; }
  g.fillStyle = p.accent; g.font = `700 ${30 * u}px ${FONT}`;
  g.fillText(p.detail, x, h - m - (p.tpl === 'festive' ? 20 * u : 0));
}

export function PosterScreen() {
  const [settings, setSettings] = useSettings();
  const { items, add, clear } = useBitmaps();
  const [p, setP] = useState({ title: 'Wedding of Priya & Karthik', subtitle: 'Together with their families, invite you to celebrate', detail: '14 February 2027 · Chennai', tpl: settings.mod.po.tpl as Tpl, accent: settings.mod.po.accent, zoom: 1, panX: 0, panY: 0 });
  const size = (settings.posterSize in POSTER_SIZES ? settings.posterSize : 'portrait') as PosterSize;
  const full = POSTER_SIZES[size];
  const photo = items[0]?.bmp;
  const params = useMemo<P>(() => ({ ...p, size }), [p, size]);
  const ref = usePreview((c, s) => photo && renderPoster(c, photo, params, s), [photo, params], photo ? full : null);
  const exportFile = useExporter('poster');
  const doExport = async () => {
    if (!photo) return;
    const c = makeCanvas(full.w, full.h);
    renderPoster(c, photo, params, 1);
    await exportFile(`poster-${size}.png`, await canvasBlob(c));
  };
  return (
    <>
      <PageHeader title="Poster Maker" subtitle="Cinematic photo posters. Lossless PNG export." />
      <Layout
        stage={<Stage canvasRef={ref} empty={!photo ? <FilePick label="Choose the main photo" onFiles={(f) => void add(f.slice(0, 1), 1)} /> : undefined} />}
        panel={
          <>
            <PillTabs ariaLabel="Template" fill value={p.tpl} onChange={(tpl) => setP({ ...p, tpl })} items={[{ value: 'cinema', label: 'Cinema' }, { value: 'minimal', label: 'Minimal' }, { value: 'festive', label: 'Festive' }]} />
            <Field label="Title"><textarea className={`${inputCls} py-2`} rows={2} value={p.title} onChange={(e) => setP({ ...p, title: e.target.value })} /></Field>
            <Field label="Subtitle"><textarea className={`${inputCls} py-2`} rows={2} value={p.subtitle} onChange={(e) => setP({ ...p, subtitle: e.target.value })} /></Field>
            <Field label="Date and place"><input className={inputCls} value={p.detail} onChange={(e) => setP({ ...p, detail: e.target.value })} /></Field>
            <Field label="Size">
              <select className={inputCls} value={size} onChange={(e) => setSettings({ posterSize: e.target.value })}>
                {Object.entries(POSTER_SIZES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </Field>
            <Field label="Accent"><input type="color" value={p.accent} onChange={(e) => setP({ ...p, accent: e.target.value })} /></Field>
            <Slider label="Zoom" value={p.zoom} min={1} max={3} step={0.05} display={`${p.zoom.toFixed(2)}×`} onChange={(zoom) => setP({ ...p, zoom })} />
            <Slider label="Move left/right" value={p.panX} min={-1} max={1} step={0.05} display={p.panX.toFixed(2)} onChange={(panX) => setP({ ...p, panX })} />
            <Slider label="Move up/down" value={p.panY} min={-1} max={1} step={0.05} display={p.panY.toFixed(2)} onChange={(panY) => setP({ ...p, panY })} />
            <Button variant="primary" disabled={!photo} onClick={() => void doExport()}>Download PNG</Button>
            <div className="flex gap-2"><PickButton label="Change photo" onFiles={(f) => void add(f.slice(0, 1), 1).then(() => undefined)} /><Button onClick={clear} disabled={!photo}>Clear</Button></div>
          </>
        }
      />
    </>
  );
}
