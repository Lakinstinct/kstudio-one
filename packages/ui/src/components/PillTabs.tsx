import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cn } from '../lib';

export interface TabItem<T extends string> {
  value: T;
  label: string;
  disabled?: boolean;
}

interface PillTabsProps<T extends string> {
  items: readonly TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
  /** Stretch tabs to fill the container (inspector panels). */
  fill?: boolean;
}

/** Segmented pill control with one sliding thumb (300 ms, ease-out). */
export function PillTabs<T extends string>({ items, value, onChange, ariaLabel, className, fill }: PillTabsProps<T>) {
  const ref = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ x: number; w: number } | null>(null);

  const measure = useCallback(() => {
    const el = ref.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (el) setThumb({ x: el.offsetLeft, w: el.offsetWidth });
  }, []);

  useLayoutEffect(measure, [value, items, measure]);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, [measure]);

  return (
    <div
      ref={ref}
      role="tablist"
      aria-label={ariaLabel}
      className={cn('relative max-w-full overflow-x-auto rounded-full bg-fill p-0.5 [scrollbar-width:none]', fill ? 'flex w-full' : 'inline-flex', className)}
    >
      {thumb && (
        <span
          aria-hidden
          className="absolute bottom-0.5 left-0 top-0.5 rounded-full bg-surface shadow-thumb transition-[transform,width] duration-300 ease-out dark:bg-[#636366]"
          style={{ width: thumb.w, transform: `translateX(${thumb.x}px)` }}
        />
      )}
      {items.map((item) => (
        <button
          key={item.value}
          role="tab"
          type="button"
          aria-selected={item.value === value}
          disabled={item.disabled}
          onClick={() => onChange(item.value)}
          className={cn(
            'relative z-10 min-h-[30px] whitespace-nowrap rounded-full px-3.5 py-[5px] text-[13px] leading-5 transition-colors duration-300',
            fill && 'flex-1 px-1 text-[12px]',
            item.value === value ? 'font-semibold text-label' : 'font-medium text-label-2',
            item.disabled && 'opacity-40',
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
