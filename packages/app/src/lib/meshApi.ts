/**
 * Client for the Meshsmith API (functions/api/meshsmith in this repo).
 *
 * What travels: palettes, gradient settings and export records. What never
 * travels: the photo. Colours are read from the photo on this device, and only
 * the resulting hex list is sent.
 *
 * The KStudio account is an email plus a key the server issues once. The key is
 * the credential; it is kept in this browser (or the desktop app's storage) and
 * sent as a Bearer token.
 */
import { sanitiseSpec, type GradientSpec } from './mesh';

export interface MeshAccount {
  id: string;
  email: string;
  /** Only stored on this device; the server keeps a hash. */
  key: string;
}

export interface SavedPalette {
  id: string;
  name: string;
  colours: string[];
  source: string | null;
  created_at: string;
}

export interface SavedGradient {
  id: string;
  name: string;
  spec: GradientSpec;
  created_at: string;
}

export interface ExportRecord {
  id: string;
  gradient_id: string | null;
  file_name: string | null;
  width: number;
  height: number;
  scale: number;
  style: string;
  shape: string;
  bytes: number;
  created_at: string;
}

const ACCOUNT_KEY = 'kstudio-pro.mesh.account.v1';
const API_KEY = 'kstudio-pro.mesh.api.v1';

/** Web: same origin. Desktop: the production host unless a different base was saved. */
export function apiBase(kind: 'web' | 'desktop'): string {
  if (kind === 'web') return '';
  try {
    return localStorage.getItem(API_KEY) || 'https://kstudioplus.pages.dev';
  } catch {
    return 'https://kstudioplus.pages.dev';
  }
}

export function setApiBase(kind: 'web' | 'desktop', base: string): void {
  if (kind === 'web') return;
  try {
    localStorage.setItem(API_KEY, base.replace(/\/+$/, ''));
  } catch {
    /* storage blocked: the default stays */
  }
}

export class MeshApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'MeshApiError';
    this.status = status;
  }
}

async function call<T>(kind: 'web' | 'desktop', path: string, init: RequestInit = {}, key?: string): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body) headers.set('content-type', 'application/json');
  if (key) headers.set('authorization', `Bearer ${key}`);
  let res: Response;
  try {
    res = await fetch(`${apiBase(kind)}/api/meshsmith${path}`, { ...init, headers });
  } catch {
    throw new MeshApiError('Sync is not reachable from this build. The tool still works on this device.', 0);
  }
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    throw new MeshApiError('The sync service answered with something that is not JSON.', res.status);
  }
  const obj = (body ?? {}) as { ok?: boolean; error?: { message?: string } } & Record<string, unknown>;
  if (!res.ok || obj.ok === false) {
    throw new MeshApiError(obj.error?.message || `Sync failed (${res.status}).`, res.status);
  }
  return obj as T;
}

/* ---------------- account ---------------- */

export function readAccount(): MeshAccount | null {
  try {
    const raw = localStorage.getItem(ACCOUNT_KEY);
    if (!raw) return null;
    const a = JSON.parse(raw) as Partial<MeshAccount>;
    return a.id && a.email && a.key ? { id: a.id, email: a.email, key: a.key } : null;
  } catch {
    return null;
  }
}

export function writeAccount(account: MeshAccount | null): void {
  try {
    if (account) localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
    else localStorage.removeItem(ACCOUNT_KEY);
  } catch {
    /* storage blocked: the account lasts for this session only */
  }
}

