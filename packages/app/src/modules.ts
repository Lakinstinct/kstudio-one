import {
  Camera,
  CircleArrowDown,
  CreditCard,
  Droplet,
  Eraser,
  History,
  Home,
  IdCard,
  LayoutTemplate,
  PenTool,
  ScanFace,
  Settings,
  type LucideIcon,
  Blend,
} from 'lucide-react';
import type { NavItem } from '@kstudio/ui';

/*
 * The Craft modules (PhotoCraft, LightCraft, EffectCraft, Video Studio) are RETIRED for now.
 * Do not add them back here: Home, the sidebar and the nav are all generated from this list.
 */
export type ModuleId = 'passport' | 'watermark' | 'framelab' | 'poster' | 'meshsmith' | 'idstudio' | 'media' | 'bg' | 'vectorize';
export type RouteId = 'home' | ModuleId | 'recent' | 'settings' | 'billing';

export interface ModuleDef {
  id: ModuleId;
  name: string;
  shortName: string;
  description: string;
  group: 'Photos' | 'Tools';
  icon: LucideIcon;
  /** Tile colour on Home. */
  hue: string;
  /** Has an advanced desktop-only panel; the web build shows a "Light" tag. */
  desktopAdvanced?: boolean;
  /** `ready` screens are implemented; `planned` ones render the placeholder screen. */
  status: 'ready' | 'planned';
}

export const MODULES: readonly ModuleDef[] = [
  { id: 'passport', name: 'Passport Studio', shortName: 'Passport', description: 'Prepare ID photos in exact sizes and print sheets.', group: 'Photos', icon: ScanFace, hue: '#1BA8C4', status: 'ready' },
  { id: 'watermark', name: 'Watermark Studio', shortName: 'Watermark', description: 'Add text or logo marks to a whole set of photos.', group: 'Photos', icon: Droplet, hue: '#8A5CF5', status: 'ready' },
  { id: 'framelab', name: 'FrameLab', shortName: 'FrameLab', description: 'Build event frames and export print-ready photos.', group: 'Photos', icon: Camera, hue: '#F59E0B', status: 'ready' },
  { id: 'poster', name: 'Poster Maker', shortName: 'Poster', description: 'Make posters and invitations from templates.', group: 'Photos', icon: LayoutTemplate, hue: '#E5399F', status: 'ready' },
  { id: 'meshsmith', name: 'Meshsmith', shortName: 'Mesh', description: 'Turn a photo into a mesh gradient you can export at any size.', group: 'Photos', icon: Blend, hue: '#2E6BFF', status: 'planned' },
  { id: 'idstudio', name: 'ID Studio', shortName: 'ID', description: 'Design ID cards with a live preview.', group: 'Photos', icon: IdCard, hue: '#2FB36B', status: 'ready' },
  { id: 'media', name: 'Media Downloader', shortName: 'Downloader', description: 'Paste a link, pick a quality, save the file.', group: 'Tools', icon: CircleArrowDown, hue: '#F2564F', status: 'planned' },
  { id: 'bg', name: 'BG Removal Plus', shortName: 'BG Removal', description: 'Remove backgrounds from up to 10 photos at once.', group: 'Tools', icon: Eraser, hue: '#5856D6', status: 'ready' },
  { id: 'vectorize', name: 'Vectorize', shortName: 'Vectorize', description: 'Turn an image into an editable layered SVG.', group: 'Tools', icon: PenTool, hue: '#14B8A6', desktopAdvanced: true, status: 'ready' },
];

export const moduleById = (id: string): ModuleDef | undefined => MODULES.find((m) => m.id === id);

export const NAV_ITEMS: readonly NavItem[] = [
  { id: 'home', label: 'Home', icon: Home },
  ...MODULES.map<NavItem>((m) => ({ id: m.id, label: m.name, shortLabel: m.shortName, icon: m.icon, group: m.group })),
  { id: 'recent', label: 'Recent Works', shortLabel: 'Recent', icon: History, placement: 'footer' },
  { id: 'billing', label: 'Billing', icon: CreditCard, placement: 'footer' },
  { id: 'settings', label: 'Settings', icon: Settings, placement: 'footer' },
];

const ROUTE_IDS: readonly string[] = ['home', 'recent', 'settings', 'billing', ...MODULES.map((m) => m.id)];
export const isRouteId = (v: string): v is RouteId => ROUTE_IDS.includes(v);
