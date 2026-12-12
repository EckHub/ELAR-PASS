import { Cloud, CodeXml, Folder, Gamepad2, Globe, Mail, Monitor, Music2, Shield, ShoppingCart, Users, Wallet } from 'lucide-react';
import type { Category, Platform } from '../data/platforms';

export const presetIcons = {
  website: Globe, game: Gamepad2, mail: Mail, screen: Monitor, shopping: ShoppingCart, cloud: Cloud,
  code: CodeXml, wallet: Wallet, music: Music2, shield: Shield, people: Users, folder: Folder,
};

const categoryIcons: Partial<Record<Category, keyof typeof presetIcons>> = {
  games: 'game', social: 'people', communication: 'people', mail: 'mail', development: 'code', music: 'music',
  cloud: 'cloud', finance: 'wallet', shopping: 'shopping', technology: 'screen', websites: 'website',
  ai: 'code', entertainment: 'screen', productivity: 'folder', education: 'folder', travel: 'website', design: 'screen',
};

export default function PlatformMark({ platform }: { platform: Platform }) {
  const preset = platform.icon?.kind === 'preset' ? platform.icon : undefined;
  const Icon = presetIcons[preset?.name ?? categoryIcons[platform.category as Category] ?? 'website'];
  const localLogo = platform.logo && !platform.builtInId ? ' catalog-platform-logo' : '';
  return <span aria-hidden="true" className={`platform-mark ${platform.builtInId ?? 'custom-platform'}${localLogo}`}
    data-platform={platform.id}
    style={preset ? { backgroundColor: preset.color, color: '#fff' } : undefined}>
    {platform.logo ? <img src={platform.logo} alt="" width={25} height={25} />
      : platform.icon?.kind === 'image' && /^[A-Za-z0-9+/]+={0,2}$/.test(platform.icon.png)
        ? <img className="custom-raster" src={`data:image/png;base64,${platform.icon.png}`} alt="" width={25} height={25} />
        : <Icon size={22} />}
  </span>;
}