export async function createAccount(kind: 'web' | 'desktop', email: string): Promise<MeshAccount> {
  const out = await call<{ account: { id: string; email: string }; key: string }>(kind, '/accounts', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
  return { id: out.account.id, email: out.account.email, key: out.key };
}

export async function signIn(kind: 'web' | 'desktop', email: string, key: string): Promise<MeshAccount> {
  const out = await call<{ account: { id: string; email: string } }>(kind, '/accounts/session', {
    method: 'POST',
    body: JSON.stringify({ email, key }),
  });
  return { id: out.account.id, email: out.account.email, key };
}

/* ---------------- palettes ---------------- */

export async function listPalettes(kind: 'web' | 'desktop', account: MeshAccount): Promise<SavedPalette[]> {
  const out = await call<{ palettes: SavedPalette[] }>(kind, '/palettes', {}, account.key);
  return out.palettes;
}

export async function savePalette(
  kind: 'web' | 'desktop',
  account: MeshAccount,
  name: string,
  colours: string[],
  source: string | null,
): Promise<SavedPalette> {
  const out = await call<{ palette: SavedPalette }>(
    kind,
    '/palettes',
    { method: 'POST', body: JSON.stringify({ name, colours, source }) },
    account.key,
  );
  return out.palette;
}

export async function deletePalette(kind: 'web' | 'desktop', account: MeshAccount, id: string): Promise<void> {
  await call(kind, `/palettes/${id}`, { method: 'DELETE' }, account.key);
}

/* ---------------- gradients ---------------- */

export async function listGradients(kind: 'web' | 'desktop', account: MeshAccount): Promise<SavedGradient[]> {
  const out = await call<{ gradients: { id: string; name: string; spec: unknown; created_at: string }[] }>(kind, '/gradients', {}, account.key);
  return out.gradients.map((g) => ({ id: g.id, name: g.name, spec: sanitiseSpec(g.spec).spec, created_at: g.created_at }));
}

export async function saveGradient(
  kind: 'web' | 'desktop',
  account: MeshAccount,
  name: string,
  spec: GradientSpec,
): Promise<SavedGradient> {
  const out = await call<{ gradient: { id: string; name: string; spec: unknown; created_at: string } }>(
    kind,
    '/gradients',
    { method: 'POST', body: JSON.stringify({ name, spec }) },
    account.key,
  );
  return { id: out.gradient.id, name: out.gradient.name, spec: sanitiseSpec(out.gradient.spec).spec, created_at: out.gradient.created_at };
}

export async function deleteGradient(kind: 'web' | 'desktop', account: MeshAccount, id: string): Promise<void> {
  await call(kind, `/gradients/${id}`, { method: 'DELETE' }, account.key);
}

/* ---------------- export history ---------------- */

export async function listExports(kind: 'web' | 'desktop', account: MeshAccount): Promise<ExportRecord[]> {
  const out = await call<{ exports: ExportRecord[] }>(kind, '/exports', {}, account.key);
  return out.exports;
}

export async function recordExport(
  kind: 'web' | 'desktop',
  account: MeshAccount,
  record: { file_name: string; width: number; height: number; scale: number; bytes: number; gradient_id?: string | null; spec: GradientSpec },
): Promise<ExportRecord> {
  const out = await call<{ export: ExportRecord }>(
    kind,
    '/exports',
    {
      method: 'POST',
      body: JSON.stringify({
        file_name: record.file_name,
        width: record.width,
        height: record.height,
        scale: record.scale,
        bytes: record.bytes,
        gradient_id: record.gradient_id ?? null,
        style: record.spec.style,
        shape: record.spec.shape,
        colours: record.spec.colours,
      }),
    },
    account.key,
  );
  return out.export;
}

/* ---------------- headless generate ---------------- */

export interface GenerateResult {
  spec: GradientSpec;
  id: string | null;
  url: string | null;
  notes: string[];
}

/** Same endpoint an outside script uses: give it a palette, get back a complete gradient definition. */
export async function generate(
  kind: 'web' | 'desktop',
  input: Record<string, unknown>,
  account?: MeshAccount | null,
): Promise<GenerateResult> {
  const out = await call<{ gradient: { spec: unknown; id: string | null; url: string | null }; notes?: string[] }>(
    kind,
    '/generate',
    { method: 'POST', body: JSON.stringify(input) },
    account?.key,
  );
  return { spec: sanitiseSpec(out.gradient.spec).spec, id: out.gradient.id, url: out.gradient.url, notes: out.notes ?? [] };
}
