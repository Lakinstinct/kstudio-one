import { PageHeader } from '@kstudio/ui';
import { EditorView } from './EditorView';
import { ImportView } from './ImportView';
import { ProcessingView } from './ProcessingView';
import { ModelPicker } from '../../lib/ModelPicker';
import { S } from './strings';
import { useBgRemoval } from './useBgRemoval';

/**
 * Reference pattern for every module screen:
 *   one hook owns the state machine (select → working → done) and talks to the platform;
 *   one view per phase; copy in strings.ts; heavy work behind a Platform function.
 * One screen, no steps: import, run and review all happen here.
 */
export function BgRemovalScreen() {
  const bg = useBgRemoval();
  const { phase, items } = bg.state;
  const subtitle = phase === 'select' ? S.subtitleSelect : phase === 'working' ? S.subtitleWorking : S.subtitleDone(items.filter((i) => i.state === 'done').length);
  return (
    <>
      <PageHeader title={S.title} subtitle={subtitle} />
      {phase === 'select' && <div className="mb-4 max-w-xl"><ModelPicker /></div>}
      {phase === 'select' && <ImportView bg={bg} />}
      {phase === 'working' && <ProcessingView bg={bg} />}
      {phase === 'done' && <EditorView bg={bg} />}
    </>
  );
}
