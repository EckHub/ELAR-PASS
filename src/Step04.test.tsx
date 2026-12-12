// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { invoke, isTauri } from '@tauri-apps/api/core';
import ProductPages from './components/ProductPages';
import App from './App';
import { messages, supportedLocales } from './i18n';
import { platforms, recommendedIds, websiteAddress } from './data/platforms';
import type { Platform } from './data/platforms';
import { hydrateCatalog, serializeCatalog } from './data/vault';
import logoManifest from './assets/platforms/catalog/manifest.json';

vi.mock('@tauri-apps/api/core', async importOriginal => ({
  ...(await importOriginal<typeof import('@tauri-apps/api/core')>()),
  invoke: vi.fn(async () => { throw new Error('Tauri is unavailable in browser tests'); }),
  isTauri: vi.fn(() => false),
}));

afterEach(() => {
  cleanup();
  vi.mocked(invoke).mockReset();
  vi.mocked(isTauri).mockReturnValue(false);
});

it('shows stable and preview updates, no update and request errors only after user actions', async () => {
  const t = messages('en');
  const api = vi.mocked(invoke);
  vi.mocked(isTauri).mockReturnValue(true);
  api.mockResolvedValueOnce({ hub: 'https://eckhub.com/', license: 'https://www.gnu.org/licenses/gpl-3.0.html',
    repository: 'https://github.com/EckHub/ELAR-PASS' })
    .mockResolvedValueOnce({ version: 'v0.1.2', prerelease: false })
    .mockResolvedValueOnce({ version: 'v0.1.3-rc.1', prerelease: true })
    .mockResolvedValueOnce(null)
    .mockRejectedValueOnce('update');
  render(<ProductPages page="about" t={t} />);
  const button = await screen.findByRole('button', { name: t.checkUpdates });
  expect(api).toHaveBeenCalledTimes(1);

  for (const message of [t.updateAvailable.replace('{version}', 'v0.1.2'),
    t.updatePreviewAvailable.replace('{version}', 'v0.1.3-rc.1'), t.updateCurrent]) {
    fireEvent.click(button);
    expect((await screen.findByRole('status')).textContent).toBe(message);
    expect(screen.queryByRole('alert')).toBeNull();
  }
  fireEvent.click(button);
  expect((await screen.findByRole('alert')).textContent).toBe(t.updateError);
  expect(screen.queryByRole('status')).toBeNull();
});

it('provides the complete keys and replacement tokens in every dictionary', () => {
  function leaves(object: object, prefix = ''): [string, string][] {
    return Object.entries(object).flatMap(([key, value]) => typeof value === 'string'
      ? [[prefix + key, value] as [string, string]] : leaves(value, `${prefix}${key}.`));
  }
  const reference = new Map(leaves(messages('en')));
  for (const locale of supportedLocales) {
    const diction = new Map(leaves(messages(locale)));
    expect([...diction.keys()].sort()).toEqual([...reference.keys()].sort());
    for (const [key, original] of reference) {
      const value = diction.get(key);
      expect(value?.trim(), `${locale}.${key}`).toBeTruthy();
      expect(value?.match(/\{\w+\}/g)?.sort(), `${locale}.${key}`).toEqual(original.match(/\{\w+\}/g)?.sort());
    }
  }
});

it('ships 300 unique local templates and preserves legacy metadata and custom icons', () => {
  const ids = new Set(platforms.map(platform => platform.id));
  expect(ids.size).toBe(300);
  expect(platforms).toHaveLength(ids.size);
  expect(['steam', 'riot', 'faceit', 'discord', 'github', 'cloudflare', 'spotify', ...recommendedIds].every(id => ids.has(id))).toBe(true);
  expect(platforms.every(platform => platform.site?.startsWith('https:'))).toBe(true);
  const custom: Platform = { id: 'legacy-custom', name: 'Fixture', category: 'websites', site: 'https://example.test/',
    icon: { kind: 'preset', name: 'website', color: '#5146bd' }, fields: [{ id: 'f1', label: 'Account number' }] };
  const override = { id: 'steam', name: 'Steam', category: 'games', fields: [{ id: 's1', label: 'Server' }] };
  const saved = hydrateCatalog([custom, override]);
  expect(serializeCatalog(saved)).toEqual([override, custom]);
  expect(saved.find(item => item.id === 'steam')?.logo).toBeTruthy();
});

