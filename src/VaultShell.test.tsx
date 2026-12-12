// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import VaultShell from './components/VaultShell';
import type { VaultSession } from './data/vault';
import { availableLocales, messages } from './i18n';

const mock = vi.hoisted(() => ({
  invoke: vi.fn(),
  lock: undefined as (() => void) | undefined,
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mock.invoke }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: (_event: string, onLock: () => void) => {
    mock.lock = onLock;
    return Promise.resolve(() => { mock.lock = undefined; });
  },
}));

const fixture: VaultSession = {
  token: 'test-session', revision: 0,
  state: {
    accounts: [{ id: 'a', platformId: 'steam', alias: 'Fixture', username: 'demo', email: '', password: '',
      favorite: false, notes: '', recoveryCodes: '', profile: '', fields: {} }],
    trash: [], platforms: [], categories: [],
  },
  settings: { lockMinutes: 15, autoBackup: false, backupDirectory: '', backupKeep: 5 },
};

beforeEach(() => { mock.invoke.mockReset(); });
afterEach(cleanup);

it('restores a new vault only from the picker and preserves selection when browsing is cancelled', async () => {
  const t = messages('tr');
  const path = 'E:\\Arşiv\\Kasa yedeği.elarbackup';
  const pick = vi.fn().mockResolvedValueOnce(path).mockResolvedValueOnce(null);
  mock.invoke.mockImplementation((command, args) => {
    if (command === 'desktop_action' && args.action === 'pickBackup') return pick();
    if (args.request?.action === 'restore') return Promise.resolve(fixture);
    return Promise.resolve({ exists: false, unlocked: false });
  });
  render(<VaultShell />);
  fireEvent.click(await screen.findByRole('button', { name: t.restoreVault }));
  const restore = screen.getByRole<HTMLButtonElement>('button', { name: t.restoreVault });
  const choose = screen.getByRole<HTMLButtonElement>('button', { name: t.selectFile });
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(screen.getByRole('status').textContent).toBe(t.backupFileEmpty);
  expect(restore.disabled).toBe(true);
  fireEvent.click(choose);
  expect((await screen.findByText('Kasa yedeği.elarbackup')).textContent).toBe('Kasa yedeği.elarbackup');
  expect(screen.queryByText(path)).toBeNull();
  await waitFor(() => expect(choose.disabled).toBe(false));
  fireEvent.click(choose);
  await waitFor(() => expect(choose.disabled).toBe(false));
  expect(pick).toHaveBeenCalledTimes(2);
  expect(screen.getByRole('status').textContent).toBe('Kasa yedeği.elarbackup');
  fireEvent.change(screen.getByLabelText(t.backupPassword), { target: { value: 'synthetic-backup-password' } });
  fireEvent.click(restore);
  await waitFor(() => expect(mock.invoke).toHaveBeenCalledWith('vault_request', {
    request: { action: 'restore', path, password: 'synthetic-backup-password' },
  }));
  for (const locale of availableLocales) {
    expect(messages(locale).backupFileEmpty.trim()).not.toBe('');
  }
});

it('requires confirmation and keeps the chosen backup available after a rejected restore', async () => {
  const t = messages('tr');
  const path = 'D:\\Taşınabilir\\eski-kasa.elarvault';
  mock.invoke.mockImplementation((command, args) => {
    if (command === 'desktop_action' && args.action === 'pickBackup') return Promise.resolve(path);
    if (args.request?.action === 'unlock') return Promise.resolve(fixture);
    if (args.request?.action === 'restore') return Promise.reject('authentication');
    return Promise.resolve({ exists: true, unlocked: false });
  });
  render(<VaultShell />);
  const unlock = await screen.findByRole('button', { name: t.unlockVault });
  fireEvent.change(screen.getByLabelText(t.masterPassword), { target: { value: 'synthetic-current-password' } });
  fireEvent.click(unlock);
  fireEvent.click(await screen.findByRole('button', { name: t.backup }));
  fireEvent.click(screen.getByRole('button', { name: t.restoreVault }));
  const form = within(await screen.findByRole('dialog', { name: t.restoreVault }));
  fireEvent.click(form.getByRole('button', { name: t.selectFile }));
  expect(await form.findByText('eski-kasa.elarvault')).toBeTruthy();
  fireEvent.change(form.getByLabelText(t.backupPassword), { target: { value: 'synthetic-rejected-password' } });
  const restore = form.getByRole('button', { name: t.restoreVault });
  fireEvent.click(restore);
  expect(mock.invoke.mock.calls.some(([, args]) => args.request?.action === 'restore')).toBe(false);
  fireEvent.click(form.getByRole('checkbox', { name: t.replaceConfirmation }));
  fireEvent.click(restore);
  expect((await form.findByRole('alert')).textContent).toBe(t.vaultErrors.authentication);
  expect(form.getByRole('status').textContent).toBe('eski-kasa.elarvault');
  expect(mock.invoke).toHaveBeenCalledWith('vault_request', {
    request: { action: 'restore', token: fixture.token, path, password: 'synthetic-rejected-password' },
  });
});

