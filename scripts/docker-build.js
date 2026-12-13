#!/usr/bin/env bun
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const PROXY_NAMES = ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'all_proxy', 'no_proxy'];
const TARGETS = [
  ['control-server', 'ranxin-control', 'server/Dockerfile', 'rust'],
  ['control-runtime', 'ranxin-control/mcp-runtime', 'Dockerfile', 'rust'],
  ['data-server', 'ranxin-data', 'server/Dockerfile', 'rust'],
  ['tools-server', 'ranxin-tools/server', 'Dockerfile', 'rust'],
  ['view-server', 'ranxin-view/server', 'Dockerfile', 'rust'],
  ['view-mcp', 'ranxin-view/mcp-doc', 'Dockerfile', 'rust'],
  ['memory-server', 'ranxin-agent-memory/server', 'Dockerfile', 'rust'],
  ['memory-mcp', 'ranxin-agent-memory/mcp-rust', 'Dockerfile', 'rust'],
  ...['control', 'data', 'tools', 'view'].map(name => [`${name}-web`, `ranxin-${name}/web`, 'Dockerfile', 'bun']),
  ['memory-web', 'ranxin-agent-memory/web', 'Dockerfile', 'bun'],
].map(([id, context, dockerfile, kind]) => ({ id, context: (context.startsWith('ranxin-data') ? 'infra/' : 'apps/') + context, dockerfile, kind }));

