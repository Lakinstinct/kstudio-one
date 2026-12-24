// Recent Works: offline-first, one store per platform.
//
// The web keeps the newest fifty records in IndexedDB, as it always has. The
// desktop keeps the files in its own folder and a row for each in the local
// database, installed from apps/desktop/src/main.tsx. Everything above this file
// asks the same five questions either way.
export interface RecentRecord {
  id: string;
  name: string;
  module: string;
  savedAt: number;
  bytes: number;
  /** Web only: the bytes live in IndexedDB. */
  blob?: Blob;
  /** Desktop only: the file on disk. */
  path?: string;
}

export interface RecentBackend {
  list(): Promise<RecentRecord[]>;
  add(name: string, module: string, blob: Blob): Promise<void>;
  remove(id: string): Promise<void>;
  clear(): Promise<void>;
  bytes(id: string): Promise<Blob>;
}

let backend: RecentBackend | null = null;

/** Called once by the desktop entry point. The web never calls it. */
export function setRecentBackend(next: RecentBackend | null): void {
  backend = next;
}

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

async function webList(): Promise<RecentRecord[]> {
  const db = await open();
  const all: RecentRecord[] = await new Promise((res, rej) => { const q = db.transaction(STORE).objectStore(STORE).getAll(); q.onsuccess = () => res(q.result as RecentRecord[]); q.onerror = () => rej(q.error); });
  db.close();
  return all.sort((a, b) => b.savedAt - a.savedAt);
}
async function webAdd(name: string, module: string, blob: Blob): Promise<void> {
  const db = await open();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).put({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name, module, savedAt: Date.now(), bytes: blob.size, blob } satisfies RecentRecord);
  await done(tx);
  db.close();
  const all = await webList();
  if (all.length > MAX) await Promise.all(all.slice(MAX).map((r) => webRemove(r.id)));
}
async function webRemove(id: string): Promise<void> {
  const db = await open();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).delete(id);
  await done(tx);
  db.close();
}
async function webClear(): Promise<void> {
  const db = await open();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).clear();
  await done(tx);
  db.close();
}

export async function listRecent(): Promise<RecentRecord[]> {
  return backend ? backend.list() : webList();
}

export async function addRecent(name: string, module: string, blob: Blob): Promise<void> {
  return backend ? backend.add(name, module, blob) : webAdd(name, module, blob);
}

export async function removeRecent(id: string): Promise<void> {
  return backend ? backend.remove(id) : webRemove(id);
}

export async function clearRecent(): Promise<void> {
  return backend ? backend.clear() : webClear();
}

/** The bytes behind a record, for "Save again". */
export async function recentBlob(record: RecentRecord): Promise<Blob> {
  if (record.blob) return record.blob;
  if (backend) return backend.bytes(record.id);
  throw new Error('That file is no longer on this device.');
}
