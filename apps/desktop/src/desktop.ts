// The only door from the shared UI into the Rust core.
//
// Everything the desktop does that the web cannot (the database, the log, the
// push) is reached through these functions and nothing else, so the web build
// never imports a Tauri module by accident.
import { invoke } from '@tauri-apps/api/core';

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
