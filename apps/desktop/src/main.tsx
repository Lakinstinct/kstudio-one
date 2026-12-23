import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { AppRoot } from '@kstudio/app';
import './index.css';
import '@kstudio/ui/styles.css';
import { desktopPlatform } from './platform';
import { logEvent } from './desktop';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

const win = getCurrentWindow();

createRoot(root).render(
  <StrictMode>
    <AppRoot
      variant="desktop"
      platform={desktopPlatform}
      windowControls={{
        onClose: () => void win.close(),
        onMinimize: () => void win.minimize(),
        onToggleMaximize: () => void win.toggleMaximize(),
      }}
    />
  </StrictMode>,
);

// The window starts hidden (tauri.conf.json) so there is never a white flash.
// The theme was applied before first paint; show the window after the first frames.
requestAnimationFrame(() => requestAnimationFrame(() => void win.show()));

// The first line of the session, so the log and its push have something real
// to carry from the very first launch.
logEvent('info', 'app.open', { build: 'desktop' });
