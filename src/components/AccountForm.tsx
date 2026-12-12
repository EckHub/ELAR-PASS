import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, RefObject } from 'react';
import { Eye, EyeOff, Save, WandSparkles, X } from 'lucide-react';
import type { Account, AccountDraft } from '../data/accounts';
import { presetLabels } from '../data/accounts';
import type { Platform } from '../data/platforms';
import type { Messages } from '../i18n';
import { PreferenceModal } from './VaultControls';

const characterSets = {
  uppercase: 'ABCDEFGHJKLMNPQRSTUVWXYZ', lowercase: 'abcdefghijkmnopqrstuvwxyz',
  digits: '23456789', symbols: '!@#$%&*+-=',
};
const characterOptions = Object.keys(characterSets) as (keyof typeof characterSets)[];
export function platformProfileLabel(platform: Platform, t: Messages) {
  if (platform.builtInId) return t.platformFields[platform.builtInId].profile;
  const profileLabels: Partial<Record<string, string>> = {
    games: t.characterName, development: t.profileName, social: t.profileName, communication: t.profileName,
    finance: t.customerId, productivity: t.workspaceName, education: t.memberNumber, travel: t.memberNumber,
  };
  return profileLabels[platform.category];
}

function generatePassword(length: number, groups: string[]) {
  const characters = groups.join('');
  const unbiasedLimit = 256 - 256 % characters.length;
  for (;;) {
    let password = '';
    while (password.length < length) {
      for (const number of crypto.getRandomValues(new Uint8Array(length))) {
        if (number < unbiasedLimit) password += characters[number % characters.length];
        if (password.length === length) break;
      }
    }
    if (groups.every(group => [...password].some(character => group.includes(character)))) return password;
  }
}

