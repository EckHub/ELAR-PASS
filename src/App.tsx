import { version as appVersion } from '../package.json';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  Archive, ChevronRight, CircleHelp, CodeXml, FolderLock, Gamepad2, Files, Keyboard, Palette,
  Grid2X2, Layers, LockKeyhole, Music2, Plus, RotateCcw, Search, Settings, ShieldCheck, Star, Trash2, Users,
} from 'lucide-react';
import brandLogo from './assets/elar-pass.svg?no-inline';
import type { Theme } from './data/appearance';
import { createAccount, demoAccounts } from './data/accounts';
import type { Account, AccountDraft } from './data/accounts';
import { categories, recommendedIds, searchText } from './data/platforms';
import { accountPlatforms, hydrateCatalog, serializeCatalog } from './data/vault';
import type { VaultData } from './data/vault';
import AccountDetails from './components/AccountDetails';
import AccountForm from './components/AccountForm';
import Catalog from './components/Catalog';
import DesktopSettings from './components/DesktopSettings';
import SecurityAnalysis from './components/SecurityAnalysis';
import PlatformMark from './components/PlatformMark';
import ProductPages from './components/ProductPages';
import { messages } from './i18n';
import type { Locale } from './i18n';

const management = [
  { id: 'vault', icon: FolderLock }, { id: 'catalog', icon: Grid2X2 }, { id: 'security', icon: ShieldCheck },
  { id: 'files', icon: Files }, { id: 'trash', icon: Trash2 },
] as const;
const preferences = [
  { id: 'general', icon: Settings }, { id: 'backup', icon: Archive },
  { id: 'appearance', icon: Palette }, { id: 'shortcuts', icon: Keyboard }, { id: 'about', icon: CircleHelp },
] as const;
const navigation = [...management, ...preferences];
type Page = (typeof navigation)[number]['id'] | 'discoverHub';
const filterIcons = { all: Layers, favorites: Star, games: Gamepad2, social: Users, development: CodeXml, music: Music2 };
type FormState = { platformId: string; original?: Account; origin: Page };

