import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { ChevronRight, FolderOpen, KeyRound, ShieldCheck } from 'lucide-react';
import { desktopAction } from '../data/vault';
import type { VaultSession, VaultSettings, VaultStatus } from '../data/vault';
import type { Messages } from '../i18n';

type Send = <T>(action: string, fields: Record<string, unknown>, done: (value: T) => void) => Promise<boolean>;
type Controls = { t: Messages; session: VaultSession; busy: boolean; send: Send; update: (session: VaultSession) => void };

export function RestoreFields({ t, busy, onRestore, onCancel, overwrite = false, showTitle = true }: {
  t: Messages; busy: boolean; onRestore: (path: string, password: string) => void; onCancel: () => void; overwrite?: boolean; showTitle?: boolean;
}) {
  const [path, setPath] = useState('');
  const [choosing, setChoosing] = useState(false);
  const [pickerError, setPickerError] = useState(false);
  const disabled = busy || choosing;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || !path) return;
    const form = new FormData(event.currentTarget);
    onRestore(path, String(form.get('password') ?? ''));
  }

  return <form className="account-form" autoComplete="off" onSubmit={submit}>
    {showTitle && <h2>{t.restoreVault}</h2>}
    <fieldset>
      <legend>{t.backupFile}</legend>
      <div className="settings-path" role="status"><span>{path ? path.split(/[\\/]/).at(-1) : t.backupFileEmpty}</span></div>
      <button type="button" className="secondary" disabled={disabled} onClick={() => {
        setPickerError(false);
        setChoosing(true);
        void desktopAction<string | null>('pickBackup').then(value => { if (value) setPath(value); })
          .catch(() => setPickerError(true)).finally(() => setChoosing(false));
      }}>{t.selectFile}</button>
    </fieldset>
    {pickerError && <p role="alert">{t.vaultErrors.backupDisk}</p>}
    <label>{t.backupPassword}<input type="password" name="password" autoComplete="off" required /></label>
    {overwrite && <label className="check-label"><input type="checkbox" required />{t.replaceConfirmation}</label>}
    <div className="dialog-actions">
      <button type="button" className="secondary" disabled={disabled} onClick={onCancel}>{t.cancel}</button>
      <button type="submit" className="primary" disabled={disabled || !path}>{t.restoreVault}</button>
    </div>
  </form>;
}

export function PreferenceModal({ children, title, onCancel, busy = false, role }: {
  children: ReactNode; title: string; onCancel: () => void; busy?: boolean; role?: 'alertdialog';
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (element.showModal) element.showModal();
    else element.setAttribute('open', '');
    return () => { if (element.open) element.close?.(); };
  }, []);
  return <dialog ref={dialog} className="settings-dialog" role={role} aria-labelledby={titleId} onCancel={event => {
    event.preventDefault();
    if (!busy) onCancel();
  }}><h2 id={titleId} className="settings-dialog-title">{title}</h2>{children}</dialog>;
}

function optionList(values: number[], selected: number) {
  return [...new Set([...values, selected])].sort((a, b) => a - b);
}

