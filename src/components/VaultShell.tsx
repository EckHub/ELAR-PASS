import { listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ArchiveRestore, LockKeyhole, ShieldCheck } from 'lucide-react';
import App from '../App';
import brandLogo from '../assets/elar-pass.svg?no-inline';
import { desktopAction, vaultRequest } from '../data/vault';
import type { DesktopStatus, VaultData, VaultSession, VaultStatus } from '../data/vault';
import { themePreference } from '../data/appearance';
import type { Theme } from '../data/appearance';
import { availableLocales, labels, messages } from '../i18n';
import type { Locale, Messages } from '../i18n';
import { BackupControls, PreferenceModal, RestoreFields, SecurityControls } from './VaultControls';
import FilesPanel from './FilesPanel';

type Mode = 'home' | 'create' | 'restore' | 'recover';

export function vaultError(error: unknown, t: Messages) {
  const code = typeof error === 'string' ? error : 'unavailable';
  return t.vaultErrors[code as keyof Messages['vaultErrors']] ?? t.vaultErrors.unavailable;
}

export default function VaultShell({ native = false }: { native?: boolean }) {
  const [locale, setLocale] = useState<Locale>('tr');
  const [theme, setTheme] = useState<Theme>('blueViolet');
  const [recommendations, setRecommendations] = useState(true);
  const [revealAccount, setRevealAccount] = useState<{ id: string }>();
  const preferencesQueue = useRef(Promise.resolve());
  const [status, setStatus] = useState<VaultStatus | null>(null);
  const [session, setSession] = useState<VaultSession | null>(null);
  const [mode, setMode] = useState<Mode>('home');
  const [recovery, setRecovery] = useState<{ key: string; deadline: number } | null>(null);
  const [seconds, setSeconds] = useState(15);
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const epoch = useRef(0);
  const t = messages(locale);

  const clear = useCallback(() => {
    epoch.current++;
    setSession(null);
    setRecovery(null);
    setRevealAccount(undefined);
    setAcknowledged(false);
    setMode('home');
  }, []);

  const refresh = useCallback(async () => {
    const generation = epoch.current;
    try {
      const next = await vaultRequest<VaultStatus>('status');
      if (generation !== epoch.current) return null;
      setStatus(current => current && current.exists === next.exists && current.unlocked === next.unlocked
        && current.backupTimestamp === next.backupTimestamp && current.backupError === next.backupError
        && current.backupDefault === next.backupDefault && current.backupSelected === next.backupSelected ? current : next);
      return next;
    } catch (reason) {
      if (generation !== epoch.current) return null;
      setError(typeof reason === 'string' ? reason : 'unavailable');
      clear();
      return null;
    }
  }, [clear]);

  const applySession = useCallback((next: VaultSession) => {
    setSession(current => !current || (next.token === current.token && next.revision < current.revision) ? current : next);
  }, []);

  const lock = useCallback(() => {
    clear();
    void vaultRequest('lock').then(() => { void refresh(); }).catch(() => setError('unavailable'));
  }, [clear, refresh]);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dataset.theme = theme;
  }, [locale, theme]);

  useEffect(() => {
    if (!native) return;
    let active = true;
    void desktopAction<DesktopStatus>('status').then(({ prefs }) => {
      if (!active) return;
      const savedLocale = availableLocales.find(id => id === prefs.locale);
      if (savedLocale) setLocale(savedLocale);
      setTheme(themePreference(prefs.theme));
      setRecommendations(prefs.recommendations ?? true);
    }).catch(() => {});
    return () => { active = false; };
  }, [native]);

  useEffect(() => {
    let dispose: (() => void) | undefined;
    let mounted = true;
    void listen('vault-locked', () => { clear(); void refresh(); })
      .then(unlisten => { if (mounted) dispose = unlisten; else unlisten(); })
      .catch(() => { /* The backend still enforces the lock and the status check. */ });
    void refresh();
    return () => { mounted = false; dispose?.(); };
  }, [clear, refresh]);

  const sessionToken = session?.token;
  useEffect(() => {
    if (!native || !sessionToken) return;
    let active = true;
    let dispose: (() => void) | undefined;
    void listen<string>('vault-show-account', ({ payload }) => {
      if (active) setRevealAccount({ id: payload });
    }).then(unlisten => { if (active) dispose = unlisten; else unlisten(); }).catch(() => {});
    return () => { active = false; dispose?.(); };
  }, [native, sessionToken]);
  useEffect(() => {
    if (!native || !sessionToken) return;
    let active = true;
    let dispose: (() => void) | undefined;
    void listen<string>('vault-updated', ({ payload }) => {
      if (payload === 'main') return;
      void vaultRequest<VaultSession>('snapshot', { token: sessionToken }).then(next => {
        if (active) setSession(current => current?.token === sessionToken && next.revision >= current.revision ? next : current);
      }).catch(() => {});
    }).then(unlisten => { if (active) dispose = unlisten; else unlisten(); }).catch(() => {});
    return () => { active = false; dispose?.(); };
  }, [native, sessionToken]);
  useEffect(() => {
    if (!sessionToken) return;
    let last = 0;
    let mounted = true;
    const activity = () => {
      const now = performance.now();
      if (now - last < 1000 && last !== 0) return;
      last = now;
      void vaultRequest('touch', { token: sessionToken }).catch(() => { if (mounted) clear(); });
    };
    let checking = false;
    let disposeBackup: (() => void) | undefined;
    const check = () => {
      if (!mounted || checking) return;
      checking = true;
      void refresh().then(next => {
        if (mounted && next && !next.unlocked) clear();
      }).finally(() => { checking = false; });
    };
    if (native) void listen('vault-backup-changed', check)
      .then(unlisten => { if (mounted) disposeBackup = unlisten; else unlisten(); }).catch(() => {});
    const tick = window.setInterval(() => { if (!document.hidden) check(); }, 15000);
    window.addEventListener('focus', check);
    window.addEventListener('keydown', activity);
    window.addEventListener('pointerdown', activity);
    window.addEventListener('input', activity);
    window.addEventListener('wheel', activity, { passive: true });
    return () => {
      mounted = false;
      disposeBackup?.();
      window.clearInterval(tick);
      window.removeEventListener('focus', check);
      window.removeEventListener('keydown', activity);
      window.removeEventListener('pointerdown', activity);
      window.removeEventListener('input', activity);
      window.removeEventListener('wheel', activity);
    };
  }, [sessionToken, native, clear, refresh]);

  useEffect(() => {
    if (!recovery) return;
    let timer: number;
    const tick = () => {
      const remaining = recovery.deadline - performance.now();
      setSeconds(Math.max(0, Math.ceil(remaining / 1000)));
      if (remaining > 0) timer = window.setTimeout(tick, Math.max(25, remaining % 1000 || 1000));
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [recovery]);

  async function perform<T>(action: string, fields: Record<string, unknown>, done: (value: T) => void) {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    const generation = epoch.current;
    try {
      const value = await vaultRequest<T>(action, fields);
      if (generation !== epoch.current) return false;
      done(value);
      return true;
    } catch (reason) {
      if (generation === epoch.current) {
        if (reason === 'locked') { clear(); void refresh(); }
        setError(typeof reason === 'string' ? reason : 'unavailable');
      }
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function install(next: VaultSession) {
    setRecovery(null);
    setAcknowledged(false);
    setMode('home');
    setStatus({ exists: true, unlocked: true });
    setSession(next);
    if (native) void refresh();
  }

  function presentRecovery({ recovery: key }: { recovery: string }) {
    setAcknowledged(false);
    setSeconds(15);
    setRecovery({ key, deadline: performance.now() + 15000 });
  }

  function changeLocale(next: Locale) {
    setLocale(next);
    persistPreference('locale', { locale: next });
  }

  function persistPreference(action: string, value: Record<string, unknown>) {
    if (native) preferencesQueue.current = preferencesQueue.current
      .then(() => desktopAction<void>(action, value)).catch(() => { setError('unavailable'); });
  }

  function submitGate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password') ?? '');
    const alternate = String(form.get('confirmation') ?? '');
    if ((mode === 'create' || mode === 'recover') && password !== alternate) {
      setError('passwordMismatch');
      return;
    }
    event.currentTarget.reset();
    if (mode === 'create') {
      void perform<{ recovery: string }>('begin', { password }, presentRecovery);
    } else if (mode === 'recover') {
      void perform<{ recovery: string }>('recover', { recovery: form.get('recovery'), newPassword: password }, presentRecovery);
    } else {
      void perform<VaultSession>('unlock', { password }, install);
    }
  }

  function open(next: Mode) { setMode(next); setError(null); }

  const cancelRecovery = () => void perform('cancel', {}, () => {
    setRecovery(null);
    setAcknowledged(false);
    open('home');
  });
  const recoveryContent = recovery && <div className="account-form">
    <p>{t.recoveryHint}</p>
    <output className="recovery-key">{recovery.key}</output>
    <label className="check-label"><input type="checkbox" checked={acknowledged}
      onChange={event => setAcknowledged(event.target.checked)} />{t.recoverySaved}</label>
    <div className="dialog-actions"><button className="secondary" disabled={busy} onClick={cancelRecovery}>{t.cancel}</button>
      <button className="primary" disabled={busy || seconds > 0 || !acknowledged}
        onClick={() => void perform<VaultSession>('confirm', { acknowledged }, install)}>
        {seconds > 0 ? `${t.continueVault} (${seconds}s)` : t.continueVault}
      </button></div>
  </div>;

  if (session) {
    const send = <T,>(action: string, fields: Record<string, unknown>, done: (value: T) => void) =>
      perform<T>(action, { ...fields, token: session.token }, done);
    const save = (state: VaultData) => send<VaultSession>('save', { revision: session.revision, state }, applySession);
    const backupDue = !!session.settings.backupReminder && (!status?.backupTimestamp ||
      Date.now() - status.backupTimestamp >= (session.settings.backupIntervalMinutes ?? 60) * 60000);
    return <>
      {error && <div className="vault-error" role="alert">{vaultError(error, t)}</div>}
      <App key={session.token} localeOverride={locale} onLocaleChange={changeLocale} data={session.state} busy={busy} onSave={save}
        themeOverride={theme} onThemeChange={next => { setTheme(next); persistPreference('theme', { theme: next }); }}
        recommendationsOverride={recommendations} onRecommendations={enabled => {
          setRecommendations(enabled); persistPreference('recommendations', { enabled });
        }} revealAccount={revealAccount}
        onCopy={text => invoke<void>('vault_copy', { token: session.token, text })}
        onLock={lock}
        settingsContent={<SecurityControls t={t} session={session} busy={busy} send={send} renewing={!!recovery}
          error={error ? vaultError(error, t) : undefined}
          update={applySession} onMismatch={() => setError('passwordMismatch')}
          onRotate={password => void send<{ recovery: string }>('rotateRecovery', { password }, presentRecovery)} />}
        backupContent={<BackupControls t={t} session={session} busy={busy} send={send} update={applySession}
          restore={install} status={status} backupError={status?.backupError ? vaultError(status.backupError, t) : undefined}
          restoreError={error ? vaultError(error, t) : undefined} />}
        filesContent={<FilesPanel session={session} t={t} save={save} />} privacy={!!session.settings.privacy} backupDue={backupDue}
        onPrivacy={privacy => send<VaultSession>('settings', { revision: session.revision,
          settings: { ...session.settings, privacy } }, applySession)} />
      {recovery && <PreferenceModal title={t.recoveryKey} onCancel={cancelRecovery} busy={busy}>
        {error && <p className="vault-feedback" role="alert">{vaultError(error, t)}</p>}
        {recoveryContent}
      </PreferenceModal>}
    </>;
  }

  return <main className="vault-gate">
    <section className="secondary-panel gate-card" aria-label={t.vaultTitle}>
      <header className="gate-header">
        <img src={brandLogo} width={46} height={46} alt="" /><h1>ELAR PASS</h1>
        <select aria-label={t.language} value={locale} onChange={event => changeLocale(event.target.value as Locale)}>
          {availableLocales.map(id => <option key={id} value={id}>{labels[id]}</option>)}
        </select>
      </header>
      {error && <p className="vault-feedback" role="alert">{vaultError(error, t)}</p>}
      {!status && !error && <p role="status">{t.vaultLoading}</p>}
      {!status && error && <button className="secondary" onClick={() => { setError(null); void refresh(); }}>{t.retry}</button>}
      {status && recovery && <><h2>{t.recoveryKey}</h2>{recoveryContent}</>}
      {status && !recovery && !status.exists && mode === 'home' && <>
        <h2>{t.vaultTitle}</h2>
        <div className="gate-choices">
          <button className="primary" onClick={() => open('create')}><LockKeyhole size={17} />{t.createVault}</button>
          <button className="secondary" onClick={() => open('restore')}><ArchiveRestore size={17} />{t.restoreVault}</button>
        </div>
      </>}
      {status && !recovery && mode === 'restore' && <RestoreFields t={t} busy={busy}
        onCancel={() => open('home')} onRestore={(path, password) => void perform<VaultSession>('restore', { path, password }, install)} />}
      {status && !recovery && (mode === 'create' || mode === 'recover' || (status.exists && mode === 'home')) &&
        <form key={mode} className="account-form" autoComplete="off" onSubmit={submitGate}>
          <h2>{mode === 'create' ? t.createVault : mode === 'recover' ? t.recoverVault : t.unlockVault}</h2>
          {mode === 'recover' && <label>{t.recoveryKey}<input name="recovery" type="password" autoComplete="off" required /></label>}
          <label>{mode === 'recover' ? t.newMasterPassword : t.masterPassword}
            <input name="password" type="password" autoComplete="off" required minLength={mode === 'home' ? undefined : 12} maxLength={1024} />
          </label>
          {mode !== 'home' && <label>{t.confirmPassword}<input name="confirmation" type="password" autoComplete="off" required /></label>}
          <div className="dialog-actions">
            <button type="button" className="secondary" disabled={busy} onClick={() => open(mode === 'home' ? 'recover' : 'home')}>
              {mode === 'home' ? t.recoverVault : t.cancel}
            </button>
            <button className="primary" disabled={busy} type="submit"><ShieldCheck size={16} />
              {mode === 'create' ? t.createVault : mode === 'recover' ? t.save : t.unlockVault}
            </button>
          </div>
        </form>}
    </section>
  </main>;
}