it('sends the existing recovery credential with an authenticated master password change', async () => {
  mock.invoke.mockImplementation((_command, args) => {
    if (args.request?.action === 'unlock') return Promise.resolve(fixture);
    if (args.request?.action === 'changePassword') return Promise.resolve({ ...fixture, token: 'renewed-session' });
    return Promise.resolve({ exists: true, unlocked: false });
  });
  const t = messages('tr');
  render(<VaultShell />);
  const unlock = await screen.findByRole('button', { name: t.unlockVault });
  fireEvent.change(screen.getByLabelText(t.masterPassword), { target: { value: 'fake-current-password' } });
  fireEvent.click(unlock);
  fireEvent.click(await screen.findByRole('button', { name: t.general }));
  fireEvent.click(screen.getByRole('button', { name: new RegExp(t.changePassword) }));
  const form = within(await screen.findByRole('dialog', { name: t.changePassword }));
  for (const [label, value] of [
    [t.masterPassword, 'fake-current-password'], [t.newMasterPassword, 'fake-updated-password'],
    [t.confirmPassword, 'fake-updated-password'], [t.recoveryKey, 'synthetic-recovery-credential'],
  ]) {
    fireEvent.change(form.getByLabelText(label, { exact: true }), { target: { value } });
  }
  expect((form.getByLabelText(t.recoveryKey) as HTMLInputElement).required).toBe(true);
  fireEvent.click(form.getByRole('button', { name: t.changePassword }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: t.changePassword })).toBeNull());
  expect(mock.invoke).toHaveBeenCalledWith('vault_request', {
    request: { action: 'changePassword', token: fixture.token, password: 'fake-current-password',
      newPassword: 'fake-updated-password', recovery: 'synthetic-recovery-credential' },
  });
});

