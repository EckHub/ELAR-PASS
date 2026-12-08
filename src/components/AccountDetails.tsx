import { useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { ArrowDownToLine, ChevronLeft, ChevronRight, Copy, ExternalLink, Eye, EyeOff, FileText, KeyRound, Layers, Pencil, Star } from 'lucide-react';
import type { Account } from '../data/accounts';
import type { Platform } from '../data/platforms';
import type { Messages } from '../i18n';
import PlatformMark from './PlatformMark';

const tabs = [
  { id: 'credentials', icon: KeyRound },
  { id: 'notes', icon: FileText },
  { id: 'extraFields', icon: Layers },
] as const;
type DetailTab = (typeof tabs)[number]['id'];

function DetailField({ label, children, actions }: { label: string; children: ReactNode; actions: ReactNode }) {
  return <div className="detail-field">
    <dt>{label}</dt>
    <dd><span className="field-value">{children}</span><span className="field-actions">{actions}</span></dd>
  </div>;
}

function DetailContent({ account, platform, t }: { account: Account; platform: Platform; t: Messages }) {
  const [tab, setTab] = useState<DetailTab>('credentials');
  const [showPassword, setShowPassword] = useState(false);
  const [showRecovery, setShowRecovery] = useState(false);
  const [feedback, setFeedback] = useState('');
  const tabList = useRef<HTMLDivElement>(null);
  const fieldLabels = platform.builtInId ? t.platformFields[platform.builtInId] : undefined;
  const displayName = account.alias || (account.sample ? `${platform.name} · ${t.sample}` : account.username || account.email);
  const passwordLabel = account.sample ? fieldLabels?.password ?? t.demoPassword : t.password;

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback(`${label} · ${t.copied}`);
    } catch {
      setFeedback(t.copyError);
    }
  }

  function copyButton(value: string, label: string) {
    if (!value) return null;
    const description = `${t.copy} · ${label}`;
    return <button type="button" className="icon-button" aria-label={description} title={description}
      onClick={() => void copy(value, label)}><Copy size={16} /></button>;
  }

  function navigateTabs(event: KeyboardEvent<HTMLButtonElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const index = tabs.findIndex(item => item.id === tab);
    const offset = event.key === 'ArrowLeft' ? -1 : 1;
    const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
      : (index + offset + tabs.length) % tabs.length;
    const next = tabs[nextIndex].id;
    setTab(next);
    tabList.current?.querySelector<HTMLButtonElement>(`#detail-tab-${next}`)?.focus();
  }

  return <>
    <div className="detail-tabs" ref={tabList} role="tablist" aria-label={t.details}>
      {tabs.map(({ id, icon: Icon }) => <button key={id} id={`detail-tab-${id}`} type="button" role="tab"
        aria-selected={tab === id} aria-controls={`detail-content-${id}`} tabIndex={tab === id ? 0 : -1}
        onClick={() => setTab(id)} onKeyDown={navigateTabs}><Icon size={15} />{t[id]}</button>)}
    </div>
    <div className="detail-content" id="detail-content-credentials" role="tabpanel" aria-labelledby="detail-tab-credentials"
      tabIndex={0} hidden={tab !== 'credentials'}>
      <dl className="detail-fields">
        <DetailField label={t.accountName} actions={copyButton(displayName, t.accountName)}>{displayName}</DetailField>
        <DetailField label={fieldLabels?.login ?? t.username} actions={copyButton(account.username, t.username)}>{account.username || '—'}</DetailField>
        <DetailField label={passwordLabel} actions={account.password && <>
          <button type="button" className="icon-button" aria-label={showPassword ? t.hidePassword : t.showPassword}
            title={showPassword ? t.hidePassword : t.showPassword} onClick={() => setShowPassword(!showPassword)}>
            {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
          {copyButton(account.password, account.sample ? t.demoPassword : t.password)}
        </>}>
          {!account.password ? '—' : showPassword ? <code>{account.password}</code>
            : <span aria-label={account.sample ? t.passwordHidden : t.hiddenPassword} className="password-mask">••••••••••••</span>}
        </DetailField>
        <DetailField label={t.linkedEmail} actions={copyButton(account.email, t.email)}>{account.email || '—'}</DetailField>
      </dl>
    </div>
    <div className="detail-content detail-notes" id="detail-content-notes" role="tabpanel" aria-labelledby="detail-tab-notes"
      tabIndex={0} hidden={tab !== 'notes'}>
      <p className="multiline-field">{account.notes || (account.sample ? t.sampleNote : t.noNotes)}</p>
      <p>{t.twoFactorNote}</p>
    </div>
    <div className="detail-content" id="detail-content-extraFields" role="tabpanel" aria-labelledby="detail-tab-extraFields"
      tabIndex={0} hidden={tab !== 'extraFields'}>
      <dl className="detail-fields">
        {fieldLabels && <DetailField label={fieldLabels.profile} actions={copyButton(account.profile, fieldLabels.profile)}>
          {account.profile || '—'}
        </DetailField>}
        {platform.fields?.map(field => <DetailField key={field.id} label={field.label}
          actions={copyButton(account.fields[field.id] ?? '', field.label)}>{account.fields[field.id] || '—'}</DetailField>)}
        {account.recoveryCodes && <DetailField label={t.recoveryCodes} actions={<>
          <button type="button" className="icon-button" aria-label={showRecovery ? t.hideCodes : t.showCodes}
            onClick={() => setShowRecovery(current => !current)}>{showRecovery ? <EyeOff size={16} /> : <Eye size={16} />}</button>
          {showRecovery && copyButton(account.recoveryCodes, t.recoveryCodes)}
        </>}>{showRecovery ? <span className="multiline-field">{account.recoveryCodes}</span> : '••••••••'}</DetailField>}
      </dl>
      {!fieldLabels && !platform.fields?.length && !account.recoveryCodes && <p className="detail-empty">{t.noFields}</p>}
    </div>
    <div className="detail-actions">
      {platform.download && <a className="primary" href={platform.download} target="_blank" rel="noopener noreferrer">
        <ArrowDownToLine size={17} />{t.downloadPlatform.replace('{platform}', platform.name)}
      </a>}
      {platform.site && <a className="secondary" href={platform.site} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} />{t.openSite}</a>}
    </div>
    <p className="detail-feedback" role="status">{feedback}</p>
  </>;
}

