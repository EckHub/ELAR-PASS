import steamLogo from '../assets/platforms/steam.svg?no-inline';
import riotLogo from '../assets/platforms/riotgames.svg?no-inline';
import faceitLogo from '../assets/platforms/faceit.svg?no-inline';
import discordLogo from '../assets/platforms/discord.svg?no-inline';
import githubLogo from '../assets/platforms/github.svg?no-inline';
import cloudflareLogo from '../assets/platforms/cloudflare.svg?no-inline';
import spotifyLogo from '../assets/platforms/spotify.svg?no-inline';
import directory from './platform-catalog.json';
import logoManifest from '../assets/platforms/catalog/manifest.json';

const catalogLogoUrls = import.meta.glob<string>('../assets/platforms/catalog/*.{svg,png}', {
  eager: true, import: 'default', query: '?url&no-inline',
});
const catalogLogos = new Map(Object.entries(logoManifest).map(([id, { file }]) =>
  [id, catalogLogoUrls[`../assets/platforms/catalog/${file}`]]));

export const categories = Object.keys(directory) as (keyof typeof directory)[];
export type Category = (typeof categories)[number];

const builtInPlatforms = [
  { id: 'steam', name: 'Steam', category: 'games', logo: steamLogo, site: 'https://store.steampowered.com/', download: 'https://store.steampowered.com/about/' },
  { id: 'riot', name: 'Riot Games', category: 'games', logo: riotLogo, site: 'https://www.riotgames.com/' },
  { id: 'faceit', name: 'FACEIT', category: 'games', logo: faceitLogo, site: 'https://www.faceit.com/en', download: 'https://www.faceit.com/en/client-beta' },
  { id: 'discord', name: 'Discord', category: 'social', logo: discordLogo, site: 'https://discord.com/', download: 'https://discord.com/download' },
  { id: 'github', name: 'GitHub', category: 'development', logo: githubLogo, site: 'https://github.com/' },
  { id: 'cloudflare', name: 'Cloudflare', category: 'development', logo: cloudflareLogo, site: 'https://www.cloudflare.com/' },
  { id: 'spotify', name: 'Spotify', category: 'music', logo: spotifyLogo, site: 'https://open.spotify.com/', download: 'https://www.spotify.com/download/windows/' },
] as const;

export type BuiltInPlatformId = (typeof builtInPlatforms)[number]['id'];
export type PlatformId = string;
export const iconNames = ['website', 'game', 'mail', 'screen', 'shopping', 'cloud', 'code', 'wallet', 'music', 'shield', 'people', 'folder'] as const;
export const iconColors = ['#5146bd', '#2359d6', '#087c99', '#168449', '#b9440d', '#bf2331', '#b82168', '#263244'] as const;
export type PlatformIcon = { kind: 'preset'; name: typeof iconNames[number]; color: typeof iconColors[number] }
  | { kind: 'image'; png: string };
export type Platform = {
  id: PlatformId;
  name: string;
  category: string;
  builtInId?: BuiltInPlatformId;
  logo?: string;
  site?: string;
  download?: string;
  icon?: PlatformIcon;
  fields?: { id: string; label: string }[];
};
export type CatalogCategory = { id: string; name: string };
export const platforms: Platform[] = [
  ...builtInPlatforms.map(platform => ({ ...platform, builtInId: platform.id })),
  ...categories.flatMap(category => directory[category].map(([id, name, site]) => ({
    id, name, category, site, logo: catalogLogos.get(id),
  }))),
];
export const platformIds = new Set(platforms.map(({ id }) => id));
export const recommendedIds = [
  'google', 'microsoft', 'instagram', 'facebook', 'steam', 'discord', 'apple', 'amazon',
  'tiktok', 'x', 'netflix', 'spotify', 'chatgpt', 'epic-games', 'riot', 'github',
] as const;

// Editorial ranking bundled with the catalog. Unranked entries are alphabetical.
export const popularity = new Map<string, number>([
  ...recommendedIds, 'youtube', 'whatsapp', 'xbox', 'playstation', 'reddit', 'linkedin',
  'gmail', 'outlook', 'twitch', 'telegram', 'nintendo', 'dropbox', 'canva', 'notion', 'claude',
].map((id, index) => [id, index]));

export function websiteAddress(value: string) {
  const address = value.trim();
  if (!address || /[\u0000-\u001f\u007f\\]/.test(address) || address.startsWith('/')) return undefined;
  const http = /^https?:\/\//i;
  if (!http.test(address) && /^[a-z][a-z\d+.-]*:\/\//i.test(address)) return undefined;
  const target = address.replace(http, '');
  if (!target || target.startsWith('/')) return undefined;
  try {
    const url = new URL(`https://${target}`);
    return !url.username && !url.password ? url.href : undefined;
  } catch { return undefined; }
}

export function searchText(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ı', 'i');
}
