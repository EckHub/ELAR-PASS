import { invoke } from '@tauri-apps/api/core';
import type { Account } from './accounts';
import { platformIds, platforms } from './platforms';
import type { CatalogCategory, Platform } from './platforms';

export type VaultData = { accounts: Account[]; trash: Account[]; platforms: Platform[]; categories: CatalogCategory[] };
export type VaultSettings = { lockMinutes: number; autoBackup: boolean; backupDirectory: string; backupKeep: number;
  backupIntervalMinutes?: number; backupReminder?: boolean; privacy?: boolean;
  lockOnWindows?: boolean; clipboardSeconds?: number };
export type VaultSession = { token: string; revision: number; state: VaultData; settings: VaultSettings };
export type VaultStatus = { exists: boolean; unlocked: boolean; backupError?: string; backupTimestamp?: number;
  backupDefault?: string; backupSelected?: string };
export type DesktopPrefs = { locale: string; shortcuts: boolean; addKey: string; findKey: string; openKey: string;
  addEnabled?: boolean | null; findEnabled?: boolean | null; openEnabled?: boolean | null;
  theme?: string; recommendations?: boolean };
export type DesktopStatus = { prefs: DesktopPrefs; conflict: boolean; autostart: boolean | null };

export function desktopAction<T>(action: string, fields: Record<string, unknown> = {}) {
  return invoke<T>('desktop_action', { ...fields, action });
}

export function vaultRequest<T>(action: string, fields: Record<string, unknown> = {}) {
  return invoke<T>('vault_request', { request: { ...fields, action } });
}

export function hydrateCatalog(saved: Platform[]): Platform[] {
  const overrides = new Map(saved.map(item => [item.id, item]));
  const defaults = platforms.map(item => ({ ...item, fields: overrides.get(item.id)?.fields }));
  return [...defaults, ...saved.filter(item => !platformIds.has(item.id))
    .map(({ id, name, category, fields, site, icon }) => ({ id, name, category, fields, site, icon }))];
}

export function accountPlatforms(catalog: Platform[], otherName: string): Platform[] {
  return [...catalog, { id: 'other', name: otherName, category: 'websites' }];
}

export function serializeCatalog(catalog: Platform[]): Platform[] {
  return catalog.filter(item => !platformIds.has(item.id) || item.fields?.length)
    .map(({ id, name, category, fields, site, icon }) => platformIds.has(id)
      ? { id, name, category, fields } : { id, name, category, fields, site, icon });
}
