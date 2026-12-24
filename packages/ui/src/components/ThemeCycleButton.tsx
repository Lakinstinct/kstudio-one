import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from '../theme/ThemeProvider';
import { THEME_LABEL } from '../theme/theme';
import { IconButton } from './Button';

const ICON = { system: Monitor, light: Sun, dark: Moon } as const;

/** One button: System → Light → Dark. The icon shows the current preference. */
export function ThemeCycleButton() {
  const { pref, cycle } = useTheme();
  const Icon = ICON[pref];
  return (
    <IconButton label={`Theme: ${THEME_LABEL[pref]}. Click to change.`} onClick={cycle}>
      <Icon size={20} strokeWidth={2} />
    </IconButton>
  );
}
