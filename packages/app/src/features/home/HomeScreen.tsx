import { useMemo } from 'react';
import { ArrowUpRight, Heart } from 'lucide-react';
import { Chip, PageHeader, cn } from '@kstudio/ui';
import { MODULES, type ModuleDef } from '../../modules';
import { usePlatform } from '../../platform/types';
import { getGreeting } from './greeting';

function ModuleCard({ module: m, index, onOpen, showLightTag }: { module: ModuleDef; index: number; onOpen: () => void; showLightTag: boolean }) {
  const Icon = m.icon;
  return (
    <button
      type="button"
      onClick={onOpen}
      style={{ animationDelay: `${Math.min(index, 8) * 24}ms` }}
      className={cn(
        'relative flex min-h-[150px] animate-rise flex-col gap-3 rounded-card bg-surface p-4 text-left shadow-1',
        'transition-[transform,box-shadow] duration-350 ease-spring active:scale-[.985] active:duration-80',
        '[@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:shadow-2',
        // Phones: the grid becomes one grouped inset list.
        'max-[559px]:min-h-16 max-[559px]:flex-row max-[559px]:items-center max-[559px]:gap-3.5 max-[559px]:rounded-none max-[559px]:bg-transparent max-[559px]:px-3.5 max-[559px]:py-2.5 max-[559px]:shadow-none',
      )}
    >
      <span
        className="grid h-11 w-11 shrink-0 place-items-center rounded-btn"
        style={{ color: m.hue, backgroundColor: `color-mix(in srgb, ${m.hue} 16%, transparent)` }}
      >
        <Icon size={24} strokeWidth={2} />
      </span>
      <span className="min-w-0 pr-6">
        <b className="block text-headline">{m.name}</b>
        <span className="mt-0.5 block text-footnote text-label-2">{m.description}</span>
      </span>
      {showLightTag && <Chip className="absolute right-9 top-4 max-[559px]:bottom-2.5 max-[559px]:top-auto">Light</Chip>}
      <ArrowUpRight size={16} className="absolute right-4 top-4 text-label-3 max-[559px]:top-1/2 max-[559px]:-translate-y-1/2" aria-hidden />
    </button>
  );
}

export function HomeScreen({ onNavigate }: { onNavigate: (id: string) => void }) {
  const { kind } = usePlatform();
  const greeting = useMemo(() => getGreeting(), []);
  return (
    <>
      <PageHeader title="Home" subtitle="Everything runs on this device. Pick a studio to begin." />

      <section
        aria-label="Greeting"
        className="mb-5 animate-rise rounded-sheet bg-gradient-to-br from-orange/20 to-blue/10 px-5 py-4 shadow-1"
      >
        <small className="text-caption uppercase text-orange-ink">{greeting.eyebrow}</small>
        <p className="text-title2">{greeting.title}</p>
        <p className="text-body text-label-2">{greeting.message}</p>
      </section>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3 max-[559px]:gap-0 max-[559px]:overflow-hidden max-[559px]:rounded-card max-[559px]:bg-surface max-[559px]:shadow-1">
        {MODULES.map((m, i) => (
          <ModuleCard key={m.id} module={m} index={i} onOpen={() => onNavigate(m.id)} showLightTag={kind === 'web' && !!m.desktopAdvanced} />
        ))}
      </div>

      <footer className="mt-9 text-center text-footnote text-label-2">
        <b className="inline-flex items-center gap-1.5 font-semibold text-label">
          Made with <Heart size={15} className="fill-red text-red" aria-label="love" /> Love in India
        </b>
        <br />
        KStudio One · processed on this device
      </footer>
    </>
  );
}
