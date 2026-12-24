import { forwardRef, useRef, type ReactNode, type RefObject } from 'react';
import { cn } from '../lib';
import { ThemeCycleButton } from '../components/ThemeCycleButton';
import { ShellChromeProvider, useShellChrome } from './chrome';
import type { NavItem } from './types';

/** Logo tile used in sidebars and the mobile top bar. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-lg bg-[#1C1A17] font-serif font-bold text-[#F8F3EA] dark:bg-[#F5F5F7] dark:text-black"
      style={{ width: size, height: size, fontSize: size * 0.58 }}
    >
      K
    </span>
  );
}

export function SidebarNav({ items, activeId, onNavigate }: { items: readonly NavItem[]; activeId: string; onNavigate: (id: string) => void }) {
  const main = items.filter((i) => i.placement !== 'footer');
  const footer = items.filter((i) => i.placement === 'footer');
  const groups: Array<{ name: string | undefined; items: NavItem[] }> = [];
  for (const item of main) {
    const last = groups[groups.length - 1];
    if (last && last.name === item.group) last.items.push(item);
    else groups.push({ name: item.group, items: [item] });
  }

  const row = (item: NavItem) => {
    const Icon = item.icon;
    const active = item.id === activeId;
    return (
      <button
        key={item.id}
        type="button"
        aria-current={active ? 'page' : undefined}
        onClick={() => onNavigate(item.id)}
        className={cn(
          'flex h-[30px] w-full items-center gap-[9px] rounded-lg px-2.5 text-left text-[14px] transition-[background-color,transform] duration-150 active:scale-[.98]',
          active ? 'bg-blue font-medium text-white' : 'hover:bg-fill',
        )}
      >
        <Icon size={18} strokeWidth={2} className={active ? 'text-white' : 'text-label-2'} />
        {item.label}
      </button>
    );
  };

  return (
    <nav aria-label="Modules" className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
      {groups.map((g, i) => (
        <div key={g.name ?? `g${i}`} className="flex flex-col gap-0.5">
          {g.name && <h2 className="px-2.5 pb-0.5 pt-3 text-caption uppercase text-label-3">{g.name}</h2>}
          {g.items.map(row)}
        </div>
      ))}
      <div className="flex-1" />
      {footer.map(row)}
    </nav>
  );
}

export const Sidebar = forwardRef<HTMLElement, { children: ReactNode; className?: string; topPadding?: string }>(function Sidebar(
  { children, className, topPadding = 'pt-3.5' },
  ref,
) {
  return (
    <aside
      ref={ref}
      className={cn(
        'flex w-[232px] shrink-0 flex-col gap-0.5 border-r border-sep bg-material px-2.5 pb-2.5 backdrop-blur-material backdrop-saturate-material',
        topPadding,
        className,
      )}
    >
      {children}
    </aside>
  );
});

/** Toolbar with a collapsing title, a hairline that appears on scroll, and the theme button. */
export function Toolbar({ left, className }: { left?: ReactNode; className?: string }) {
  const { title, collapsed } = useShellChrome();
  return (
    <header
      data-tauri-drag-region
      className={cn('relative z-10 flex h-[52px] shrink-0 items-center gap-2.5 bg-material px-3.5 backdrop-blur-material backdrop-saturate-material', className)}
    >
      {left}
      <span
        data-tauri-drag-region
        aria-hidden={!collapsed}
        className={cn(
          'pointer-events-none absolute left-1/2 -translate-x-1/2 text-[15px] font-semibold transition-all duration-300 ease-out',
          collapsed ? 'translate-y-0 opacity-100' : 'translate-y-1 opacity-0',
        )}
      >
        {title}
      </span>
      <div className="flex-1" data-tauri-drag-region />
      <ThemeCycleButton />
      <span
        aria-hidden
        className={cn('absolute inset-x-0 bottom-0 h-px bg-sep transition-opacity duration-150', collapsed ? 'opacity-100' : 'opacity-0')}
      />
    </header>
  );
}

/** The scrolling content column shared by both shells. */
export const ScrollArea = forwardRef<HTMLDivElement, { children: ReactNode }>(function ScrollArea({ children }, ref) {
  return (
    <div ref={ref as React.Ref<HTMLDivElement>} className="flex-1 overflow-y-auto overscroll-contain">
      <div className="mx-auto w-full max-w-[1040px] px-4 pb-16 pt-1 min-[900px]:px-7">{children}</div>
    </div>
  );
});

/** Wraps a shell body so PageHeader/Toolbar can talk to each other. */
export function ChromeRoot({ children }: { children: (scrollRef: RefObject<HTMLDivElement | null>) => ReactNode }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  return <ShellChromeProvider scrollRef={scrollRef}>{children(scrollRef)}</ShellChromeProvider>;
}
