import { useEffect, useMemo, useState } from 'react';
import {
  Archive, ArrowDownUp, ChevronRight, CircleHelp, CodeXml, FolderLock, Gamepad2,
  Grid2X2, Layers, LockKeyhole, Music2, Plus, Search, Settings, ShieldCheck, Star, Users,
} from 'lucide-react';
import brandLogo from './assets/elar-pass.svg?no-inline';
import { createAccount, demoAccounts } from './data/accounts';
import type { Account, AccountDraft } from './data/accounts';
import { categories, platforms, searchText } from './data/platforms';
import type { CatalogCategory, Platform } from './data/platforms';
import AccountDetails from './components/AccountDetails';
import AccountForm from './components/AccountForm';
import Catalog from './components/Catalog';
import PlatformMark from './components/PlatformMark';
import { availableLocales, labels, messages } from './i18n';
import type { Locale } from './i18n';

const navigation = [
  { id: 'vault', icon: FolderLock }, { id: 'catalog', icon: Grid2X2 },
  { id: 'security', icon: ShieldCheck },
  { id: 'transfer', icon: ArrowDownUp }, { id: 'backup', icon: Archive },
  { id: 'settings', icon: Settings },
] as const;
type Page = (typeof navigation)[number]['id'] | 'about';
const filterIcons = { all: Layers, favorites: Star, games: Gamepad2, social: Users, development: CodeXml, music: Music2 };
type FormState = { platformId: string; original?: Account; origin: Page };

