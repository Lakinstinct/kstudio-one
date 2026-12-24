import { useId, type CSSProperties, type HTMLAttributes, type ReactNode } from 'react';
import { cn } from '../lib';

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-card bg-surface p-4 shadow-1', className)} {...rest} />;
}

export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <h3 className={cn('mb-2 mt-5 text-caption uppercase text-label-2 first:mt-0', className)}>{children}</h3>;
}

export function Chip({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'blue' | 'orange' | 'red' | 'green'; className?: string }) {
  const tones = {
    neutral: 'bg-fill text-label-2',
    blue: 'bg-blue/15 text-blue-text',
    orange: 'bg-orange/20 text-orange-ink',
    red: 'bg-red/15 text-red',
    green: 'bg-green/15 text-green',
  } as const;
  return <span className={cn('inline-flex items-center rounded-full px-2.5 py-0.5 text-caption uppercase', tones[tone], className)}>{children}</span>;
}

export function Spinner({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <span
      role="progressbar"
      aria-label="Loading"
      className={cn('inline-block animate-spin rounded-full border-[2.5px] border-fill-press border-t-blue', className)}
      style={{ width: size, height: size }}
    />
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn('relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-300 disabled:opacity-40', checked ? 'bg-green' : 'bg-fill-press')}
    >
      <span className={cn('absolute left-0.5 top-0.5 h-[27px] w-[27px] rounded-full bg-white shadow transition-transform duration-300 ease-spring', checked && 'translate-x-5')} />
    </button>
  );
}

interface SliderProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  label: string;
  /** Shown at the right of the label row, e.g. "2px". */
  display?: string;
}

export function Slider({ value, onChange, min = 0, max = 100, step = 1, label, display }: SliderProps) {
  const id = useId();
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div>
      <div className="mt-1.5 flex justify-between text-callout">
        <label htmlFor={id}>{label}</label>
        <b className="font-semibold tabular-nums">{display ?? value}</b>
      </div>
      <input
        id={id}
        type="range"
        className="ks-range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ '--v': `${pct}%` } as CSSProperties}
      />
    </div>
  );
}

/** iOS-style grouped list container; rows are separated by inset hairlines. */
export function ListGroup({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('overflow-hidden rounded-card bg-surface shadow-1', className)}>{children}</div>;
}

export function ListRow({ children, className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('relative flex min-h-[46px] items-center gap-3 px-4 py-1.5 [&+&]:before:absolute [&+&]:before:left-4 [&+&]:before:right-0 [&+&]:before:top-0 [&+&]:before:h-px [&+&]:before:bg-sep [&+&]:before:content-[""]', className)}
      {...rest}
    >
      {children}
    </div>
  );
}
