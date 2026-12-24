import { Button, Card, Spinner } from '@kstudio/ui';
import { S } from './strings';
import type { BgController } from './useBgRemoval';

export function ProcessingView({ bg }: { bg: BgController }) {
  const { items, progress } = bg.state;
  const total = items.length;
  return (
    <Card className="flex flex-col items-center gap-2 px-4 py-10 text-center">
      <Spinner size={28} />
      <b className="mt-2 text-headline">{S.working}</b>
      <p className="text-footnote text-label-2" aria-live="polite">
        {S.workingCount(Math.min(progress + 1, total), total)}
      </p>
      <div className="mt-1 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-fill-press" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={progress}>
        <div className="h-full rounded-full bg-blue transition-[width] duration-300 ease-out" style={{ width: `${total ? (progress / total) * 100 : 0}%` }} />
      </div>
      <Button className="mt-3" onClick={bg.cancel}>
        {S.cancel}
      </Button>
    </Card>
  );
}
