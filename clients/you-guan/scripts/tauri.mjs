import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const tauriDir = join(repo, 'src-tauri');
const require = createRequire(import.meta.url);
const cli = join(dirname(require.resolve('@tauri-apps/cli/package.json')), 'tauri.js');
const args = process.argv.slice(2);
const separator = args.indexOf('--');
const options = separator === -1 ? args : args.slice(0, separator);
const exportSource = process.platform === 'win32' && args[0] === 'build' &&
  !options.some((arg) => ['-h', '--help', '-V', '--version', '-d', '--debug'].includes(arg));

const build = spawnSync(process.execPath, [cli, ...args], { cwd: repo, stdio: 'inherit' });
if (build.error) throw build.error;
if (build.status !== 0) process.exit(build.status ?? 1);
if (!exportSource) process.exit(0);

function cargoMetadata(cwd) {
  return JSON.parse(execFileSync('cargo', ['metadata', '--no-deps', '--format-version', '1'], {
    cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'],
  }));
}

const targetOption = options.findIndex((arg) => arg === '-t' || arg === '--target');
const target = targetOption === -1
  ? options.find((arg) => arg.startsWith('--target='))?.slice('--target='.length)
  : options[targetOption + 1];
const { target_directory: targetDir } = cargoMetadata(tauriDir);
const release = join(targetDir, target ?? '', 'release');
const bundle = join(release, 'bundle');
const source = join(bundle, 'source');
const staging = join(bundle, '.source-staging');
const previous = join(staging, 'previous');
const next = join(staging, 'next');

function moveEntries(from, to, moved) {
  for (const name of readdirSync(from)) {
    renameSync(join(from, name), join(to, name));
    moved.push(name);
  }
}

execFileSync(process.execPath, [join(repo, 'scripts/build-plugins.mjs')], {
  cwd: repo, stdio: 'inherit',
});

mkdirSync(bundle, { recursive: true });
mkdirSync(staging);
let preserveStaging = false;
try {
  mkdirSync(next);
  copyFileSync(join(release, 'YouGuan.exe'), join(next, 'YouGuan.exe'));

  // Preserve the resource layout used by the Windows package.
  const resources = join(tauriDir, 'resources');
  const packagedResources = {
    le: ['jp_launcher.exe', 'LoaderDll.dll', 'LocaleEmulator.dll', 'LICENSE-LGPL.txt'],
    net_guard: ['net_guard.exe'],
  };
  for (const [directory, names] of Object.entries(packagedResources)) {
    const output = join(next, 'resources', directory);
    mkdirSync(output, { recursive: true });
    for (const name of names) {
      copyFileSync(join(resources, directory, name), join(output, name));
    }
  }

  const plugins = join(repo, 'plugins');
  for (const dir of readdirSync(plugins, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const plugin = join(plugins, dir.name);
    const manifest = join(plugin, 'plugin.json');
    if (!existsSync(manifest) || !existsSync(join(plugin, 'Cargo.toml'))) continue;

    const { entry } = JSON.parse(readFileSync(manifest, 'utf8'));
    const pluginTarget = cargoMetadata(plugin).target_directory;
    const executable = join(pluginTarget, 'release', basename(entry.path));
    const output = join(next, 'plugins', dir.name);
    const destination = join(output, entry.path);
    mkdirSync(dirname(destination), { recursive: true });
    copyFileSync(manifest, join(output, 'plugin.json'));
    copyFileSync(executable, destination);
  }

  if (!existsSync(source)) {
    renameSync(next, source);
  } else {
    // Explorer can hold the source directory open while its entries remain movable.
    mkdirSync(previous);
    const backedUp = [];
    const published = [];
    try {
      moveEntries(source, previous, backedUp);
      moveEntries(next, source, published);
    } catch (error) {
      preserveStaging = true;
      for (const name of published) renameSync(join(source, name), join(next, name));
      for (const name of backedUp) renameSync(join(previous, name), join(source, name));
      preserveStaging = false;
      throw error;
    }
  }
  console.log(`可复制的构建产物：${source}`);
} finally {
  // If restoring the previous export failed, keep it available for recovery.
  if (!preserveStaging) {
    rmSync(staging, { recursive: true, force: true });
  }
}
