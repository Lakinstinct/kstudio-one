import { useState } from 'react';
import { Button, PageHeader, PillTabs } from '@kstudio/ui';
import { useSettings } from '../../lib/settings';
import { canvasBlob, ctx2d, drawCover, FONT, makeCanvas, roundRectPath, wrapText, type Src } from '../../lib/draw';
import { Field, FilePick, inputCls, Layout, PickButton, Stage, useBitmaps, useExporter, usePreview } from '../../lib/kit';
import { zipStore } from '../bg-removal/zip';

/** CR80 card, 85.6 x 54 mm at 300 DPI. */
export const CARD = { w: 1011, h: 638 };
interface D { org: string; name: string; role: string; idNo: string; phone: string; address: string; color: string; back: string }
export type Side = 'front' | 'back';

export function renderCard(c: HTMLCanvasElement, photo: Src | undefined, d: D, side: Side, scale: number): void {
  const w = Math.round(CARD.w * scale), h = Math.round(CARD.h * scale);
  c.width = w; c.height = h;
  const g = ctx2d(c);
  const u = scale;
  roundRectPath(g, 0, 0, w, h, 36 * u); g.clip();
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  if (side === 'front') {
    g.fillStyle = d.color; g.fillRect(0, 0, w, 120 * u);
    g.fillStyle = '#fff'; g.font = `700 ${44 * u}px ${FONT}`; g.fillText(d.org, 40 * u, 76 * u);
    const px = 40 * u, py = 160 * u, pw = 270 * u, ph = 340 * u;
    g.fillStyle = '#e8e8ee'; g.fillRect(px, py, pw, ph);
    if (photo) drawCover(g, photo, px, py, pw, ph);
    g.strokeStyle = d.color; g.lineWidth = 4 * u; g.strokeRect(px, py, pw, ph);
    const x = 350 * u; let y = 220 * u;
    g.fillStyle = '#17161a'; g.font = `800 ${52 * u}px ${FONT}`;
    for (const l of wrapText(g, d.name, w - x - 40 * u).slice(0, 2)) { g.fillText(l, x, y); y += 60 * u; }
    g.fillStyle = d.color; g.font = `600 ${34 * u}px ${FONT}`; g.fillText(d.role, x, y + 4 * u); y += 70 * u;
    g.fillStyle = '#4b4a52'; g.font = `500 ${30 * u}px ${FONT}`;
    g.fillText(`ID  ${d.idNo}`, x, y); y += 44 * u;
    if (d.phone) g.fillText(`Ph  ${d.phone}`, x, y);
    g.fillStyle = d.color; g.fillRect(0, h - 28 * u, w, 28 * u);
  } else {
    g.fillStyle = '#f5f5f8'; g.fillRect(0, 0, w, h);
    g.fillStyle = d.color; g.fillRect(0, 0, w, 24 * u);
    g.fillStyle = '#17161a'; g.font = `700 ${34 * u}px ${FONT}`; g.fillText('Address', 40 * u, 100 * u);
    g.font = `500 ${30 * u}px ${FONT}`; g.fillStyle = '#4b4a52';
    let y = 150 * u; for (const l of wrapText(g, d.address, w - 80 * u).slice(0, 4)) { g.fillText(l, 40 * u, y); y += 42 * u; }
    y += 20 * u; g.fillStyle = '#17161a'; g.font = `700 ${30 * u}px ${FONT}`; g.fillText('If found, please return to', 40 * u, y); y += 42 * u;
    g.font = `500 ${28 * u}px ${FONT}`; g.fillStyle = '#4b4a52';
    for (const l of wrapText(g, d.back, w - 80 * u).slice(0, 4)) { g.fillText(l, 40 * u, y); y += 40 * u; }
  }
}

export function IdStudioScreen() {
  const { items, add, clear } = useBitmaps();
  const [side, setSide] = useState<Side>('front');
  const [settings] = useSettings();
  const [d, setD] = useState<D>(() => ({ org: settings.mod.id.org, name: 'Full Name', role: settings.mod.id.role, idNo: 'ID-0001', phone: '', address: 'Street, City, State, PIN', color: settings.mod.id.color, back: settings.mod.id.back }));
  const photo = items[0]?.bmp;
  const ref = usePreview((c, s) => renderCard(c, photo, d, side, s), [photo, d, side], CARD);
  const exportFile = useExporter('idstudio');
  const draw = async (s: Side) => { const c = makeCanvas(CARD.w, CARD.h); renderCard(c, photo, d, s, 1); return canvasBlob(c); };
  const set = (k: keyof D) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setD({ ...d, [k]: e.target.value });
  return (
    <>
      <PageHeader title="ID Studio" subtitle="CR80 ID cards (85.6×54 mm) at 300 DPI, front and back." />
      <Layout
        stage={<><Stage canvasRef={ref} /><div className="mt-3"><PillTabs ariaLabel="Side" value={side} onChange={setSide} items={[{ value: 'front', label: 'Front' }, { value: 'back', label: 'Back' }]} /></div></>}
        panel={
          <>
            {!photo ? <FilePick label="Choose a photo" onFiles={(f) => void add(f.slice(0, 1), 1)} /> : <div className="flex gap-2"><PickButton label="Change photo" onFiles={(f) => void add(f.slice(0, 1), 1)} /><Button onClick={clear}>Remove photo</Button></div>}
            <Field label="Organisation"><input className={inputCls} value={d.org} onChange={set('org')} /></Field>
            <Field label="Name"><input className={inputCls} value={d.name} onChange={set('name')} /></Field>
            <Field label="Role or class"><input className={inputCls} value={d.role} onChange={set('role')} /></Field>
            <Field label="ID number"><input className={inputCls} value={d.idNo} onChange={set('idNo')} /></Field>
            <Field label="Phone"><input className={inputCls} value={d.phone} onChange={set('phone')} /></Field>
            <Field label="Address (back)"><textarea className={`${inputCls} py-2`} rows={2} value={d.address} onChange={set('address')} /></Field>
            <Field label="Return note (back)"><textarea className={`${inputCls} py-2`} rows={2} value={d.back} onChange={set('back')} /></Field>
            <Field label="Colour"><input type="color" value={d.color} onChange={set('color')} /></Field>
            <Button variant="primary" onClick={() => void draw(side).then((b) => exportFile(`id-${side}.png`, b))}>Download {side}</Button>
            <Button onClick={() => void (async () => { const [a, b] = await Promise.all([draw('front'), draw('back')]); await exportFile('id-card.zip', zipStore([{ name: 'id-front.png', data: new Uint8Array(await a.arrayBuffer()) }, { name: 'id-back.png', data: new Uint8Array(await b.arrayBuffer()) }])); })()}>Download both (ZIP)</Button>
          </>
        }
      />
    </>
  );
}
