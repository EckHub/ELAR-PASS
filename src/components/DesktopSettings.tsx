import { useEffect, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { desktopAction } from '../data/vault';
import type { DesktopPrefs, DesktopStatus } from '../data/vault';
import type { Locale, Messages } from '../i18n';
import { availableLocales, labels } from '../i18n';
import { themes } from '../data/appearance';
import type { Theme } from '../data/appearance';

const shortcuts = [
  { key: 'addKey', enabled: 'addEnabled', label: 'quickAdd', value: 'Ctrl+Alt+A' },
  { key: 'findKey', enabled: 'findEnabled', label: 'quickFind', value: 'Ctrl+Alt+F' },
  { key: 'openKey', enabled: 'openEnabled', label: 'openMain', value: 'Ctrl+Alt+P' },
] as const;

export function capturedShortcut(event: Pick<KeyboardEvent, 'code' | 'key' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>) {
  if (['Control', 'Alt', 'Shift', 'Meta', 'AltGraph', 'Tab', 'Escape'].includes(event.key)) return null;
  const modifiers = [event.ctrlKey && 'Ctrl', event.altKey && 'Alt', event.shiftKey && 'Shift'].filter(Boolean);
  const mainKey = /^(Key[A-Z]|Digit[0-9])$/.test(event.code) ? event.code.slice(-1) : event.code;
  return !event.metaKey && modifiers.length >= 2 && mainKey ? [...modifiers, mainKey].join('+') : '';
}

export default function DesktopSettings({ section, t, locale, onLocale, privacy, onPrivacy, preferenceBusy = false, theme = 'blueViolet', onTheme,
  desktopEnabled = true, recommendations, onRecommendations }: {
  section: 'general' | 'appearance' | 'shortcuts'; t: Messages; locale: Locale;
  onLocale: (locale: Locale) => void; privacy: boolean; onPrivacy: (privacy: boolean) => Promise<boolean> | void;
  preferenceBusy?: boolean;
  theme?: Theme; onTheme?: (theme: Theme) => void;
  desktopEnabled?: boolean; recommendations?: boolean; onRecommendations?: (enabled: boolean) => void;
}) {
  const [desktop, setDesktop] = useState<DesktopStatus | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!desktopEnabled || section === 'appearance') return;
    let active = true;
    void desktopAction<DesktopStatus>('status').then(value => { if (active) setDesktop(value); })
      .catch(() => { if (active) setError(t.vaultErrors.unavailable); });
    return () => { active = false; };
  }, [section, desktopEnabled, t.vaultErrors.unavailable]);

  async function update(action: string, fields: Record<string, unknown>) {
    setBusy(true);
    setMessage('');
    setError('');
    try {
      await desktopAction(action, fields);
      setDesktop(await desktopAction<DesktopStatus>('status'));
      setMessage(t.settingsSaved);
    } catch (reason) {
      setError(t.vaultErrors[String(reason) as keyof Messages['vaultErrors']] ?? t.vaultErrors.unavailable);
    } finally { setBusy(false); }
  }

  const feedback = <>{error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}</>;
  const prefs = desktop?.prefs;
  const saveShortcuts = (next: DesktopPrefs) => void update('preferences', { prefs: { ...next, locale } });

  if (section === 'general') return <section className="settings-card">
    <h2>{t.applications}</h2>
    <label className="settings-row"><span>{t.language}</span><select value={locale} disabled={preferenceBusy}
      onChange={event => onLocale(event.target.value as Locale)}>
      {availableLocales.map(id => <option key={id} value={id}>{labels[id]}</option>)}
    </select></label>
    {desktopEnabled && <label className="settings-row"><span>{t.autoStart}<small>{t.autoStartHelp}</small></span>
      <input type="checkbox" checked={!!desktop?.autostart} disabled={busy || desktop?.autostart == null}
        onChange={event => void update('autostart', { enabled: event.target.checked })} />
    </label>}
    {onRecommendations && <label className="settings-row"><span>{t.enableRecommendations}</span>
      <input type="checkbox" checked={!!recommendations} disabled={preferenceBusy}
        onChange={event => onRecommendations(event.target.checked)} />
    </label>}
    {feedback}
  </section>;

  if (section === 'appearance') return <div className="settings-grid">
    <section className="settings-card settings-span"><h2>{t.theme}</h2><div className="theme-options">
      {themes.map(id => <button key={id} type="button" className="secondary" aria-pressed={theme === id} onClick={() => onTheme?.(id)}>
        <span className="theme-preview" data-preview={id} aria-hidden="true"><i /><i /><i /></span>
        {t[id]}
      </button>)}
    </div></section><section className="settings-card">
    <label className="settings-row"><span>{t.privacy}<small>{t.appearanceHint}</small></span>
      <input type="checkbox" checked={privacy} disabled={preferenceBusy} onChange={event => {
        setMessage('');
        void Promise.resolve(onPrivacy(event.target.checked)).then(saved => { if (saved) setMessage(t.settingsSaved); });
      }} />
    </label>
    {feedback}
  </section></div>;

  return <div className="settings-grid">
    <section className="settings-card"><h2>{t.globalShortcuts}</h2>
      <p>{t.globalHint}</p>
      {prefs && <>
        {shortcuts.map(({ key, enabled, label }) => <div className="shortcut-row" key={key}>
          <label className="settings-row"><span>{t[label]}</span>
            <input type="checkbox" checked={prefs[enabled] ?? prefs.shortcuts} disabled={busy}
              onChange={event => saveShortcuts({ ...prefs, [enabled]: event.target.checked })} />
          </label>
          <input className="shortcut-capture" aria-label={t[label] + ' · ' + t.captureKey} title={t.captureKey}
            readOnly value={prefs[key].replaceAll('+', ' + ')} disabled={busy}
            onKeyDown={event => {
              const value = capturedShortcut(event);
              if (value === null) return;
              event.preventDefault();
              event.stopPropagation();
              if (!value) { setError(t.vaultErrors.shortcutConflict); return; }
              saveShortcuts({ ...prefs, [key]: value });
            }} />
        </div>)}
        <button className="secondary" type="button" disabled={busy}
          onClick={() => saveShortcuts({ locale, shortcuts: true, addKey: shortcuts[0].value, findKey: shortcuts[1].value,
            openKey: shortcuts[2].value, addEnabled: true, findEnabled: true, openEnabled: true })}>{t.restoreDefaults}</button>
      </>}
      {desktop?.conflict && !error && <p role="alert">{t.vaultErrors.shortcutConflict}</p>}
      {feedback}
    </section>
    <section className="settings-card"><h2>{t.internalKeys}</h2><p>{t.insideApp}</p>
      <div className="settings-row"><span>{t.searchVault}</span><kbd>Ctrl + K</kbd></div>
      <div className="settings-row"><span>{t.lockVault}</span><kbd>Ctrl + L</kbd></div>
    </section>
  </div>;
}
