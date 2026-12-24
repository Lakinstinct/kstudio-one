import { useMemo, useState } from 'react';
import { Button, PageHeader, PillTabs, Slider } from '@kstudio/ui';
import { useSettings } from '../../lib/settings';
import { canvasBlob, ctx2d, drawCover, FONT, makeCanvas, roundRectPath, type Src } from '../../lib/draw';
import { Field, FilePick, inputCls, Layout, PickButton, Stage, useBitmaps, useExporter, usePreview } from '../../lib/kit';

type Tpl = 'single' | 'polaroid' | 'strip' | 'grid';
export const FRAME_SIZES: Record<Tpl, { w: number; h: number; slots: number; label: string }> = {
  single: { w: 1200, h: 1800, slots: 1, label: '4×6 in, one photo' },
  polaroid: { w: 1200, h: 1500, slots: 1, label: 'Polaroid' },
  strip: { w: 600, h: 1800, slots: 3, label: 'Photo strip (3)' },
  grid: { w: 1800, h: 1800, slots: 4, label: 'Grid (4)' },
};
interface F { tpl: Tpl; color: string; margin: number; radius: number; caption: string; captionColor: string; shadow: boolean }

export function renderFrame(c: HTMLCanvasElement, photos: Src[], f: F, scale: number): void {
  const d = FRAME_SIZES[f.tpl];
  const w = Math.round(d.w * scale), h = Math.round(d.h * scale);
  c.width = w; c.height = h;
  const g = ctx2d(c);
  const u = w / d.w;
  g.fillStyle = f.color; g.fillRect(0, 0, w, h);
  const m = f.margin * u * (d.w / 600);
  const captionH = f.caption ? 150 * u * (d.w / 1200 + 0.5) : 0;
  const bottom = f.tpl === 'polaroid' ? Math.max(captionH, 220 * u) : captionH;
  const cells: [number, number, number, number][] = [];
  const ih = h - m - m - bottom;
  if (f.tpl === 'single' || f.tpl === 'polaroid') cells.push([m, m, w - 2 * m, ih]);
  else if (f.tpl === 'strip') { const gap = m * 0.6; const ch = (ih - 2 * gap) / 3; for (let i = 0; i < 3; i++) cells.push([m, m + i * (ch + gap), w - 2 * m, ch]); }
  else { const gap = m * 0.6; const cw = (w - 2 * m - gap) / 2, ch = (ih - gap) / 2; for (let i = 0; i < 4; i++) cells.push([m + (i % 2) * (cw + gap), m + Math.floor(i / 2) * (ch + gap), cw, ch]); }
  cells.forEach(([x, y, cw, ch], i) => {
    const p = photos[i % Math.max(1, photos.length)];
    if (!p) return;
    g.save();
    if (f.shadow) { g.shadowColor = 'rgba(0,0,0,0.3)'; g.shadowBlur = 24 * u; g.shadowOffsetY = 8 * u; g.fillStyle = '#000'; roundRectPath(g, x, y, cw, ch, f.radius * u); g.fill(); g.shadowColor = 'transparent'; }
    roundRectPath(g, x, y, cw, ch, f.radius * u); g.clip();
    drawCover(g, p, x, y, cw, ch);
    g.restore();
  });
  if (f.caption) {
    g.fillStyle = f.captionColor; g.textAlign = 'center'; g.textBaseline = 'middle';
    let fs = 64 * u * (d.w / 1200 + 0.4);
    g.font = `600 ${fs}px ${FONT}`;
    while (g.measureText(f.caption).width > w - 2 * m && fs > 12) { fs -= 2; g.font = `600 ${fs}px ${FONT}`; }
    g.fillText(f.caption, w / 2, h - m - bottom / 2 + m / 2);
  }
}

export function FrameLabScreen() {
  const { items, add, clear } = useBitmaps();
  const [settings] = useSettings();
  const [f, setF] = useState<F>(() => ({ ...settings.mod.fl }));
  const photos = useMemo(() => items.map((i) => i.bmp), [items]);
  const d = FRAME_SIZES[f.tpl];
  const ref = usePreview((c, s) => photos.length && renderFrame(c, photos, f, s), [photos, f], photos.length ? d : null);
  const exportFile = useExporter('framelab');
  const doExport = async () => {
    const c = makeCanvas(d.w, d.h);
    renderFrame(c, photos, f, 1);
    await exportFile(`frame-${f.tpl}.png`, await canvasBlob(c));
  };
  return (
    <>
      <PageHeader title="FrameLab" subtitle="Frames, strips and grids at 300 DPI. Lossless PNG." />
      <Layout
        stage={<Stage canvasRef={ref} empty={!photos.length ? <FilePick label="Choose up to 4 photos" multiple onFiles={(x) => void add(x, 4)} /> : undefined} />}
        panel={
          <>
            <PillTabs ariaLabel="Template" fill value={f.tpl} onChange={(tpl) => setF({ ...f, tpl })} items={(Object.keys(FRAME_SIZES) as Tpl[]).map((k) => ({ value: k, label: k === 'single' ? 'Single' : k[0]!.toUpperCase() + k.slice(1) }))} />
            <p className="text-footnote text-label-2">{d.label}. Uses {d.slots} photo{d.slots > 1 ? 's' : ''}; fewer photos repeat.</p>
            <Field label="Caption"><input className={inputCls} value={f.caption} onChange={(e) => setF({ ...f, caption: e.target.value })} /></Field>
            <div className="flex gap-4"><Field label="Frame"><input type="color" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} /></Field><Field label="Text"><input type="color" value={f.captionColor} onChange={(e) => setF({ ...f, captionColor: e.target.value })} /></Field></div>
            <Slider label="Border" value={f.margin} min={0} max={120} display={`${f.margin}`} onChange={(margin) => setF({ ...f, margin })} />
            <Slider label="Corners" value={f.radius} min={0} max={80} display={`${f.radius}`} onChange={(radius) => setF({ ...f, radius })} />
            <label className="flex items-center gap-2 text-callout"><input type="checkbox" checked={f.shadow} onChange={(e) => setF({ ...f, shadow: e.target.checked })} />Soft shadow</label>
            <Button variant="primary" disabled={!photos.length} onClick={() => void doExport()}>Download PNG</Button>
            <div className="flex gap-2"><PickButton label="Add photos" multiple onFiles={(x) => void add(x, 4)} /><Button onClick={clear} disabled={!photos.length}>Clear</Button></div>
          </>
        }
      />
    </>
  );
}
