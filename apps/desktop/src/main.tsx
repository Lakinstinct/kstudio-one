import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { AppRoot, hydrateSettings, setRecentBackend, setSettingsPersister } from '@kstudio/app';
import './index.css';
import '@kstudio/ui/styles.css';
import { desktopPlatform } from './platform';
import { desktopRecent, logEvent, settingsLoad, settingsSave } from './desktop';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

const win = getCurrentWindow();

// Recent Works live in the app's folder and its database on the desktop, not in
// the webview's storage, and settings are mirrored into the database.
setRecentBackend(desktopRecent);
setSettingsPersister(settingsSave);

function render(): void {
  createRoot(root as HTMLElement).render(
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
  // The theme was applied before first paint; show it after the first frames.
  requestAnimationFrame(() => requestAnimationFrame(() => void win.show()));

  // The first line of the session, so the log and its push have something real
  // to carry from the very first launch.
  logEvent('info', 'app.open', { build: 'desktop' });
}

// Settings are read synchronously all over the UI, so the database copy is
// loaded into localStorage once, before the first paint, rather than swapped in
// later. A first run, or a database that cannot be opened, keeps what
// localStorage already has.
async function boot(): Promise<void> {
  try {
    hydrateSettings(await settingsLoad());
  } catch {
    /* first run: nothing in the database yet */
  }
  render();
}

void boot();
