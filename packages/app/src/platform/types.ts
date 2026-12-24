import { createContext, useContext } from 'react';

export interface RemoveBackgroundOptions {
  signal?: AbortSignal;
}

/**
 * Everything the shared UI needs from the host. Web and desktop each provide one
 * implementation (apps/web/src/platform.ts, apps/desktop/src/platform.ts).
 */
export interface Platform {
  kind: 'web' | 'desktop';
  /** Input image → PNG blob with an alpha channel. See features/bg-removal/removeBackground.stub.ts */
  removeBackground(file: File, options?: RemoveBackgroundOptions): Promise<Blob>;
  /** Web: browser download. Desktop: native Save dialog + write to disk. */
  saveFile(suggestedName: string, blob: Blob): Promise<void>;
}

export const PlatformContext = createContext<Platform | null>(null);

export function usePlatform(): Platform {
  const p = useContext(PlatformContext);
  if (!p) throw new Error('usePlatform must be used inside <AppRoot>');
  return p;
}
