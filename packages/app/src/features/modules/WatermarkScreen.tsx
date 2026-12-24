import { useMemo, useState } from 'react';
import { Button, PageHeader, PillTabs, Slider } from '@kstudio/ui';
import { canvasBlob, ctx2d, FONT, makeCanvas, type Src } from '../../lib/draw';
import { Field, FilePick, PickButton, inputCls, Layout, Stage, useBitmaps, useExporter, usePreview } from '../../lib/kit';
import { decodeImage } from '../../lib/decode';
import { stripExtension } from '../../lib/files';
import { useSettings } from '../../lib/settings';
import { zipStore } from '../bg-removal/zip';

type Pos = 'tl' | 'tc' | 'tr' | 'ml' | 'mc' | 'mr' | 'bl' | 'bc' | 'br';
type Mode = 'single' | 'tile';
interface Opts { text: string; size: number; opacity: number; rotation: number; color: string; pos: Pos; mode: Mode; logo: ImageBitmap | null; logoSize: number; gap: number }

/** Draws src at (w x h) with the mark on top. Pure: used for preview (scaled) and export (scale 1). */
export function renderWatermark(c: HTMLCanvasElement, src: Src, o: Opts, scale: number): void {
  const w = Math.round(src.width * scale);
  const h = Math.round(src.height * scale);
  c.width = w;
  c.height = h;
  const g = ctx2d(c);
  g.drawImage(src, 0, 0, w, h);
  const base = Math.min(w, h);
  const fs = (o.size / 100) * base;
  g.globalAlpha = o.opacity / 100;
  g.fillStyle = o.color;
  g.textBaseline = 'middle';
  g.font = `600 ${fs}px ${FONT}`;
  const logoH = o.logo ? (o.logoSize / 100) * base : 0;
  const logoW = o.logo ? (o.logo.width / o.logo.height) * logoH : 0;
  const textW = o.text ? g.measureText(o.text).width : 0;
  const markW = Math.max(textW, logoW);
  const markH = (o.logo ? logoH : 0) + (o.text ? fs * 1.2 : 0);
  const drawMark = () => {
    let y = -markH / 2;
    if (o.logo) {
      g.drawImage(o.logo, -logoW / 2, y, logoW, logoH);
      y += logoH;
    }
    if (o.text) {
      g.textAlign = 'center';
      g.fillText(o.text, 0, y + fs * 0.6);
    }
  };
  if (!o.text && !o.logo) {
    g.globalAlpha = 1;
    return;
  }
  const rad = (o.rotation * Math.PI) / 180;
  if (o.mode === 'tile') {
    const stepX = markW + (o.gap / 100) * base;
    const stepY = markH + (o.gap / 100) * base;
    const diag = Math.hypot(w, h);
    g.save();
    g.translate(w / 2, h / 2);
    g.rotate(rad);
    for (let y = -diag / 2; y < diag / 2; y += stepY)
      for (let x = -diag / 2; x < diag / 2; x += stepX) {
        g.save();
        g.translate(x + stepX / 2, y + stepY / 2);
        drawMark();
        g.restore();
      }
    g.restore();
  } else {
    const m = base * 0.04;
    const col = o.pos[1] as 'l' | 'c' | 'r';
    const row = o.pos[0] as 't' | 'm' | 'b';
    const cx = col === 'l' ? m + markW / 2 : col === 'r' ? w - m - markW / 2 : w / 2;
    const cy = row === 't' ? m + markH / 2 : row === 'b' ? h - m - markH / 2 : h / 2;
    g.save();
    g.translate(cx, cy);
    g.rotate(rad);
    drawMark();
    g.restore();
  }
  g.globalAlpha = 1;
}

const POS: Pos[] = ['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br'];

