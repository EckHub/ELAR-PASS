import steamLogo from '../assets/platforms/steam.svg?no-inline';
import riotLogo from '../assets/platforms/riotgames.svg?no-inline';
import faceitLogo from '../assets/platforms/faceit.svg?no-inline';
import discordLogo from '../assets/platforms/discord.svg?no-inline';
import githubLogo from '../assets/platforms/github.svg?no-inline';
import cloudflareLogo from '../assets/platforms/cloudflare.svg?no-inline';
import spotifyLogo from '../assets/platforms/spotify.svg?no-inline';

export const categories = ['games', 'social', 'development', 'music'] as const;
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
export type Platform = {
  id: PlatformId;
  name: string;
  category: string;
  builtInId?: BuiltInPlatformId;
  logo?: string;
  site?: string;
  download?: string;
  fields?: { id: string; label: string }[];
};
export type CatalogCategory = { id: string; name: string };
export const platforms: Platform[] = builtInPlatforms.map(platform => ({ ...platform, builtInId: platform.id }));

export function searchText(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ı', 'i');
}
