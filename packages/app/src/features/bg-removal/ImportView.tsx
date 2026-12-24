import { useEffect, useRef, useState, type DragEvent } from 'react';
import { ImageIcon, TriangleAlert, X } from 'lucide-react';
import { Button, Card, Spinner, cn } from '@kstudio/ui';
import { formatMB } from '../../lib/files';
import { makeSampleFiles } from './samples';
import { S } from './strings';
import { MAX_IMAGES, canRun, loadedCount, type BgItem } from './types';
import { FILE_ACCEPT } from './validate';
import type { BgController } from './useBgRemoval';

function Thumb({ item, onRemove }: { item: BgItem; onRemove: () => void }) {
  return (
    <div className="relative grid h-[78px] w-[78px] place-items-center overflow-hidden rounded-input bg-fill">
      {item.state === 'loading' && <Spinner />}
      {item.state === 'error' && <TriangleAlert className="text-red" aria-label={item.error ?? 'Error'} />}
      {item.state !== 'loading' && item.state !== 'error' &&
        (item.previewUrl ? (
          <img src={item.previewUrl} alt={item.name} className="h-full w-full object-cover" />
        ) : (
          <span className="text-footnote font-semibold text-label-2">{item.name.split('.').pop()?.toUpperCase()}</span>
        ))}
      {item.state !== 'loading' && (
        <button
          type="button"
          aria-label={`Remove ${item.name}`}
          onClick={onRemove}
          className="absolute right-1 top-1 grid h-[22px] w-[22px] place-items-center rounded-full bg-[rgba(28,26,23,.75)] text-white"
        >
          <X size={12} />
        </button>
      )}
    </div>
  );
}

export function ImportView({ bg }: { bg: BgController }) {
  const { state, addFiles, removeItem, clear, run } = bg;
  const { items, notice } = state;
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  // ⌘V / Ctrl+V pastes images from the clipboard.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []);
      if (files.length) addFiles(files);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [addFiles]);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    addFiles(Array.from(e.dataTransfer.files));
  };

  const ready = canRun(items);
  const loaded = loadedCount(items);
  const totalBytes = items.reduce((n, i) => n + i.bytes, 0);

  return (
    <>
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={cn(
          'flex w-full flex-col items-center gap-2 rounded-sheet border-[1.5px] border-dashed bg-surface-2 px-4 py-12 text-center transition-[border-color,background-color,transform] duration-300 ease-out',
          over ? 'scale-[1.01] border-blue bg-blue/10' : 'border-label-3 hover:border-blue',
        )}
      >
        <ImageIcon size={40} className="text-blue-text" />
        <b className="text-[20px] leading-6">{S.dropTitle}</b>
        <span className="inline-flex min-h-tap items-center rounded-btn bg-blue px-[18px] text-[15px] font-semibold text-white">{S.dropButton}</span>
        <small className="text-footnote text-label-2">{S.dropHint}</small>
      </button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={FILE_ACCEPT}
        onChange={(e) => {
          addFiles(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />

      <div className="my-3.5 flex flex-wrap justify-between gap-2">
        <Button onClick={() => addFiles(makeSampleFiles())}>{S.samples}</Button>
      </div>

      {notice && (
        <div role="alert" className="mb-3 rounded-btn bg-red/10 px-3.5 py-2.5 text-callout text-red">
          {notice}
        </div>
      )}

      <Card>
        <div className="flex items-center justify-between">
          <b>{S.selected(items.length, MAX_IMAGES)}</b>
          <Button onClick={clear} disabled={!items.length}>
            {S.clearAll}
          </Button>
        </div>
        <div className="mt-3.5 flex flex-wrap gap-2.5">
          {items.map((item) => (
            <Thumb key={item.id} item={item} onRemove={() => removeItem(item.id)} />
          ))}
          {Array.from({ length: Math.max(0, MAX_IMAGES - items.length) }, (_, i) => (
            <div key={`slot-${i}`} aria-hidden className="h-[78px] w-[78px] rounded-input border border-dashed border-label-3" />
          ))}
        </div>
      </Card>

      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
        <span className="text-footnote text-label-2">{items.length ? S.summary(items.length, formatMB(totalBytes)) : S.empty}</span>
        {/* Unlocks only once EVERY photo has loaded. */}
        <Button variant="primary" onClick={() => void run()} disabled={!ready}>
          {items.length > 0 && !ready ? S.loading(loaded, items.length) : S.run}
        </Button>
      </div>
    </>
  );
}