export default function AccountForm({ initial, initialPlatform, platforms, t, busy = false, compact = false, onSave, onCancel, closeRef }: {
  initial?: Account; initialPlatform: string; platforms: Platform[]; t: Messages; busy?: boolean; compact?: boolean;
  onSave: (draft: AccountDraft) => void; onCancel: () => void;
  closeRef?: RefObject<(() => void) | null>;
}) {
  const original = useMemo<AccountDraft>(() => initial ?? {
    platformId: initialPlatform, alias: '', username: '', email: '', password: '',
    notes: '', recoveryCodes: '', profile: '', fields: {},
  }, [initial, initialPlatform]);
  const [draft, setDraft] = useState<AccountDraft>(original);
  const [showPassword, setShowPassword] = useState(false);
  const [length, setLength] = useState(20);
  const [options, setOptions] = useState(characterOptions);
  const [error, setError] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const platform = platforms.find(item => item.id === draft.platformId);
  const labels = platform?.builtInId ? t.platformFields[platform.builtInId] : null;
  const title = initial ? t.editAccount : t.add;
  const profileLabel = platform && platformProfileLabel(platform, t);

  const requestClose = useCallback(() => {
    if (busy) return;
    if (JSON.stringify(draft) !== JSON.stringify(original)) {
      setShowPassword(false);
      setConfirmDiscard(true);
    } else onCancel();
  }, [busy, draft, original, onCancel]);

  useEffect(() => {
    if (compact || !window.matchMedia?.('(max-width: 860px)').matches) return;
    const frame = window.requestAnimationFrame(() => panel.current?.scrollIntoView?.({ block: 'nearest' }));
    return () => window.cancelAnimationFrame(frame);
  }, [compact]);

  useEffect(() => {
    if (!closeRef) return;
    closeRef.current = requestClose;
    return () => { closeRef.current = null; };
  }, [closeRef, requestClose]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      if (confirmDiscard) setConfirmDiscard(false);
      else requestClose();
    }
    const conceal = () => setShowPassword(false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('blur', conceal);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', conceal);
    };
  }, [confirmDiscard, requestClose]);

  function change<K extends keyof AccountDraft>(key: K, value: AccountDraft[K]) {
    setDraft(current => ({ ...current, [key]: value }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const username = draft.username.trim();
    const alias = draft.alias.trim();
    const email = draft.email.trim();
    if (!username && !alias && !email) { setError(true); return; }
    onSave({ ...draft, platformId: draft.platformId || 'other', username, alias, email, url: draft.url?.trim() });
  }

  const labelFields = <>
    <label>{t.accountLabel}<input value={draft.alias} maxLength={72} onChange={event => change('alias', event.target.value)} /></label>
    <label>{t.presetLabel}
      <select value={presetLabels.find(label => draft.alias === t.presetLabels[label]) ?? ''}
        onChange={event => { const label = presetLabels.find(item => item === event.target.value); if (label) change('alias', t.presetLabels[label]); }}>
        <option value="" disabled>{t.chooseLabel}</option>
        {presetLabels.map(label => <option key={label} value={label}>{t.presetLabels[label]}</option>)}
      </select>
    </label>
  </>;
  const linkField = <label>{t.accountLink}<input value={draft.url ?? ''} onChange={event => change('url', event.target.value)} /></label>;

  return <aside ref={panel} className={compact ? 'account-editor quick-account-form' : 'account-editor detail-panel'} aria-label={title}>
    <header className="panel-header"><h2>{title}</h2>
      {!compact && <button type="button" className="icon-button" aria-label={t.close} onClick={requestClose}><X size={18} /></button>}
    </header>
    <form className="account-form" aria-label={title} autoComplete="off" inert={busy || confirmDiscard} onSubmit={submit}>
      <div className="account-form-body">
      <label>{t.platform}
        <select value={draft.platformId} disabled={!!initial} onChange={event => {
          const platformId = event.target.value;
          setDraft(current => ({ ...current, platformId, profile: '', fields: {} }));
        }}>
          <option value="">{t.selectPlatform}</option>
          {platforms.map(item => <option key={item.id} value={item.id}>{item.id === 'other' ? t.websiteTemplate : item.name}</option>)}
        </select>
      </label>
      {!compact && labelFields}
      <label>{labels?.login ?? t.username}
        <input value={draft.username} autoComplete="off" maxLength={160} onChange={event => change('username', event.target.value)} />
      </label>
      <label>{t.email}
        <input type="email" value={draft.email} autoComplete="off" onChange={event => change('email', event.target.value)} />
      </label>
      {!compact && linkField}
      <div className="form-password">
        <label htmlFor="account-password">{t.password}</label>
        <div className="form-field-actions">
          <input id="account-password" type={showPassword ? 'text' : 'password'} value={draft.password}
            autoComplete="off" onChange={event => change('password', event.target.value)} />
          <button type="button" className="icon-button" aria-label={showPassword ? t.hidePassword : t.showPassword}
            onClick={() => setShowPassword(current => !current)}>{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button>
          <button type="button" className="icon-button" title={t.strongGenerate} aria-label={t.strongGenerate} disabled={!options.length}
            onClick={() => change('password', generatePassword(length, options.map(option => characterSets[option])))}>
            <WandSparkles size={17} />
          </button>
        </div>
        <details className="form-disclosure">
          <summary>{t.passwordOptions}</summary>
          <div className="password-options">
            <label>{t.length} <strong>{length}</strong>
              <input type="range" min="8" max="64" value={length} onChange={event => setLength(Number(event.target.value))} />
            </label>
          </div>
          {characterOptions.map(option => <label className="check-label" key={option}>
            <input type="checkbox" checked={options.includes(option)} onChange={() => setOptions(current => current.includes(option)
              ? current.filter(item => item !== option) : [...current, option])} />{t.characterSets[option]}
          </label>)}
        </details>
      </div>
      {compact && <details className="form-disclosure"><summary>{t.optionalFields}</summary>{labelFields}{linkField}</details>}
      <details className="form-disclosure"><summary>{t.notes}</summary>
        <label>{t.notes}<textarea rows={2} value={draft.notes} onChange={event => change('notes', event.target.value)} /></label>
      </details>
      <details className="form-disclosure"><summary>{t.recoveryCodes}</summary>
        <label>{t.recoveryCodes}<textarea rows={2} value={draft.recoveryCodes} onChange={event => change('recoveryCodes', event.target.value)} /></label>
      </details>
      <details className="form-disclosure">
        <summary>{t.extraFields}</summary>
        {profileLabel && <label>{profileLabel}<input value={draft.profile} onChange={event => change('profile', event.target.value)} /></label>}
        {platform?.fields?.map(field => <label key={field.id}>{field.label}
          <input value={draft.fields[field.id] ?? ''} onChange={event => change('fields', { ...draft.fields, [field.id]: event.target.value })} />
        </label>)}
        {!profileLabel && !platform?.fields?.length && <p className="detail-empty">{t.noFields}</p>}
      </details>
      {error && <p role="alert">{t.accountRequired}</p>}
      </div>
      <footer className="dialog-actions">
        <button type="button" className="secondary" onClick={requestClose}>{t.cancel}</button>
        <button type="submit" className="primary"><Save size={16} />{t.save}</button>
      </footer>
    </form>
    {confirmDiscard && <PreferenceModal role="alertdialog" title={t.discardTitle} onCancel={() => setConfirmDiscard(false)}>
      <div className="dialog-actions">
        <button type="button" className="secondary" autoFocus onClick={() => setConfirmDiscard(false)}>{t.keepEditing}</button>
        <button type="button" className="primary danger" onClick={onCancel}>{t.discard}</button>
      </div>
    </PreferenceModal>}
  </aside>;
}