it('shows a recovery key once and keeps Continue disabled before the wait and acknowledgement', async () => {
  mock.invoke.mockImplementation((_command, { request }) => Promise.resolve(
    request.action === 'begin' ? { recovery: 'synthetic-recovery-fixture' } : { exists: false, unlocked: false }));
  render(<VaultShell />);
  fireEvent.click(await screen.findByRole('button', { name: 'Yeni kasa oluştur' }));
  for (const name of ['Ana parola', 'Ana parolayı doğrula']) {
    fireEvent.change(screen.getByLabelText(name, { exact: true }), { target: { value: 'fake-passphrase-only' } });
  }
  fireEvent.click(screen.getByRole('button', { name: 'Yeni kasa oluştur' }));
  expect(await screen.findByText('synthetic-recovery-fixture')).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Kurtarma anahtarını sakladım.' }));
  expect((screen.getByRole('button', { name: /Devam et/ }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Vazgeç' }));
  await waitFor(() => expect(screen.queryByText('synthetic-recovery-fixture')).toBeNull());
  expect(mock.invoke.mock.calls.some(call => call[1]?.request.action === 'confirm')).toBe(false);
});

it('keeps locked records out of the UI and unmounts the vault on the native lock event', async () => {
  mock.invoke.mockImplementation((_command, { request }) => {
    if (request.action === 'unlock') return Promise.resolve(fixture);
    return Promise.resolve({ exists: true, unlocked: false });
  });
  render(<VaultShell />);
  await screen.findByRole('button', { name: 'Kasanın kilidini aç' });
  expect(screen.queryByText('Fixture')).toBeNull();
  fireEvent.change(screen.getByLabelText('Ana parola'), { target: { value: 'fake-passphrase-only' } });
  fireEvent.click(screen.getByRole('button', { name: 'Kasanın kilidini aç' }));
  fireEvent.click(await screen.findByRole('button', { name: /^Steam 1 kayıtlı hesap/ }));
  expect((await screen.findAllByText('Fixture')).length).toBeGreaterThan(0);
  await act(async () => { mock.lock?.(); });
  expect(screen.queryAllByText('Fixture')).toHaveLength(0);
  expect(screen.getByRole('button', { name: 'Kasanın kilidini aç' })).toBeTruthy();
});

it('stages a replacement key after recovery and can cancel back to the locked vault', async () => {
  mock.invoke.mockImplementation((_command, { request }) => Promise.resolve(
    request.action === 'recover' ? { recovery: 'SYNTHETICRECOVERYKEY000000' } : { exists: true, unlocked: false }));
  render(<VaultShell />);
  fireEvent.click(await screen.findByRole('button', { name: 'Kurtarma anahtarı kullan' }));
  fireEvent.change(screen.getByLabelText('Kurtarma anahtarı', { exact: true }), { target: { value: 'synthetic-previous-key' } });
  for (const name of ['Yeni ana parola', 'Ana parolayı doğrula']) {
    fireEvent.change(screen.getByLabelText(name, { exact: true }), { target: { value: 'fake-passphrase-only' } });
  }
  fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
  expect(await screen.findByText('SYNTHETICRECOVERYKEY000000')).toBeTruthy();
  expect((screen.getByRole('button', { name: /Devam et/ }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Vazgeç' }));
  expect(await screen.findByRole('button', { name: 'Kasanın kilidini aç' })).toBeTruthy();
  expect(screen.queryByText('SYNTHETICRECOVERYKEY000000')).toBeNull();
});

it('autosaves security settings and keeps the 15-second renewal in a modal until confirmed or cancelled', async () => {
  let current = { ...fixture, settings: { ...fixture.settings, lockMinutes: 17 } };
  mock.invoke.mockImplementation((_command, { request }) => {
    if (request?.action === 'unlock' || request?.action === 'snapshot') return Promise.resolve(current);
    if (request?.action === 'settings') {
      current = { ...current, revision: current.revision + 1, settings: request.settings };
      return Promise.resolve(current);
    }
    if (request?.action === 'rotateRecovery') return Promise.resolve({ recovery: 'SYNTHETICRENEWALKEY0000000' });
    if (request?.action === 'cancel') return Promise.resolve(null);
    return Promise.resolve({ exists: true, unlocked: true });
  });
  render(<VaultShell />);
  await screen.findByRole('button', { name: 'Kasanın kilidini aç' });
  fireEvent.change(screen.getByLabelText('Ana parola'), { target: { value: 'fake-passphrase-only' } });
  fireEvent.click(screen.getByRole('button', { name: 'Kasanın kilidini aç' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Genel Ayarlar' }));
  const appPreferences = screen.getByRole('heading', { name: 'Uygulama tercihleri' }).closest('section')!;
  const vaultSecurity = screen.getByRole('heading', { name: 'Kasa güvenliği' }).closest('section')!;
  const credentials = screen.getByRole('heading', { name: 'Erişim bilgileri' }).closest('section')!;
  expect(appPreferences.nextElementSibling).toBe(vaultSecurity);
  expect(vaultSecurity.nextElementSibling).toBe(credentials);
  expect(credentials.classList.contains('settings-span')).toBe(true);
  const duration = screen.getByRole('combobox', { name: /Otomatik kasa kilidi/ }) as HTMLSelectElement;
  expect(duration.value).toBe('17');
  fireEvent.change(duration, { target: { value: '0' } });
  expect(await screen.findByText(/Otomatik kilitleme kapalı/)).toBeTruthy();
  fireEvent.change(screen.getByRole('combobox', { name: /Pano temizleme/ }), { target: { value: '60' } });
  await waitFor(() => expect(current.settings).toMatchObject({ lockMinutes: 0, clipboardSeconds: 60 }));
  fireEvent.click(screen.getByRole('button', { name: /Kurtarma anahtarını yenile/ }));
  fireEvent.change(screen.getByLabelText('Ana parola'), { target: { value: 'fake-passphrase-only' } });
  fireEvent.click(screen.getByRole('button', { name: 'Kurtarma anahtarını yenile' }));
  expect(await screen.findByText('SYNTHETICRENEWALKEY0000000')).toBeTruthy();
  const proceed = await screen.findByRole<HTMLButtonElement>('button', { name: /Devam et/ });
  expect(proceed.disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Vazgeç' }));
  await waitFor(() => expect(screen.queryByText('SYNTHETICRENEWALKEY0000000')).toBeNull());
  expect(screen.getByRole('heading', { name: 'Genel Ayarlar' })).toBeTruthy();
});

it('shows one active backup path and saves frequency, retention and the selected folder', async () => {
  let current = { ...fixture, settings: { ...fixture.settings, backupDirectory: 'C:/Fixture/Custom' } };
  mock.invoke.mockImplementation((command, args) => {
    if (command === 'desktop_action' && args.action === 'pickFolder') return Promise.resolve('C:/Fixture/Selected');
    if (args.request?.action === 'unlock') return Promise.resolve(current);
    if (args.request?.action === 'settings') {
      current = { ...current, revision: current.revision + 1, settings: args.request.settings };
      return Promise.resolve(current);
    }
    return Promise.resolve({ exists: true, unlocked: true, backupDefault: 'C:/Fixture/Default' });
  });
  render(<VaultShell />);
  await screen.findByRole('button', { name: 'Kasanın kilidini aç' });
  fireEvent.change(screen.getByLabelText('Ana parola'), { target: { value: 'fake-passphrase-only' } });
  fireEvent.click(screen.getByRole('button', { name: 'Kasanın kilidini aç' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Yedekleme' }));
  expect(screen.getAllByText('C:/Fixture/Custom')).toHaveLength(1);
  expect(screen.queryByText('C:/Fixture/Default')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Klasör seç' }));
  expect(await screen.findByText('C:/Fixture/Selected')).toBeTruthy();
  fireEvent.change(screen.getByRole('combobox', { name: /Yedekleme aralığı/ }), { target: { value: '1440' } });
  await waitFor(() => expect(current.settings).toMatchObject({ backupIntervalMinutes: 1440 }));
  fireEvent.change(screen.getByRole('combobox', { name: /Saklanacak/ }), { target: { value: '10' } });
  await waitFor(() => expect(current.settings).toMatchObject({ backupIntervalMinutes: 1440, backupKeep: 10 }));
});

it('restores saved appearance and language on the lock screen and persists a new theme', async () => {
  const saved = { theme: 'dark', locale: 'de' };
  mock.invoke.mockImplementation((command, args) => {
    if (command === 'desktop_action') {
      if (args.action === 'theme') saved.theme = args.theme;
      return Promise.resolve({ prefs: { ...saved } });
    }
    if (args.request.action === 'unlock') return Promise.resolve(fixture);
    return Promise.resolve({ exists: true, unlocked: false });
  });
  const t = messages('de');
  const { unmount } = render(<VaultShell native />);
  const unlock = await screen.findByRole('button', { name: t.unlockVault });
  expect(document.documentElement.dataset.theme).toBe('dark');
  fireEvent.change(screen.getByLabelText(t.masterPassword), { target: { value: 'fake-passphrase-only' } });
  fireEvent.click(unlock);
  fireEvent.click(await screen.findByRole('button', { name: t.appearance }));
  fireEvent.click(screen.getByRole('button', { name: t.amoled }));
  await waitFor(() => expect(saved.theme).toBe('amoled'));
  unmount();
  render(<VaultShell native />);
  await screen.findByRole('button', { name: t.unlockVault });
  expect(document.documentElement.dataset.theme).toBe('amoled');
});
