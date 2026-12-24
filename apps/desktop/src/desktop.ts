// The only door from the shared UI into the Rust core.
//
// Everything the desktop does that the web cannot (the database, the log, the
// push) is reached through these functions and nothing else, so the web build
// never imports a Tauri module by accident.
import { invoke } from '@tauri-apps/api/core';
import type { RecentBackend, RecentRecord } from '@kstudio/app';

export interface DbInfo {
  path: string;
  version: number;
  supported: number;
  read_only: boolean;
  backup_dir: string;
}

export interface LogStatus {
  dir: string;
  entries: number;
  last_seq: number;
}

export interface SyncStatus {
  endpoint: string;
  pending: number;
  acked: number;
  rows_today: number;
  daily_cap: number;
  device_id: string;
}

export const dbInfo = () => invoke<DbInfo>('db_info');
export const settingsLoad = () => invoke<string | null>('settings_load');
export const enrolNow = () => invoke<string>('enrol_now');

/** Settings go to the database as well as localStorage; a failure here is not
 *  worth interrupting a click, because localStorage already has the value. */
export function settingsSave(json: string): void {
  void invoke('settings_save', { json }).catch(() => undefined);
}
export const logStatus = () => invoke<LogStatus>('log_status');
export const syncStatus = () => invoke<SyncStatus>('sync_status');
export const syncNow = () => invoke<string>('sync_now');
export const backupNow = () => invoke<string>('backup_now');

export type Level = 'debug' | 'info' | 'warn' | 'error';

/** One line in the append-only log. Never throws into the UI. */
export function logEvent(
  level: Level,
  kind: string,
  fields: Record<string, unknown> = {},
): void {
  void invoke<string>('log_write', { level, kind, fields }).catch(() => {
    /* the log must never be the reason a click fails */
  });
}

interface RecentRow {
  id: string;
  name: string;
  module: string;
  saved_at: number;
  bytes: number;
  path: string;
}

const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
  zip: 'application/zip',
  json: 'application/json',
};

function mimeFor(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  return MIME[ext] ?? 'application/octet-stream';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      resolve(text.slice(text.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error('The file could not be read.'));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64: string, type: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type });
}

/**
 * Recent Works on the desktop: a file in Documents\KStudio One\recent and a row
 * in the local database, instead of IndexedDB. Installed from main.tsx.
 */
export const desktopRecent: RecentBackend = {
  async list(): Promise<RecentRecord[]> {
    const rows = await invoke<RecentRow[]>('recent_list');
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      module: row.module,
      savedAt: row.saved_at,
      bytes: row.bytes,
      path: row.path,
    }));
  },
  async add(name: string, module: string, blob: Blob): Promise<void> {
    await invoke<RecentRow>('recent_add', {
      module,
      name,
      bytesBase64: await blobToBase64(blob),
    });
  },
  async remove(id: string): Promise<void> {
    await invoke('recent_remove', { id });
  },
  async clear(): Promise<void> {
    await invoke('recent_clear');
  },
  async bytes(id: string): Promise<Blob> {
    const base64 = await invoke<string>('recent_bytes', { id });
    return base64ToBlob(base64, 'application/octet-stream');
  },
};
