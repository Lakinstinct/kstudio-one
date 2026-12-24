import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export interface NavItem {
  id: string;
  label: string;
  /** Short label for the mobile pill row. Falls back to `label`. */
  shortLabel?: string;
  icon: LucideIcon;
  /** Sidebar group header. Items without a group render ungrouped. */
  group?: string;
  /** `footer` items are pinned to the bottom of the sidebar. */
  placement?: 'main' | 'footer';
}

export interface WindowControls {
  onClose: () => void;
  onMinimize: () => void;
  onToggleMaximize: () => void;
}

export interface ShellProps {
  items: readonly NavItem[];
  activeId: string;
  onNavigate: (id: string) => void;
  children: ReactNode;
}
