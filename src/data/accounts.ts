import type { PlatformId } from './platforms';

export type Account = {
  id: string;
  platformId: PlatformId;
  alias: string;
  username: string;
  email: string;
  favorite: boolean;
  password: string;
  notes: string;
  recoveryCodes: string;
  profile: string;
  fields: Record<string, string>;
  sample?: boolean;
  url?: string;
  updatedAt?: number;
};

export type AccountDraft = Omit<Account, 'id' | 'favorite' | 'sample'>;
export const presetLabels = ['personal', 'work', 'school', 'primary', 'secondary', 'backup', 'shared', 'family',
  'gaming', 'social', 'developer', 'trial', 'other'] as const;

function sampleAccount(id: string, platformId: PlatformId, alias = '', favorite = false): Account {
  const prefix = id.replaceAll('-', '_');
  const username = `demo_${prefix}`;
  return {
    id, platformId, alias, username, email: `${id}@elar-pass.example`, favorite,
    password: `DEMO-${username}-01!`, profile: platformId === 'riot' ? `${username}#DEMO` : username,
    notes: '', recoveryCodes: '', fields: {}, sample: true,
  };
}

export const demoAccounts: Account[] = [
  sampleAccount('steam', 'steam', '', true),
  sampleAccount('steam-deck', 'steam', 'Steam Deck'),
  sampleAccount('riot', 'riot'),
  sampleAccount('riot-arena', 'riot', 'Arena'),
  sampleAccount('faceit', 'faceit'),
  sampleAccount('discord', 'discord', '', true),
  sampleAccount('github', 'github', '', true),
  sampleAccount('cloudflare', 'cloudflare'),
  sampleAccount('spotify', 'spotify'),
];

export function createAccount(draft: AccountDraft, existing?: Account): Account {
  return { ...existing, ...draft, id: existing?.id ?? crypto.randomUUID(), favorite: existing?.favorite ?? false, updatedAt: Date.now() };
}
