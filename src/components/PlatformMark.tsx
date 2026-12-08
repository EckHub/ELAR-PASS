import type { Platform } from '../data/platforms';

export default function PlatformMark({ platform }: { platform: Platform }) {
  return <span aria-hidden="true" className={`platform-mark ${platform.builtInId ?? 'custom-platform'}`}>
    {platform.logo ? <img src={platform.logo} alt="" width={25} height={25} /> : <Grid2X2 size={25} />}
  </span>;
}
import { Grid2X2 } from 'lucide-react';
