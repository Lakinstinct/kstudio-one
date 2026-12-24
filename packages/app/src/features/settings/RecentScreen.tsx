import { useCallback, useEffect, useState } from 'react';
import { Card, PageHeader } from '@kstudio/ui';
import { usePlatform } from '../../platform/types';
import { clearRecent, listRecent, recentBlob, removeRecent, type RecentRecord } from '../../lib/recent';
import { formatMB } from '../../lib/files';

export function RecentScreen() {
  const platform = usePlatform();
  const [rows, setRows] = useState<RecentRecord[] | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(() => { listRecent().then(setRows, () => { setRows([]); setErr('Local storage is unavailable in this browser.'); }); }, []);
  useEffect(load, [load]);
  return (
    <>
      <PageHeader title="Recent Works" subtitle="Past exports, stored only on this device." />
      {err && <p className="mb-3 text-footnote text-label-2">{err}</p>}
      {!rows?.length ? (
        <Card className="px-6 py-12 text-center">
          <b className="block text-headline">Nothing saved yet</b>
          <p className="text-body text-label-2">Sheets and files you export will appear here.</p>
        </Card>
      ) : (
        <Card className="divide-y divide-separator" data-testid="recent-list">
          {rows.map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <b className="block truncate text-body">{r.name}</b>
                <span className="text-footnote text-label-2">{new Date(r.savedAt).toLocaleString()} · {formatMB(r.bytes)}</span>
              </div>
              <div className="flex gap-3 text-footnote">
                <button onClick={() => void recentBlob(r).then((b) => platform.saveFile(r.name, b))}>Save again</button>
                <button onClick={() => void removeRecent(r.id).then(load)}>Delete</button>
              </div>
            </div>
          ))}
          <div className="px-4 py-3"><button className="text-footnote" onClick={() => void clearRecent().then(load)}>Clear all</button></div>
        </Card>
      )}
    </>
  );
}
