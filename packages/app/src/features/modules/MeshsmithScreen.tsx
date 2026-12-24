import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Minus, Plus, Shuffle, Trash2, Upload } from 'lucide-react';
import { Button, Card, Chip, ListGroup, ListRow, PageHeader, PillTabs, SectionLabel, Slider, useToast } from '@kstudio/ui';
import {
  MAX_COLOURS,
  MAX_EXPORT,
  PRESETS,
  SHAPES,
  STYLES,
  extractPalette,
  layoutPoints,
  normaliseHex,
  previewDims,
  renderPixels,
  specFromPalette,
  type GradientSpec,
  type Shape,
  type StyleId,
} from '../../lib/mesh';
import { decodeImage } from '../../lib/decode';
import { messageOf } from '../../lib/files';
import { Field, canvasBlob, inputCls, makeCanvas, useExporter } from '../../lib/kit';
import { usePlatform } from '../../platform/types';
import {
  createAccount,
  deleteGradient,
  deletePalette,
  listExports,
  listGradients,
  listPalettes,
  readAccount,
  recordExport,
  saveGradient,
  savePalette,
  signIn,
  writeAccount,
  type ExportRecord,
  type MeshAccount,
  type SavedGradient,
  type SavedPalette,
} from '../../lib/meshApi';

const BAND_ROWS = 512;

/** Draws a spec into a canvas of W x H in bands, so a very large export does not need one huge buffer. */
function paint(canvas: HTMLCanvasElement, spec: GradientSpec, W: number, H: number): void {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available.');
  for (let y = 0; y < H; y += BAND_ROWS) {
    const end = Math.min(H, y + BAND_ROWS);
    const data = renderPixels(spec, W, H, y, end);
    ctx.putImageData(new ImageData(data, W, end - y), 0, y);
  }
}

function PaletteRow({
  index,
  hex,
  count,
  onChange,
  onRemove,
  onMove,
}: {
  index: number;
  hex: string;
  count: number;
  onChange: (value: string) => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
}) {
  const [draft, setDraft] = useState(hex.replace('#', '').toUpperCase());
  useEffect(() => setDraft(hex.replace('#', '').toUpperCase()), [hex]);
  return (
    <div className="flex items-center gap-2">
      <input
        type="color"
        aria-label={`Colour ${index + 1} picker`}
        value={hex}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        className="ks-mesh-color"
      />
      <input
        className={`${inputCls} ks-mesh-hex`}
        aria-label={`Colour ${index + 1} hex`}
        value={draft}
        maxLength={7}
        spellCheck={false}
        onChange={(e) => {
          const v = e.target.value;
          setDraft(v);
          const ok = normaliseHex(v);
          if (ok) onChange(ok);
        }}
        onBlur={() => setDraft(hex.replace('#', '').toUpperCase())}
      />
      <div className="flex shrink-0 items-center">
        <button
          type="button"
          aria-label={`Move colour ${index + 1} up`}
          disabled={index === 0}
          onClick={() => onMove(-1)}
          className="ks-mesh-mini text-label-2"
        >
          <Plus size={13} className="-rotate-90" aria-hidden />
        </button>
        <button
          type="button"
          aria-label={`Move colour ${index + 1} down`}
          disabled={index === count - 1}
          onClick={() => onMove(1)}
          className="ks-mesh-mini text-label-2"
        >
          <Minus size={13} className="rotate-90" aria-hidden />
        </button>
        <button
          type="button"
          aria-label={`Remove colour ${index + 1}`}
          disabled={index === 0}
          onClick={onRemove}
          className="ks-mesh-mini text-label-2"
        >
          <Trash2 size={14} aria-hidden />
        </button>
      </div>
    </div>
  );
}