export function SecurityControls({ t, session, busy, send, update, onMismatch, onRotate, error, renewing }: Controls & {
  onMismatch: () => void; onRotate: (password: string) => void; error?: string; renewing: boolean;
}) {
  const [modal, setModal] = useState<'password' | 'recovery' | null>(null);
  const [saved, setSaved] = useState(false);
  const preferences = session.settings;
  useEffect(() => { if (renewing) setModal(null); }, [renewing]);

  function changePreference(patch: Partial<VaultSettings>) {
    setSaved(false);
    void send<VaultSession>('settings', { revision: session.revision, settings: { ...preferences, ...patch } }, next => {
      update(next);
      setSaved(true);
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (modal === 'recovery') {
      onRotate(String(form.get('password') ?? ''));
      return;
    }
    const newPassword = form.get('newPassword');
    if (newPassword !== form.get('confirmation')) { onMismatch(); return; }
    void send<VaultSession>('changePassword', { password: form.get('password'), newPassword, recovery: form.get('recovery') }, next => {
      setModal(null);
      update(next);
    });
  }

  return <>
    <section className="settings-card">
      <h2>{t.vaultSecurity}</h2>
      <label className="settings-row"><span>{t.autoLock}<small>{t.lockTrayHint}</small></span>
        <select disabled={busy} value={preferences.lockMinutes} onChange={event => changePreference({ lockMinutes: Number(event.target.value) })}>
          {optionList([0, 1, 5, 15, 30, 60, 120], preferences.lockMinutes)
            .map(value => <option value={value} key={value}>{value ? value + ' ' + t.minutesUnit : t.never}</option>)}
        </select>
      </label>
      {preferences.lockMinutes === 0 && <p className="settings-warning" role="status">{t.idleWarning}</p>}
      <label className="settings-row"><span>{t.windowsLock}</span>
        <input type="checkbox" checked={preferences.lockOnWindows ?? true} disabled={busy}
          onChange={event => changePreference({ lockOnWindows: event.target.checked })} />
      </label>
      <label className="settings-row"><span>{t.clipboardClear}<small>{t.clipboardHint}</small></span>
        <select disabled={busy} value={preferences.clipboardSeconds ?? 30}
          onChange={event => changePreference({ clipboardSeconds: Number(event.target.value) })}>
          {[0, 15, 30, 60, 120].map(value => <option value={value} key={value}>{value ? value + ' ' + t.secondsUnit : t.disabledOption}</option>)}
        </select>
      </label>
      {saved && <p role="status">{t.settingsSaved}</p>}
    </section>
    <section className="settings-card settings-span">
      <h2>{t.accessCredentials}</h2>
      <button type="button" className="settings-action" disabled={busy} onClick={() => setModal('password')}>
        <KeyRound size={16} /><span><strong>{t.changePassword}</strong><small>{t.changeHint}</small></span><ChevronRight size={16} />
      </button>
      <button type="button" className="settings-action" disabled={busy} onClick={() => setModal('recovery')}>
        <ShieldCheck size={16} /><span><strong>{t.rotateRecovery}</strong><small>{t.rotateHint}</small></span><ChevronRight size={16} />
      </button>
    </section>
    {modal && !renewing && <PreferenceModal title={modal === 'password' ? t.changePassword : t.rotateRecovery}
      onCancel={() => setModal(null)} busy={busy}>
      <form className="account-form" autoComplete="off" onSubmit={submit}>
        {error && <p className="vault-feedback" role="alert">{error}</p>}
        <label>{t.masterPassword}<input name="password" type="password" autoComplete="off" required autoFocus /></label>
        {modal === 'password' && <>
          <label>{t.newMasterPassword}<input name="newPassword" type="password" minLength={12} maxLength={1024} autoComplete="off" required /></label>
          <label>{t.confirmPassword}<input name="confirmation" type="password" minLength={12} maxLength={1024} autoComplete="off" required /></label>
          <label>{t.recoveryKey}<input name="recovery" type="password" maxLength={1024} autoComplete="off" required /></label>
        </>}
        <div className="dialog-actions">
          <button type="button" className="secondary" disabled={busy} onClick={() => setModal(null)}>{t.cancel}</button>
          <button type="submit" className="primary" disabled={busy}>{modal === 'password' ? t.changePassword : t.rotateRecovery}</button>
        </div>
      </form>
    </PreferenceModal>}
  </>;
}

export function BackupControls({ t, session, busy, send, update, restore, status, backupError, restoreError }: Controls & {
  restore: (session: VaultSession) => void; status: VaultStatus | null; backupError?: string; restoreError?: string;
}) {
  const [restoring, setRestoring] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [saved, setSaved] = useState(false);
  const [pickerError, setPickerError] = useState(false);
  const settings = session.settings;
  const disabled = busy || choosing;

  function save(patch: Partial<VaultSettings>) {
    setSaved(false);
    void send<VaultSession>('settings', { revision: session.revision, settings: { ...settings, ...patch } }, next => {
      setSaved(true);
      update(next);
    });
  }

  const selectedPath = settings.backupDirectory || status?.backupDefault;
  const intervals = { 60: t.hourly, 1440: t.daily, 10080: t.weekly } as Record<number, string>;
  const backupState = backupError ?? (status?.backupTimestamp ? t.backupSuccess : t.noBackup);

  return <div className="settings-grid">
    <section className="settings-card">
      <h2><FolderOpen size={17} />{t.backupLocation}</h2>
      <div className="settings-path"><span>{selectedPath ?? '—'}</span>
        <small>{settings.backupDirectory ? t.selectedLocation : t.defaultLocation}</small></div>
      <div className="settings-buttons">
        <button type="button" className="secondary" disabled={disabled} onClick={() => {
          setPickerError(false);
          setChoosing(true);
          void desktopAction<string | null>('pickFolder').then(value => { if (value) save({ backupDirectory: value }); })
            .catch(() => setPickerError(true)).finally(() => setChoosing(false));
        }}>{t.selectFolder}</button>
        <button type="button" className="secondary" disabled={disabled} onClick={() =>
          void desktopAction('openBackup').then(() => setPickerError(false)).catch(() => setPickerError(true))}>{t.openFolder}</button>
        {!!settings.backupDirectory && <button type="button" className="secondary" disabled={disabled}
          onClick={() => save({ backupDirectory: '' })}>{t.restoreDefaults}</button>}
      </div>
      <p>{t.backupLocationHint}</p>
      {pickerError && <p role="alert">{t.vaultErrors.backupDisk}</p>}
    </section>
    <section className="settings-card">
      <label className="settings-row settings-card-title"><span>{t.autoBackup}</span>
        <input type="checkbox" checked={settings.autoBackup} disabled={disabled}
          onChange={event => save({ autoBackup: event.target.checked })} /></label>
      <label className="settings-row"><span>{t.backupInterval}</span>
        <select disabled={disabled} value={settings.backupIntervalMinutes ?? 60}
          onChange={event => save({ backupIntervalMinutes: Number(event.target.value) })}>
          {optionList([15, 30, 60, 360, 1440, 10080], settings.backupIntervalMinutes ?? 60)
            .map(value => <option key={value} value={value}>{intervals[value] ?? value + ' ' + t.minutesUnit}</option>)}
        </select>
      </label>
      <label className="settings-row"><span>{t.backupKeep}<small>{t.backupRetentionHint}</small></span>
        <select value={settings.backupKeep} disabled={disabled} onChange={event => save({ backupKeep: Number(event.target.value) })}>
          {Array.from({ length: 100 }, (_, index) => index + 1).map(value => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>
      <label className="settings-row"><span>{t.backupReminder}<small>{t.backupReminderHint}</small></span>
        <input type="checkbox" checked={!!settings.backupReminder} disabled={disabled}
          onChange={event => save({ backupReminder: event.target.checked })} /></label>
    </section>
    <section className="settings-card settings-span">
      <h2>{t.backupNowStatus}</h2>
      <p>{t.backupResult} · {backupState}</p>
      {status?.backupTimestamp && <time dateTime={new Date(status.backupTimestamp).toISOString()}>
        {new Date(status.backupTimestamp).toLocaleString(t.localeTag)}</time>}
      <div className="settings-buttons">
        <button className="primary" type="button" disabled={disabled} onClick={() => {
          setSaved(false);
          void send('backup', {}, () => setSaved(true));
        }}>{t.backupNow}</button>
        <button className="secondary" type="button" disabled={disabled} onClick={() => setRestoring(true)}>{t.restoreVault}</button>
      </div>
      {saved && <p role="status">{t.settingsSaved}</p>}
      {restoring && <PreferenceModal title={t.restoreVault} onCancel={() => setRestoring(false)} busy={busy}>
        <RestoreFields t={t} busy={busy} overwrite showTitle={false} onCancel={() => setRestoring(false)}
          onRestore={(path, password) => void send<VaultSession>('restore', { path, password }, next => {
            setRestoring(false);
            restore(next);
          })} />
        {restoreError && <p role="alert">{restoreError}</p>}
      </PreferenceModal>}
    </section>
  </div>;
}
