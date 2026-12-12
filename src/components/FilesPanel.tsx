import { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { FileDown, FileUp, LockKeyhole } from 'lucide-react';
import { desktopAction, hydrateCatalog, vaultRequest } from '../data/vault';
import type { VaultData, VaultSession } from '../data/vault';
import { createAccount } from '../data/accounts';
import type { Account } from '../data/accounts';
import type { Messages } from '../i18n';

type ImportRow = { name: string; username: string; email: string; password: string; url: string; notes: string };
const formats = ['chrome', 'edge', 'firefox', 'bitwarden', 'keepassxc', 'csv'] as const;
const formatLabel = { chrome:'Chrome', edge:'Edge', firefox:'Firefox', bitwarden:'Bitwarden', keepassxc:'KeePassXC', csv:'CSV' };

function host(value: string) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.hostname.replace(/^www\./, '').toLowerCase() : '';
  } catch { return ''; }
}

function knownPlatform(domain: string, catalog: ReturnType<typeof hydrateCatalog>) {
  return catalog.find(platform => {
    const known = host(platform.site ?? '');
    const base = known.endsWith('.com') ? known.split('.').slice(-2).join('.') : known;
    return domain && base && (domain === base || domain.endsWith('.' + base));
  })?.id;
}

export function classifyImport(rows: ImportRow[], data: VaultData, fallback: string) {
  const catalog = hydrateCatalog(data.platforms);
  const signature = (account: Pick<Account, 'platformId' | 'url' | 'username' | 'email' | 'alias'>) => {
    const domain = host(account.url ?? '');
    return JSON.stringify([knownPlatform(domain, catalog) || domain || account.platformId,
      (account.username || account.email || account.alias).trim().toLowerCase()]);
  };
  const keys = new Set([...data.accounts, ...data.trash].map(signature));
  return rows.map(row => {
    const domain = host(row.url);
    const platformId = knownPlatform(domain, catalog) ?? fallback;
    const account = { platformId, alias: row.name.trim(), username: row.username.trim(), email: row.email.trim(),
      password: row.password, notes: row.notes, url: domain ? row.url.trim() : '', recoveryCodes: '', profile: '', fields: {} };
    const key = signature(account);
    const duplicate = keys.has(key);
    keys.add(key);
    return { account, duplicate, platform: catalog.find(item => item.id === platformId)?.name };
  });
}

export default function FilesPanel({ session, t, save }: {
  session: VaultSession; t: Messages; save: (data: VaultData) => Promise<boolean>;
}) {
  const [format, setFormat] = useState<(typeof formats)[number]>('chrome');
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [defaultPlatform, setDefaultPlatform] = useState('steam');
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const catalog = hydrateCatalog(session.state.platforms);
  const preview = classifyImport(rows, session.state, defaultPlatform);
  const candidates = preview.filter(row => !row.duplicate);
  const privacy = !!session.settings.privacy;

  async function task(run: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setFeedback('');
    try { await run(); } catch (reason) {
      const key = String(reason) as keyof Messages['vaultErrors'];
      setFeedback(t.vaultErrors[key] ?? t.vaultErrors.importInvalid);
    } finally { setBusy(false); }
  }

  return <div className="settings-grid">
    <section className="settings-card">
      <h2><FileUp size={17} />{t.importTitle}</h2><p>{t.importHint}</p>
      <fieldset className="import-formats"><legend className="sr-only">{t.importFormat}</legend>
        {formats.map(id => <label key={id} className="import-format">
          <input type="radio" name="import-format" value={id} checked={format === id} disabled={busy}
            onChange={() => { setRows([]); setFormat(id); }} />{formatLabel[id]}
        </label>)}
      </fieldset>
      <button type="button" className="secondary" disabled={busy} onClick={() => void task(async () => {
        const path = await desktopAction<string | null>('pickImport');
        if (!path) return;
        setRows(await invoke<ImportRow[]>('preview_import', { token: session.token, path, format }));
      })}>{t.selectFile}</button>
      {preview.length > 0 && <>
        <h3>{t.preview}</h3>
        <label className="settings-row"><span>{t.importPlatform}</span><select value={defaultPlatform}
          onChange={event => setDefaultPlatform(event.target.value)}>
          {catalog.map(platform => <option key={platform.id} value={platform.id}>{platform.name}</option>)}
        </select></label>
        <p>{t.importCount.replace('{new}', String(candidates.length)).replace('{duplicates}', String(preview.length - candidates.length))}</p>
        <ul className="import-preview">{preview.slice(0, 100).map(({ account, duplicate, platform }, index) => <li key={index}>
          <span>{privacy ? '••••••' : account.alias || account.username || account.email || account.url}</span>
          <small>{platform}{duplicate ? ` · ${t.importDuplicate}` : ''}</small>
        </li>)}</ul>
        <div className="dialog-actions">
          <button type="button" className="secondary" onClick={() => setRows([])}>{t.cancel}</button>
          <button type="button" className="primary" disabled={busy || !candidates.length} onClick={() => void task(async () => {
            const next = { ...session.state, accounts: [...session.state.accounts, ...candidates.map(item => createAccount(item.account))] };
            if (await save(next)) { setRows([]); setFeedback(t.importDone); }
          })}>{t.importAccounts}</button>
        </div>
      </>}
    </section>
    <section className="settings-card">
      <h2><FileDown size={17} />{t.exportTitle}</h2><p>{t.exportHint}</p>
      <div className="settings-file-type"><LockKeyhole size={15} />{t.exportType}</div>
      <label className="settings-row"><span>{t.confirmExport}</span>
        <input type="checkbox" checked={confirm} onChange={event => setConfirm(event.target.checked)} /></label>
      <button type="button" className="primary" disabled={!confirm || busy} onClick={() => void task(async () => {
        const selected = await desktopAction<string | null>('saveExport');
        if (!selected) return;
        const path = selected.endsWith('.elarbackup') ? selected : selected + '.elarbackup';
        await vaultRequest('export', { token: session.token, path });
        setConfirm(false); setFeedback(t.backupCreated);
      })}>{t.exportTitle}</button>
    </section>
    {feedback && <p className="settings-span" role="status">{feedback}</p>}
  </div>;
}
