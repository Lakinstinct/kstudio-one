import { Card, Chip, PageHeader } from '@kstudio/ui';
import type { ModuleDef } from '../../modules';
import { usePlatform } from '../../platform/types';

/** Shown on web for modules that need the desktop app. */
export function DesktopOnlyScreen({ module: m, reason }: { module: ModuleDef; reason: string }) {
  const Icon = m.icon;
  const desktop = usePlatform().kind === 'desktop';
  return (
    <>
      <PageHeader title={m.name} subtitle={m.description} />
      <Card className="flex flex-col items-center gap-3 px-6 py-12 text-center" role="alert">
        <span className="grid h-14 w-14 place-items-center rounded-card" style={{ color: m.hue, backgroundColor: `color-mix(in srgb, ${m.hue} 16%, transparent)` }}><Icon size={28} /></span>
        <Chip tone="orange">{desktop ? 'Not built yet' : 'Desktop only'}</Chip>
        <p className="max-w-md text-body text-label-2">{desktop ? 'The native downloader is not built yet.' : reason}</p>
      </Card>
    </>
  );
}