export default function AccountDetails({ account, platform, category, accounts, t, onFavorite, onSelect, onEdit }: {
  account?: Account; platform?: Platform; category?: string; accounts: Account[]; t: Messages;
  onFavorite: (id: string) => void; onSelect: (id: string) => void; onEdit: (account: Account) => void;
}) {
  if (!account || !platform) return <aside className="detail-panel" aria-label={t.details}>
    <header className="panel-header"><h2>{t.details}</h2></header>
    <p className="detail-empty">{t.chooseAccount}</p>
  </aside>;

  const siblings = accounts.filter(item => item.platformId === account.platformId);
  const position = siblings.findIndex(item => item.id === account.id);
  const previous = siblings[position - 1];
  const next = siblings[position + 1];

  return <aside className="detail-panel" aria-label={t.details}>
    <header className="panel-header">
      <h2>{t.details}</h2>
      <div className="account-pager" role="group" aria-label={t.platformAccounts}>
        <button type="button" className="icon-button" aria-label={t.previousAccount} title={t.previousAccount}
          disabled={!previous} onClick={() => previous && onSelect(previous.id)}><ChevronLeft size={17} /></button>
        <span aria-live="polite" aria-atomic="true">{position + 1} / {siblings.length}</span>
        <button type="button" className="icon-button" aria-label={t.nextAccount} title={t.nextAccount}
          disabled={!next} onClick={() => next && onSelect(next.id)}><ChevronRight size={17} /></button>
      </div>
    </header>
    <div className={`detail-cover ${platform.builtInId ?? 'custom-platform'}`}>
      <PlatformMark platform={platform} />
      <div className="detail-title">
        <h3>{platform.name}</h3>
        <p>{[account.alias || category, account.sample && t.sample].filter(Boolean).join(' · ')}</p>
        {account.alias && category && <span className="cover-category">{category}</span>}
      </div>
      <button type="button" className={`icon-button ${account.favorite ? 'is-favorite' : ''}`}
        aria-label={account.favorite ? t.removeFavorite : t.addFavorite} aria-pressed={account.favorite}
        title={account.favorite ? t.removeFavorite : t.addFavorite} onClick={() => onFavorite(account.id)}><Star size={18} /></button>
      <button type="button" className="icon-button" aria-label={t.editAccount} title={t.editAccount}
        onClick={() => onEdit(account)}><Pencil size={16} /></button>
    </div>
    <DetailContent key={account.id} account={account} platform={platform} t={t} />
  </aside>;
}