it('opens blank recommended drafts and hides or restores recommendations through settings', () => {
  render(<App data={{ accounts: [], platforms: [], trash: [], categories: [] }} />);
  const recommendations = () => screen.getByRole('region', { name: 'Önerilen Platformlar' });
  // The heading names the block for both keyboard navigation and screen readers.
  fireEvent.click(within(recommendations()).getByRole('button', { name: /Google/ }));
  const form = within(screen.getByRole('form', { name: 'Yeni Hesap' }));
  expect((form.getByLabelText('Platform') as HTMLSelectElement).value).toBe('google');
  expect((form.getByLabelText('Kullanıcı adı') as HTMLInputElement).value).toBe('');
  fireEvent.change(form.getByLabelText('Kullanıcı adı'), { target: { value: 'test-only' } });
  fireEvent.keyDown(window, { key: 'Escape' });
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Değişiklikleri at' }));
  fireEvent.click(within(recommendations()).getByRole('button', { name: 'Önerileri gizle' }));
  expect(within(recommendations()).queryByRole('button', { name: /Google/ })).toBeNull();
  expect(within(recommendations()).getByRole('button', { name: 'Önerileri göster' }).getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(screen.getByRole('button', { name: 'Genel Ayarlar' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Önerilen platformları göster' }));
  fireEvent.click(screen.getByRole('button', { name: 'Kasa' }));
  expect(recommendations()).toBeTruthy();
});

it('applies theme choices and shows the live ELAR PASS row on the separate ECKHUB page', () => {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Görünüm' }));
  fireEvent.click(screen.getByRole('button', { name: 'AMOLED' }));
  expect(document.documentElement.dataset.theme).toBe('amoled');
  fireEvent.click(screen.getByRole('button', { name: messages('tr').discoverHub }));
  const row = screen.getByRole('heading', { name: 'ELAR PASS' }).closest('.hub-project')!;
  expect(within(row as HTMLElement).getByText('Yayında')).toBeTruthy();
  expect(screen.queryByText(messages('tr').aboutWhat)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Hakkında' }));
  expect(screen.getByText(messages('tr').aboutWhat)).toBeTruthy();
  expect(screen.getByText(messages('tr').aboutNoncommercial)).toBeTruthy();
});

it('bundles the approved catalog logos and keeps the legacy marks and Hulu category fallback', () => {
  const byId = new Map(platforms.map(platform => [platform.id, platform]));
  for (const [id, { file }] of Object.entries(logoManifest)) {
    expect(byId.get(id)?.logo, id).toContain(`/catalog/${file}`);
    expect(byId.get(id)?.logo).not.toMatch(/^https?:/);
  }
  expect(Object.keys(logoManifest)).toHaveLength(253);
  expect(byId.get('disney-plus')?.logo).toBeTruthy();
  expect(byId.get('hulu')?.logo).toBeUndefined();
  expect(platforms.filter(platform => platform.builtInId && platform.logo)).toHaveLength(7);
});

it('normalizes common website addresses and rejects unsafe schemes and credentials', () => {
  for (const input of ['discord.com', 'http://discord.com', 'https://discord.com', ' HTTPS://DISCORD.COM ']) {
    expect(websiteAddress(input)).toBe('https://discord.com/');
  }
  expect(websiteAddress('www.discord.com')).toBe('https://www.discord.com/');
  for (const input of ['file://discord.com', 'data:text/html,discard', 'https://user:password@discord.com', 'https:///discord.com', 'https://discord.com\\elsewhere']) {
    expect(websiteAddress(input), input).toBeUndefined();
  }
});

it('sorts the catalog by popularity, both alphabetical directions, and translated category', () => {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Platform Kataloğu' }));
  const sorter = screen.getByRole('combobox', { name: 'Kataloğu sırala' });
  const rows = () => screen.getAllByRole('article');
  const names = () => rows().map(row => row.querySelector('.card-text strong')!.textContent!);
  const compare = new Intl.Collator('tr', { numeric: true, sensitivity: 'base' }).compare;
  expect(names().slice(0, 4)).toEqual(['Google Account', 'Microsoft Account', 'Instagram', 'Facebook']);
  fireEvent.change(sorter, { target: { value: 'ascending' } });
  expect(names()).toEqual(names().sort(compare));
  fireEvent.change(sorter, { target: { value: 'descending' } });
  expect(names()).toEqual(names().sort((a, b) => compare(b, a)));
  fireEvent.change(sorter, { target: { value: 'category' } });
  const labels = rows().map(row => row.querySelector('.card-text small')!.textContent!);
  expect(labels).toEqual([...labels].sort(compare));
});

it('restores suggestions after toggling details, saving a new account, and re-enabling them in preferences', () => {
  render(<App />);
  const suggested = () => screen.getByRole('region', { name: 'Önerilen Platformlar' });
  const details = () => screen.getByRole('complementary', { name: 'Hesap Detayları' });
  const steam = () => screen.getByRole('button', { name: /^Steam 2 kayıtlı hesap/ });
  const recommendationNames = within(suggested()).getAllByRole('button').slice(1).map(button => button.textContent);
  expect(recommendationNames).toEqual(recommendedIds.map(id => platforms.find(item => item.id === id)?.name));
  expect(screen.queryByRole('complementary', { name: 'Hesap Detayları' })).toBeNull();
  fireEvent.click(steam());
  expect(within(details()).getByText('steam@elar-pass.example')).toBeTruthy();
  fireEvent.click(steam());
  expect(suggested()).toBeTruthy();
  fireEvent.click(steam());
  fireEvent.click(screen.getByRole('button', { name: /^Discord 1 kayıtlı hesap/ }));
  expect(within(details()).getByText('discord@elar-pass.example')).toBeTruthy();
  fireEvent.click(within(details()).getByRole('button', { name: 'Kapat' }));
  fireEvent.click(within(suggested()).getByRole('button', { name: 'Google Account' }));
  const form = within(screen.getByRole('form', { name: 'Yeni Hesap' }));
  expect((form.getByLabelText('Platform') as HTMLSelectElement).value).toBe('google');
  fireEvent.change(form.getByLabelText('Kullanıcı adı'), { target: { value: 'test-only' } });
  fireEvent.click(form.getByRole('button', { name: 'Kaydet' }));
  expect(suggested()).toBeTruthy();
  fireEvent.click(within(suggested()).getByRole('button', { name: 'Önerileri gizle' }));
  expect(within(suggested()).queryByRole('button', { name: /Google/ })).toBeNull();
  fireEvent.click(within(suggested()).getByRole('button', { name: 'Önerileri göster' }));
  expect(within(suggested()).getByRole('button', { name: /Google/ })).toBeTruthy();
  fireEvent.click(within(suggested()).getByRole('button', { name: 'Önerileri gizle' }));
  fireEvent.click(screen.getByRole('button', { name: 'Genel Ayarlar' }));
  const settings = screen.getByRole('heading', { name: 'Uygulama tercihleri' }).closest('section')!;
  fireEvent.click(within(settings).getByRole('checkbox', { name: 'Önerilen platformları göster' }));
  fireEvent.click(screen.getByRole('button', { name: 'Kasa' }));
  expect(suggested()).toBeTruthy();
});