export default function App({ data, onSave, busy = false, localeOverride, onLocaleChange, onLock, onCopy,
  themeOverride, onThemeChange, recommendationsOverride, onRecommendations, revealAccount,
  settingsContent, backupContent, filesContent, privacy = false, onPrivacy, backupDue = false }: {
  data?: VaultData; onSave?: (data: VaultData) => Promise<boolean>; busy?: boolean;
  localeOverride?: Locale; onLocaleChange?: (locale: Locale) => void; onLock?: () => void;
  themeOverride?: Theme; onThemeChange?: (theme: Theme) => void;
  recommendationsOverride?: boolean; onRecommendations?: (enabled: boolean) => void;
  revealAccount?: { id: string };
  settingsContent?: ReactNode; backupContent?: ReactNode; filesContent?: ReactNode; onCopy?: (text: string) => Promise<void>;
  privacy?: boolean; onPrivacy?: (privacy: boolean) => Promise<boolean> | void; backupDue?: boolean;
} = {}) {
  const [demoLocale, setDemoLocale] = useState<Locale>('tr');
  const [demoTheme, setDemoTheme] = useState<Theme>('blueViolet');
  const theme = themeOverride ?? demoTheme;
  const setTheme = onThemeChange ?? setDemoTheme;
  const [demoRecommendations, setDemoRecommendations] = useState(true);
  const recommendations = recommendationsOverride ?? demoRecommendations;
  const setRecommendations = onRecommendations ?? setDemoRecommendations;
  const [skipped, setSkipped] = useState(false);
  const locale = localeOverride ?? demoLocale;
  const setLocale = onLocaleChange ?? setDemoLocale;
  const [page, setPage] = useState<Page>('vault');
  const [demo, setDemo] = useState<VaultData>({ accounts: demoAccounts, platforms: [], categories: [], trash: [] });
  const state = data ?? demo;
  const { accounts, categories: customCategories, trash } = state;
  const catalog = useMemo(() => hydrateCatalog(state.platforms), [state.platforms]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [form, setForm] = useState<FormState | null>(null);
  const lastRevealed = useRef<typeof revealAccount>(undefined);
  const searchInput = useRef<HTMLInputElement>(null);
  const [deletion, setDeletion] = useState<{ account: Account; permanent: boolean } | null>(null);
  const t = messages(locale);
  const platforms = useMemo(() => accountPlatforms(catalog, t.otherPlatform), [catalog, t.otherPlatform]);
  const workspace = useRef<HTMLElement>(null);
  const compactPage = page !== 'vault' && page !== 'catalog';
  const allCategories = [...categories.map(id => ({ id, name: t[id] })), ...customCategories];

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dataset.theme = theme;
  }, [locale, theme]);
  useEffect(() => {
    if (!revealAccount || form || lastRevealed.current === revealAccount) return;
    lastRevealed.current = revealAccount;
    setQuery(''); setFilter('all'); setSelectedId(revealAccount.id); setPage('vault');
  }, [revealAccount, form]);
  useEffect(() => {
    document.scrollingElement?.scrollTo?.(0, 0);
    workspace.current?.scrollTo?.(0, 0);
  }, [page]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return;
      if (event.key.toLowerCase() === 'l' && onLock) {
        event.preventDefault(); onLock();
      }
      if (event.key.toLowerCase() === 'k' && !form) {
        event.preventDefault(); setPage('vault');
        window.requestAnimationFrame(() => searchInput.current?.focus());
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [form, onLock]);

  const rows = useMemo(() => {
    const needle = searchText(query.trim());
    return accounts.flatMap(account => {
      const platform = platforms.find(item => item.id === account.platformId);
      if (!platform) return [];
      const matchesFilter = filter === 'all' || (filter === 'favorites' ? account.favorite : platform.category === filter);
      const matchesQuery = [platform.name, account.alias, account.username, account.email]
        .some(value => searchText(value).includes(needle));
      return matchesFilter && matchesQuery ? [{ account, platform }] : [];
    });
  }, [accounts, platforms, filter, query]);

  const groupedRows = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    if (!groupedRows.has(row.platform.id) || row.account.id === selectedId) groupedRows.set(row.platform.id, row);
  }
  const cards = [...groupedRows.values()];
  const selected = accounts.find(account => account.id === selectedId && groupedRows.has(account.platformId));
  useEffect(() => {
    if (selectedId && !selected) setSelectedId(null);
  }, [selectedId, selected]);

  function commit(patch: Partial<VaultData>, done?: () => void) {
    const next = { ...state, ...patch };
    if (onSave) return onSave(next).then(success => { if (success) done?.(); return success; });
    setDemo(next);
    done?.();
    return true;
  }

  function toggleFavorite(id: string) {
    if (busy) return;
    void commit({ accounts: accounts.map(item => item.id === id ? { ...item, favorite: !item.favorite } : item) });
  }

  function deleteAccount() {
    if (!deletion || busy) return;
    const id = deletion.account.id;
    const patch = deletion.permanent ? { trash: trash.filter(item => item.id !== id) }
      : { accounts: accounts.filter(item => item.id !== id), trash: [...trash, deletion.account] };
    void commit(patch, () => {
      if (selectedId === id) {
        setSelectedId(rows.find(row => row.account.id !== id && row.platform.id === deletion.account.platformId)?.account.id ?? null);
      }
      setDeletion(null);
    });
  }

  function restoreAccount(account: Account) {
    if (busy) return;
    void commit({ accounts: [...accounts, account], trash: trash.filter(item => item.id !== account.id) });
  }

  function duplicateAccount(account: Account) {
    if (busy) return;
    const copy = createAccount({ ...account, alias: `${account.alias || account.username || account.email} · ${t.copySuffix}` });
    void commit({ accounts: [...accounts, copy] }, () => { setSelectedId(copy.id); setQuery(''); setFilter('all'); });
  }

  const selectedPlatform = platforms.find(item => item.id === selected?.platformId);

  function openForm(platformId: string, original?: Account) {
    setForm({ platformId, original, origin: page });
    setPage('vault');
  }

  function saveAccount(draft: AccountDraft) {
    if (busy) return;
    const account = createAccount(draft, form?.original);
    const next = form?.original ? accounts.map(item => item.id === account.id ? account : item) : [...accounts, account];
    void commit({ accounts: next }, () => {
      if (!form?.original) setSelectedId(null);
      setQuery('');
      setFilter('all');
      setForm(null);
    });
  }

  const descriptions = {
    vault: t.vaultIntro, catalog: t.catalogInfo, security: t.securityInfo,
    files: t.filesInfo, backup: data ? t.backupSettings : t.backupInfo,
    general: t.generalHint, appearance: t.appearanceHint,
    shortcuts: t.globalHint, about: t.aboutInfo, trash: t.trashInfo, discoverHub: t.hubInfo,
  };
  const PageIcon = navigation.find(entry => entry.id === page)?.icon ?? CircleHelp;
  const showSuggestions = recommendations && !skipped;
  const suggestedPlatforms = (side: boolean) => <section
    className={`settings-card recommendations${side ? ' side-recommendations' : ''}`} aria-labelledby="recommended-title">
    <div className="recommendations-header">
      <h2 id="recommended-title">{t.recommended}</h2>
      <button type="button" className="secondary" aria-expanded={showSuggestions} aria-controls="recommended-platforms"
        onClick={() => { setSkipped(false); setRecommendations(!showSuggestions); }}>
        {showSuggestions ? t.hideRecommendations : t.showRecommendations}
      </button>
    </div>
    <div id="recommended-platforms" hidden={!showSuggestions}>
      <p>{side ? t.recommendPanelIntro : t.recommendIntro}</p>
      <div className="recommended-grid">
      {recommendedIds.map(id => {
        const platform = platforms.find(item => item.id === id)!;
        return <button type="button" className="secondary" key={id} onClick={() => openForm(id)}>
          <PlatformMark platform={platform} /><strong>{platform.name}</strong>
          <small><Plus size={12} />{!side && t.add}</small>
        </button>;
      })}
      </div>
      {!side && <div className="recommendation-actions"><button type="button" className="secondary"
        onClick={() => setSkipped(true)}>{t.skipNow}</button></div>}
    </div>
  </section>;

  return <div className="layout">
    <aside className="sidebar">
      <button className="brand" disabled={!!form} onClick={() => setPage('vault')}>
        <img className="brand-mark" src={brandLogo} alt="" width={44} height={44} />
        <span><strong>ELAR PASS</strong><small>ECKHUB</small></span>
      </button>
      <nav aria-label="ELAR PASS" className="grouped-navigation">
        {[{ title: t.management, items: management }, { title: t.settings, items: preferences }].map(group =>
          <section key={group.title} aria-label={group.title}>
            <h2>{group.title}</h2>
            {group.items.map(({ id, icon: Icon }) =>
          <button key={id} className={page === id ? 'nav-item active' : 'nav-item'} aria-current={page === id ? 'page' : undefined}
            disabled={!!form} onClick={() => setPage(id)}><Icon size={19} /><span>{id === 'about' ? t.aboutPage : t[id]}</span>
            {page === id && <ChevronRight size={15} />}</button>)}
          </section>)}
      </nav>
      <div className="sidebar-bottom">
        <button className={page === 'discoverHub' ? 'nav-item hub-link active' : 'nav-item hub-link'}
          aria-current={page === 'discoverHub' ? 'page' : undefined} aria-label={t.discoverHub} disabled={!!form} onClick={() => setPage('discoverHub')}>
          <span className="hub-text"><strong>ECKHUB</strong><small>{t.discoverHub}</small></span><ChevronRight size={14} />
        </button>
        <div className="version"><span />{t.version} v{appVersion}</div>
      </div>
    </aside>
    <main className={compactPage ? 'workspace compact-workspace' : 'workspace'} ref={workspace}>
      <header className={page === 'vault' ? 'hero vault-hero' : compactPage ? 'compact-page-heading' : 'hero'}>
        <div className="hero-inner">{page !== 'vault' && <div className="crumb"><PageIcon size={17} /></div>}
        <h1>{page === 'vault' ? t.vaultTitle : page === 'about' ? t.aboutPage : t[page]}</h1>
        {(!compactPage || page !== 'about' && page !== 'shortcuts' && page !== 'files') && <p>{descriptions[page]}</p>}</div>
        {onLock ? <button type="button" className="secondary" onClick={onLock}><LockKeyhole size={16} />{t.lockVault}</button>
          : <div className="local"><ShieldCheck size={16} />{t.local}</div>}
      </header>
      {page === 'vault' && !form && backupDue &&
        <button type="button" className="secondary backup-reminder" onClick={() => setPage('backup')}>{t.backupDue}</button>}
      {page === 'vault' ? <div className="vault-grid">
        <section className="vault-content" aria-label={t.accounts}>
          <div className="toolbar">
            <div className="section-title"><Layers size={24} aria-hidden="true" /><h2>{t.accounts}</h2><span aria-live="polite">{rows.length}</span></div>
            <label className="search"><Search size={19} /><input ref={searchInput} type="search" aria-label={t.search}
              placeholder={t.search} value={query} onChange={event => setQuery(event.target.value)} /></label>
            <button className="primary" disabled={!!form} onClick={() => openForm('')}><Plus size={19} />{t.add}</button>
          </div>
          <div className="filters">
            {[{ id: 'all', name: t.all }, { id: 'favorites', name: t.favorites },
              ...allCategories.filter(category => accounts.some(account =>
                platforms.find(platform => platform.id === account.platformId)?.category === category.id))].map(({ id, name }) => {
              const Icon = filterIcons[id as keyof typeof filterIcons] ?? Layers;
              return <button key={id} className={filter === id ? 'filter active' : 'filter'} aria-pressed={filter === id}
                onClick={() => { if (filter !== id) setSelectedId(null); setFilter(id); }}><Icon size={15} />{name}</button>;
            })}
          </div>
          {cards.length ? <div className="accounts">
            {cards.map(({ account, platform }) => {
              const isSelected = selected?.platformId === platform.id;
              const count = accounts.filter(item => item.platformId === platform.id).length;
              const caption = count === 1 ? t.savedAccount : t.savedAccounts.replace('{count}', String(count));
              const CategoryIcon = filterIcons[platform.category as keyof typeof filterIcons] ?? Layers;
              return <article key={platform.id} className={`account-card ${isSelected ? 'selected' : ''}`}>
              <button className="card-select" aria-pressed={isSelected} disabled={!!form}
                onClick={() => setSelectedId(isSelected ? null : account.id)}>
                <PlatformMark platform={platform} />
                <span className="card-text">
                  <strong>{platform.name}</strong><small>{caption}</small>
                  <span className="card-category"><CategoryIcon size={13} />{allCategories.find(item => item.id === platform.category)?.name ?? t.otherPlatform}</span>
                </span>
              </button>
            </article>;
            })}
          </div> : !accounts.length && !query && filter === 'all' && !form
            ? suggestedPlatforms(false) : <div className="empty"><Search size={22} /><p>{t.noAccounts}</p></div>}
          <p className="demo-notice"><LockKeyhole size={15} />{data ? t.encryptedLocal : t.demoNotice}</p>
        </section>
        {form ? <AccountForm key={form.original?.id ?? form.platformId} initial={form.original} initialPlatform={form.platformId}
          platforms={platforms} t={t} busy={busy} onSave={saveAccount} onCancel={() => { setPage(form.origin); setForm(null); }} />
        : !selected && accounts.length > 0 ? suggestedPlatforms(true)
        : <AccountDetails account={selected} platform={selectedPlatform} accounts={accounts} t={t} onFavorite={toggleFavorite}
          category={allCategories.find(item => item.id === selectedPlatform?.category)?.name}
          onEdit={account => openForm(account.platformId, account)}
          onRemove={account => setDeletion({ account, permanent: false })}
          onDuplicate={duplicateAccount} privacy={privacy}
          onCopy={onCopy} onSelect={setSelectedId} onClose={() => setSelectedId(null)} />}
      </div> : <section className={compactPage ? 'compact-subpage' : 'subpage'} aria-label={page === 'about' ? t.aboutPage : t[page]}>
        {page === 'catalog' && <Catalog platforms={[{ id: 'other', name: t.websiteTemplate, category: 'websites' }, ...catalog]}
          categories={allCategories} t={t} locale={locale} countAccounts={id => accounts.filter(account => account.platformId === id).length}
          onAccount={id => openForm(id)}
          busy={busy}
          onCategory={category => commit({ categories: [...customCategories, category] })}
          onPlatform={platform => commit({ platforms: serializeCatalog(catalog.some(item => item.id === platform.id)
            ? catalog.map(item => item.id === platform.id ? platform : item) : [...catalog, platform]) })} />}
        {page === 'general' && <div className="settings-grid">
          <DesktopSettings section="general" t={t} locale={locale} onLocale={setLocale} desktopEnabled={!!data}
            privacy={privacy} onPrivacy={onPrivacy ?? (() => {})} preferenceBusy={busy}
            recommendations={recommendations && !skipped}
            onRecommendations={enabled => { setSkipped(false); setRecommendations(enabled); }} />
          {settingsContent}</div>}
        {(page === 'appearance' || page === 'shortcuts') && <DesktopSettings section={page} t={t} locale={locale}
          onLocale={setLocale} privacy={privacy} onPrivacy={onPrivacy ?? (() => {})} preferenceBusy={busy} theme={theme} onTheme={setTheme} />}
        {(page === 'about' || page === 'discoverHub') && <ProductPages key={page} page={page} t={t} />}
        {page === 'security' && <SecurityAnalysis accounts={accounts} platforms={platforms} privacy={privacy} t={t} onSelect={id => {
          setFilter('all'); setQuery(''); setSelectedId(id); setPage('vault');
        }} />}
        {page === 'backup' && (backupContent ?? <p>{t.demoNotice}</p>)}
        {page === 'files' && (filesContent ?? <p>{t.filesInfo}</p>)}
        {page === 'trash' && (trash.length ? <div className="trash-list">
          {trash.map(account => <article className="settings-card trash-row" key={account.id}>
            <div><h2>{privacy ? '••••••' : account.alias || account.username || account.email}</h2>
              <p>{platforms.find(item => item.id === account.platformId)?.name}</p></div>
            <div className="dialog-actions">
              <button className="icon-button" aria-label={t.restoreAccount} title={t.restoreAccount} disabled={busy}
                onClick={() => restoreAccount(account)}><RotateCcw size={16} /></button>
              <button className="icon-button danger" aria-label={t.deleteForever} title={t.deleteForever} disabled={busy}
                onClick={() => setDeletion({ account, permanent: true })}><Trash2 size={16} /></button>
            </div>
          </article>)}
        </div> : <p className="empty">{t.trashEmpty}</p>)}
      </section>}
    </main>
    {deletion && <div className="confirm-overlay">
      <section className="secondary-panel account-form" role="alertdialog" aria-modal="true" aria-labelledby="delete-title">
        <h2 id="delete-title">{deletion.permanent ? t.deleteForever : t.deleteAccount}</h2>
        <p>{privacy ? '••••••' : deletion.account.alias || deletion.account.username || deletion.account.email}</p>
        <p>{deletion.permanent ? t.deleteForeverHint : t.moveToTrashHint}</p>
        <div className="dialog-actions">
          <button className="secondary" autoFocus disabled={busy} onClick={() => setDeletion(null)}>{t.cancel}</button>
          <button className="primary danger" disabled={busy} onClick={deleteAccount}>{deletion.permanent ? t.deleteForever : t.moveToTrash}</button>
        </div>
      </section>
    </div>}
  </div>;
}
