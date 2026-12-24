export { AppRoot, type AppRootProps } from './AppRoot';
export type { Platform, RemoveBackgroundOptions } from './platform/types';
export { removeBackgroundStub } from './features/bg-removal/removeBackground.stub';
export { MODULES, NAV_ITEMS, type ModuleDef, type ModuleId, type RouteId } from './modules';
export { decodeImage } from './lib/decode';
export * from './lib/mesh';
export * from './lib/meshApi';
export { setRecentBackend, type RecentBackend, type RecentRecord } from './lib/recent';
export { setSettingsPersister, hydrateSettings } from './lib/settings';
