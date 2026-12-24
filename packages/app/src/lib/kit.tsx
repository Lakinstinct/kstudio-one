import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Card, cn, useToast } from '@kstudio/ui';
import { usePlatform } from '../platform/types';
import { addRecent } from './recent';
import { decodeImage } from './decode';
import { canvasBlob, makeCanvas } from './draw';
import { messageOf } from './files';
import { useSettings } from './settings';

export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/tiff,image/heic,image/heif,.heic,.heif,.tif,.tiff';

export function FilePick({ label, multiple, onFiles, hint }: { label: string; multiple?: boolean; onFiles: (f: File[]) => void; hint?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => ref.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          onFiles(Array.from(e.dataTransfer.files));
        }}
        className="flex w-full flex-col items-center gap-1 rounded-sheet border-[1.5px] border-dashed border-label-3 bg-surface-2 px-4 py-10 text-center hover:border-blue"
      >
        <b className="text-headline">{label}</b>
        <small className="text-footnote text-label-2">{hint ?? 'JPG, PNG, WebP, TIFF or HEIC'}</small>
      </button>
      <input
        ref={ref}
        data-testid="file-input"
        type="file"
        hidden
        multiple={multiple}
        accept={IMAGE_ACCEPT}
        onChange={(e) => {
          onFiles(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />
    </>
  );
}

/** Decodes files into bitmaps with an error toast; keeps names. */
export function useBitmaps() {
  const toast = useToast();
  const [items, setItems] = useState<{ name: string; bmp: ImageBitmap }[]>([]);
  const add = async (files: File[], max = 10) => {
    const next: { name: string; bmp: ImageBitmap }[] = [];
    for (const f of files.slice(0, max)) {
      try {
        next.push({ name: f.name, bmp: await decodeImage(f) });
      } catch (e) {
        toast(messageOf(e, 'The image could not be read.'));
      }
    }
    if (next.length) setItems((cur) => (max === 1 ? next : [...cur, ...next].slice(0, max)));
  };
  return { items, add, clear: () => setItems([]), set: setItems };
}

/** Re-renders a canvas whenever deps change. fn gets the preview canvas and a scale (1 = export size). */
export function usePreview(fn: (c: HTMLCanvasElement, scale: number) => void, deps: unknown[], full: { w: number; h: number } | null) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !full) return;
    const scale = Math.min(1, 900 / Math.max(full.w, full.h));
    c.width = Math.max(1, Math.round(full.w * scale));
    c.height = Math.max(1, Math.round(full.h * scale));
    fn(c, scale);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, full?.w, full?.h]);
  return ref;
}

export function Stage({ canvasRef, empty, overlay }: { canvasRef: React.RefObject<HTMLCanvasElement>; empty?: ReactNode; overlay?: ReactNode }) {
  return (
    <Card className="relative flex min-h-[320px] items-center justify-center overflow-hidden p-3">
      {empty}
      <canvas ref={canvasRef} data-testid="stage" className={cn('max-h-[70vh] max-w-full rounded-btn shadow-1', empty ? 'hidden' : '')} style={{ background: 'repeating-conic-gradient(#8883 0 25%, transparent 0 50%) 0 0 / 16px 16px' }} />
      {overlay}
    </Card>
  );
}

export function Layout({ stage, panel }: { stage: ReactNode; panel: ReactNode }) {
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div>{stage}</div>
      <Card className="flex flex-col gap-2 self-start">{panel}</Card>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-callout">
      <span className="mb-1 block text-caption uppercase text-label-2">{label}</span>
      {children}
    </label>
  );
}
export const inputCls = 'min-h-tap w-full rounded-btn border border-separator bg-surface-2 px-3 text-body';

/** Exports a canvas (full size) via platform.saveFile and records it in Recent Works. */
export function useExporter(moduleId: string) {
  const platform = usePlatform();
  const toast = useToast();
  const [settings] = useSettings();
  return async (name: string, blob: Blob) => {
    try {
      await platform.saveFile(name, blob);
      if (settings.rememberRecent) void addRecent(name, moduleId, blob).catch(() => undefined);
      toast(`Saved ${name}`);
    } catch (e) {
      toast(messageOf(e, 'The file could not be saved.'));
    }
  };
}

export const ExportButton = ({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: ReactNode }) => (
  <Button variant="primary" onClick={onClick} disabled={disabled}>
    {children}
  </Button>
);

export { canvasBlob, makeCanvas };

export function PickButton({ label, multiple, onFiles }: { label: string; multiple?: boolean; onFiles: (f: File[]) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button onClick={() => ref.current?.click()}>{label}</Button>
      <input ref={ref} type="file" hidden multiple={multiple} accept={IMAGE_ACCEPT} onChange={(e) => { onFiles(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
    </>
  );
}
