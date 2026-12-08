import { useState } from 'react';
import type { FormEvent } from 'react';
import { Eye, EyeOff, KeyRound, Save } from 'lucide-react';
import type { Account, AccountDraft } from '../data/accounts';
import { presetLabels } from '../data/accounts';
import type { Platform } from '../data/platforms';
import type { Messages } from '../i18n';
import PlatformMark from './PlatformMark';

const characters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*+-=';
const unbiasedLimit = 256 - 256 % characters.length;

function generatePassword(length: number) {
  let password = '';
  while (password.length < length) {
    for (const number of crypto.getRandomValues(new Uint8Array(length))) {
      if (number < unbiasedLimit) password += characters[number % characters.length];
      if (password.length === length) break;
    }
  }
  return password;
}

export default function AccountForm({ initial, initialPlatform, platforms, t, onSave, onCancel }: {
  initial?: Account; initialPlatform: string; platforms: Platform[]; t: Messages;
  onSave: (draft: AccountDraft) => void; onCancel: () => void;
}) {
  const [draft, setDraft] = useState<AccountDraft>(initial ?? {
    platformId: initialPlatform, alias: '', username: '', email: '', password: '',
    notes: '', recoveryCodes: '', profile: '', fields: {},
  });
  const [showPassword, setShowPassword] = useState(false);
  const [length, setLength] = useState(20);
  const [error, setError] = useState(false);
  const platform = platforms.find(item => item.id === draft.platformId)!;
  const labels = platform.builtInId ? t.platformFields[platform.builtInId] : null;
  const title = initial ? t.editAccount : t.add;

  function change<K extends keyof AccountDraft>(key: K, value: AccountDraft[K]) {
    setDraft(current => ({ ...current, [key]: value }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const username = draft.username.trim();
    const alias = draft.alias.trim();
    const email = draft.email.trim();
    if (!username && !alias && !email) { setError(true); return; }
    onSave({ ...draft, username, alias, email });
  }

  return <aside className="detail-panel" aria-label={title}>
    <header className="panel-header"><h2>{title}</h2></header>
    <div className={`detail-cover ${platform.builtInId ?? 'custom-platform'}`}>
      <PlatformMark platform={platform} />
      <div className="detail-title"><h3>{platform.name}</h3></div>
    </div>
    <form className="account-form" aria-label={title} autoComplete="off" onSubmit={submit}>
      <label>{t.platform}
        <select value={platform.id} disabled={!!initial} onChange={event => change('platformId', event.target.value)}>
          {platforms.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <label>{t.accountLabel}
        <input value={draft.alias} maxLength={72} onChange={event => change('alias', event.target.value)} />
      </label>
      <div className="preset-labels">
        {presetLabels.map(label => <button key={label} type="button" className="filter"
          aria-pressed={draft.alias === t.presetLabels[label]} onClick={() => change('alias', t.presetLabels[label])}>{t.presetLabels[label]}</button>)}
      </div>
      <label>{labels?.login ?? t.username}
        <input value={draft.username} autoComplete="off" maxLength={160} onChange={event => change('username', event.target.value)} />
      </label>
      <label>{t.email}
        <input type="email" value={draft.email} autoComplete="off" onChange={event => change('email', event.target.value)} />
      </label>
      <div className="form-password">
        <label htmlFor="account-password">{t.password}</label>
        <div className="form-field-actions">
          <input id="account-password" type={showPassword ? 'text' : 'password'} value={draft.password}
            autoComplete="off" onChange={event => change('password', event.target.value)} />
          <button type="button" className="icon-button" aria-label={showPassword ? t.hidePassword : t.showPassword}
            onClick={() => setShowPassword(current => !current)}>{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button>
        </div>
        <div className="password-options">
          <label>{t.length} <strong>{length}</strong>
            <input type="range" min="8" max="64" value={length} onChange={event => setLength(Number(event.target.value))} />
          </label>
          <button type="button" className="secondary" onClick={() => change('password', generatePassword(length))}><KeyRound size={16} />{t.generate}</button>
        </div>
      </div>
      <label>{t.notes}<textarea rows={2} value={draft.notes} onChange={event => change('notes', event.target.value)} /></label>
      <label>{t.recoveryCodes}<textarea rows={2} value={draft.recoveryCodes} onChange={event => change('recoveryCodes', event.target.value)} /></label>
      {(labels || platform.fields?.length) ? <fieldset>
        <legend>{t.extraFields}</legend>
        {labels && <label>{labels.profile}<input value={draft.profile} onChange={event => change('profile', event.target.value)} /></label>}
        {platform.fields?.map(field => <label key={field.id}>{field.label}
          <input value={draft.fields[field.id] ?? ''} onChange={event => change('fields', { ...draft.fields, [field.id]: event.target.value })} />
        </label>)}
      </fieldset> : null}
      {error && <p role="alert">{t.accountRequired}</p>}
      <footer className="dialog-actions">
        <button type="button" className="secondary" onClick={onCancel}>{t.cancel}</button>
        <button type="submit" className="primary"><Save size={16} />{t.save}</button>
      </footer>
    </form>
  </aside>;
}
