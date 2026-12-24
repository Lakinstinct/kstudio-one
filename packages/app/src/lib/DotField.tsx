import { useEffect, useRef } from 'react';

/**
 * Background-removal loading field, same as the LetsAnimate "breathing loader" original:
 * a grid of dots (pitch 14 px, centres never move). A soft field breathes
 * (radius 0.75 + 0.25 * sin(t * 1.6)) and drifts across the grid
 * (centre = W/2 + sin(t*0.7)*0.18*W, H/2 + cos(t*0.53)*0.14*H). Reduced motion: one still frame.
 *
 * Light on CPU: the idle dots are drawn once into a cached layer; each frame draws that layer and
 * then only the dots inside the lit disc. Capped at 30 fps, at most 1.5x pixel ratio, paused when the
 * tab or the stage is not visible.
 */
export const DOT = { PITCH: 14, REACH: 0.24, SOFT: 0.34, FPS: 30, MAX_DPR: 1.5 };

export function DotField() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current; const parent = cv?.parentElement;
    if (!cv || !parent) return;
    const reduce = document.documentElement.dataset.motion === 'reduce';
    const dark = document.documentElement.dataset.theme === 'dark';
    const { PITCH, REACH, SOFT } = DOT;
    const lo = dark ? 82 : 212, hi = dark ? 244 : 23;
    const g = cv.getContext('2d', { alpha: true })!;
    const base = document.createElement('canvas'); const bg = base.getContext('2d')!;
    const t0 = performance.now();
    let raf = 0, last = 0, W = 0, H = 0, dpr = 1, visible = true;

    const layout = () => {
      W = parent.clientWidth; H = parent.clientHeight; dpr = Math.min(DOT.MAX_DPR, window.devicePixelRatio || 1);
      if (!W || !H) return false;
      const pw = Math.round(W * dpr), ph = Math.round(H * dpr);
      if (cv.width !== pw || cv.height !== ph) {
        cv.width = pw; cv.height = ph; base.width = pw; base.height = ph;
        bg.setTransform(dpr, 0, 0, dpr, 0, 0);
        const cols = Math.floor(W / PITCH), rows = Math.floor(H / PITCH), ox = (W - (cols - 1) * PITCH) / 2, oy = (H - (rows - 1) * PITCH) / 2;
        bg.fillStyle = `rgb(${lo},${lo},${Math.min(255, lo + 4)})`;
        bg.beginPath();
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const x = ox + c * PITCH, y = oy + r * PITCH; bg.moveTo(x + 1, y); bg.arc(x, y, 1, 0, 6.2832); }
        bg.fill();
      }
      return true;
    };

    const draw = (ts: number) => {
      if (!layout()) return;
      const t = reduce ? 0.6 : (ts - t0) / 1000;
      const cx = reduce ? W / 2 : W / 2 + Math.sin(t * 0.7) * W * 0.18;
      const cy = reduce ? H / 2 : H / 2 + Math.cos(t * 0.53) * H * 0.14;
      const breathe = reduce ? 0.75 : 0.75 + 0.25 * Math.sin(t * 1.6);
      const R = Math.max(40, Math.min(W, H) * REACH * 2 * breathe);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, cv.width, cv.height);
      g.drawImage(base, 0, 0);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cols = Math.floor(W / PITCH), rows = Math.floor(H / PITCH), ox = (W - (cols - 1) * PITCH) / 2, oy = (H - (rows - 1) * PITCH) / 2;
      const c0 = Math.max(0, Math.floor((cx - R - ox) / PITCH)), c1 = Math.min(cols - 1, Math.ceil((cx + R - ox) / PITCH));
      const r0 = Math.max(0, Math.floor((cy - R - oy) / PITCH)), r1 = Math.min(rows - 1, Math.ceil((cy + R - oy) / PITCH));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const x = ox + c * PITCH, y = oy + r * PITCH, d = Math.hypot(x - cx, y - cy) / R;
        if (d >= 1) continue;
        let k = 1 - Math.min(1, Math.max(0, (d - SOFT) / (1 - SOFT)));
        k = k * k * (3 - 2 * k);
        if (k <= 0) continue;
        const ink = Math.round(lo - k * (lo - hi));
        g.fillStyle = `rgb(${ink},${ink},${Math.min(255, ink + 4)})`;
        g.beginPath(); g.arc(x, y, 1 + k * 2.6, 0, 6.2832); g.fill();
      }
    };

    const loop = (ts: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible || document.hidden || ts - last < 1000 / DOT.FPS - 2) return;
      last = ts; draw(ts);
    };
    const io = new IntersectionObserver((e) => { visible = e[e.length - 1]?.isIntersecting ?? true; });
    io.observe(cv);
    const ro = new ResizeObserver(() => { if (reduce) draw(performance.now()); });
    ro.observe(parent);
    if (reduce) draw(performance.now()); else raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); };
  }, []);
  return <canvas ref={ref} className="block h-full w-full" aria-hidden="true" />;
}

/** Covers the stage while a heavy step runs. */
export function StageLoading({ label }: { label: string }) {
  return (
    <div role="progressbar" aria-label={label} data-testid="removal-loading" className="absolute inset-0 z-[5] overflow-hidden rounded-card bg-surface">
      <DotField />
    </div>
  );
}
