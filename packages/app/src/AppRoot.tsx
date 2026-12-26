import { DesktopShell, ThemeProvider, ToastProvider, WebShell, type WindowControls } from '@kstudio/ui';
import { BillingScreen } from './features/billing/BillingScreen';
import { BgRemovalScreen } from './features/bg-removal/BgRemovalScreen';
import { HomeScreen } from './features/home/HomeScreen';
import { DesktopOnlyScreen } from './features/modules/DesktopOnlyScreen';
import { FrameLabScreen } from './features/modules/FrameLabScreen';
import { IdStudioScreen } from './features/modules/IdStudioScreen';
import { PassportScreen } from './features/modules/PassportScreen';
import { PosterScreen } from './features/modules/PosterScreen';
import { VectorizeScreen } from './features/modules/VectorizeScreen';
import { WatermarkScreen } from './features/modules/WatermarkScreen';
import { RecentScreen } from './features/settings/RecentScreen';
import { SettingsScreen } from './features/settings/SettingsScreen';
import { useRoute } from './lib/useRoute';
import { NAV_ITEMS, moduleById, type RouteId } from './modules';
import { PlatformContext, type Platform } from './platform/types';

function Screen({ route, onNavigate }: { route: RouteId; onNavigate: (id: string) => void }) {
  switch (route) {
    case 'home':
      return <HomeScreen onNavigate={onNavigate} />;
    case 'bg':
      return <BgRemovalScreen />;
    case 'passport':
      return <PassportScreen />;
    case 'watermark':
      return <WatermarkScreen />;
    case 'framelab':
      return <FrameLabScreen />;
    case 'poster':
      return <PosterScreen />;
    case 'idstudio':
      return <IdStudioScreen />;
    case 'vectorize':
      return <VectorizeScreen />;
    case 'settings':
      return <SettingsScreen />;
    case 'recent':
      return <RecentScreen />;
    case 'billing':
      return <BillingScreen />;
    default: {
      const m = moduleById(route);
      if (!m) return <HomeScreen onNavigate={onNavigate} />;
      // A module with no screen yet says so in its own words. Only the media
      // downloader has a browser limitation worth explaining.
      const reason = m.id === 'media'
        ? 'Downloading from video sites needs the desktop app. Browsers block it, and free web routes are unreliable.'
        : 'This module is not in this build yet.';
      return <DesktopOnlyScreen module={m} reason={reason} />;
    }
  }
}

export interface AppRootProps {
  variant: 'desktop' | 'web';
  platform: Platform;
  /** Desktop only: wires the traffic-light buttons to the native window. */
  windowControls?: WindowControls;
}

export function AppRoot({ variant, platform, windowControls }: AppRootProps) {
  const [route, go] = useRoute();
  return (
    <ThemeProvider>
      <ToastProvider>
        <PlatformContext.Provider value={platform}>
          {variant === 'desktop' ? (
            <DesktopShell items={NAV_ITEMS} activeId={route} onNavigate={go} windowControls={windowControls}>
              <Screen key={route} route={route} onNavigate={go} />
            </DesktopShell>
          ) : (
            <WebShell items={NAV_ITEMS} activeId={route} onNavigate={go}>
              <Screen key={route} route={route} onNavigate={go} />
            </WebShell>
          )}
        </PlatformContext.Provider>
      </ToastProvider>
    </ThemeProvider>
  );
}
