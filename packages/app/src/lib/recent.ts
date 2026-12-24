// Recent Works: offline-first IndexedDB store. Keeps the newest MAX records with the exported file.
export interface RecentRecord { id: string; name: string; module: string; savedAt: number; bytes: number; blob: Blob }
const DB = 'kstudio-pro', STORE = 'recent', MAX = 50;

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error ?? new Error('Storage unavailable.'));
  });
}
const done = (tx: IDBTransaction) => new Promise<void>((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });

export async function listRecent(): Promise<RecentRecord[]> {
  const db = await open();
  const all: RecentRecord[] = await new Promise((res, rej) => { const q = db.transaction(STORE).objectStore(STORE).getAll(); q.onsuccess = () => res(q.result as RecentRecord[]); q.onerror = () => rej(q.error); });
  db.close();
  return all.sort((a, b) => b.savedAt - a.savedAt);
}
export async function addRecent(name: string, module: string, blob: Blob): Promise<void> {
  const db = await open();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).put({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name, module, savedAt: Date.now(), bytes: blob.size, blob } satisfies RecentRecord);
  await done(tx);
  db.close();
  const all = await listRecent();
  if (all.length > MAX) await Promise.all(all.slice(MAX).map((r) => removeRecent(r.id)));
}
export async function removeRecent(id: string): Promise<void> {
  const db = await open();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).delete(id);
  await done(tx);
  db.close();
}
export async function clearRecent(): Promise<void> {
  const db = await open();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).clear();
  await done(tx);
  db.close();
}
