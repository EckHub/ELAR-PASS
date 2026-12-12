import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, Eye, EyeOff, KeyRound, LockKeyhole, Maximize2, Minimize2, Search, User, X } from 'lucide-react';
import AccountForm, { platformProfileLabel } from './AccountForm';
import { vaultError } from './VaultShell';
import { createAccount } from '../data/accounts';
import type { Account, AccountDraft } from '../data/accounts';
import { accountPlatforms, desktopAction, hydrateCatalog, vaultRequest } from '../data/vault';
import type { DesktopPrefs, DesktopStatus, VaultSession } from '../data/vault';
import { searchText } from '../data/platforms';
import type { Platform } from '../data/platforms';
import { themePreference } from '../data/appearance';
import { availableLocales, messages } from '../i18n';
import type { Locale, Messages } from '../i18n';
import PlatformMark from './PlatformMark';
import brandLogo from '../assets/elar-pass.svg?no-inline';

const emptyAccounts: Account[] = [];

export default function QuickWindow({ kind }: { kind: 'quick-add' | 'quick-find' }) {
  const [session, setSession] = useState<VaultSession | null>(null);
  const [locale, setLocale] = useState<Locale>('tr');
  const [theme, setTheme] = useState(themePreference());
  const [query, setQuery] = useState('');
  const [selections, setSelections] = useState<Record<string, string>>({});
  const [expanded, setExpanded] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState('');
  const blocked = useRef(false);
  const searchField = useRef<HTMLInputElement>(null);
  const formClose = useRef<(() => void) | null>(null);
  const selectionVersion = useRef(0);
  const savingRef = useRef(false);
  const t = messages(locale);

  useEffect(() => {
    let active = true;
    let dispose: (() => void) | undefined;
    let disposeUpdates: (() => void) | undefined;
    let disposePreferences: (() => void) | undefined;
    const clear = () => {
      blocked.current = true;
      setSession(null);
      setQuery('');
      setSelections({});
      setExpanded('');
      selectionVersion.current++;
      setCopied('');
      setError('locked');
    };
    const refresh = () => void vaultRequest<VaultSession>(kind === 'quick-add' ? 'quickAddContext' : 'current').then(next => {
      if (active && !blocked.current) setSession(current => !current || next.revision >= current.revision ? next : current);
    }).catch(reason => {
      if (active) {
        clear();
        setError(reason);
      }
    });
    const applyPrefs = (prefs: DesktopPrefs) => {
      const savedLocale = availableLocales.find(item => item === prefs.locale);
      if (savedLocale) setLocale(savedLocale);
      setTheme(themePreference(prefs.theme));
    };
    void desktopAction<DesktopStatus>('status').then(({ prefs }) => { if (active) applyPrefs(prefs); }).catch(() => {});
    void listen<DesktopPrefs>('desktop-preferences', ({ payload }) => { if (active) applyPrefs(payload); })
      .then(unlisten => { if (active) disposePreferences = unlisten; else unlisten(); }).catch(() => {});
    void listen('vault-locked', clear).then(unlisten => {
      if (active) { dispose = unlisten; refresh(); } else unlisten();
    }).catch(() => { if (active) setError('unavailable'); });
    void listen('vault-updated', refresh).then(unlisten => {
      if (active) disposeUpdates = unlisten; else unlisten();
    }).catch(() => {});
    return () => { active = false; dispose?.(); disposeUpdates?.(); disposePreferences?.(); };
  }, [kind]);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dataset.theme = theme;
  }, [locale, theme]);

  useEffect(() => {
    function conceal() { selectionVersion.current++; setExpanded(''); setCopied(''); }
    const onVisibility = () => { if (document.hidden) conceal(); };
    window.addEventListener('blur', conceal);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', conceal);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const token = session?.token;
  useEffect(() => {
    if (!token) return;
    let lastTouch = -Infinity;
    const touch = () => {
      const now = performance.now();
      if (now - lastTouch < 1000 || blocked.current) return;
      lastTouch = now;
      void vaultRequest('touch', { token }).catch(reason => {
        if (reason === 'locked') {
          blocked.current = true;
          setSession(null);
          setQuery('');
          setSelections({});
          setExpanded('');
          setError('locked');
        }
      });
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.shiftKey || event.metaKey || !event.ctrlKey) return;
      if (event.key.toLowerCase() === 'l') {
        event.preventDefault();
        void vaultRequest('lock').catch(setError);
      }
      if (event.key.toLowerCase() === 'k' && kind === 'quick-find') {
        event.preventDefault();
        searchField.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    const activityEvents = ['keydown', 'pointerdown', 'input', 'wheel'];
    activityEvents.forEach(type => window.addEventListener(type, touch));
    return () => {
      window.removeEventListener('keydown', onKey);
      activityEvents.forEach(type => window.removeEventListener(type, touch));
    };
  }, [token, kind]);

  const close = () => void desktopAction('closeQuick').catch(setError);
  const savedPlatforms = session?.state.platforms;
  const platforms = useMemo(() => accountPlatforms(hydrateCatalog(savedPlatforms ?? []), t.otherPlatform),
    [savedPlatforms, t.otherPlatform]);
  const accounts = session?.state.accounts ?? emptyAccounts;
  const privacy = !!session?.settings.privacy;
  const needle = searchText(query.trim());
  const platformById = useMemo(() => new Map(platforms.map(platform => [platform.id, platform])), [platforms]);
  const groups = useMemo(() => {
    const groups = new Map<string, Account[]>();
    for (const account of accounts) {
    const platform = platformById.get(account.platformId);
    if (!platform) continue;
    const terms = privacy ? [platform.name] : [platform.name, account.alias, account.username, account.email];
    if (!terms.some(term => searchText(term).includes(needle))) continue;
    const group = groups.get(platform.id);
    if (group) group.push(account);
    else groups.set(platform.id, [account]);
    }
    return groups;
  }, [accounts, needle, platformById, privacy]);

  function select(platformId: string, id: string) {
    selectionVersion.current++;
    setSelections(current => ({ ...current, [platformId]: id }));
    setExpanded('');
    setCopied('');
  }

  async function copy(text: string, id: string) {
    if (!session || blocked.current) return;
    const version = selectionVersion.current;
    try {
      await invoke<void>('vault_copy', { token: session.token, text });
      if (!blocked.current && version === selectionVersion.current) setCopied(id);
    } catch (reason) { setError(reason); }
  }

  function save(draft: AccountDraft) {
    if (!session || blocked.current || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    void vaultRequest('quickCreate', { token: session.token, revision: session.revision, account: createAccount(draft) }).then(close)
      .catch(setError).finally(() => { savingRef.current = false; setSaving(false); });
  }

  function view(id?: string) {
    if (!session || blocked.current) return;
    setExpanded('');
    void desktopAction('viewAccount', id ? { accountId: id } : {}).catch(setError);
  }

  return <main className={`quick-window ${kind}`} onKeyDown={event => {
    if (kind !== 'quick-find' || event.key !== 'Escape') return;
    if (expanded) setExpanded('');
    else close();
  }}>
    <header className="panel-header"><img src={brandLogo} alt="" width={22} height={22} /><strong>ELAR PASS</strong>
      <button className="icon-button" aria-label={t.closeQuick} type="button" onClick={() => {
        if (formClose.current) formClose.current(); else close();
      }}><X size={18} /></button>
    </header>
    {error != null && <p role="alert">{vaultError(error, t)}</p>}
    {!session && error == null && <p role="status">{t.vaultLoading}</p>}
    {session && (kind === 'quick-add'
      ? <AccountForm initialPlatform="" platforms={platforms} t={t} compact busy={saving} onSave={save} onCancel={close} closeRef={formClose} />
      : <>
        <div className="quick-heading"><h1>{t.quickFind}</h1><small><LockKeyhole size={13} />{t.vaultOpen}</small></div>
        <label className="search"><Search size={18} /><input ref={searchField} value={query}
          aria-label={t.search} placeholder={t.search} autoFocus
          onChange={event => { selectionVersion.current++; setSelections({}); setExpanded(''); setCopied(''); setQuery(event.target.value); }}
          onKeyDown={event => {
            if (!['ArrowDown', 'ArrowUp'].includes(event.key) || !groups.size) return;
            event.preventDefault();
            const group = [...groups.values()][event.key === 'ArrowDown' ? 0 : groups.size - 1];
            document.getElementById(`quick-card-${group[0].platformId}`)?.focus();
          }} /></label>
        <div className="quick-results">
          {groups.size ? [...groups].map(([id, group], index, list) => {
            const platform = platformById.get(id)!;
            const position = Math.max(0, group.findIndex(item => item.id === selections[id]));
            const account = group[position];
            const isExpanded = expanded === account.id;
            const handle = privacy ? '••••••' : [account.username || account.email, account.alias].filter(Boolean).join(' · ');
            return <article className="quick-card" key={id} id={`quick-card-${id}`} tabIndex={-1} aria-label={platform.name} onKeyDown={event => {
              if (event.target !== event.currentTarget) return;
              if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                const item = group[position + (event.key === 'ArrowLeft' ? -1 : 1)];
                if (item) select(id, item.id);
              } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                const next = list[index + (event.key === 'ArrowUp' ? -1 : 1)]?.[0];
                if (next) document.getElementById(`quick-card-${next}`)?.focus();
                else if (event.key === 'ArrowUp') searchField.current?.focus();
              } else return;
              event.preventDefault();
            }}>
              <div className="quick-card-heading">
                <PlatformMark platform={platform} /><div><strong>{platform.name}</strong>{handle && <small>{handle}</small>}</div>
                <button type="button" className="icon-button" aria-label={isExpanded ? t.collapse : t.expand}
                  aria-expanded={isExpanded} onClick={() => setExpanded(isExpanded ? '' : account.id)}>
                  {isExpanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                </button>
              </div>
              {group.length > 1 && <div className="account-pager">
                <button type="button" className="icon-button" aria-label={t.previousAccount} disabled={position === 0}
                  onClick={() => select(id, group[position - 1].id)}><ChevronLeft size={15} /></button>
                <small aria-live="polite">{position + 1} / {group.length}</small>
                <button type="button" className="icon-button" aria-label={t.nextAccount} disabled={position === group.length - 1}
                  onClick={() => select(id, group[position + 1].id)}><ChevronRight size={15} /></button>
              </div>}
              {isExpanded && <QuickDetails key={`${account.id}-${privacy}-${session.revision}`} account={account}
                platform={platform} privacy={privacy} t={t} view={() => view(account.id)} />}
              <div className="quick-copy-bar">
                <button type="button" className="secondary" aria-label={t.quickCopyUser} disabled={!account.username && !account.email}
                  onClick={() => void copy(account.username || account.email, account.id)}><User size={14} />{t.username}</button>
                <button type="button" className="secondary" aria-label={`${t.copy} · ${t.password}`} disabled={!account.password}
                  onClick={() => void copy(account.password, account.id)}><KeyRound size={14} />{t.password}</button>
              </div>
              {copied === account.id && <small role="status">{t.copied}</small>}
            </article>;
          }) : <p>{t.noAccounts}</p>}
        </div>
        <footer className="quick-footer"><small><LockKeyhole size={13} />{t.secureCopy}</small>
          <button type="button" className="icon-button" onClick={() => view()}>{t.openVault}<ExternalLink size={13} /></button>
        </footer>
      </>)}
  </main>;
}

function QuickDetails({ account, platform, t, privacy, view }: {
  account: Account; platform: Platform; t: Messages; privacy: boolean; view: () => void;
}) {
  const [password, setPassword] = useState(false);
  const [codes, setCodes] = useState(false);
  const labels = new Map(platform.fields?.map(field => [field.id, field.label]));
  const rows = [[t.username, account.username], [t.email, account.email], [t.accountLink, account.url],
    [t.accountLabel, account.alias], [t.notes, account.notes], [platformProfileLabel(platform, t) ?? t.profileName, account.profile],
    ...Object.entries(account.fields).map(([id, value]) => [labels.get(id) ?? t.extraFields, value])];
  const secretRows = [
    { label: t.password, value: account.password, shown: password, setShown: setPassword, hide: t.hidePassword, show: t.showPassword },
    { label: t.recoveryCodes, value: account.recoveryCodes, shown: codes, setShown: setCodes, hide: t.hideCodes, show: t.showCodes },
  ];
  return <section className="quick-details" aria-label={t.details}>
    <dl>
      {rows.map(([label, value], index) => value && <div key={index}><dt>{label}</dt><dd>{privacy ? '••••••' : value}</dd></div>)}
      {secretRows.map(row => row.value && <div key={row.label}><dt>{row.label}</dt>
        <dd>{row.shown && !privacy ? row.value : '••••••••'}
          {!privacy && <button type="button" className="icon-button" aria-label={row.shown ? row.hide : row.show}
            aria-pressed={row.shown} onClick={() => row.setShown(!row.shown)}>{row.shown ? <EyeOff size={14} /> : <Eye size={14} />}</button>}
        </dd>
      </div>)}
      {!!account.updatedAt && <div><dt>{t.lastUpdated}</dt><dd>{new Date(account.updatedAt).toLocaleString(t.localeTag)}</dd></div>}
    </dl>
    <button type="button" className="secondary" onClick={view}>{t.viewInVault}<ExternalLink size={14} /></button>
  </section>;
}
