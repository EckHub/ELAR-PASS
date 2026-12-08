import { useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowRight, Plus, Search, Settings2 } from 'lucide-react';
import { searchText } from '../data/platforms';
import type { CatalogCategory, Platform } from '../data/platforms';
import type { Messages } from '../i18n';
import PlatformMark from './PlatformMark';

export default function Catalog({ platforms, categories, t, onAccount, onCategory, onPlatform }: {
  platforms: Platform[]; categories: CatalogCategory[]; t: Messages;
  onAccount: (id: string) => void; onCategory: (category: CatalogCategory) => void;
  onPlatform: (platform: Platform) => void;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [editor, setEditor] = useState<'category' | 'platform' | Platform | null>(null);
  const [error, setError] = useState('');
  const needle = searchText(query.trim());
  const shown = platforms.filter(platform => (!category || platform.category === category)
    && searchText(platform.name).includes(needle));

  function open(next: typeof editor) {
    setError('');
    setEditor(next);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor) return;
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name') ?? '').trim();
    if (typeof editor === 'string') {
      if (!name) { setError(t.nameRequired); return; }
      const existing = editor === 'category' ? categories : platforms;
      if (existing.some(item => searchText(item.name) === searchText(name))) {
        setError(t.duplicateName);
        return;
      }
    }
    if (editor === 'category') {
      onCategory({ id: crypto.randomUUID(), name });
    } else {
      const fields = typeof editor === 'object' ? [...(editor.fields ?? [])] : [];
      for (const line of String(form.get('fieldNames') ?? '').split(/\r?\n/)) {
        const label = line.trim();
        if (label && !fields.some(field => searchText(field.label) === searchText(label))) {
          fields.push({ id: crypto.randomUUID(), label });
        }
      }
      if (typeof editor === 'object' && fields.length === (editor.fields?.length ?? 0)) {
        setError(t.fieldRequired);
        return;
      }
      onPlatform(editor === 'platform'
        ? { id: crypto.randomUUID(), name, category: String(form.get('category')), fields }
        : { ...editor, fields });
    }
    open(null);
    setQuery('');
    setCategory('');
  }

  return <>
    <div className="catalog-toolbar toolbar">
      <label className="search"><Search size={19} /><input type="search" aria-label={t.catalogSearch}
        placeholder={t.catalogSearch} value={query} onChange={event => setQuery(event.target.value)} /></label>
      <select aria-label={t.catalogFilter} value={category} onChange={event => setCategory(event.target.value)}>
        <option value="">{t.allCategories}</option>
        {categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
      <button type="button" className="secondary" onClick={() => open('category')}><Plus size={16} />{t.addCategory}</button>
      <button type="button" className="primary" onClick={() => open('platform')}><Plus size={16} />{t.addPlatform}</button>
    </div>
    {editor && <form key={typeof editor === 'object' ? editor.id : editor} className="secondary-panel catalog-editor" onSubmit={submit}>
      <h2>{editor === 'category' ? t.addCategory : editor === 'platform' ? t.addPlatform : `${editor.name} · ${t.extraFields}`}</h2>
      {typeof editor === 'string' && <label>{editor === 'category' ? t.categoryName : t.platformName}
        <input name="name" required maxLength={54} autoFocus />
      </label>}
      {editor === 'platform' && <label>{t.categoryName}
        <select name="category" defaultValue={category || categories[0].id}>
          {categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>}
      {editor !== 'category' && <label>{t.fieldNames}
        <textarea name="fieldNames" rows={3} maxLength={480} placeholder={t.fieldNamesHint} autoFocus={typeof editor === 'object'} />
      </label>}
      {error && <p role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="secondary" onClick={() => open(null)}>{t.cancel}</button>
        <button type="submit" className="primary">{t.save}</button>
      </div>
    </form>}
    {shown.length ? <div className="accounts">
      {shown.map(platform => <article key={platform.id} className="account-card catalog-card">
        <button className="card-select" onClick={() => onAccount(platform.id)}>
          <PlatformMark platform={platform} />
          <span className="card-text"><strong>{platform.name}</strong><small>{categories.find(item => item.id === platform.category)?.name}</small></span>
          <ArrowRight size={17} />
        </button>
        <button type="button" className="icon-button card-star" aria-label={`${t.addFields} · ${platform.name}`}
          title={t.addFields} onClick={() => open(platform)}><Settings2 size={17} /></button>
      </article>)}
    </div> : <p className="empty">{t.noPlatforms}</p>}
  </>;
}
