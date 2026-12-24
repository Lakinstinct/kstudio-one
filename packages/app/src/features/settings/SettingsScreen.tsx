import { useState, type ReactNode } from 'react';
import { Settings as SettingsIcon } from 'lucide-react';
import { moduleById } from '../../modules';
import { Button, Card, ListGroup, ListRow, PageHeader, PillTabs, SectionLabel, Slider, THEME_LABEL, THEME_ORDER, Toggle, useTheme, useToast } from '@kstudio/ui';
import { clearRecent } from '../../lib/recent';
import { DEFAULT_MODULES, DEFAULT_SETTINGS, patchMod, useSettings, type ModuleDefaults, type Settings } from '../../lib/settings';
import { PAPERS, PASSPORT_SHORTCUTS, PRESETS } from '../modules/PassportScreen';
import { POSTER_SIZES } from '../modules/PosterScreen';
import { BG_MODELS as MODELS } from '../../lib/bgModels';

export const APP_VERSION = '0.2.0';
const sel = 'min-h-tap rounded-btn border border-separator bg-surface-2 px-2';


type Tab = 'general' | 'passport' | 'watermark' | 'framelab' | 'poster' | 'idstudio' | 'bgplus' | 'vectorize';
const TABS: { value: Tab; label: string }[] = [
  { value: 'general', label: 'General' }, { value: 'passport', label: 'Passport' }, { value: 'watermark', label: 'Watermark' }, { value: 'framelab', label: 'FrameLab' },
  { value: 'poster', label: 'Poster' }, { value: 'idstudio', label: 'ID Studio' }, { value: 'bgplus', label: 'BG Removal' }, { value: 'vectorize', label: 'Vectorize' },
];

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <ListRow className="flex-wrap gap-y-1">
      <span className="min-w-0 flex-1 basis-40">{label}{hint && <span className="block text-footnote text-label-2">{hint}</span>}</span>
      {children}
    </ListRow>
  );
}
const Select = ({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) => (
  <select aria-label={label} className={sel} value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
);
const Colour = ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => (
  <input type="color" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="h-tap w-14 cursor-pointer rounded-btn border border-separator bg-surface-2 p-1" />
);
const Pills = <T extends string>({ label, value, onChange, items }: { label: string; value: T; onChange: (v: T) => void; items: [T, string][] }) => (
  <PillTabs ariaLabel={label} value={value} onChange={onChange} items={items.map(([v, l]) => ({ value: v, label: l }))} />
);
const Tog = ({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) => (
  <Row label={label}><Toggle checked={value} onChange={onChange} label={label} /></Row>
);
function Sl({ label, value, min, max, unit = '', onChange }: { label: string; value: number; min: number; max: number; unit?: string; onChange: (v: number) => void }) {
  return <div className="px-4 py-2"><Slider label={label} value={value} min={min} max={max} display={`${value}${unit}`} onChange={onChange} /></div>;
}
const Note = ({ children }: { children: ReactNode }) => <p className="mb-3 mt-2 px-1 text-footnote text-label-2">{children}</p>;

export function SettingsScreen() {
  const { pref, setPref } = useTheme();
  const [s, set] = useSettings();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({ general: true });
  const vis = (t: Tab) => !!open[t];
  const hdr = (t: Tab) => {
    const mod = moduleById(t === 'bgplus' ? 'bg' : t);
    const Icon = mod?.icon ?? SettingsIcon;
    const hue = mod?.hue;
    return (
      <button type="button" aria-expanded={!!open[t]} data-testid={`acc-${t}`} onClick={() => setOpen({ ...open, [t]: !open[t] })}
        style={hue ? { backgroundColor: `color-mix(in srgb, ${hue} ${open[t] ? 14 : 8}%, rgb(var(--c-surface)))` } : undefined}
        className="mt-3 flex min-h-tap w-full items-center gap-3 rounded-card bg-surface px-3 py-2 text-left text-headline shadow-1 first:mt-0">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-btn" data-testid={`ico-${t}`}
          style={hue ? { color: hue, backgroundColor: `color-mix(in srgb, ${hue} 16%, transparent)` } : undefined}>
          <Icon size={20} strokeWidth={2} className={hue ? '' : 'text-label-2'} />
        </span>
        <span className="flex-1">{t === 'general' ? 'General app settings' : mod?.name ?? t}</span>
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden className={`text-label-2 transition-transform ${open[t] ? 'rotate-90' : ''}`}><path d="M4 2l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
    );
  };
  const m = <K extends keyof ModuleDefaults>(k: K) => (patch: Partial<ModuleDefaults[K]>) => set(patchMod(s, k, patch));
  const resetMod = (k: keyof ModuleDefaults) => (
    <div className="mt-3"><Button onClick={() => { set({ mod: { ...s.mod, [k]: DEFAULT_MODULES[k] } } as Partial<Settings>); toast('Module defaults reset'); }}>Reset this module</Button></div>
  );
  const wm = s.mod.wm, fl = s.mod.fl, po = s.mod.po, id = s.mod.id, bg = s.mod.bg, vec = s.mod.vec;
  return (
    <>
      <PageHeader title="Settings" subtitle="Saved on this device only. Each module starts from the defaults you set here." />

      {hdr('general')}
      {vis('general') && (<div className="mt-2">
        <SectionLabel>Appearance</SectionLabel>
        <Card>
          <PillTabs ariaLabel="Theme" value={pref} onChange={setPref} items={THEME_ORDER.map((t) => ({ value: t, label: THEME_LABEL[t] }))} />
          <p className="mt-2 text-footnote text-label-2">System follows your device and changes with it.</p>
          <div className="mt-3"><PillTabs ariaLabel="Motion" value={s.motion} onChange={(v) => set({ motion: v as typeof s.motion })} items={[{ value: 'system', label: 'Motion: System' }, { value: 'full', label: 'Full' }, { value: 'reduce', label: 'Reduced' }]} /></div>
          <p className="mt-2 text-footnote text-label-2">Full always plays the loading and printing animations. If they look frozen, your device has animations switched off: choose Full.</p>
        </Card>
        <SectionLabel>Privacy</SectionLabel>
        <ListGroup>
          <Tog label="Keep exports in Recent Works" value={s.rememberRecent} onChange={(v) => set({ rememberRecent: v })} />
          <Row label="Recent Works storage">{confirm ? <Button variant="danger" onClick={() => void clearRecent().then(() => { toast('Recent Works cleared'); setConfirm(false); })}>Confirm clear</Button> : <Button onClick={() => setConfirm(true)}>Clear</Button>}</Row>
          <Row label="Reset all settings"><Button onClick={() => { set(DEFAULT_SETTINGS); toast('Settings reset'); }}>Reset</Button></Row>
        </ListGroup>
        <SectionLabel>Help: Passport crop shortcuts</SectionLabel>
        <div data-testid="help-shortcuts"><ListGroup>
          {PASSPORT_SHORTCUTS.map(([k, d]) => <ListRow key={k}><span className="flex-1">{k}</span><span className="text-label-2">{d}</span></ListRow>)}
        </ListGroup></div>
        <SectionLabel>About</SectionLabel>
        <ListGroup>
          <ListRow><span className="flex-1">Version</span><span className="text-label-2">{APP_VERSION}</span></ListRow>
          <ListRow><span className="flex-1">Language</span><span className="text-label-2">English</span></ListRow>
        </ListGroup>
      </div>)}

      {hdr('passport')}
      {vis('passport') && (<div className="mt-2">
        <SectionLabel>Photo</SectionLabel>
        <ListGroup>
          <Row label="Country / photo size"><Select label="Passport country" value={s.passportCountry} onChange={(v) => set({ passportCountry: v })} options={Object.entries(PRESETS).map(([k, v]) => [k, v.label])} /></Row>
          <Row label="Background colour"><Colour label="Passport background colour" value={s.passportBg} onChange={(v) => set({ passportBg: v })} /></Row>
          <Row label="Background removal model" hint="Downloads in the browser on first use."><Select label="Background removal model" value={s.bgModel} onChange={(v) => set({ bgModel: v })} options={MODELS.map((x) => [x.id, x.label])} /></Row>
        </ListGroup>
        <SectionLabel>Automatic steps</SectionLabel>
        <ListGroup>
          <Tog label="Auto crop to the face" value={s.passportAutoCrop} onChange={(v) => set({ passportAutoCrop: v })} />
          <Tog label="Auto straighten" value={s.passportAutoAlign} onChange={(v) => set({ passportAutoAlign: v })} />
          <Tog label="Auto colour" value={s.passportAutoColour} onChange={(v) => set({ passportAutoColour: v })} />
        </ListGroup>
        <SectionLabel>Print sheet</SectionLabel>
        <ListGroup>
          <Row label="Paper"><Select label="Print paper" value={s.passportPaper} onChange={(v) => set({ passportPaper: v })} options={Object.entries(PAPERS).map(([k, v]) => [k, v.label])} /></Row>
          <Row label="Margin" hint="Auto: 5 mm, 6 mm on A3."><Select label="Passport margin" value={s.passportMargin === null ? 'auto' : String(s.passportMargin)} onChange={(v) => set({ passportMargin: v === 'auto' ? null : Number(v) })} options={[['auto', 'Auto'], ...[0, 2, 3, 4, 5, 6, 8, 10].map((n): [string, string] => [String(n), `${n} mm`])]} /></Row>
          <Sl label="Gap between photos" value={s.passportGap} min={0} max={10} unit=" mm" onChange={(v) => set({ passportGap: v })} />
        </ListGroup>
        <Note>Export is lossless PNG at 300 DPI sizing.</Note>
      </div>)}

      {hdr('watermark')}
      {vis('watermark') && (<div className="mt-2">
        <SectionLabel>Watermark</SectionLabel>
        <ListGroup>
          <Row label="Text"><input aria-label="Watermark text" className={sel} value={s.watermarkText} onChange={(e) => set({ watermarkText: e.target.value })} /></Row>
          <Row label="Mode"><Pills label="Watermark mode" value={wm.mode} onChange={(v) => m('wm')({ mode: v })} items={[['single', 'Single'], ['tile', 'Tiled']]} /></Row>
          <Row label="Colour"><Colour label="Watermark colour" value={wm.color} onChange={(v) => m('wm')({ color: v })} /></Row>
          <Sl label="Text size" value={wm.size} min={1} max={30} unit="%" onChange={(v) => m('wm')({ size: v })} />
          <Sl label="Opacity" value={wm.opacity} min={5} max={100} unit="%" onChange={(v) => m('wm')({ opacity: v })} />
          <Sl label="Rotation" value={wm.rotation} min={-90} max={90} unit="°" onChange={(v) => m('wm')({ rotation: v })} />
          <Sl label="Logo size" value={wm.logoSize} min={2} max={50} unit="%" onChange={(v) => m('wm')({ logoSize: v })} />
          <Sl label="Spacing (tiled)" value={wm.gap} min={0} max={40} onChange={(v) => m('wm')({ gap: v })} />
        </ListGroup>
        <Note>Exports are lossless PNG.</Note>
        {resetMod('wm')}
      </div>)}

      {hdr('framelab')}
      {vis('framelab') && (<div className="mt-2">
        <SectionLabel>FrameLab</SectionLabel>
        <ListGroup>
          <Row label="Template"><Pills label="Frame template" value={fl.tpl} onChange={(v) => m('fl')({ tpl: v })} items={[['single', 'Single'], ['polaroid', 'Polaroid'], ['strip', 'Strip'], ['grid', 'Grid']]} /></Row>
          <Row label="Frame colour"><Colour label="Frame colour" value={fl.color} onChange={(v) => m('fl')({ color: v })} /></Row>
          <Row label="Caption"><input aria-label="Caption" className={sel} value={fl.caption} onChange={(e) => m('fl')({ caption: e.target.value })} /></Row>
          <Row label="Caption colour"><Colour label="Caption colour" value={fl.captionColor} onChange={(v) => m('fl')({ captionColor: v })} /></Row>
          <Tog label="Shadow" value={fl.shadow} onChange={(v) => m('fl')({ shadow: v })} />
          <Sl label="Border" value={fl.margin} min={0} max={120} onChange={(v) => m('fl')({ margin: v })} />
          <Sl label="Corners" value={fl.radius} min={0} max={60} onChange={(v) => m('fl')({ radius: v })} />
        </ListGroup>
        <Note>Exports are lossless PNG.</Note>
        {resetMod('fl')}
      </div>)}

      {hdr('poster')}
      {vis('poster') && (<div className="mt-2">
        <SectionLabel>Poster Maker</SectionLabel>
        <ListGroup>
          <Row label="Size"><Select label="Poster size" value={s.posterSize} onChange={(v) => set({ posterSize: v })} options={Object.entries(POSTER_SIZES).map(([k, v]) => [k, v.label])} /></Row>
          <Row label="Template"><Pills label="Poster template" value={po.tpl} onChange={(v) => m('po')({ tpl: v })} items={[['cinema', 'Cinema'], ['minimal', 'Minimal'], ['festive', 'Festive']]} /></Row>
          <Row label="Accent colour"><Colour label="Poster accent colour" value={po.accent} onChange={(v) => m('po')({ accent: v })} /></Row>
        </ListGroup>
        <Note>Exports are lossless PNG.</Note>
        {resetMod('po')}
      </div>)}

      {hdr('idstudio')}
      {vis('idstudio') && (<div className="mt-2">
        <SectionLabel>ID Studio</SectionLabel>
        <ListGroup>
          <Row label="Organisation"><input aria-label="Organisation" className={sel} value={id.org} onChange={(e) => m('id')({ org: e.target.value })} /></Row>
          <Row label="Role or class"><input aria-label="Role or class" className={sel} value={id.role} onChange={(e) => m('id')({ role: e.target.value })} /></Row>
          <Row label="Return note (back)"><input aria-label="Return note" className={sel} value={id.back} onChange={(e) => m('id')({ back: e.target.value })} /></Row>
          <Row label="Card colour"><Colour label="Card colour" value={id.color} onChange={(v) => m('id')({ color: v })} /></Row>
        </ListGroup>
        <Note>Name, ID number, phone and address are per card, so they are not saved here. Exports are lossless PNG.</Note>
        {resetMod('id')}
      </div>)}

      {hdr('bgplus')}
      {vis('bgplus') && (<div className="mt-2">
        <SectionLabel>BG Removal Plus</SectionLabel>
        <ListGroup>
          <Row label="Model" hint="Shared with Passport."><Select label="Background removal model" value={s.bgModel} onChange={(v) => set({ bgModel: v })} options={MODELS.map((x) => [x.id, x.label])} /></Row>
          <Row label="Background"><Pills label="Default background" value={bg.bgMode} onChange={(v) => m('bg')({ bgMode: v })} items={[['none', 'Transparent'], ['color', 'Colour'], ['gradient', 'Gradient'], ['blur', 'Blur']]} /></Row>
          <Row label="Background colour"><Colour label="Default background colour" value={bg.bgColor} onChange={(v) => m('bg')({ bgColor: v })} /></Row>
          <Row label="Export format"><Pills label="Default export format" value={bg.format} onChange={(v) => m('bg')({ format: v })} items={[['png', 'PNG'], ['webp', 'WebP']]} /></Row>
          <Tog label="Auto-crop to subject" value={bg.autoCrop} onChange={(v) => m('bg')({ autoCrop: v })} />
          <Sl label="Feather" value={bg.feather} min={0} max={20} unit="px" onChange={(v) => m('bg')({ feather: v })} />
          <Sl label="Padding" value={bg.padding} min={0} max={50} unit="%" onChange={(v) => m('bg')({ padding: v })} />
        </ListGroup>
        {resetMod('bg')}
      </div>)}

      {hdr('vectorize')}
      {vis('vectorize') && (<div className="mt-2">
        <SectionLabel>Vectorize</SectionLabel>
        <ListGroup>
          <Row label="Preset"><Pills label="Vectorize preset" value={vec.preset} onChange={(v) => m('vec')({ preset: v })} items={[['logo', 'Logo'], ['photo', 'Photo'], ['lineart', 'Line art']]} /></Row>
          <Sl label="Colours" value={vec.colors} min={2} max={32} onChange={(v) => m('vec')({ colors: v })} />
          <Sl label="Longest side" value={vec.maxSide} min={200} max={2000} unit=" px" onChange={(v) => m('vec')({ maxSide: v })} />
        </ListGroup>
        <Note>Exports are SVG. Media Downloader is desktop only and has no settings yet.</Note>
        {resetMod('vec')}
      </div>)}
    </>
  );
}
