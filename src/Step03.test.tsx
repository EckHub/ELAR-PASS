// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from './App';
import QuickWindow from './components/QuickWindow';
import { classifyImport } from './components/FilesPanel';
import { analyzePasswords } from './components/SecurityAnalysis';
import DesktopSettings from './components/DesktopSettings';
import { messages } from './i18n';
import { demoAccounts } from './data/accounts';
import type { VaultSession } from './data/vault';

const mock = vi.hoisted(() => ({ invoke: vi.fn(), events: new Map<string, () => void>() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mock.invoke }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: (name: string, callback: () => void) => {
    mock.events.set(name, callback);
    return Promise.resolve(() => { mock.events.delete(name); });
  },
}));

const session: VaultSession = {
  token: 'fixture-session', revision: 4,
  state: { accounts: demoAccounts.slice(0, 2), trash: [], platforms: [], categories: [] },
  settings: { lockMinutes: 15, autoBackup: false, backupDirectory: '', backupKeep: 5 },
};

function mockSession(open = true) {
  mock.invoke.mockImplementation((command, args) => {
    if (command === 'desktop_action' && args.action === 'status') return Promise.resolve({ prefs: { locale: 'tr' } });
    if (args?.request?.action === 'current') return open ? Promise.resolve(session) : Promise.reject('locked');
    if (args?.request?.action === 'quickAddContext') return open
      ? Promise.resolve({ ...session, state: { ...session.state, accounts: [] } }) : Promise.reject('locked');
    return Promise.resolve(null);
  });
}

beforeEach(() => { mock.invoke.mockReset(); mock.events.clear(); });
afterEach(cleanup);

it('finds weak and repeated passwords without returning plaintext', () => {
  const findings = analyzePasswords([
    { ...demoAccounts[0], password: 'password-for-fixtures' },
    { ...demoAccounts[1], password: 'password-for-fixtures' },
    { ...demoAccounts[2], password: '' },
    { ...demoAccounts[3], password: 'Whf+482Kr!bJv5p' },
  ]);
  expect(findings).toHaveLength(2);
  expect(findings.every(item => item.weak && item.duplicate)).toBe(true);
  expect(JSON.stringify(findings)).not.toContain('password-for-fixtures');
});

it('previews a CSV batch and flags duplicates already present or repeated in the batch', () => {
  const row = { username: 'fixture', email: '', name: 'Demo', password: 'test only', notes: '', url: 'https://github.com/' };
  const entries = classifyImport([row, row, { ...row, username: 'different' }], {
    accounts: [], platforms: [], categories: [],
    trash: [{ ...demoAccounts[0], username: 'different', platformId: 'github' }],
  }, 'steam');
  expect(entries.map(item => [item.account.platformId, item.duplicate])).toEqual([
    ['github', false], ['github', true], ['github', true],
  ]);
});

it('opens quick search in the active session, copies the selected account, and clears it on lock', async () => {
  mockSession();
  render(<QuickWindow kind="quick-find" />);
  const card = within(await screen.findByRole('article', { name: 'Steam' }));
  fireEvent.click(card.getByRole('button', { name: 'Sonraki hesap' }));
  expect(card.getByText('2 / 2')).toBeTruthy();
  await act(async () => { fireEvent.click(card.getByRole('button', { name: 'Kullanıcı bilgilerini kopyala' })); });
  expect(mock.invoke).toHaveBeenCalledWith('vault_copy', { token: session.token, text: session.state.accounts[1].username });
  fireEvent.click(card.getByRole('button', { name: 'Ayrıntıları genişlet' }));
  const details = within(card.getByRole('region', { name: 'Hesap Detayları' }));
  expect(details.queryByText(session.state.accounts[1].password)).toBeNull();
  fireEvent.click(details.getByRole('button', { name: messages('tr').showPassword }));
  expect(details.getByText(session.state.accounts[1].password)).toBeTruthy();
  fireEvent(window, new Event('blur'));
  expect(card.queryByText(session.state.accounts[1].password)).toBeNull();
  fireEvent.click(card.getByRole('button', { name: 'Ayrıntıları genişlet' }));
  await act(async () => { fireEvent.click(card.getByRole('button', { name: 'Kasada görüntüle' })); });
  expect(mock.invoke).toHaveBeenCalledWith('desktop_action', { action: 'viewAccount', accountId: session.state.accounts[1].id });
  await act(async () => { mock.events.get('vault-locked')?.(); });
  expect(screen.queryByRole('region', { name: 'Hesap Detayları' })).toBeNull();
  expect(screen.queryByText(/Steam Deck/)).toBeNull();
});

