import { Card, Chip, PageHeader } from '@kstudio/ui';
import type { ModuleDef } from '../../modules';

/** Rendered for modules whose status is "planned". Replace by building the real screen. */
export function PlannedScreen({ module: m }: { module: ModuleDef }) {
  const Icon = m.icon;
  return (
    <>
      <PageHeader title={m.name} subtitle={m.description} />
      <Card className="flex flex-col items-center gap-3 px-6 py-12 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-card" style={{ color: m.hue, backgroundColor: `color-mix(in srgb, ${m.hue} 16%, transparent)` }}>
          <Icon size={28} />
        </span>
        <Chip tone="orange">Not built yet</Chip>
        <p className="max-w-md text-body text-label-2">
          This screen follows the BG Removal Plus pattern: empty, loading, ready and done states, with the heavy work behind
          a platform function.
        </p>
      </Card>
    </>
  );
}
