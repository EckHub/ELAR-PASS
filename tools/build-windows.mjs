import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const work = join(root, 'src-tauri', 'target', 'windows-release');
const target = 'x86_64-pc-windows-msvc';
const offline = process.argv.slice(2);
if (process.platform !== 'win32' || offline.some(arg => arg !== '--offline')) {
  throw new Error('Usage on Windows: npm run build:windows -- [--offline]');
}

const nsis = process.env.NSIS_PATH;
if (!nsis || !existsSync(join(nsis, 'Stubs', 'zlib-amd64-unicode'))) {
  throw new Error('Set NSIS_PATH to the directory of an AMD64 Unicode NSIS distribution.');
}

const mappings = new Map();
function remap(directory, logicalPath) {
  const absolute = resolve(directory);
  for (const candidate of new Set([absolute, existsSync(absolute) ? realpathSync(absolute) : absolute])) {
    const path = candidate.replace(/^\\\\\?\\/, '');
    mappings.set(path, logicalPath);
    mappings.set(path.replaceAll('\\', '/'), logicalPath);
  }
}
remap(homedir(), '/build/home');
remap(process.env.USERPROFILE || homedir(), '/build/home');
remap(process.env.CARGO_HOME || join(homedir(), '.cargo'), '/build/cargo');
remap(process.env.RUSTUP_HOME || join(homedir(), '.rustup'), '/build/rustup');
remap(execFileSync('rustc', ['--print', 'sysroot'], { encoding: 'utf8' }).trim(), '/build/rust');
remap(root, '/build/elar-pass');
remap(work, '/build/target');

const priorFlags = process.env.CARGO_ENCODED_RUSTFLAGS?.split('\x1f')
  ?? (process.env.RUSTFLAGS || '').trim().split(/\s+/).filter(Boolean);
const env = {
  ...process.env,
  CARGO_TARGET_DIR: work,
  CARGO_PROFILE_RELEASE_DEBUG: '0',
  CARGO_ENCODED_RUSTFLAGS: [
    ...priorFlags,
    ...Array.from(mappings, ([path, logical]) => `--remap-path-prefix=${path}=${logical}`),
    '-Clink-arg=/PDBALTPATH:%_PDB%',
  ].join('\x1f'),
};

const cli = join(root, 'node_modules', '@tauri-apps', 'cli', 'tauri.js');
function tauri(args) {
  const result = spawnSync(process.execPath, [cli, ...args], { cwd: root, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

tauri(['build', '--target', target, '--no-bundle', '--', '--locked', ...offline]);

const exe = readFileSync(join(work, target, 'release', 'ELAR PASS.exe'));
const privateRoots = [
  ...mappings.keys(),
  ':/Users/',
  ':\\Users\\',
];
for (const data of [exe.toString('latin1'), exe.toString('utf16le'), exe.subarray(1).toString('utf16le')]) {
  const text = data.toLowerCase();
  if (privateRoots.some(path => text.includes(path.toLowerCase()))) {
    throw new Error('Release EXE contains a local build path.');
  }
}

const { writeThirdPartyNotices } = await import('./windows-licenses.mjs');
const resources = writeThirdPartyNotices({ root, work, target, nsis, env, offline });
const config = { bundle: { active: true, resources } };
tauri(['bundle', '--target', target, '--bundles', 'nsis', '--ci', '--config', JSON.stringify(config)]);
