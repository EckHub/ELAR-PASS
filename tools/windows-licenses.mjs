import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

const legalName = /^(?:licen[cs]e|copying|notice|copyright|unlicense|third[-_ ]party)(?:[._-].*)?$/i;
const licenseFallback = {
  'alloc-stdlib@0.3.0': 'alloc-stdlib-0.3.0.txt',
  'selectors@0.41.0': 'MPL-2.0.txt',
  'webview2-com@0.39.1': 'webview2-rs-0.39.1.txt',
  'webview2-com-sys@0.39.1': 'webview2-rs-0.39.1.txt',
};

function docsIn(directory) {
  return readdirSync(directory, { withFileTypes: true })
    .filter(entry => entry.isFile() && legalName.test(entry.name))
    .map(entry => join(directory, entry.name)).sort();
}

function rustRuntimePackages(metadata) {
  const packages = new Map(metadata.packages.map(pkg => [pkg.id, pkg]));
  const dependencies = new Map(metadata.resolve.nodes.map(node => [node.id, node.deps]));
  const root = metadata.resolve.root;
  const visited = new Set([root]);
  const pending = [root];
  const result = [];
  for (const id of pending) {
    for (const dependency of dependencies.get(id)) {
      if (visited.has(dependency.pkg) || !dependency.dep_kinds.some(kind => kind.kind === null)) continue;
      visited.add(dependency.pkg);
      const pkg = packages.get(dependency.pkg);
      if (pkg.targets.every(target => target.kind.includes('proc-macro'))) continue;
      pending.push(pkg.id);
      result.push(pkg);
    }
  }
  return result.sort((a, b) => a.name.localeCompare(b.name, 'en') || a.version.localeCompare(b.version, 'en'));
}

export function writeThirdPartyNotices({ root, work, target, nsis, env, offline }) {
  const meta = JSON.parse(execFileSync('cargo', [
    'metadata', '--format-version', '1', '--locked', ...offline, '--filter-platform', target,
    '--manifest-path', 'src-tauri/Cargo.toml',
  ], { cwd: root, env, maxBuffer: 32 * 1024 * 1024 }));
  const supplied = join(root, 'src-tauri', 'installer', 'licenses');
  const sections = ['ELAR PASS — Third-party licenses and notices',
    'Application source: https://github.com/EckHub/ELAR-PASS',
    'See NOTICE.md for artwork provenance and trademark notices. See RUST-LIBRARY-NOTICES.html for the Rust standard library.'];
  function include(title, source, docs) {
    if (!docs.length) throw new Error(`Missing license text for ${title}.`);
    sections.push(`\n=== ${title} ===\n${source}`);
    for (const doc of new Set(docs)) {
      const license = readFileSync(doc);
      const encoding = license[0] === 0xff && license[1] === 0xfe ? 'utf16le' : 'utf8';
      sections.push(`--- ${basename(doc)} ---\n${license.toString(encoding).trim()}`);
    }
  }

  const npmPackages = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')).packages;
  for (const [path, pkg] of Object.entries(npmPackages).sort()) {
    if (!path || pkg.dev) continue;
    const directory = join(root, path);
    const manifest = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'));
    if (manifest.version !== pkg.version) throw new Error(`Lockfile mismatch for ${manifest.name}.`);
    include(`${manifest.name} ${pkg.version} (${manifest.license})`, pkg.resolved, docsIn(directory));
  }

  const rustPackages = rustRuntimePackages(meta);
  for (const pkg of rustPackages) {
    const directory = dirname(pkg.manifest_path);
    const docs = docsIn(directory);
    if (pkg.license_file) docs.push(resolve(directory, pkg.license_file));
    const fallback = licenseFallback[`${pkg.name}@${pkg.version}`];
    if (!docs.length && fallback) docs.push(join(supplied, fallback));
    include(`${pkg.name} ${pkg.version} (${pkg.license ?? 'see license text'})`,
      `https://crates.io/crates/${pkg.name}/${pkg.version}`, docs);
  }

  const webView = rustPackages.find(pkg => pkg.name === 'webview2-com-sys');
  const webViewLoader = join(dirname(webView.manifest_path), 'x64', 'WebView2LoaderStatic.lib');
  const loaderHash = createHash('sha256').update(readFileSync(webViewLoader)).digest('hex');
  if (loaderHash !== '89c6b872783b8f6c3cedbff618adb42082d455c615453ae10cfc753f1e8f25d8') {
    throw new Error('The WebView2 loader changed. Review its bundled SDK license.');
  }
  include('Microsoft WebView2 SDK 1.0.3800.47 — static loader',
    'https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3800.47',
    [join(supplied, 'WebView2-SDK-1.0.3800.47-LICENSE.txt'), join(supplied, 'WebView2-SDK-1.0.3800.47-NOTICE.txt')]);
  include('Feather artwork used by Lucide', 'https://github.com/feathericons/feather/tree/v4.29.2',
    [join(supplied, 'Feather-MIT.txt')]);
  include('Platform artwork covered by Creative Commons terms',
    'See NOTICE.md for the source and terms of individual assets.',
    [join(supplied, 'CC0-1.0.txt'), join(supplied, 'CC-BY-SA-4.0.txt')]);
  include('NSIS, Modern UI 2 and NSISdl', 'https://github.com/negrutiu/nsis/releases',
    [join(nsis, 'COPYING'), join(nsis, 'Docs', 'Modern UI 2', 'License.txt'), join(nsis, 'Docs', 'NSISdl', 'License.txt')]);
  include('Tauri NSIS utilities 0.6.1',
    'https://github.com/tauri-apps/nsis-tauri-utils/tree/nsis_tauri_utils-v0.6.1',
    [join(supplied, 'nsis-utils-0.6.1-MIT.txt'), join(supplied, 'nsis-utils-0.6.1-Apache-2.0.txt')]);

  const release = join(work, target, 'release');
  mkdirSync(release, { recursive: true });
  const notices = join(release, 'THIRD-PARTY-LICENSES.txt');
  writeFileSync(notices, sections.join('\n\n') + '\n');
  const sysroot = execFileSync('rustc', ['--print', 'sysroot'], { env, encoding: 'utf8' }).trim();
  const rustNotices = join(release, 'RUST-LIBRARY-NOTICES.html');
  copyFileSync(join(sysroot, 'share', 'doc', 'rust', 'COPYRIGHT-library.html'), rustNotices);
  console.log(`Collected license texts for ${rustPackages.length} Rust runtime packages and bundled components.`);
  return { [notices]: basename(notices), [rustNotices]: basename(rustNotices) };
}
