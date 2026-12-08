// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { createAccount, demoAccounts } from './data/accounts';
import { messages, supportedLocales } from './i18n';

afterEach(cleanup);

const accountRows = () => screen.getAllByRole('article');
const search = () => screen.getByRole('searchbox', { name: /hesap veya platform ara/i });
const details = () => within(screen.getByRole('complementary', { name: 'Hesap Detayları' }));
const accountForm = (name = 'Yeni Hesap') => within(screen.getByRole('form', { name }));

describe('ELAR PASS', () => {
  it('shows nine sample accounts for the seven platforms and changes the detail panel', () => {
    render(<App />);
    expect(accountRows()).toHaveLength(7);
    expect(details().getByText('steam@elar-pass.example')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Spotify 1 kayıtlı hesap/i }));
    expect(details().getByText('spotify@elar-pass.example')).toBeTruthy();
    expect(details().getByLabelText('Örnek parola gizli')).toBeTruthy();
    expect(details().getByRole('link', { name: 'Resmî siteyi aç' }).getAttribute('href')).toBe('https://open.spotify.com/');
  });

  it('combines search and categories and clears details for an empty result', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Geliştirme' }));
    expect(accountRows()).toHaveLength(2);
    fireEvent.change(search(), { target: { value: 'CLOUDFLARE' } });
    expect(accountRows()).toHaveLength(1);
    expect(details().getByText('cloudflare@elar-pass.example')).toBeTruthy();
    fireEvent.change(search(), { target: { value: 'Spotify' } });
    expect(screen.queryAllByRole('article')).toHaveLength(0);
    expect(details().getByText('Detaylarını görmek için bir hesap seçin.')).toBeTruthy();
  });

  it('toggles favorites while the favorites filter is selected', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Favoriler' }));
    expect(accountRows()).toHaveLength(3);
    fireEvent.click(details().getByRole('button', { name: 'Favorilerden çıkar' }));
    expect(accountRows()).toHaveLength(2);
    expect(details().getByText('discord@elar-pass.example')).toBeTruthy();
  });

  it('adds a sample from the platform catalog and selects it in the vault', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Platform Kataloğu' }));
    fireEvent.click(screen.getByRole('button', { name: /Spotify Müzik/ }));
    const form = accountForm();
    expect((form.getByLabelText('Platform') as HTMLSelectElement).value).toBe('spotify');
    expect((form.getByLabelText('Spotify kullanıcı adı') as HTMLInputElement).value).toBe('');
    expect((form.getByLabelText('E-posta') as HTMLInputElement).value).toBe('');
    expect(accountRows()).toHaveLength(7);
    fireEvent.change(form.getByLabelText('Hesap etiketi'), { target: { value: 'Test etiketi' } });
    fireEvent.click(form.getByRole('button', { name: 'Kaydet' }));
    expect(screen.queryByRole('form', { name: 'Yeni Hesap' })).toBeNull();
    expect(accountRows()).toHaveLength(7);
    expect(details().getByText('2 / 2')).toBeTruthy();
    expect(details().getAllByText('Test etiketi')).toHaveLength(2);
  });

  it('cancels account creation without adding a record', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Yeni Hesap' }));
    fireEvent.click(screen.getByRole('button', { name: 'Vazgeç' }));
    expect(screen.queryByRole('form', { name: 'Yeni Hesap' })).toBeNull();
    expect(accountRows()).toHaveLength(7);
    expect(details().getByText('1 / 2')).toBeTruthy();
  });

  it('uses both dictionaries and provides an English fallback for the other locale slots', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Ayarlar' }));
    fireEvent.change(screen.getByLabelText('Arayüz dili'), { target: { value: 'en' } });
    expect(document.documentElement.lang).toBe('en');
    fireEvent.click(screen.getByRole('button', { name: 'Vault' }));
    expect(screen.getByRole('heading', { name: 'Password Vault' })).toBeTruthy();
    expect(supportedLocales).toHaveLength(11);
    expect(messages('zh-TW')).toBe(messages('en'));
  });

  it('opens every supporting page and generates a password at the chosen length', () => {
    render(<App />);
    for (const page of ['Güvenlik Merkezi', 'İçe / Dışa Aktar', 'Yedekleme', 'Bizi Keşfedin']) {
      fireEvent.click(screen.getByRole('button', { name: page }));
      expect(screen.getByRole('heading', { name: page })).toBeTruthy();
    }
    expect(screen.queryByRole('button', { name: 'Parola Oluşturucu' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Kasa' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yeni Hesap' }));
    fireEvent.change(screen.getByRole('slider'), { target: { value: '32' } });
    fireEvent.click(screen.getByRole('button', { name: 'Oluştur' }));
    expect((accountForm().getByLabelText('Parola', { exact: true }) as HTMLInputElement).value).toMatch(/^[A-HJ-NP-Za-km-z2-9!@#$%&*+\-=]{32}$/);
  });

  it('pages within Steam and Riot accounts and stops at either boundary', () => {
    render(<App />);
    const pager = () => within(details().getByRole('group', { name: 'Platform hesapları' }));
    expect(pager().getByText('1 / 2')).toBeTruthy();
    expect((pager().getByRole('button', { name: 'Önceki hesap' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(pager().getByRole('button', { name: 'Sonraki hesap' }));
    expect(pager().getByText('2 / 2')).toBeTruthy();
    expect(details().getByText('steam-deck@elar-pass.example')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Steam 2 kayıtlı hesap/ }).getAttribute('aria-pressed')).toBe('true');
    expect((pager().getByRole('button', { name: 'Sonraki hesap' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(pager().getByRole('button', { name: 'Önceki hesap' }));
    expect(details().getByText('steam@elar-pass.example')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Riot Games 2 kayıtlı hesap/ }));
    fireEvent.click(pager().getByRole('button', { name: 'Sonraki hesap' }));
    expect(details().getByText('riot-arena@elar-pass.example')).toBeTruthy();
    expect(pager().getByText('2 / 2')).toBeTruthy();
  });

  it('includes a third Steam account and keeps it in the same platform sequence', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Yeni Hesap' }));
    const form = accountForm();
    fireEvent.change(form.getByLabelText('Hesap etiketi'), { target: { value: 'Üçüncü Steam hesabı' } });
    fireEvent.click(form.getByRole('button', { name: 'Kaydet' }));
    expect(details().getByText('3 / 3')).toBeTruthy();
    fireEvent.click(details().getByRole('button', { name: 'Önceki hesap' }));
    expect(details().getByText('2 / 3')).toBeTruthy();
    expect(details().getByText('steam-deck@elar-pass.example')).toBeTruthy();
  });

  it('keeps search results stable while browsing all accounts of a matching platform', () => {
    render(<App />);
    fireEvent.change(search(), { target: { value: 'demo_steam_deck' } });
    expect(accountRows()).toHaveLength(1);
    fireEvent.click(details().getByRole('button', { name: 'Önceki hesap' }));
    expect(accountRows()).toHaveLength(1);
    expect(details().getByText('steam@elar-pass.example')).toBeTruthy();
    fireEvent.change(search(), { target: { value: 'Cloudflare' } });
    expect(details().getByText('cloudflare@elar-pass.example')).toBeTruthy();
  });

  it('copies example values, masks the demo password after switching, and supports keyboard tabs', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      render(<App />);
      fireEvent.click(details().getByRole('button', { name: 'Kopyala · Kullanıcı adı' }));
      await waitFor(() => expect(details().getByRole('status').textContent).toBe('Kullanıcı adı · Kopyalandı'));
      expect(writeText).toHaveBeenCalledWith('demo_steam');
      fireEvent.click(details().getByRole('button', { name: 'Örnek parolayı göster' }));
      expect(details().getByText('DEMO-demo_steam-01!')).toBeTruthy();
      fireEvent.click(details().getByRole('button', { name: 'Kopyala · Örnek parola' }));
      expect(writeText).toHaveBeenCalledWith('DEMO-demo_steam-01!');
      fireEvent.click(details().getByRole('button', { name: 'Sonraki hesap' }));
      expect(details().queryByText('DEMO-demo_steam_deck-01!')).toBeNull();
      expect(details().getByLabelText('Örnek parola gizli')).toBeTruthy();
      fireEvent.keyDown(details().getByRole('tab', { name: 'Oturum Bilgileri' }), { key: 'ArrowRight' });
      expect(details().getByRole('tab', { name: 'Notlar' }).getAttribute('aria-selected')).toBe('true');
      expect(details().getByRole('tabpanel', { name: 'Notlar' }).textContent).toContain('2FA ileride isteğe bağlı');
    } finally {
      if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('keeps one card per platform and shows total counts even if only one account matches', () => {
    render(<App />);
    expect(accountRows()).toHaveLength(7);
    expect(screen.getByRole('button', { name: /Steam 2 kayıtlı hesap/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: /Riot Games 2 kayıtlı hesap/ })).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Hesap görünümü' })).toBeNull();
    fireEvent.change(search(), { target: { value: 'demo_steam_deck' } });
    expect(accountRows()).toHaveLength(1);
    expect(screen.getByRole('button', { name: /Steam 2 kayıtlı hesap/ })).toBeTruthy();
    fireEvent.click(details().getByRole('button', { name: 'Önceki hesap' }));
    expect(details().getByText('steam@elar-pass.example')).toBeTruthy();
    expect(accountRows()).toHaveLength(1);
    expect(details().getByText('steam@elar-pass.example')).toBeTruthy();
  });

  it('copies and favorites the selected Riot account after paging and resets password visibility', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      render(<App />);
      fireEvent.click(screen.getByRole('button', { name: /Riot Games 2 kayıtlı hesap/ }));
      fireEvent.click(details().getByRole('button', { name: 'Örnek parolayı göster' }));
      expect(details().getByText('DEMO-demo_riot-01!')).toBeTruthy();
      fireEvent.click(details().getByRole('button', { name: 'Sonraki hesap' }));
      expect(details().getByLabelText('Örnek parola gizli')).toBeTruthy();
      expect(details().queryByText('DEMO-demo_riot-01!')).toBeNull();
      fireEvent.click(details().getByRole('button', { name: 'Kopyala · E-posta' }));
      await waitFor(() => expect(writeText).toHaveBeenLastCalledWith('riot-arena@elar-pass.example'));
      fireEvent.click(details().getByRole('button', { name: 'Kopyala · Örnek parola' }));
      await waitFor(() => expect(writeText).toHaveBeenLastCalledWith('DEMO-demo_riot_arena-01!'));
      fireEvent.click(details().getByRole('button', { name: 'Favorilere ekle' }));
      fireEvent.click(details().getByRole('button', { name: 'Önceki hesap' }));
      expect(details().getByRole('button', { name: 'Favorilere ekle' })).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Favoriler' }));
      expect(screen.getByRole('button', { name: /Riot Games 2 kayıtlı hesap/ })).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: /Riot Games 2 kayıtlı hesap/ }));
      expect(details().getByText('riot-arena@elar-pass.example')).toBeTruthy();
    } finally {
      if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('shows localized platform fields and gives each sample account a unique id', () => {
    const entries = [...demoAccounts, createAccount(demoAccounts[1]), createAccount(demoAccounts[1])];
    expect(new Set(entries.map(account => account.id)).size).toBe(entries.length);
    render(<App />);
    expect(details().getByText('Steam giriş adı')).toBeTruthy();
    fireEvent.keyDown(details().getByRole('tab', { name: 'Oturum Bilgileri' }), { key: 'End' });
    expect(details().getByRole('tabpanel', { name: 'Ek Alanlar' }).textContent).toContain('Steam topluluk adı');
    fireEvent.click(screen.getByRole('button', { name: 'Ayarlar' }));
    fireEvent.change(screen.getByLabelText('Arayüz dili'), { target: { value: 'en' } });
    fireEvent.click(screen.getByRole('button', { name: 'Vault' }));
    const panel = within(screen.getByRole('complementary', { name: 'Account Details' }));
    expect(panel.getByText('Steam sign-in name')).toBeTruthy();
    expect(panel.getByRole('tab', { name: 'Extra Fields' })).toBeTruthy();
    expect(panel.getByRole('button', { name: 'Edit account' })).toBeTruthy();
  });

  it('creates and filters a custom platform and saves, edits, and cancels the complete account draft', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Platform Kataloğu' }));
    fireEvent.change(screen.getByLabelText('Katalog kategorisi'), { target: { value: 'social' } });
    expect(accountRows()).toHaveLength(1);
    fireEvent.change(screen.getByRole('searchbox', { name: /Katalogda platform ara/ }), { target: { value: 'Spotify' } });
    expect(screen.queryByRole('article')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Kategori oluştur' }));
    fireEvent.change(screen.getByLabelText('Kategori adı'), { target: { value: 'Test kategorisi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
    fireEvent.click(screen.getByRole('button', { name: 'Platform oluştur' }));
    fireEvent.change(screen.getByLabelText('Platform adı'), { target: { value: 'Test Platformu' } });
    const categorySelect = screen.getByRole('combobox', { name: 'Kategori adı' });
    const category = within(categorySelect).getByRole('option', { name: 'Test kategorisi' }) as HTMLOptionElement;
    fireEvent.change(categorySelect, { target: { value: category.value } });
    fireEvent.change(screen.getByLabelText('Kayıt alanları'), { target: { value: 'Bölge\nSunucu etiketi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
    fireEvent.click(screen.getByRole('button', { name: /Test Platformu Test kategorisi/ }));
    const form = accountForm();
    expect((form.getByLabelText('Platform') as HTMLSelectElement).selectedOptions[0].textContent).toBe('Test Platformu');
    fireEvent.click(form.getByRole('button', { name: 'Kişisel' }));
    expect((form.getByLabelText('Hesap etiketi') as HTMLInputElement).value).toBe('Kişisel');
    const input = (label: string, value: string, scope = form) => fireEvent.change(scope.getByLabelText(label), { target: { value } });
    input('Hesap etiketi', 'Özel test etiketi');
    input('Kullanıcı adı', 'demo_test');
    input('Notlar', 'Birinci satır\nİkinci satır');
    input('Kurtarma kodları', 'DEMO-A\nDEMO-B');
    input('Bölge', 'EU');
    input('Sunucu etiketi', 'DEMO');
    fireEvent.click(form.getByRole('button', { name: 'Kaydet' }));
    expect(screen.getByRole('button', { name: /Test Platformu 1 kayıtlı hesap/ })).toBeTruthy();
    fireEvent.click(details().getByRole('tab', { name: 'Ek Alanlar' }));
    expect(details().getByText('EU')).toBeTruthy();
    fireEvent.click(details().getByRole('button', { name: 'Kurtarma kodlarını göster' }));
    expect(details().getByText(/DEMO-A/).textContent).toBe('DEMO-A\nDEMO-B');
    fireEvent.click(details().getByRole('button', { name: 'Hesabı düzenle' }));
    let edit = accountForm('Hesabı düzenle');
    expect((edit.getByLabelText('Notlar') as HTMLTextAreaElement).value).toContain('İkinci satır');
    input('Bölge', 'NA', edit);
    fireEvent.click(edit.getByRole('button', { name: 'Vazgeç' }));
    fireEvent.click(details().getByRole('button', { name: 'Hesabı düzenle' }));
    edit = accountForm('Hesabı düzenle');
    expect((edit.getByLabelText('Bölge') as HTMLInputElement).value).toBe('EU');
    input('Bölge', 'NA', edit);
    fireEvent.click(edit.getByRole('button', { name: 'Kaydet' }));
    expect(details().getByText('1 / 1')).toBeTruthy();
    fireEvent.click(details().getByRole('tab', { name: 'Ek Alanlar' }));
    expect(details().getByText('NA')).toBeTruthy();
    expect(details().getByText('DEMO', { exact: true })).toBeTruthy();
  });
});
