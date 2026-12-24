/// <reference path="../../imagetracerjs.d.ts" />
import { useEffect, useRef, useState } from 'react';
import ImageTracer from 'imagetracerjs';
import { useSettings } from '../../lib/settings';
import { Button, Card, PageHeader, PillTabs, Slider, Spinner, useToast } from '@kstudio/ui';
import { ctx2d, makeCanvas } from '../../lib/draw';
import { Field, FilePick, Layout, PickButton, useBitmaps, useExporter } from '../../lib/kit';
import { messageOf, stripExtension } from '../../lib/files';

type Preset = 'logo' | 'photo' | 'lineart';
const PRESET_OPTS: Record<Preset, Record<string, unknown>> = {
  logo: { numberofcolors: 8, colorquantcycles: 3, ltres: 1, qtres: 1, pathomit: 8, blurradius: 0 },
  photo: { numberofcolors: 32, colorquantcycles: 3, ltres: 1, qtres: 1, pathomit: 8, blurradius: 1 },
  lineart: { numberofcolors: 2, colorquantcycles: 2, ltres: 0.5, qtres: 0.5, pathomit: 4, blurradius: 0 },
};

/** Raster to layered SVG (one <path> per colour layer). Large images are downscaled to maxSide first. */
export function traceToSvg(bmp: ImageBitmap, preset: Preset, colors: number, maxSide: number): string {
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = makeCanvas(bmp.width * k, bmp.height * k);
  const g = ctx2d(c);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  const data = g.getImageData(0, 0, c.width, c.height);
  const svg = ImageTracer.imagedataToSVG(data, { ...PRESET_OPTS[preset], numberofcolors: colors, viewbox: true, scale: 1 });
  // viewBox-only SVGs collapse to 0x0 in many viewers: give the file an explicit size (original pixel size).
  return svg.replace('<svg ', `<svg width="${bmp.width}" height="${bmp.height}" `);
}

export function VectorizeScreen() {
  const toast = useToast();
  const { items, add, clear } = useBitmaps();
  const [settings] = useSettings();
  const [preset, setPreset] = useState<Preset>(settings.mod.vec.preset);
  const [colors, setColors] = useState(settings.mod.vec.colors);
  const [maxSide, setMaxSide] = useState(settings.mod.vec.maxSide);
  const [svg, setSvg] = useState('');
  const [busy, setBusy] = useState(false);
  const exportFile = useExporter('vectorize');
  const bmp = items[0]?.bmp;
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!bmp) return setSvg('');
    setBusy(true);
    const t = window.setTimeout(() => {
      try { setSvg(traceToSvg(bmp, preset, colors, maxSide)); } catch (e) { toast(messageOf(e, 'The image could not be traced.')); }
      setBusy(false);
    }, 60);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bmp, preset, colors, maxSide]);
  const layers = (svg.match(/<path /g) ?? []).length;
  return (
    <>
      <PageHeader title="Vectorize" subtitle="Turn an image into a layered SVG. The web tool is the simple version." />
      <Layout
        stage={
          <Card className="flex min-h-[320px] items-center justify-center overflow-hidden p-3">
            {!bmp ? <FilePick label="Choose an image" onFiles={(f) => void add(f.slice(0, 1), 1)} /> : busy ? <Spinner /> : <div ref={host} data-testid="svg-host" className="w-full [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-h-[70vh] [&_svg]:w-auto [&_svg]:max-w-full" dangerouslySetInnerHTML={{ __html: svg }} />}
          </Card>
        }
        panel={
          <>
            <PillTabs ariaLabel="Preset" fill value={preset} onChange={(v) => { setPreset(v); setColors(PRESET_OPTS[v].numberofcolors as number); }} items={[{ value: 'logo', label: 'Logo' }, { value: 'photo', label: 'Photo' }, { value: 'lineart', label: 'Line art' }]} />
            <Slider label="Colours" value={colors} min={2} max={64} display={`${colors}`} onChange={setColors} />
            <Field label="Detail (working size)"><Slider label="Longest side" value={maxSide} min={200} max={2000} step={100} display={`${maxSide}px`} onChange={setMaxSide} /></Field>
            {svg && <p className="text-footnote text-label-2">{layers} paths, {(svg.length / 1024).toFixed(0)} KB</p>}
            <Button variant="primary" disabled={!svg || busy} onClick={() => void exportFile(`${stripExtension(items[0]!.name)}.svg`, new Blob([svg], { type: 'image/svg+xml' }))}>Download SVG</Button>
            <div className="flex gap-2"><PickButton label="Change image" onFiles={(f) => void add(f.slice(0, 1), 1)} /><Button onClick={clear} disabled={!bmp}>Clear</Button></div>
          </>
        }
      />
    </>
  );
}