export function WatermarkScreen() {
  const [settings, setSettings] = useSettings();
  const { items, add, clear } = useBitmaps();
  const [text, setText] = useState(settings.watermarkText);
  const [o, setO] = useState(() => ({ ...settings.mod.wm, pos: settings.mod.wm.pos as Pos, mode: settings.mod.wm.mode as Mode }));
  const [logo, setLogo] = useState<ImageBitmap | null>(null);
  const [idx, setIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  const exportFile = useExporter('watermark');
  const opts: Opts = useMemo(() => ({ ...o, text, logo }), [o, text, logo]);
  const cur = items[Math.min(idx, items.length - 1)];
  const ref = usePreview((c, s) => cur && renderWatermark(c, cur.bmp, opts, s), [cur, opts], cur ? { w: cur.bmp.width, h: cur.bmp.height } : null);

  const doExport = async () => {
    setBusy(true);
    try {
      const entries: { name: string; data: Uint8Array<ArrayBuffer> }[] = [];
      const used = new Set<string>();
      for (const it of items) {
        const c = makeCanvas(it.bmp.width, it.bmp.height);
        renderWatermark(c, it.bmp, opts, 1);
        let name = `${stripExtension(it.name)}-marked.png`;
        for (let n = 2; used.has(name); n++) name = `${stripExtension(it.name)}-marked-${n}.png`;
        used.add(name);
        const blob = await canvasBlob(c);
        if (items.length === 1) return await exportFile(name, blob);
        entries.push({ name, data: new Uint8Array(await blob.arrayBuffer()) });
      }
      await exportFile('kstudio-watermarked.zip', zipStore(entries));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="Watermark Studio" subtitle="Text or logo marks on up to 10 photos. Exports are lossless PNG at full size." />
      <Layout
        stage={
          <>
            <Stage canvasRef={ref} empty={!cur ? <FilePick label="Choose photos" multiple onFiles={(f) => void add(f)} /> : undefined} />
            {items.length > 1 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {items.map((it, i) => (
                  <Button key={i} variant={i === idx ? 'primary' : 'secondary'} onClick={() => setIdx(i)}>{it.name}</Button>
                ))}
              </div>
            )}
          </>
        }
        panel={
          <>
            <Field label="Text"><input className={inputCls} value={text} onChange={(e) => { setText(e.target.value); setSettings({ watermarkText: e.target.value }); }} /></Field>
            <Field label="Logo (optional)">
              <input type="file" accept="image/*,.heic,.tif,.tiff" onChange={async (e) => { const f = e.target.files?.[0]; setLogo(f ? await decodeImage(f).catch(() => null) : null); }} />
            </Field>
            <PillTabs ariaLabel="Mode" fill value={o.mode} onChange={(mode) => setO({ ...o, mode })} items={[{ value: 'single', label: 'Single' }, { value: 'tile', label: 'Tile' }]} />
            {o.mode === 'single' && (
              <div className="grid grid-cols-3 gap-1" role="group" aria-label="Position">
                {POS.map((p) => (
                  <button key={p} aria-label={`Position ${p}`} aria-pressed={o.pos === p} onClick={() => setO({ ...o, pos: p })} className={`h-9 rounded-btn ${o.pos === p ? 'bg-blue' : 'bg-fill'}`} />
                ))}
              </div>
            )}
            <Slider label="Text size" value={o.size} min={1} max={20} step={0.5} display={`${o.size}%`} onChange={(size) => setO({ ...o, size })} />
            {logo && <Slider label="Logo size" value={o.logoSize} min={2} max={50} display={`${o.logoSize}%`} onChange={(logoSize) => setO({ ...o, logoSize })} />}
            <Slider label="Opacity" value={o.opacity} min={5} max={100} display={`${o.opacity}%`} onChange={(opacity) => setO({ ...o, opacity })} />
            <Slider label="Rotation" value={o.rotation} min={-90} max={90} display={`${o.rotation}°`} onChange={(rotation) => setO({ ...o, rotation })} />
            {o.mode === 'tile' && <Slider label="Spacing" value={o.gap} min={0} max={30} display={`${o.gap}%`} onChange={(gap) => setO({ ...o, gap })} />}
            <Field label="Colour"><input type="color" value={o.color} onChange={(e) => setO({ ...o, color: e.target.value })} /></Field>
            <Button variant="primary" disabled={!items.length || busy} onClick={() => void doExport()}>{items.length > 1 ? `Download ${items.length} as ZIP` : 'Download PNG'}</Button>
            <div className="flex gap-2">
              <PickButton label="Add more" multiple onFiles={(f) => void add(f)} />
              <Button onClick={clear} disabled={!items.length}>Clear</Button>
            </div>
          </>
        }
      />
    </>
  );
}
