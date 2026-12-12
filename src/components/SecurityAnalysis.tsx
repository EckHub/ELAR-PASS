import { ChevronRight, Copy, Layers, ShieldCheck, ShieldAlert } from 'lucide-react';
import type { Account } from '../data/accounts';
import type { Platform } from '../data/platforms';
import type { Messages } from '../i18n';

export function analyzePasswords(accounts: Account[]) {
  const counts = new Map<string, number>();
  for (const { password } of accounts) if (password) counts.set(password, (counts.get(password) ?? 0) + 1);
  return accounts.flatMap(account => {
    if (!account.password) return [];
    const weak = [...account.password].length < 12 || /^(password|qwerty|123456|parola)/i.test(account.password)
      || new Set(account.password).size < 5;
    const duplicate = (counts.get(account.password) ?? 0) > 1;
    return weak || duplicate ? [{ id: account.id, label: account.alias || account.username || account.email, weak, duplicate }] : [];
  });
}

export default function SecurityAnalysis({ accounts, platforms, privacy, t, onSelect }: {
  accounts: Account[]; platforms: Platform[]; privacy: boolean; t: Messages; onSelect: (id: string) => void;
}) {
  const findings = analyzePasswords(accounts);
  const weak = findings.filter(item => item.weak);
  const reused = findings.filter(item => item.duplicate);
  const analyzed = accounts.filter(account => !!account.password).length;
  const stats = [
    { title: t.totalAccounts, value: accounts.length, Icon: Layers, tone: '' },
    { title: t.analyzedAccounts, value: analyzed, Icon: ShieldCheck, tone: '' },
    { title: t.weakPassword, value: weak.length, Icon: ShieldAlert, tone: 'warning' },
    { title: t.reusedPassword, value: reused.length, Icon: Copy, tone: 'danger' },
  ];
  return <div className="settings-grid">
    {stats.map(({ title, value, Icon, tone }) => <article key={title} className={`settings-card security-stat ${tone}`}>
      <p><Icon size={15} />{title}</p><strong>{value}</strong>
    </article>)}
    {!!analyzed && [{ title: t.weakPasswords, entries: weak, Icon: ShieldAlert }, { title: t.reusedPasswords, entries: reused, Icon: Copy }]
      .map(({ title, entries, Icon }) => <section className="settings-card" key={title}><h2>{title}</h2>
        {entries.length ? <ul className="finding-list">{entries.map(item => {
          const platform = platforms.find(entry => entry.id === accounts.find(account => account.id === item.id)?.platformId);
          return <li key={item.id}><button className="settings-action" type="button" onClick={() => onSelect(item.id)}>
            <Icon size={15} /><span><strong>{platform?.name ?? t.otherPlatform}</strong>
              {!privacy && item.label && <small>{item.label}</small>}</span><ChevronRight size={15} />
          </button></li>;
        })}</ul> : <p>{t.noFindings}</p>}
      </section>)}
    <p className="settings-span settings-note">{analyzed ? t.analysisHint : t.noAnalysis}</p>
  </div>;
}