export function MeshsmithScreen() {
  const platform = usePlatform();
  const kind = platform.kind;
  const toast = useToast();
  const exportFile = useExporter('meshsmith');

  const [spec, setSpec] = useState<GradientSpec>(() => specFromPalette([...PRESETS[Math.floor(Math.random() * PRESETS.length)]!]));
  const [photo, setPhoto] = useState<{ name: string; url: string; bitmap: ImageBitmap } | null>(null);
  const [readNote, setReadNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [pointsTouched, setPointsTouched] = useState(false);

  const [account, setAccount] = useState<MeshAccount | null>(() => readAccount());
  const [palettes, setPalettes] = useState<SavedPalette[]>([]);
  const [gradients, setGradients] = useState<SavedGradient[]>([]);
  const [exports, setExports] = useState<ExportRecord[]>([]);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [keyInput, setKeyInput] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [paletteName, setPaletteName] = useState('');
  const [gradientName, setGradientName] = useState('');

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const dragRef = useRef<number | null>(null);

  /* ---- preview ---- */
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    let raf = 0;
    raf = requestAnimationFrame(() => {
      const { w, h } = previewDims(spec.width, spec.height);
      paint(c, spec, w, h);
    });
    return () => cancelAnimationFrame(raf);
  }, [spec]);

  /* ---- account + saved lists ---- */
  const refresh = useCallback(
    async (acc: MeshAccount | null) => {
      if (!acc) {
        setPalettes([]);
        setGradients([]);
        setExports([]);
        return;
      }
      try {
        const [p, g, e] = await Promise.all([listPalettes(kind, acc), listGradients(kind, acc), listExports(kind, acc)]);
        setPalettes(p);
        setGradients(g);
        setExports(e);
        setSyncNote(null);
      } catch (e) {
        setSyncNote(messageOf(e, 'Sync is not reachable from this build.'));
      }
    },
    [kind],
  );

  useEffect(() => {
    void refresh(account);
  }, [account, refresh]);

  /* ---- photo ---- */
  const loadPhoto = useCallback(
    async (file: File) => {
      try {
        const bitmap = await decodeImage(file);
        const url = URL.createObjectURL(file);
        setPhoto((old) => {
          if (old) URL.revokeObjectURL(old.url);
          return { name: file.name || 'pasted image', url, bitmap };
        });
        const read = extractPalette(bitmap, 6);
        if (!read) {
          setReadNote('no colours readable in this file');
          toast('No colours could be read from that photo.');
          return;
        }
        setReadNote(read.read === 1 ? `1 colour read, shaded to ${read.colours.length}` : `${read.read} colours read${read.colours.length > read.read ? `, shaded to ${read.colours.length}` : ''}`);
        setPointsTouched(false);
        setSpec((s) => specFromPalette(read.colours, { style: s.style, shape: s.shape, warp: s.warp, warpSize: s.warpSize, noise: s.noise, width: s.width, height: s.height, scale: s.scale }));
      } catch (e) {
        toast(messageOf(e, 'That image could not be read.'));
      }
    },
    [toast],
  );

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items ?? [];
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void loadPhoto(file);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [loadPhoto]);

  /* ---- spec editing ---- */
  const patch = (p: Partial<GradientSpec>) => setSpec((s) => ({ ...s, ...p }));
  const setColour = (i: number, hex: string) =>
    setSpec((s) => {
      const colours = s.colours.slice();
      colours[i] = hex;
      return { ...s, colours };
    });
  const moveColour = (i: number, dir: -1 | 1) =>
    setSpec((s) => {
      const to = i + dir;
      if (to < 0 || to >= s.colours.length) return s;
      const colours = s.colours.slice();
      const points = s.points.slice();
      const [c] = colours.splice(i, 1);
      const [p] = points.splice(i, 1);
      colours.splice(to, 0, c!);
      points.splice(to, 0, p!);
      return { ...s, colours, points };
    });
  const removeColour = (i: number) =>
    setSpec((s) => {
      if (i === 0 || s.colours.length <= 1) return s;
      const colours = s.colours.slice();
      const points = s.points.slice();
      colours.splice(i, 1);
      points.splice(i, 1);
      return { ...s, colours, points };
    });
  const addColour = () =>
    setSpec((s) => {
      if (s.colours.length >= MAX_COLOURS) return s;
      const base = s.colours[s.colours.length - 1] ?? '#808080';
      const colours = [...s.colours, base];
      const points = [...s.points, { x: 0.2 + Math.random() * 0.6, y: 0.2 + Math.random() * 0.6 }];
      return { ...s, colours, points };
    });
  const randomisePoints = () =>
    setSpec((s) => {
      const seed = Math.floor(Math.random() * 100000);
      return { ...s, seed, points: s.colours.map(() => ({ x: 0.1 + Math.random() * 0.8, y: 0.1 + Math.random() * 0.8 })) };
    });

  /* ---- point dragging ---- */
  const boxRef = useRef<HTMLDivElement>(null);
  const movePoint = (i: number, clientX: number, clientY: number) => {
    const box = boxRef.current?.getBoundingClientRect();
    if (!box) return;
    const x = Math.max(0, Math.min(1, (clientX - box.left) / box.width));
    const y = Math.max(0, Math.min(1, (clientY - box.top) / box.height));
    setPointsTouched(true);
    setSpec((s) => {
      const points = s.points.slice();
      points[i] = { x, y };
      return { ...s, points };
    });
  };
  const onPointDown = (i: number) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    dragRef.current = i;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (dragRef.current === null) return;
    movePoint(dragRef.current, e.clientX, e.clientY);
  };
  const onPointUp = () => {
    dragRef.current = null;
  };
  const nudge = (i: number, dx: number, dy: number) => {
    setPointsTouched(true);
    setSpec((s) => {
      const points = s.points.slice();
      const p = points[i] ?? { x: 0.5, y: 0.5 };
      points[i] = { x: Math.max(0, Math.min(1, p.x + dx)), y: Math.max(0, Math.min(1, p.y + dy)) };
      return { ...s, points };
    });
  };

  /* ---- export ---- */
  const exportPng = async () => {
    setBusy(true);
    try {
      const W = Math.min(Math.round(spec.width * spec.scale), MAX_EXPORT);
      const H = Math.min(Math.round(spec.height * spec.scale), MAX_EXPORT);
      const canvas = makeCanvas(W, H);
      paint(canvas, spec, W, H);
      const blob = await canvasBlob(canvas);
      const name = 'image-mesh-gradient.png';
      await exportFile(name, blob);
      if (account) {
        try {
          await recordExport(kind, account, { file_name: name, width: W, height: H, scale: spec.scale, bytes: blob.size, spec });
          void refresh(account);
        } catch (e) {
          setSyncNote(messageOf(e, 'The export was saved on this device but its record did not reach your account.'));
        }
      }
    } catch (e) {
      toast(messageOf(e, 'The gradient could not be exported.'));
    } finally {
      setBusy(false);
    }
  };

  /* ---- account actions ---- */
  const doCreate = async () => {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      toast('Enter an email address first.');
      return;
    }
    setSigningIn(true);
    try {
      const acc = await createAccount(kind, email.trim());
      writeAccount(acc);
      setAccount(acc);
      setEmail('');
      toast('Account created. Keep the key in Settings; it is how the desktop app signs in.');
    } catch (e) {
      setSyncNote(messageOf(e, 'The account could not be created.'));
    } finally {
      setSigningIn(false);
    }
  };
  const doSignIn = async () => {
    setSigningIn(true);
    try {
      const acc = await signIn(kind, email.trim(), keyInput.trim());
      writeAccount(acc);
      setAccount(acc);
      setEmail('');
      setKeyInput('');
      toast('Signed in.');
    } catch (e) {
      setSyncNote(messageOf(e, 'That email and key did not match.'));
    } finally {
      setSigningIn(false);
    }
  };
  const doSignOut = () => {
    writeAccount(null);
    setAccount(null);
    toast('Signed out on this device.');
  };

  const saveCurrentPalette = async () => {
    if (!account) return;
    setBusy(true);
    try {
      await savePalette(kind, account, paletteName.trim() || `Palette ${new Date().toLocaleDateString()}`, spec.colours, photo ? 'photo' : 'preset');
      setPaletteName('');
      await refresh(account);
      toast('Palette saved.');
    } catch (e) {
      setSyncNote(messageOf(e, 'The palette could not be saved.'));
    } finally {
      setBusy(false);
    }
  };
  const saveCurrentGradient = async () => {
    if (!account) return;
    setBusy(true);
    try {
      await saveGradient(kind, account, gradientName.trim() || `Gradient ${new Date().toLocaleDateString()}`, spec);
      setGradientName('');
      await refresh(account);
      toast('Gradient saved.');
    } catch (e) {
      setSyncNote(messageOf(e, 'The gradient could not be saved.'));
    } finally {
      setBusy(false);
    }
  };

  const styleItems = useMemo(() => STYLES.map((s) => ({ value: s.id, label: s.name })), []);
  const outW = Math.min(Math.round(spec.width * spec.scale), MAX_EXPORT);
  const outH = Math.min(Math.round(spec.height * spec.scale), MAX_EXPORT);

  return (
    <>
      <PageHeader title="Meshsmith" subtitle="Turn a photo into a mesh gradient. Colours are read on this device; the photo is never uploaded." />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Chip tone="green">Photo stays on this device</Chip>
        <Chip tone="blue">Palettes, settings and export history sync to your account</Chip>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div>
          <Card className="ks-mesh-stage relative flex items-center justify-center overflow-hidden p-3">
            <canvas ref={canvasRef} data-testid="mesh-stage" className="ks-mesh-canvas rounded-btn shadow-1" />
          </Card>

          <Card className="mt-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <b className="text-headline">Colour points</b>
              <div className="flex gap-2">
                <Button onClick={() => photoInput.current?.click()}>
                  <Upload size={15} aria-hidden /> {photo ? 'Change photo' : 'Choose photo'}
                </Button>
                <Button onClick={randomisePoints} disabled={!spec.colours.length}>
                  <Shuffle size={15} aria-hidden /> Scatter
                </Button>
              </div>
            </div>
            <input
              ref={photoInput}
              type="file"
              hidden
              accept="image/*,.heic,.heif,.tif,.tiff"
              data-testid="mesh-photo"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void loadPhoto(f);
                e.target.value = '';
              }}
            />
            {photo ? (
              <div ref={boxRef} data-testid="mesh-points" className="relative select-none overflow-hidden rounded-btn bg-surface-2">
                <img src={photo.url} alt={photo.name} className="block w-full" draggable={false} />
                {spec.points.map((p, i) => (
                  <button
                    key={i}
                    type="button"
                    aria-label={`Colour ${i + 1} position`}
                    aria-valuetext={`${Math.round(p.x * 100)}% across, ${Math.round(p.y * 100)}% down`}
                    onPointerDown={onPointDown(i)}
                    onPointerMove={onPointMove}
                    onPointerUp={onPointUp}
                    onPointerCancel={onPointUp}
                    onKeyDown={(e) => {
                      const step = e.shiftKey ? 0.1 : 0.02;
                      if (e.key === 'ArrowLeft') nudge(i, -step, 0);
                      else if (e.key === 'ArrowRight') nudge(i, step, 0);
                      else if (e.key === 'ArrowUp') nudge(i, 0, -step);
                      else if (e.key === 'ArrowDown') nudge(i, 0, step);
                      else return;
                      e.preventDefault();
                    }}
                    className="ks-mesh-dot"
                    style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, background: spec.colours[i] }}
                  />
                ))}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => photoInput.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files?.[0];
                  if (f) void loadPhoto(f);
                }}
                className="flex w-full flex-col items-center gap-1 rounded-sheet border-[1.5px] border-dashed border-label-3 bg-surface-2 px-4 py-10 text-center hover:border-blue"
              >
                <b className="text-headline">Drop a photo, paste it, or choose a file</b>
                <small className="text-footnote text-label-2">JPG, PNG, WebP, TIFF or HEIC. Drag a dot to choose where each colour pulls from.</small>
              </button>
            )}
            {readNote && <p className="mt-2 text-footnote text-label-2">{readNote}</p>}
            {photo && (
              <p className="mt-2 text-footnote text-label-2">
                {photo.name} · {spec.points.length} points{pointsTouched ? '' : ' (auto-placed)'}
              </p>
            )}
          </Card>
        </div>

        <Card className="flex flex-col gap-3 self-start">
          <Field label="Gradient style">
            <select className={inputCls} value={spec.style} onChange={(e) => patch({ style: e.target.value as StyleId, points: layoutPoints(spec.colours, e.target.value as StyleId, spec.seed) })}>
              {styleItems.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Warp shape">
            <select className={inputCls} value={spec.shape} onChange={(e) => patch({ shape: e.target.value as Shape })}>
              {SHAPES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Field>
          <Slider label="Warp" value={spec.warp} min={0} max={1.5} step={0.01} display={spec.warp.toFixed(2)} onChange={(warp) => patch({ warp })} />
          <Slider label="Warp size" value={spec.warpSize} min={0} max={3} step={0.01} display={spec.warpSize.toFixed(2)} onChange={(warpSize) => patch({ warpSize })} />
          <Slider label="Noise" value={spec.noise} min={0} max={0.15} step={0.001} display={spec.noise.toFixed(3)} onChange={(noise) => patch({ noise })} />

          <div className="ks-mesh-grid2">
            <Field label="Width">
              <input
                type="number"
                className={inputCls}
                min={1}
                max={10000}
                value={spec.width}
                onChange={(e) => patch({ width: Math.max(1, Math.min(10000, Number(e.target.value) || 1)) })}
              />
            </Field>
            <Field label="Height">
              <input
                type="number"
                className={inputCls}
                min={1}
                max={10000}
                value={spec.height}
                onChange={(e) => patch({ height: Math.max(1, Math.min(10000, Number(e.target.value) || 1)) })}
              />
            </Field>
          </div>
          <Field label="Export scale">
            <PillTabs
              ariaLabel="Export scale"
              fill
              value={String(spec.scale)}
              onChange={(v) => patch({ scale: Number(v) })}
              items={[
                { value: '1', label: '1x' },
                { value: '2', label: '2x' },
                { value: '3', label: '3x' },
                { value: '4', label: '4x' },
              ]}
            />
          </Field>
          <p className="text-footnote text-label-2">
            {outW} x {outH} px PNG
            {spec.width * spec.scale > MAX_EXPORT || spec.height * spec.scale > MAX_EXPORT ? ` (capped at ${MAX_EXPORT} px a side)` : ''}
          </p>
          <Button variant="primary" disabled={busy} onClick={() => void exportPng()}>
            {busy ? 'Rendering…' : 'Download PNG'}
          </Button>
        </Card>
      </div>

      <SectionLabel>Palette</SectionLabel>
      <Card className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Preset palette ${i + 1}`}
              onClick={() => {
                setPointsTouched(false);
                setSpec((s) => specFromPalette([...p], { style: s.style, shape: s.shape, warp: s.warp, warpSize: s.warpSize, noise: s.noise, width: s.width, height: s.height, scale: s.scale }));
              }}
              className="flex overflow-hidden rounded-btn shadow-1"
            >
              {p.map((c) => (
                <span key={c} className="ks-mesh-swatch" style={{ background: c, height: 28, width: 20 }} />
              ))}
            </button>
          ))}
        </div>
        {spec.colours.map((c, i) => (
          <PaletteRow
            key={`${i}-${c}`}
            index={i}
            hex={c}
            count={spec.colours.length}
            onChange={(hex) => setColour(i, hex)}
            onRemove={() => removeColour(i)}
            onMove={(d) => moveColour(i, d)}
          />
        ))}
        <div className="flex items-center justify-between">
          <small className="text-footnote text-label-2">
            {spec.colours.length} of {MAX_COLOURS}
          </small>
          <Button onClick={addColour} disabled={spec.colours.length >= MAX_COLOURS}>
            <Plus size={15} aria-hidden /> Add colour
          </Button>
        </div>
      </Card>

      <SectionLabel>Your KStudio account</SectionLabel>
      <Card className="flex flex-col gap-3">
        {account ? (
          <>
            <p className="text-callout">
              Signed in as <b>{account.email}</b>. Saved palettes, gradients and export history follow this account between the web and the desktop build.
            </p>
            <p className="text-footnote text-label-2">
              Account key <span className="font-mono">{account.key.slice(0, 9)}…</span> · kept on this device. The desktop build signs in with the full key.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={doSignOut}>
                Sign out on this device
              </Button>
              <Button variant="secondary" onClick={() => void refresh(account)}>
                Refresh
              </Button>
            </div>
            {syncNote && <p className="text-footnote text-red">{syncNote}</p>}

            <div className="mt-1 grid gap-2 sm:grid-cols-2">
              <div className="flex gap-2">
                <input className={inputCls} placeholder="Palette name" value={paletteName} onChange={(e) => setPaletteName(e.target.value)} aria-label="Palette name" />
                <Button variant="primary" disabled={busy} onClick={() => void saveCurrentPalette()}>
                  Save palette
                </Button>
              </div>
              <div className="flex gap-2">
                <input className={inputCls} placeholder="Gradient name" value={gradientName} onChange={(e) => setGradientName(e.target.value)} aria-label="Gradient name" />
                <Button variant="primary" disabled={busy} onClick={() => void saveCurrentGradient()}>
                  Save gradient
                </Button>
              </div>
            </div>

            <div className="ks-mesh-grid3">
              <div>
                <h4 className="mb-1 text-caption uppercase text-label-2">Palettes ({palettes.length})</h4>
                <ListGroup>
                  {palettes.slice(0, 8).map((p) => (
                    <ListRow key={p.id} className="ks-mesh-row px-3">
                      <span className="flex shrink-0 overflow-hidden rounded">
                        {p.colours.slice(0, 6).map((c, i) => (
                          <span key={`${c}-${i}`} className="ks-mesh-swatch" style={{ background: c }} />
                        ))}
                      </span>
                      <button type="button" className="min-w-0 flex-1 truncate text-left text-callout" onClick={() => setSpec((s) => specFromPalette(p.colours, { style: s.style, shape: s.shape, warp: s.warp, warpSize: s.warpSize, noise: s.noise, width: s.width, height: s.height, scale: s.scale }))}>
                        {p.name}
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete palette ${p.name}`}
                        className="ks-mesh-mini text-label-3"
                        onClick={async () => {
                          try {
                            await deletePalette(kind, account, p.id);
                            await refresh(account);
                          } catch (e) {
                            setSyncNote(messageOf(e, 'That palette could not be deleted.'));
                          }
                        }}
                      >
                        <Trash2 size={14} aria-hidden />
                      </button>
                    </ListRow>
                  ))}
                  {!palettes.length && <ListRow className="ks-mesh-row px-3 text-footnote text-label-2">Nothing saved yet.</ListRow>}
                </ListGroup>
              </div>
              <div>
                <h4 className="mb-1 text-caption uppercase text-label-2">Gradients ({gradients.length})</h4>
                <ListGroup>
                  {gradients.slice(0, 8).map((g) => (
                    <ListRow key={g.id} className="ks-mesh-row px-3">
                      <button type="button" className="min-w-0 flex-1 truncate text-left text-callout" onClick={() => setSpec(g.spec)}>
                        {g.name}
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete gradient ${g.name}`}
                        className="ks-mesh-mini text-label-3"
                        onClick={async () => {
                          try {
                            await deleteGradient(kind, account, g.id);
                            await refresh(account);
                          } catch (e) {
                            setSyncNote(messageOf(e, 'That gradient could not be deleted.'));
                          }
                        }}
                      >
                        <Trash2 size={14} aria-hidden />
                      </button>
                    </ListRow>
                  ))}
                  {!gradients.length && <ListRow className="ks-mesh-row px-3 text-footnote text-label-2">Nothing saved yet.</ListRow>}
                </ListGroup>
              </div>
              <div>
                <h4 className="mb-1 text-caption uppercase text-label-2">Export history ({exports.length})</h4>
                <ListGroup>
                  {exports.slice(0, 8).map((x) => (
                    <ListRow key={x.id} className="ks-mesh-row px-3 text-footnote">
                      <span className="min-w-0 flex-1 truncate">
                        {x.width} x {x.height} · {x.style} · {new Date(x.created_at).toLocaleDateString()}
                      </span>
                    </ListRow>
                  ))}
                  {!exports.length && <ListRow className="ks-mesh-row px-3 text-footnote text-label-2">Nothing exported yet.</ListRow>}
                </ListGroup>
              </div>
            </div>
          </>
        ) : (
          <>
            <p className="text-callout">
              Sign in to keep palettes, gradients and export history across the web and desktop builds. The tool works without an account; only the sync needs one.
            </p>
            <div className="ks-mesh-grid2">
              <div className="flex gap-2">
                <input className={inputCls} type="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Account email" />
                <Button variant="primary" disabled={signingIn} onClick={() => void doCreate()}>
                  Create account
                </Button>
              </div>
              <div className="flex gap-2">
                <input className={inputCls} placeholder="Account key" value={keyInput} onChange={(e) => setKeyInput(e.target.value)} aria-label="Account key" />
                <Button disabled={signingIn || !keyInput.trim()} onClick={() => void doSignIn()}>
                  Sign in
                </Button>
              </div>
            </div>
            {syncNote && <p className="text-footnote text-red">{syncNote}</p>}
          </>
        )}
        <p className="text-footnote text-label-2">
          Only palettes, gradient settings and export records are stored on the server. The photo never leaves this device.
        </p>
      </Card>
    </>
  );
}
