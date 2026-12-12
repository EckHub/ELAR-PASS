import { version as appVersion } from '../../package.json';
import { useEffect, useState } from 'react';
import { Bug, CodeXml, ExternalLink, GitFork, Heart, Megaphone, Monitor, RefreshCw, Scale, ShieldCheck, ShoppingCart, Target, Users, Vault } from 'lucide-react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import brandLogo from '../assets/elar-pass.svg?no-inline';
import { desktopAction } from '../data/vault';
import type { Messages } from '../i18n';

type ReleaseUpdate = { version: string; prerelease: boolean };

const localLinks = { hub: 'https://eckhub.com/', license: 'https://www.gnu.org/licenses/gpl-3.0.html', repository: null as string | null };

export function BrowserLink({ address, className = 'secondary', children, onError }: {
  address: string; className?: string; children: React.ReactNode; onError?: () => void;
}) {
  return <a className={className} href={address} rel="noopener noreferrer" target="_blank" onClick={event => {
    if (isTauri?.()) {
      event.preventDefault();
      void desktopAction('openLink', { address }).catch(() => onError?.());
    }
  }}>{children}</a>;
}

export default function ProductPages({ page, t }: { page: 'about' | 'discoverHub'; t: Messages }) {
  const [links, setLinks] = useState(localLinks);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<{ update: ReleaseUpdate | null } | 'error' | null>(null);
  const [linkError, setLinkError] = useState(false);

  useEffect(() => {
    if (!isTauri?.()) return;
    let active = true;
    void desktopAction<typeof localLinks>('productLinks').then(next => { if (active) setLinks(next); }).catch(() => {});
    return () => { active = false; };
  }, []);

  async function check() {
    setChecking(true);
    setResult(null);
    try { setResult({ update: await invoke<ReleaseUpdate | null>('check_release') }); }
    catch { setResult('error'); }
    finally { setChecking(false); }
  }

  const reportError = () => setLinkError(true);
  const error = linkError && <p role="alert">{t.linkError}</p>;
  if (page === 'discoverHub') return <div className="settings-grid product-page">
    <section className="settings-card settings-span hub-hero">
      <h2 className="hub-wordmark">ECK<span>HUB</span></h2><p>{t.hubInfo}</p>
      <h3>{t.hubHeadline}</h3><p>{t.hubDescription}</p>
    </section>
    <div className="settings-span hub-services">
      {([[CodeXml, t.software, t.softwareText], [Monitor, t.webDesign, t.webDesignText], [Megaphone, t.advertising, t.advertisingText]] as const)
        .map(([Icon, title, copy]) => <section className="settings-card" key={String(title)}><h2><Icon size={16} />{title}</h2><p>{copy}</p></section>)}
    </div>
    <section className="settings-card settings-span">
      <h2>{t.projects}</h2>
      {([[ShoppingCart, 'ECK SATIŞ', t.salesText, t.live], [Monitor, 'ELAR Cafe Takip', t.cafeText, t.inDevelopment],
        [ShieldCheck, 'ELAR PASS', t.productInfo, t.live]] as const).map(([Icon, name, description, status]) =>
        <div className="hub-project" key={name}><span><Icon size={17} /></span><div>
          <h3>{name}</h3><p>{description}</p><small>{status}</small>
        </div></div>)}
    </section>
    <div className="settings-card settings-span">
      <BrowserLink address={links.hub} className="primary" onError={reportError}>{t.visitHub}<ExternalLink size={14} /></BrowserLink>
      {error}
    </div>
  </div>;

  return <div className="settings-grid product-page">
    <section className="settings-card settings-span">
      <div className="product-brand"><img src={brandLogo} width={48} height={48} alt="" /><div>
        <h2>ELAR PASS</h2><p>{t.aboutTagline}</p><small>v{appVersion} · GPL-3.0-only</small>
      </div></div>
      <h3>{t.aboutWhat}</h3><p>{t.aboutPurpose}</p>
      <p>{t.aboutNoncommercial}</p>
      <ul className="product-benefits">
        {([[Heart, t.free], [CodeXml, t.openSource], [Vault, t.localStorage], [ShieldCheck, t.adFree]] as const)
          .map(([Icon, label]) => <li key={label}><Icon size={16} />{label}</li>)}
      </ul>
    </section>
    {([[Target, t.why, t.whyText], [Users, t.community, t.communityText], [ShieldCheck, t.privacyTitle, t.privacyText],
      [Scale, t.licenseTitle, t.licenseText]] as const).map(([Icon, title, copy]) =>
      <section key={title} className="settings-card"><h2><Icon size={17} />{title}</h2><p>{copy}</p></section>)}
    <section className="settings-card settings-span">
      <h2>{t.projectLinks}</h2>
      <div className="settings-buttons">
        {links.repository && <>
          <BrowserLink address={links.repository} onError={reportError}><CodeXml size={15} />{t.source}</BrowserLink>
          <BrowserLink address={`${links.repository}/issues`} onError={reportError}><Bug size={15} />{t.issues}</BrowserLink>
          <BrowserLink address={`${links.repository}/pulls`} onError={reportError}><GitFork size={15} />{t.contribute}</BrowserLink>
        </>}
        <BrowserLink address={links.license} onError={reportError}><Scale size={15} />{t.license}</BrowserLink>
        {links.repository && <>
          <BrowserLink address={`${links.repository}/releases`} onError={reportError}><ExternalLink size={15} />{t.updates}</BrowserLink>
          <button className="secondary" disabled={checking} onClick={() => void check()}><RefreshCw size={15} />{t.checkUpdates}</button>
        </>}
      </div>
      {!links.repository && <p>{t.repositoryPending}</p>}
      {result === 'error' ? <p role="alert">{t.updateError}</p>
        : result && <p role="status">{result.update
          ? (result.update.prerelease ? t.updatePreviewAvailable : t.updateAvailable).replace('{version}', result.update.version)
          : t.updateCurrent}</p>}
      {error}
    </section>
  </div>;
}