it('rejects quick add while locked and saves a compact draft to an already unlocked session', async () => {
  mockSession(false);
  const { unmount } = render(<QuickWindow kind="quick-add" />);
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByRole('form')).toBeNull();
  unmount();
  mockSession();
  render(<QuickWindow kind="quick-add" />);
  const form = within(await screen.findByRole('form'));
  expect((form.getByLabelText('Platform') as HTMLSelectElement).value).toBe('');
  fireEvent.change(form.getByLabelText('Kullanıcı adı'), { target: { value: 'synthetic-user' } });
  fireEvent.change(form.getByLabelText('Parola', { exact: true }), { target: { value: 'synthetic-only' } });
  fireEvent.click(form.getByRole('button', { name: 'Kaydet' }));
  expect(mock.invoke).toHaveBeenCalledWith('vault_request', { request: expect.objectContaining({
    action: 'quickCreate', token: session.token, revision: 4,
    account: expect.objectContaining({ username: 'synthetic-user', platformId: 'other' }),
  }) });
});

it('masks sensitive details in privacy mode and handles Ctrl+K and Ctrl+L within the app', async () => {
  const onLock = vi.fn();
  render(<App data={session.state} onLock={onLock} privacy />);
  fireEvent.click(screen.getByRole('button', { name: /^Steam 2 kayıtlı hesap/ }));
  const details = within(screen.getByRole('complementary', { name: 'Hesap Detayları' }));
  expect(details.queryByText(session.state.accounts[0].username)).toBeNull();
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
  await waitFor(() => expect(document.activeElement === screen.getByRole('searchbox')).toBe(true));
  fireEvent.keyDown(window, { key: 'l', ctrlKey: true, altKey: true });
  expect(onLock).not.toHaveBeenCalled();
  fireEvent.keyDown(window, { key: 'l', ctrlKey: true });
  expect(onLock).toHaveBeenCalledOnce();
});

it('saves an unassigned account under Other and opens a real security finding in the vault', () => {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Yeni Hesap' }));
  const form = within(screen.getByRole('form', { name: 'Yeni Hesap' }));
  expect((form.getByLabelText('Platform') as HTMLSelectElement).value).toBe('');
  fireEvent.change(form.getByLabelText('Kullanıcı adı'), { target: { value: 'new-synthetic' } });
  fireEvent.change(form.getByLabelText('Parola', { exact: true }), { target: { value: 'password-fake' } });
  fireEvent.click(form.getByRole('button', { name: 'Kaydet' }));
  expect(screen.getByRole('button', { name: /^Diğer/ })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Güvenlik' }));
  expect(screen.queryByText('password-fake')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Diğer new-synthetic/ }));
  const details = within(screen.getByRole('complementary', { name: 'Hesap Detayları' }));
  expect(details.getAllByText('new-synthetic').length).toBeGreaterThan(0);
});

it('captures a changed shortcut and saves only the selected independent toggle', async () => {
  const prefs = { locale: 'tr', shortcuts: true, addKey: 'Ctrl+Alt+A', findKey: 'Ctrl+Alt+F', openKey: 'Ctrl+Alt+P' };
  mock.invoke.mockImplementation((_command, args) => {
    if (args.action === 'status') return Promise.resolve({ prefs: { ...prefs }, conflict: false, autostart: false });
    if (args.action === 'preferences') Object.assign(prefs, args.prefs);
    return Promise.resolve();
  });
  render(<DesktopSettings section="shortcuts" t={messages('tr')} locale="tr" onLocale={vi.fn()} privacy={false} onPrivacy={vi.fn()} />);
  const add = await screen.findByRole('checkbox', { name: 'Hızlı kayıt' });
  fireEvent.click(add);
  await waitFor(() => expect((add as HTMLInputElement).checked).toBe(false));
  expect((screen.getByRole('checkbox', { name: 'Hızlı arama' }) as HTMLInputElement).checked).toBe(true);
  fireEvent.keyDown(screen.getByRole('textbox', { name: /Hızlı arama ·/ }), { key: 'g', code: 'KeyG', ctrlKey: true, altKey: true });
  await waitFor(() => expect(prefs.findKey).toBe('Ctrl+Alt+G'));
  expect(prefs.openKey).toBe('Ctrl+Alt+P');
});
