import { Button, Card, ListGroup, ListRow, PillTabs, Slider, Toggle, cn } from '@kstudio/ui';
import { S } from './strings';
import type { BgMode, EditSettings, ExportFormat } from './types';

const BG_MODES: readonly { value: BgMode; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'color', label: 'Colour' },
  { value: 'gradient', label: 'Gradient' },
  { value: 'blur', label: 'Blur' },
];
const FORMATS: readonly { value: ExportFormat; label: string }[] = [
  { value: 'png', label: 'PNG' },
  { value: 'webp', label: 'WebP' },
];
const SWATCHES = ['#FFFFFF', '#F5F5F0', '#CFE3F5', '#F7D9D9', '#1C1A17'] as const;
const SIZES = ['Original size', '1080 × 1080', '1200 × 1500', '2000 × 2000'] as const;

const H = ({ children }: { children: string }) => <h4 className="mb-2 mt-[18px] text-caption uppercase text-label-2 first:mt-0">{children}</h4>;

interface Props {
  edit: EditSettings;
  onEdit: (patch: Partial<EditSettings>) => void;
  count: number;
  busy: boolean;
  onDownload: () => void;
  onDownloadAll: () => void;
}

/** Edges · Background · Size & crop · Export, in the ClearCut order. */
export function Inspector({ edit, onEdit, count, busy, onDownload, onDownloadAll }: Props) {
  return (
    <Card>
      <H>Edges</H>
      <Slider label="Feather" value={edit.feather} min={0} max={20} display={`${edit.feather}px`} onChange={(feather) => onEdit({ feather })} />
      <Slider label="Fringe cleanup" value={edit.fringe} min={0} max={10} display={`${edit.fringe}px`} onChange={(fringe) => onEdit({ fringe })} />
      <p className="text-footnote text-label-2">Fringe cleanup trims halo pixels at the edge.</p>

      <H>Background</H>
      <PillTabs fill ariaLabel="Background" items={BG_MODES} value={edit.bgMode} onChange={(bgMode) => onEdit({ bgMode })} />
      {edit.bgMode === 'color' && (
        <div className="mt-2.5 flex gap-2.5">
          {SWATCHES.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Background ${c}`}
              aria-pressed={edit.bgColor === c}
              onClick={() => onEdit({ bgColor: c })}
              className={cn('h-[34px] w-[34px] rounded-full shadow-[inset_0_0_0_.5px_rgba(0,0,0,.2)] transition-transform duration-300 ease-spring', edit.bgColor === c && 'outline outline-[3px] outline-offset-2 outline-blue')}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      )}

      <H>Size &amp; crop</H>
      <select aria-label="Output size" className="h-10 w-full rounded-input bg-fill px-3 text-[15px]" defaultValue={SIZES[0]}>
        {SIZES.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      <ListGroup className="mt-2.5 bg-surface-2 shadow-none">
        <ListRow>
          <span className="flex-1 text-callout">Auto-crop to subject</span>
          <Toggle label="Auto-crop to subject" checked={edit.autoCrop} onChange={(autoCrop) => onEdit({ autoCrop })} />
        </ListRow>
      </ListGroup>
      <Slider label="Padding" value={edit.padding} min={0} max={30} display={`${edit.padding}%`} onChange={(padding) => onEdit({ padding })} />

      <H>Export</H>
      <PillTabs fill ariaLabel="Export format" items={FORMATS} value={edit.format} onChange={(format) => onEdit({ format })} />
      <p className="mt-2 text-footnote text-label-2">{edit.bgMode === 'none' ? S.transparentNote(edit.format.toUpperCase()) : S.bakedNote}</p>
      <Button variant="primary" className="w-full" onClick={onDownload} disabled={busy}>
        {S.download}
      </Button>
      <Button className="mt-2 w-full" onClick={onDownloadAll} disabled={busy}>
        {S.downloadAll(count)}
      </Button>
    </Card>
  );
}
