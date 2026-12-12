import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { ArrowDownToLine, ChevronLeft, ChevronRight, Copy, CopyPlus, ExternalLink, Eye, EyeOff, FileText, KeyRound, Layers, Pencil, Star, Trash2, X } from 'lucide-react';
import type { Account } from '../data/accounts';
import type { Platform } from '../data/platforms';
import type { Messages } from '../i18n';
import PlatformMark from './PlatformMark';
import { BrowserLink } from './ProductPages';
import { platformProfileLabel } from './AccountForm';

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

function DetailContent({ account, platform, t, onCopy, privacy, compact }: {
  account: Account; platform: Platform; t: Messages; onCopy?: (text: string) => Promise<void>; privacy: boolean; compact: boolean;
}) {
  const [tab, setTab] = useState<DetailTab>('credentials');
  const [showPassword, setShowPassword] = useState(false);
  const [showRecovery, setShowRecovery] = useState(false);
  useEffect(() => {
    const mask = () => { setShowPassword(false); setShowRecovery(false); };
    const onVisibility = () => { if (document.hidden) mask(); };
    window.addEventListener('blur', mask);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', mask);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
  const [feedback, setFeedback] = useState('');
  const tabList = useRef<HTMLDivElement>(null);
  const fieldLabels = platform.builtInId ? t.platformFields[platform.builtInId] : undefined;
  const profileLabel = platformProfileLabel(platform, t);
  const displayName = account.alias || (account.sample ? `${platform.name} · ${t.sample}` : account.username || account.email);
  const passwordLabel = account.sample ? fieldLabels?.password ?? t.demoPassword : t.password;
  const privateValue = (value: string) => value ? (privacy ? '••••••' : value) : '—';

  async function copy(value: string, label: string) {
    try {
      if (onCopy) await onCopy(value);
      else await navigator.clipboard.writeText(value);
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
        <DetailField label={t.accountName} actions={copyButton(displayName, t.accountName)}>{privateValue(displayName)}</DetailField>
        <DetailField label={fieldLabels?.login ?? t.username} actions={copyButton(account.username, t.username)}>{privateValue(account.username)}</DetailField>
        <DetailField label={passwordLabel} actions={account.password && <>
          {!privacy && <button type="button" className="icon-button" aria-label={showPassword ? t.hidePassword : t.showPassword}
            title={showPassword ? t.hidePassword : t.showPassword} onClick={() => setShowPassword(!showPassword)}>
            {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>}
          {copyButton(account.password, account.sample ? t.demoPassword : t.password)}
        </>}>
          {!account.password ? '—' : showPassword && !privacy ? <code>{account.password}</code>
            : <span aria-label={account.sample ? t.passwordHidden : t.hiddenPassword} className="password-mask">••••••••••••</span>}
        </DetailField>
        <DetailField label={t.linkedEmail} actions={copyButton(account.email, t.email)}>{privateValue(account.email)}</DetailField>
        {account.url && <DetailField label={t.accountLink} actions={copyButton(account.url, t.accountLink)}>{privateValue(account.url)}</DetailField>}
      </dl>
    </div>
    <div className="detail-content detail-notes" id="detail-content-notes" role="tabpanel" aria-labelledby="detail-tab-notes"
      tabIndex={0} hidden={tab !== 'notes'}>
      <p className="multiline-field">{account.notes ? privateValue(account.notes) : account.sample ? t.sampleNote : t.noNotes}</p>
      <p>{t.twoFactorNote}</p>
    </div>
    <div className="detail-content" id="detail-content-extraFields" role="tabpanel" aria-labelledby="detail-tab-extraFields"
      tabIndex={0} hidden={tab !== 'extraFields'}>
      <dl className="detail-fields">
        {profileLabel && <DetailField label={profileLabel} actions={copyButton(account.profile, profileLabel)}>
          {privateValue(account.profile)}
        </DetailField>}
        {platform.fields?.map(field => <DetailField key={field.id} label={field.label}
          actions={copyButton(account.fields[field.id] ?? '', field.label)}>{privateValue(account.fields[field.id] ?? '')}</DetailField>)}
        {account.recoveryCodes && <DetailField label={t.recoveryCodes} actions={<>
          {!privacy && <button type="button" className="icon-button" aria-label={showRecovery ? t.hideCodes : t.showCodes}
            onClick={() => setShowRecovery(current => !current)}>{showRecovery ? <EyeOff size={16} /> : <Eye size={16} />}</button>}
          {showRecovery && !privacy && copyButton(account.recoveryCodes, t.recoveryCodes)}
        </>}>{showRecovery && !privacy ? <span className="multiline-field">{account.recoveryCodes}</span> : '••••••••'}</DetailField>}
      </dl>
      {!profileLabel && !platform.fields?.length && !account.recoveryCodes && <p className="detail-empty">{t.noFields}</p>}
    </div>
    {!compact && <div className="detail-actions">
      {platform.download && <a className="primary" href={platform.download} target="_blank" rel="noopener noreferrer">
        <ArrowDownToLine size={17} />{t.downloadPlatform.replace('{platform}', platform.name)}
      </a>}
      {platform.site && (platform.builtInId
        ? <a className="secondary" href={platform.site} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} />{t.openSite}</a>
        : <BrowserLink address={platform.site} onError={() => setFeedback(t.linkError)}><ExternalLink size={16} />{t.openSite}</BrowserLink>)}
    </div>}
    <p className="detail-feedback" role="status">{feedback}</p>
  </>;
}

export default function AccountDetails({ account, platform, category, accounts, t, onFavorite, onSelect, onEdit, onRemove, onClose,
  onCopy, onDuplicate, privacy = false, compact = false }: {
  account?: Account; platform?: Platform; category?: string; accounts: Account[]; t: Messages;
  onFavorite?: (id: string) => void; onSelect: (id: string) => void; onEdit?: (account: Account) => void;
  onRemove?: (account: Account) => void; onCopy?: (text: string) => Promise<void>;
  onClose?: () => void;
  onDuplicate?: (account: Account) => void; privacy?: boolean; compact?: boolean;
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
      <div className="detail-header-actions"><div className="account-pager" role="group" aria-label={t.platformAccounts}>
        <button type="button" className="icon-button" aria-label={t.previousAccount} title={t.previousAccount}
          disabled={!previous} onClick={() => previous && onSelect(previous.id)}><ChevronLeft size={17} /></button>
        <span aria-live="polite" aria-atomic="true">{position + 1} / {siblings.length}</span>
        <button type="button" className="icon-button" aria-label={t.nextAccount} title={t.nextAccount}
          disabled={!next} onClick={() => next && onSelect(next.id)}><ChevronRight size={17} /></button>
      </div>
        {onClose && <button type="button" className="icon-button" aria-label={t.close} title={t.close} onClick={onClose}><X size={18} /></button>}
      </div>
    </header>
    <div className={`detail-cover ${platform.builtInId ?? 'custom-platform'}`}>
      <PlatformMark platform={platform} />
      <div className="detail-title">
        <h3>{platform.name}</h3>
        <p>{[privacy && account.alias ? '••••••' : account.alias || category, account.sample && t.sample].filter(Boolean).join(' · ')}</p>
        {account.alias && category && <span className="cover-category">{category}</span>}
      </div>
      {onFavorite && <button type="button" className={`icon-button ${account.favorite ? 'is-favorite' : ''}`}
        aria-label={account.favorite ? t.removeFavorite : t.addFavorite} aria-pressed={account.favorite}
        title={account.favorite ? t.removeFavorite : t.addFavorite} onClick={() => onFavorite(account.id)}><Star size={18} /></button>}
      {onEdit && <button type="button" className="icon-button" aria-label={t.editAccount} title={t.editAccount}
        onClick={() => onEdit(account)}><Pencil size={16} /></button>}
      {onRemove && <button type="button" className="icon-button" aria-label={t.deleteAccount} title={t.deleteAccount}
        onClick={() => onRemove(account)}><Trash2 size={16} /></button>}
    </div>
    <div className="detail-meta">
      <small>{t.lastUpdated} · {account.updatedAt ? new Date(account.updatedAt).toLocaleString(t.localeTag) : '—'}</small>
      {onDuplicate && <button type="button" className="secondary" onClick={() => onDuplicate(account)}>
        <CopyPlus size={15} />{t.duplicateAccount}
      </button>}
    </div>
    <DetailContent key={`${account.id}-${privacy}`} account={account} platform={platform} t={t} onCopy={onCopy} privacy={privacy} compact={compact} />
  </aside>;
}
