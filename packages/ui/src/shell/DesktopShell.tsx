import { useState } from 'react';
import { PanelLeft } from 'lucide-react';
import { IconButton } from '../components/Button';
import { cn } from '../lib';
import { ChromeRoot, Logo, ScrollArea, Sidebar, SidebarNav, Toolbar } from './parts';
import type { ShellProps, WindowControls } from './types';

function TrafficLights({ controls }: { controls: WindowControls }) {
  const dot = 'h-3 w-3 rounded-full shadow-[inset_0_0_0_.5px_rgba(0,0,0,.18)] transition-[filter] hover:brightness-90';
  return (
    <div className="absolute left-[18px] top-[19px] z-50 flex gap-2" role="group" aria-label="Window controls">
      <button type="button" aria-label="Close window" onClick={controls.onClose} className={cn(dot, 'bg-[#FF5F57]')} />
      <button type="button" aria-label="Minimise window" onClick={controls.onMinimize} className={cn(dot, 'bg-[#FEBC2E]')} />
      <button type="button" aria-label="Maximise window" onClick={controls.onToggleMaximize} className={cn(dot, 'bg-[#28C840]')} />
    </div>
  );
}

/**
 * macOS-style desktop shell: traffic lights over a translucent sidebar, large-title content,
 * toolbar with theme cycle. No right drawers, no bottom dock.
 */
export function DesktopShell({ items, activeId, onNavigate, children, windowControls }: ShellProps & { windowControls?: WindowControls }) {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  return (
    <ChromeRoot>
      {(scrollRef) => (
        <div className="relative flex h-dvh w-full overflow-hidden bg-bg text-label">
          {windowControls && <TrafficLights controls={windowControls} />}
          <Sidebar topPadding="pt-[52px]" className={cn('transition-[margin] duration-350 ease-out', !sidebarOpen && '-ml-[232px]')}>
            <div data-tauri-drag-region className="absolute inset-x-0 top-0 h-[52px]" />
            <div className="flex items-center gap-2.5 px-2 pb-2 text-[15px] font-semibold">
              <Logo />
              KStudio One
            </div>
            <SidebarNav items={items} activeId={activeId} onNavigate={onNavigate} />
          </Sidebar>
          <div className="flex min-w-0 flex-1 flex-col">
            <Toolbar
              className={cn(!sidebarOpen && windowControls && 'pl-[84px]')}
              left={
                <IconButton label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'} onClick={() => setSidebarOpen((v) => !v)}>
                  <PanelLeft size={20} />
                </IconButton>
              }
            />
            <ScrollArea ref={scrollRef as React.RefObject<HTMLDivElement>}>{children}</ScrollArea>
          </div>
        </div>
      )}
    </ChromeRoot>
  );
}