export default function App() {
  const [locale, setLocale] = useState<Locale>('tr');
  const [page, setPage] = useState<Page>('vault');
  const [accounts, setAccounts] = useState(demoAccounts);
  const [catalog, setCatalog] = useState(platforms);
  const [customCategories, setCustomCategories] = useState<CatalogCategory[]>([]);
  const [selectedId, setSelectedId] = useState(demoAccounts[0].id);
  const [panelAccountId, setPanelAccountId] = useState<string | null>(null);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [form, setForm] = useState<FormState | null>(null);
  const t = messages(locale);
  const allCategories = [...categories.map(id => ({ id, name: t[id] })), ...customCategories];

  useEffect(() => { document.documentElement.lang = locale; }, [locale]);

  const rows = useMemo(() => {
    const needle = searchText(query.trim());
    return accounts.flatMap(account => {
      const platform = catalog.find(item => item.id === account.platformId);
      if (!platform) return [];
      const matchesFilter = filter === 'all' || (filter === 'favorites' ? account.favorite : platform.category === filter);
      const matchesQuery = [platform.name, account.alias, account.username, account.email]
        .some(value => searchText(value).includes(needle));
      return matchesFilter && matchesQuery ? [{ account, platform }] : [];
    });
  }, [accounts, catalog, filter, query]);

  const groupedRows = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    if (!groupedRows.has(row.platform.id) || row.account.id === selectedId) groupedRows.set(row.platform.id, row);
  }
  const cards = [...groupedRows.values()];
  const visibleSelection = rows.find(row => row.account.id === selectedId)?.account ?? rows[0]?.account;
  const selected = accounts.find(account => account.id === panelAccountId && account.platformId === visibleSelection?.platformId)
    ?? visibleSelection;

  function toggleFavorite(id: string) {
    setAccounts(items => items.map(item => item.id === id ? { ...item, favorite: !item.favorite } : item));
    if (filter === 'favorites') setPanelAccountId(null);
  }

  const selectedPlatform = catalog.find(item => item.id === selected?.platformId);

  function openForm(platformId: string, original?: Account) {
    setForm({ platformId, original, origin: page });
    setPage('vault');
  }

  function saveAccount(draft: AccountDraft) {
    const account = createAccount(draft, form?.original);
    setAccounts(items => form?.original ? items.map(item => item.id === account.id ? account : item) : [...items, account]);
    setSelectedId(account.id);
    setPanelAccountId(null);
    setQuery('');
    setFilter('all');
    setForm(null);
  }

  const descriptions = {
    vault: t.vaultIntro, catalog: t.catalogInfo, security: t.securityInfo,
    transfer: t.transferInfo, backup: t.backupInfo, settings: t.settingsInfo, about: t.aboutInfo,
  };
  const PageIcon = navigation.find(entry => entry.id === page)?.icon ?? CircleHelp;

  return <div className="layout">
    <aside className="sidebar">
      <button className="brand" disabled={!!form} onClick={() => setPage('vault')}>
        <img className="brand-mark" src={brandLogo} alt="" width={44} height={44} />
        <span><strong>ELAR PASS</strong><small>ECKHUB</small></span>
      </button>
      <nav aria-label="ELAR PASS">
        {navigation.map(({ id, icon: Icon }) =>
          <button key={id} className={page === id ? 'nav-item active' : 'nav-item'} aria-current={page === id ? 'page' : undefined}
            disabled={!!form} onClick={() => setPage(id)}><Icon size={19} /><span>{t[id]}</span>{page === id && <ChevronRight size={15} />}</button>)}
      </nav>
      <div className="sidebar-bottom">
        <button className={page === 'about' ? 'nav-item active' : 'nav-item'} aria-current={page === 'about' ? 'page' : undefined}
          aria-label={t.about} disabled={!!form} onClick={() => setPage('about')}><span className="hub-mark" aria-hidden="true">E</span>
          <span className="hub-text"><strong>ECKHUB</strong><small>{t.about}</small></span><ChevronRight size={14} /></button>
        <div className="version"><span />{t.version} v0.1.0</div>
      </div>
    </aside>
    <main className="workspace">
      <header className={page === 'vault' ? 'hero vault-hero' : 'hero'}>
        <div className="hero-inner">{page !== 'vault' && <div className="crumb"><PageIcon size={17} />{t[page]}</div>}
        <h1>{page === 'vault' ? t.vaultTitle : t[page]}</h1>
        <p>{descriptions[page]}</p></div>
        <div className="local"><ShieldCheck size={16} />{t.local}</div>
      </header>
      {page === 'vault' ? <div className="vault-grid">
        <section className="vault-content" aria-label={t.accounts}>
          <div className="toolbar">
            <div className="section-title"><Layers size={24} aria-hidden="true" /><h2>{t.accounts}</h2><span aria-live="polite">{rows.length}</span></div>
            <label className="search"><Search size={19} /><input type="search" aria-label={t.search}
              placeholder={t.search} value={query} onChange={event => { setQuery(event.target.value); setPanelAccountId(null); }} /></label>
            <button className="primary" disabled={!!form} onClick={() => openForm(selectedPlatform?.id ?? catalog[0].id)}><Plus size={19} />{t.add}</button>
          </div>
          <div className="filters">
            {[{ id: 'all', name: t.all }, { id: 'favorites', name: t.favorites }, ...allCategories].map(({ id, name }) => {
              const Icon = filterIcons[id as keyof typeof filterIcons] ?? Layers;
              return <button key={id} className={filter === id ? 'filter active' : 'filter'} aria-pressed={filter === id}
                onClick={() => { setFilter(id); setPanelAccountId(null); }}><Icon size={15} />{name}</button>;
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
                onClick={() => { if (!isSelected) { setSelectedId(account.id); setPanelAccountId(null); } }}>
                <PlatformMark platform={platform} />
                <span className="card-text">
                  <strong>{platform.name}</strong><small>{caption}</small>
                  <span className="card-category"><CategoryIcon size={13} />{allCategories.find(item => item.id === platform.category)?.name}</span>
                </span>
              </button>
            </article>;
            })}
          </div> : <div className="empty"><Search size={22} /><p>{t.noAccounts}</p></div>}
          <p className="demo-notice"><LockKeyhole size={15} />{t.demoNotice}</p>
        </section>
        {form ? <AccountForm key={form.original?.id ?? form.platformId} initial={form.original} initialPlatform={form.platformId}
          platforms={catalog} t={t} onSave={saveAccount} onCancel={() => { setPage(form.origin); setForm(null); }} />
        : <AccountDetails account={selected} platform={selectedPlatform} accounts={accounts} t={t} onFavorite={toggleFavorite}
          category={allCategories.find(item => item.id === selectedPlatform?.category)?.name}
          onEdit={account => openForm(account.platformId, account)}
          onSelect={id => {
            if (rows.some(row => row.account.id === id)) {
              setSelectedId(id);
              setPanelAccountId(null);
            } else {
              setPanelAccountId(id);
            }
          }} />}
      </div> : <section className="subpage" aria-label={t[page]}>
        {page === 'catalog' && <Catalog platforms={catalog} categories={allCategories} t={t}
          onAccount={id => openForm(id)}
          onCategory={category => setCustomCategories(items => [...items, category])}
          onPlatform={platform => setCatalog(items => items.some(item => item.id === platform.id)
            ? items.map(item => item.id === platform.id ? platform : item) : [...items, platform])} />}
        {page === 'settings' && <div className="secondary-panel"><label>{t.language}
          <select value={locale} onChange={event => setLocale(event.target.value as Locale)}>
            {availableLocales.map(id => <option key={id} value={id}>{labels[id]}</option>)}
          </select>
        </label></div>}
        {page === 'about' && <div className="secondary-panel about"><Gamepad2 size={27} /><h2>ECKHUB</h2>
          <dl><div><dt>{t.version}</dt><dd>v0.1.0</dd></div><div><dt>{t.license}</dt><dd>GPL-3.0</dd></div></dl>
        </div>}
        {(['security', 'transfer', 'backup'] as Page[]).includes(page) && <div className="secondary-panel status-panel">
          <PageIcon size={28} /><p>{t.demoNotice}</p>
        </div>}
      </section>}
    </main>
  </div>;
}
