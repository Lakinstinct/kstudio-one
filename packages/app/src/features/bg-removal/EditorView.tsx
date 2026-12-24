import { addRecent } from '../../lib/recent';
import { useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { Button, cn, useToast } from '@kstudio/ui';
import { messageOf, stripExtension } from '../../lib/files';
import { usePlatform } from '../../platform/types';
import { CompareSlider } from './CompareSlider';
import { Inspector } from './Inspector';
import { composeExport } from './compose';
import { S } from './strings';
import { zipStore, uniqueName } from './zip';
import type { BgController } from './useBgRemoval';

export function EditorView({ bg }: { bg: BgController }) {
  const { state, select, edit: onEdit } = bg;
  const { items, current, edit } = state;
  const platform = usePlatform();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const done = items.filter((i) => i.state === 'done');
  const item = items[current];

  const downloadOne = async () => {
    if (!item?.resultBlob) return;
    setBusy(true);
    try {
      const blob = await composeExport({ cutout: item.resultBlob, original: item.file, edit });
      const name = `${stripExtension(item.name)}-cutout.${edit.format}`;
      await platform.saveFile(name, blob);
      void addRecent(name, 'bg-removal', blob).catch(() => undefined);
      toast(S.saved(name));
    } catch (e) {
      toast(messageOf(e, 'The file could not be saved.'));
    } finally {
      setBusy(false);
    }
  };

  const downloadAll = async () => {
    setBusy(true);
    try {
      const taken = new Set<string>();
      const entries = [];
      for (const i of done) {
        if (!i.resultBlob) continue;
        const blob = await composeExport({ cutout: i.resultBlob, original: i.file, edit });
        entries.push({ name: uniqueName(`${stripExtension(i.name)}-cutout.${edit.format}`, taken), data: new Uint8Array(await blob.arrayBuffer()) });
      }
      const zip = zipStore(entries);
      await platform.saveFile('kstudio-cutouts.zip', zip);
      void addRecent('kstudio-cutouts.zip', 'bg-removal', zip).catch(() => undefined);
      toast(S.zipSaved(entries.length));
    } catch (e) {
      toast(messageOf(e, 'The ZIP could not be saved.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-footnote text-label-2">{S.review}</span>
        <div className="flex gap-2">
          <Button onClick={bg.backToSelect}>{S.addMore}</Button>
          <Button onClick={bg.startOver}>{S.startOver}</Button>
        </div>
      </div>

      <div className="grid gap-4 min-[1100px]:grid-cols-[190px_minmax(0,1fr)_300px]">
        <div role="radiogroup" aria-label="Images" className="flex gap-2 overflow-x-auto min-[1100px]:flex-col min-[1100px]:overflow-visible min-[1100px]:rounded-card min-[1100px]:bg-surface min-[1100px]:p-1 min-[1100px]:shadow-1">
          {items.map((i, idx) => (
            <button
              key={i.id}
              type="button"
              role="radio"
              aria-checked={idx === current}
              disabled={i.state !== 'done'}
              onClick={() => select(idx)}
              className={cn(
                'flex min-h-[52px] shrink-0 items-center gap-2.5 rounded-btn bg-surface px-2.5 text-left shadow-1 min-[1100px]:w-full min-[1100px]:bg-transparent min-[1100px]:shadow-none',
                idx === current && 'bg-fill min-[1100px]:bg-fill',
              )}
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-lg bg-fill">
                {i.state === 'error' ? <TriangleAlert size={16} className="text-red" /> : i.previewUrl ? <img src={i.previewUrl} alt="" className="h-full w-full object-cover" /> : null}
              </span>
              <span className="min-w-0 max-w-[140px] truncate text-callout">{i.name}</span>
            </button>
          ))}
        </div>

        <div>
          {item?.resultUrl ? (
            <CompareSlider key={item.id} originalUrl={item.previewUrl} resultUrl={item.resultUrl} edit={edit} alt={item.name} />
          ) : (
            <div className="grid aspect-[4/3] place-items-center rounded-[14px] bg-surface-2 text-callout text-label-2">{item?.error ?? 'Nothing to show'}</div>
          )}
          <p className="mt-2 text-footnote text-label-2">
            {S.compareHint} {S.stubNote}
          </p>
        </div>

        <Inspector edit={edit} onEdit={onEdit} count={done.length} busy={busy} onDownload={() => void downloadOne()} onDownloadAll={() => void downloadAll()} />
      </div>
    </>
  );
}
