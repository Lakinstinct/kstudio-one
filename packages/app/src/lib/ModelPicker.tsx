import { BG_MODELS, DEFAULT_BG_MODEL } from './bgModels';
import { useSettings } from './settings';

/** Background-removal model choice. Saved in settings; the engine reads it on every run. */
export function ModelPicker({ disabled }: { disabled?: boolean }) {
  const [settings, update] = useSettings();
  const cur = BG_MODELS.some((m) => m.id === settings.bgModel) ? settings.bgModel : DEFAULT_BG_MODEL;
  const row = (id: string) => {
    const m = BG_MODELS.find((x) => x.id === id)!;
    return (
      <label key={id} className={`flex min-h-tap cursor-pointer items-start gap-3 rounded-btn border px-3 py-2 ${cur === id ? 'border-blue bg-fill' : 'border-separator'}`}>
        <input type="radio" name="bg-model" className="mt-1" checked={cur === id} disabled={disabled || m.unavailable} onChange={() => update({ bgModel: id })} data-testid={`model-${id}`} />
        <span><span className="block text-callout">{m.label}{id === DEFAULT_BG_MODEL ? ' (default)' : ''}</span><span className="block text-footnote text-label-2">{m.note}</span></span>
      </label>
    );
  };
  return (
    <fieldset className="flex flex-col gap-2" data-testid="model-picker">
      <legend className="mb-1 text-callout text-label-2">Background model</legend>
      {BG_MODELS.filter((m) => m.group === 'main').map((m) => row(m.id))}
      <span className="text-footnote text-label-2">Optional</span>
      {BG_MODELS.filter((m) => m.group === 'optional').map((m) => row(m.id))}
      <span className="text-footnote text-label-2">Large models download once, are checked against a checksum, then work offline.</span>
    </fieldset>
  );
}