function parseArgs(args) {
  const command = args.shift() || 'list';
  if (!['list', 'check', 'build', 'report'].includes(command)) throw new Error('Expected list, check, build or report');
  const options = { command, targets: [], repeat: 2, wsl: null, builder: null, output: null, noCache: false };
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (key === '--no-cache') { options.noCache = true; continue; }
    if (!['--target', '--repeat', '--wsl', '--builder', '--output'].includes(key) || !args[i + 1] || args[i + 1].startsWith('--')) throw new Error(`Invalid argument: ${key}`);
    const value = args[++i];
    if (key === '--target') options.targets.push(...value.split(','));
    else if (key === '--repeat') options.repeat = Number(value);
    else options[key.slice(2)] = value;
  }
  if (!Number.isInteger(options.repeat) || options.repeat < 1 || options.repeat > 5) throw new Error('repeat must be between 1 and 5');
  if (options.targets.some(id => !TARGETS.some(t => t.id === id))) throw new Error('Unknown build target');
  if (options.command === 'build' && !options.targets.length) throw new Error('Build requires explicit --target (comma-separated IDs)');
  if (options.builder && !/^[a-zA-Z0-9_.-]+$/.test(options.builder)) throw new Error('Invalid builder name');
  return options;
}
function linuxPath(value) {
  const normalized = value.replace(/\\/g, '/');
  if (/^[a-zA-Z]:\//.test(normalized)) return `/mnt/${normalized[0].toLowerCase()}/${normalized.slice(3)}`;
  if (!normalized.startsWith('/')) throw new Error('An absolute path is required');
  return normalized;
}
function invocation(options, args) {
  if (options.wsl) return { exe: 'wsl.exe', args: ['-d', options.wsl, '--exec', 'env', ...PROXY_NAMES.flatMap(n => ['-u', n]), 'docker', ...args] };
  return { exe: 'docker', args };
}
function cleanEnv() {
  const env = { ...process.env };
  for (const key of PROXY_NAMES) delete env[key];
  return env;
}
function execute(options, args, onLine) {
  const call = invocation(options, args);
  return new Promise((resolve, reject) => {
    const child = spawn(call.exe, call.args, { cwd: ROOT, env: cleanEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    const capture = (stream, field) => {
      let pending = '';
      stream.setEncoding('utf8');
      stream.on('data', chunk => {
        if (field === 'stdout') stdout = (stdout + chunk).slice(-2_000_000);
        else stderr = (stderr + chunk).slice(-2_000_000);
        pending += chunk;
        const lines = pending.split(/\r?\n/); pending = lines.pop();
        for (const line of lines) onLine?.(line);
      });
      stream.on('end', () => { if (pending) onLine?.(pending); });
    };
    capture(child.stdout, 'stdout'); capture(child.stderr, 'stderr');
    child.on('error', reject);
    child.on('close', code => resolve({ code, stdout, stderr }));
  });
}
function buildArgs(target, options, revision, dirty = false) {
  const context = path.resolve(ROOT, target.context);
  const dockerfile = path.resolve(context, target.dockerfile);
  const tag = `ranxin-buildcheck/${target.id}:local`;
  const args = ['buildx', 'build', ...(options.builder ? ['--builder', options.builder] : []), '--load', '--progress=plain', '--tag', tag,
    '--label', `org.opencontainers.image.revision=${revision}`, '--label', `cc.ranxin.build.dirty=${dirty}`,
    ...PROXY_NAMES.flatMap(name => ['--build-arg', `${name}=`]),
    ...(options.noCache ? ['--no-cache'] : []), '--file', options.wsl ? linuxPath(dockerfile) : dockerfile,
    options.wsl ? linuxPath(context) : context];
  return { args, tag };
}
function checkTargets(targets = TARGETS) {
  const issues = [];
  for (const target of targets) {
    const context = path.resolve(ROOT, target.context);
    const source = fs.readFileSync(path.join(context, target.dockerfile), 'utf8');
    const ignore = path.join(context, '.dockerignore');
    if (!fs.existsSync(ignore)) issues.push(`${target.id}: missing context .dockerignore`);
    else {
      const text = fs.readFileSync(ignore, 'utf8');
      for (const token of ['node_modules', 'target', '.env', '.env.*', '.git']) if (!text.includes(token)) issues.push(`${target.id}: context exclusion missing ${token}`);
    }
    if (!/^# syntax=docker\/dockerfile:1\./m.test(source)) issues.push(`${target.id}: BuildKit syntax not declared`);
    if (target.kind === 'rust') {
      const distro = target.id === 'memory-server' ? 'trixie' : 'bookworm';
      if (!source.includes(`rust:1.92.0-slim-${distro}`)) issues.push(`${target.id}: unexpected Rust builder`);
      if (!source.includes(`FROM debian:${distro}-slim`)) issues.push(`${target.id}: builder/runtime ABI mismatch`);
      for (const token of ['target=/usr/local/cargo/registry', 'target=/usr/local/cargo/git', 'target=/app/target', '/out/', '--locked', 'CARGO_PROFILE_RELEASE_STRIP', 'mirrors.ustc.edu.cn']) if (!source.includes(token)) issues.push(`${target.id}: missing ${token}`);
      if (!/sharing=locked/.test(source)) issues.push(`${target.id}: compilation cache must be locked`);
      if (/COPY --from=builder\s+\/app\/target\//.test(source)) issues.push(`${target.id}: copying from transient cache mount`);
    } else {
      for (const token of ['oven/bun:1.4.4-slim', 'BUN_INSTALL_CACHE_DIR', 'target=/var/cache/bun', '--frozen-lockfile', 'FROM nginx:alpine']) if (!source.includes(token)) issues.push(`${target.id}: missing ${token}`);
    }
  }
  return issues;
}
async function snapshot(options) {
  const jobs = [
    ['engine', ['info', '--format', 'os={{.OSType}} arch={{.Architecture}} driver={{.Driver}} httpProxy={{if .HTTPProxy}}set{{else}}unset{{end}} httpsProxy={{if .HTTPSProxy}}set{{else}}unset{{end}}']],
    ['disk', ['system', 'df']],
    ['cache', ['buildx', 'du', ...(options.builder ? ['--builder', options.builder] : [])]],
  ];
  const result = {};
  for (const [key, args] of jobs) {
    const out = await execute(options, args);
    result[key] = { code: out.code, text: (out.stdout || out.stderr).slice(-40_000) };
  }
  return result;
}
function saveReport(options, report) {
  const json = JSON.stringify(report, null, 2) + '\n';
  if (options.output) {
    const dest = path.resolve(ROOT, options.output);
    if (!fs.existsSync(path.dirname(dest))) throw new Error('Report parent directory must exist');
    fs.writeFileSync(dest, json, { flag: 'wx' });
    console.log(`Report saved: ${options.output}`);
  } else console.log(json);
}
function validateOutput(options) {
  if (!options.output) return;
  const dest = path.resolve(ROOT, options.output);
  if (path.extname(dest) !== '.json') throw new Error('Report output must be a .json file');
  if (!fs.existsSync(path.dirname(dest))) throw new Error('Report parent directory must exist');
  if (fs.existsSync(dest)) throw new Error('Report output already exists; choose a new filename');
}
async function main(args) {
  const options = parseArgs(args);
  validateOutput(options);
  const targets = options.targets.length ? TARGETS.filter(t => options.targets.includes(t.id)) : TARGETS;
  if (options.command === 'list') { console.log(JSON.stringify(targets, null, 2)); return; }
  const issues = checkTargets(targets);
  if (options.command === 'check') { if (issues.length) throw new Error(issues.join('\n')); console.log(`Docker static checks passed: ${targets.length} independent targets`); return; }
  const report = { createdAt: new Date().toISOString(), proxyMode: 'client environment and build arguments cleared; daemon unchanged', cacheConditions: options.noCache ? 'Layer reuse disabled; cache mounts may still be warm' : 'First-observed and repeated builds, not proven cold', before: await snapshot(options), builds: [] };
  if (options.command === 'report') { saveReport(options, report); return; }
  if (issues.length) throw new Error(issues.join('\n'));
  if (Object.values(report.before).some(item => item.code !== 0)) throw new Error('Docker engine or Buildx is unavailable; no builds started');
  const { execFileSync } = require('node:child_process');
  const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  const dirty = execFileSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' }).trim().length > 0;
  report.source = { revision, dirty, note: dirty ? 'Build includes uncommitted working-tree inputs, not exactly the commit snapshot' : 'Clean commit snapshot' };
  let failed = false;
  for (const target of targets) {
    const { args, tag } = buildArgs(target, options, revision, dirty);
    for (let attempt = 1; attempt <= options.repeat; attempt++) {
      let cachedSteps = 0, transferredContexts = [];
      const started = performance.now();
      console.log(`Building ${target.id} (${attempt}/${options.repeat})`);
      const result = await execute(options, args, line => {
        if (/CACHED/.test(line)) cachedSteps++;
        if (/transferring context:/.test(line)) transferredContexts.push(line);
        if (/(?:load metadata|resolve image config|\bFROM\b|load build context|RUN --mount|COPY|exporting to image|bun install|cargo build|apt-get)/.test(line)) console.log(`[${target.id}] ${line}`);
        else if (/ERROR|error:|failed|FINISHED|DONE|CACHED|transferring context:/.test(line)) console.log(`[${target.id}] ${line}`);
      });
      const entry = { target: target.id, attempt, elapsedMs: Math.round(performance.now() - started), exitCode: result.code, cachedSteps, transferredContexts, tag };
      if (result.code !== 0) { entry.error = result.stderr.slice(-12000); report.builds.push(entry); failed = true; break; }
      const inspect = await execute(options, ['image', 'inspect', '--format', '{{json .Id}} {{.Size}}', tag]);
      const match = inspect.stdout.trim().match(/^("[^"]+")\s+(\d+)$/);
      if (match) { entry.imageId = JSON.parse(match[1]); entry.imageBytes = Number(match[2]); }
      const history = await execute(options, ['history', '--format', '{{.Size}}\t{{.CreatedBy}}', tag]);
      entry.history = history.stdout.slice(-30000);
      report.builds.push(entry);
      console.log(`${target.id}: ${entry.elapsedMs} ms, image ${entry.imageBytes ?? 'unknown'} bytes, cached steps ${cachedSteps}`);
    }
    if (failed) break;
  }
  report.after = await snapshot(options);
  saveReport(options, report);
  if (failed) process.exitCode = 1;
}
if (require.main === module) main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { TARGETS, PROXY_NAMES, parseArgs, linuxPath, invocation, buildArgs, checkTargets, cleanEnv, validateOutput };
