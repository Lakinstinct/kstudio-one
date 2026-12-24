import { PillTabs } from '../components/PillTabs';
import { ChromeRoot, Logo, ScrollArea, Sidebar, SidebarNav, Toolbar } from './parts';
import type { ShellProps } from './types';

/**
 * Browser shell (iOS feel). ≥900 px: the same sidebar, no window chrome.
 * <900 px: sidebar collapses to a top bar with a scrolling row of pill tabs.
 */
export function WebShell({ items, activeId, onNavigate, children }: ShellProps) {
  const tabs = items.map((i) => ({ value: i.id, label: i.shortLabel ?? i.label }));
  return (
    <ChromeRoot>
      {(scrollRef) => (
        <div className="flex h-dvh w-full overflow-hidden bg-bg pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] text-label">
          <Sidebar className="hidden min-[900px]:flex">
            <div className="flex items-center gap-2.5 px-2 pb-2 text-[15px] font-semibold">
              <Logo />
              KStudio One
            </div>
            <SidebarNav items={items} activeId={activeId} onNavigate={onNavigate} />
          </Sidebar>
          <div className="flex min-w-0 flex-1 flex-col pt-[env(safe-area-inset-top)]">
            <Toolbar
              left={
                <div className="flex items-center gap-2 text-headline min-[900px]:hidden">
                  <Logo />
                  Studio
                </div>
              }
            />
            <nav className="shrink-0 overflow-x-auto bg-material px-3.5 pb-2.5 backdrop-blur-material backdrop-saturate-material [scrollbar-width:none] min-[900px]:hidden">
              <PillTabs items={tabs} value={activeId} onChange={onNavigate} ariaLabel="Modules" />
            </nav>
            <ScrollArea ref={scrollRef as React.RefObject<HTMLDivElement>}>{children}</ScrollArea>
          </div>
        </div>
      )}
    </ChromeRoot>
  );
}
