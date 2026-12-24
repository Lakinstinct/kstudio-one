import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { cn } from '@kstudio/ui';
import type { EditSettings } from './types';

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

function backgroundStyle(edit: EditSettings): CSSProperties {
  if (edit.bgMode === 'color') return { backgroundColor: edit.bgColor };
  if (edit.bgMode === 'gradient') return { backgroundImage: 'linear-gradient(160deg,#FFE3C2,#F4A6A0)' };
  return {};
}

interface Props {
  originalUrl: string | null;
  resultUrl: string;
  edit: EditSettings;
  alt: string;
}

/** Original | Removed. Drag anywhere, or use ←/→ when focused. */
export function CompareSlider({ originalUrl, resultUrl, edit, alt }: Props) {
  const [pos, setPos] = useState(50);
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const fromX = (clientX: number) => {
    const r = box.current?.getBoundingClientRect();
    if (r && r.width > 0) setPos(clamp(((clientX - r.left) / r.width) * 100, 0, 100));
  };
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    fromX(e.clientX);
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') setPos((p) => clamp(p - 5, 0, 100));
    if (e.key === 'ArrowRight') setPos((p) => clamp(p + 5, 0, 100));
  };

  return (
    <div
      ref={box}
      role="slider"
      tabIndex={0}
      aria-label="Compare original and removed background"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pos)}
      onPointerDown={onDown}
      onPointerMove={(e) => dragging.current && fromX(e.clientX)}
      onPointerUp={() => (dragging.current = false)}
      onPointerCancel={() => (dragging.current = false)}
      onKeyDown={onKey}
      className="relative aspect-[4/3] cursor-ew-resize touch-none select-none overflow-hidden rounded-[14px] bg-surface-2 shadow-2"
    >
      {originalUrl ? (
        <img src={originalUrl} alt={`${alt} (original)`} draggable={false} className="absolute inset-0 h-full w-full object-contain" />
      ) : (
        <div className="absolute inset-0 grid place-items-center text-footnote text-label-2">No preview for this format</div>
      )}

      <div
        className={cn('absolute inset-0', edit.bgMode === 'none' && 'ks-checker')}
        style={{ clipPath: `inset(0 0 0 ${pos}%)`, ...backgroundStyle(edit) }}
      >
        {edit.bgMode === 'blur' && originalUrl && (
          <img src={originalUrl} alt="" draggable={false} className="absolute inset-0 h-full w-full scale-110 object-cover blur-2xl" />
        )}
        <img
          src={resultUrl}
          alt={`${alt} (background removed)`}
          draggable={false}
          className="absolute inset-0 h-full w-full object-contain"
          style={{ filter: edit.feather ? `blur(${edit.feather * 0.12}px)` : undefined }}
        />
      </div>

      <span className="absolute left-2.5 top-2.5 rounded-full bg-[rgba(28,26,23,.7)] px-2.5 py-1 text-[12px] font-semibold leading-4 text-white">Original</span>
      <span className="absolute right-2.5 top-2.5 rounded-full bg-[rgba(28,26,23,.7)] px-2.5 py-1 text-[12px] font-semibold leading-4 text-white">Removed</span>

      <div className="absolute inset-y-0 w-0.5 -translate-x-px bg-white shadow-[0_0_6px_rgba(0,0,0,.4)]" style={{ left: `${pos}%` }}>
        <span className="absolute left-1/2 top-1/2 grid h-9 w-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-[13px] font-bold text-[#1C1A17] shadow-[0_2px_8px_rgba(0,0,0,.3)]">
          ‹ ›
        </span>
      </div>
    </div>
  );
}
