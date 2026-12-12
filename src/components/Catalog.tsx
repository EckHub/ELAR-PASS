import { useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowRight, Plus, Search, Settings2, X } from 'lucide-react';
import { iconColors, iconNames, platformIds, popularity, searchText, websiteAddress } from '../data/platforms';
import type { CatalogCategory, Platform, PlatformIcon } from '../data/platforms';
import { rasterIcon } from '../data/platform-icon';
import { desktopAction } from '../data/vault';
import type { Locale, Messages } from '../i18n';
import PlatformMark, { presetIcons } from './PlatformMark';

const sortModes = ['popular', 'ascending', 'descending', 'category'] as const;

export default function Catalog({ platforms, categories, t, locale, busy, countAccounts, onAccount, onCategory, onPlatform }: {
  platforms: Platform[]; categories: CatalogCategory[]; t: Messages; locale: Locale;
  countAccounts: (id: string) => number;
  busy: boolean; onAccount: (id: string) => void; onCategory: (category: CatalogCategory) => boolean | Promise<boolean>;
  onPlatform: (platform: Platform) => boolean | Promise<boolean>;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState<typeof sortModes[number]>('popular');
  const [editor, setEditor] = useState<'category' | 'platform' | Platform | null>(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [site, setSite] = useState('');
  const [draftCategory, setDraftCategory] = useState('websites');
  const [icon, setIcon] = useState<PlatformIcon>();
  const [loadingIcon, setLoadingIcon] = useState(false);
  const [formVersion, setFormVersion] = useState(0);
  const [limit, setLimit] = useState(36);
  const needle = searchText(query.trim());
  const compare = new Intl.Collator(locale, { sensitivity: 'base', numeric: true }).compare;
  const categoryNames = new Map(categories.map(item => [item.id, item.name]));
  const shown = platforms.filter(platform => (!category || platform.category === category)
    && searchText(platform.name).includes(needle)).sort((a, b) => {
    const byName = compare(a.name, b.name) || compare(a.id, b.id);
    switch (sort) {
      case 'ascending': return byName;
      case 'descending': return -byName;
      case 'category': return compare(categoryNames.get(a.category) ?? '', categoryNames.get(b.category) ?? '') || byName;
      case 'popular': return (popularity.get(a.id) ?? popularity.size) - (popularity.get(b.id) ?? popularity.size) || byName;
    }
  });
  const customEditor = editor === 'platform' || !!editor && typeof editor === 'object' && !platformIds.has(editor.id);
  const previewCount = editor && typeof editor === 'object' ? countAccounts(editor.id) : 0;
  const previewCaption = previewCount === 0 ? t.zeroAccounts
    : previewCount === 1 ? t.savedAccount : t.savedAccounts.replace('{count}', String(previewCount));

  function open(next: typeof editor) {
    setError('');
    setEditor(next);
    setName(typeof next === 'object' && next ? next.name : '');
    setSite(typeof next === 'object' && next ? next.site ?? '' : '');
    setDraftCategory(typeof next === 'object' && next ? next.category : category || 'websites');
    setIcon(typeof next === 'object' && next ? next.icon : undefined);
    setFormVersion(value => value + 1);
  }

  async function loadIcon(read: () => Promise<Blob>, failure: string) {
    setLoadingIcon(true);
    setError('');
    try { setIcon(await rasterIcon(await read())); }
    catch { setError(failure); }
    finally { setLoadingIcon(false); }
  }

  function chooseIcon(next: typeof iconNames[number], color = icon?.kind === 'preset' ? icon.color : iconColors[0]) {
    setIcon({ kind: 'preset', name: next, color });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || busy || loadingIcon) return;
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name') ?? '').trim();
    if (editor === 'category' || customEditor) {
      if (!name) { setError(t.nameRequired); return; }
      const existing = editor === 'category' ? categories : platforms;
      if (existing.some(item => item.id !== (typeof editor === 'object' ? editor.id : undefined)
        && searchText(item.name) === searchText(name))) {
        setError(t.duplicateName);
        return;
      }
    }
    let result: boolean | Promise<boolean>;
    if (editor === 'category') {
      result = onCategory({ id: crypto.randomUUID(), name });
    } else {
      const fields = typeof editor === 'object' ? [...(editor.fields ?? [])] : [];
      for (const line of String(form.get('fieldNames') ?? '').split(/\r?\n/)) {
        const label = line.trim();
        if (label && !fields.some(field => searchText(field.label) === searchText(label))) {
          fields.push({ id: crypto.randomUUID(), label });
        }
      }
      if (!customEditor && typeof editor === 'object' && fields.length === (editor.fields?.length ?? 0)) {
        setError(t.fieldRequired);
        return;
      }
      const address = site.trim() ? websiteAddress(site) : undefined;
      if (customEditor && site.trim() && !address) { setError(t.websiteError); return; }
      result = onPlatform(customEditor
        ? { id: typeof editor === 'object' ? editor.id : crypto.randomUUID(), name, category: draftCategory, fields, icon, site: address }
        : { ...(editor as Platform), fields });
    }
    const finish = (saved: boolean) => {
      if (!saved) return;
      open(null);
      setQuery(customEditor ? name : '');
      setCategory('');
      setLimit(36);
    };
    if (typeof result === 'boolean') finish(result);
    else void result.then(finish);
  }

  return <>
    <div className="catalog-toolbar toolbar">
      <label className="search"><Search size={19} /><input type="search" aria-label={t.catalogSearch}
        placeholder={t.catalogSearch} value={query} onChange={event => { setQuery(event.target.value); setLimit(36); }} /></label>
      <select aria-label={t.catalogFilter} value={category} onChange={event => { setCategory(event.target.value); setLimit(36); }}>
        <option value="">{t.allCategories}</option>
        {categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
      <select aria-label={t.catalogSort} value={sort} onChange={event => {
        const next = sortModes.find(item => item === event.target.value);
        if (next) { setSort(next); setLimit(36); }
      }}>
        <option value="popular">{t.sortPopular}</option>
        <option value="ascending">A–Z</option>
        <option value="descending">Z–A</option>
        <option value="category">{t.sortCategory}</option>
      </select>
      <button type="button" className="secondary" onClick={() => open('category')}><Plus size={16} />{t.addCategory}</button>
      <button type="button" className="primary" onClick={() => open('platform')}><Plus size={16} />{t.addPlatform}</button>
    </div>
    {editor && <form key={formVersion} className="secondary-panel catalog-editor" onSubmit={submit}>
      <header className="panel-header">
        <h2>{editor === 'category' ? t.addCategory : editor === 'platform' ? t.addPlatform
          : customEditor ? t.editPlatform : `${editor.name} · ${t.extraFields}`}</h2>
        <button type="button" className="icon-button" disabled={loadingIcon || busy} aria-label={t.close} onClick={() => open(null)}><X size={16} /></button>
      </header>
      {customEditor && <fieldset className="icon-editor" disabled={loadingIcon || busy}>
        <legend>{t.platformIcon}</legend>
        <div className="icon-editor-top">
          <PlatformMark platform={{ id: '', name, category: draftCategory, icon }} />
          <label className="secondary">{t.iconFile}
            <input className="sr-only" type="file" accept=".png,.jpg,.jpeg,.webp,.ico" onChange={event => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void loadIcon(() => Promise.resolve(file), t.iconError);
            }} />
          </label>
          <button type="button" className="secondary" disabled={!site.trim()} onClick={() => {
            const address = websiteAddress(site);
            if (!address) { setError(t.websiteError); return; }
            void loadIcon(async () => new Blob([new Uint8Array(await desktopAction<number[]>('favicon', { address }))]), t.faviconError);
          }}>{t.fetchIcon}</button>
          {icon && <button type="button" className="secondary" onClick={() => setIcon(undefined)}>{t.removeIcon}</button>}
        </div>
        <p>{t.presets}</p>
        <div className="icon-choices">
          {iconNames.map(item => {
            const Icon = presetIcons[item];
            return <button key={item} type="button" className="icon-button" aria-label={t.iconLabels[item]}
              aria-pressed={icon?.kind === 'preset' && icon.name === item} onClick={() => chooseIcon(item)}><Icon size={16} /></button>;
          })}
        </div>
        <p>{t.iconColor}</p>
        <div className="icon-choices">
          {iconColors.map(color => <button key={color} type="button" className="icon-swatch" aria-label={`${t.iconColor} ${color}`}
            aria-pressed={icon?.kind === 'preset' && icon.color === color} style={{ backgroundColor: color }}
            onClick={() => chooseIcon(icon?.kind === 'preset' ? icon.name : 'website', color)} />)}
        </div>
      </fieldset>}
      {(editor === 'category' || customEditor) && <label>{editor === 'category' ? t.categoryName : t.platformName}
        <input name="name" value={name} onChange={event => setName(event.target.value)} required maxLength={54} autoFocus />
      </label>}
      {customEditor && <><label>{t.categoryName}
        <select name="category" value={draftCategory} onChange={event => setDraftCategory(event.target.value)}>
          {categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <label>{t.website}<input value={site} maxLength={2048} placeholder="example.com" onChange={event => setSite(event.target.value)} /></label></>}
      {editor !== 'category' && <label>{t.fieldNames}
        <textarea name="fieldNames" rows={3} maxLength={480} placeholder={t.fieldNamesHint} autoFocus={typeof editor === 'object'} />
      </label>}
      {customEditor && <div className="platform-preview">
        <p>{t.cardPreview}</p>
        <div className="account-card"><div className="card-select">
          <PlatformMark platform={{ id: '', name, category: draftCategory, icon }} />
          <span className="card-text"><strong>{name || t.platformName}</strong>
            <small>{categories.find(item => item.id === draftCategory)?.name} · {previewCaption}</small></span>
        </div></div>
      </div>}
      {error && <p role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="secondary" disabled={loadingIcon || busy} onClick={() => customEditor ? open(editor) : open(null)}>
          {customEditor ? t.reset : t.cancel}
        </button>
        <button type="submit" className="primary" disabled={busy || loadingIcon}>{t.save}</button>
      </div>
    </form>}
    {shown.length ? <div className="accounts">
      {shown.slice(0, limit).map(platform => <article key={platform.id} className="account-card catalog-card">
        <button className="card-select" onClick={() => onAccount(platform.id)}>
          <PlatformMark platform={platform} />
          <span className="card-text"><strong>{platform.name}</strong><small>{categories.find(item => item.id === platform.category)?.name}</small></span>
          <ArrowRight size={17} />
        </button>
        {platform.id !== 'other' && <button type="button" className="icon-button card-star"
          aria-label={`${platformIds.has(platform.id) ? t.addFields : t.editPlatform} · ${platform.name}`}
          onClick={() => open(platform)}><Settings2 size={17} /></button>}
      </article>)}
    </div> : <p className="empty">{t.noPlatforms}</p>}
    {shown.length > limit && <button type="button" className="secondary catalog-more" onClick={() => setLimit(value => value + 36)}>{t.showMore}</button>}
  </>;
}
