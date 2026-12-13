const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { TARGETS, PROXY_NAMES, parseArgs, linuxPath, invocation, buildArgs, cleanEnv, validateOutput, checkTargets } = require('../docker-build');
const fs = require('node:fs');
const os = require('node:os');

test('all build targets satisfy cache and context invariants', () => {
  assert.deepEqual(checkTargets(), []);
});
test('native ONNX libraries share the compilation cache lifecycle', () => {
  const file = path.resolve(__dirname, '../../apps/ranxin-agent-memory/server/Dockerfile');
  const text = fs.readFileSync(file, 'utf8');
  assert(text.includes('ENV ORT_CACHE_DIR=/app/target/ort-cache-rc15'));
  assert(!text.includes('target=/var/cache/ort'));
  assert(text.includes('FROM rust:1.92.0-slim-trixie AS builder'));
  assert(text.includes('FROM debian:trixie-slim'));
  assert(text.includes('ranxin-target-memory-server-trixie-rust1.92-release-'));
  assert(!text.includes('bookworm'));
  assert.equal((text.match(/apt-get -o Acquire::https::CaInfo=\/etc\/ssl\/certs\/ca-certificates.crt/g)||[]).length,2);
  assert(!/Verify-Peer.?false|Verify-Host.?false|--allow-unauthenticated/.test(text));
});
test('report destinations are validated before expensive operations', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ranxin-build-report-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const file = path.join(dir, 'report.json');
  validateOutput({ output: file });
  fs.writeFileSync(file, 'existing report');
  assert.throws(() => validateOutput({ output: file }), /already exists/);
  assert.throws(() => validateOutput({ output: path.join(dir, 'missing', 'report.json') }), /parent/);
  assert.throws(() => validateOutput({ output: path.join(dir, 'report.txt') }), /.json/);
});
test('targets preserve all independent build contexts', () => {
  assert.equal(TARGETS.length, 13);
  assert.equal(TARGETS.filter(t => t.kind === 'rust').length, 8);
  assert.equal(TARGETS.find(t => t.id === 'control-server').context, 'apps/ranxin-control');
  assert.equal(TARGETS.find(t => t.id === 'data-server').context, 'infra/ranxin-data');
});
test('builds require explicit safe targets and bounded repetitions', () => {
  assert.equal(parseArgs([]).command, 'list');
  assert.throws(() => parseArgs(['build']), /explicit/);
  assert.throws(() => parseArgs(['build', '--target', 'unknown']), /Unknown/);
  assert.throws(() => parseArgs(['build', '--target', 'view-web', '--repeat', '0']), /between/);
  assert.throws(() => parseArgs(['build', '--target', 'view-web', '--builder', 'x;rm']), /Invalid builder/);
  assert.deepEqual(parseArgs(['build', '--target', 'view-web,tools-web', '--repeat', '2']).targets, ['view-web', 'tools-web']);
});
test('WSL command passes literal arguments without shell interpolation', () => {
  assert.equal(linuxPath('D:\\MY-Project\\ranxin'), '/mnt/d/MY-Project/ranxin');
  assert.equal(linuxPath('/home/user/project'), '/home/user/project');
  assert.throws(() => linuxPath('relative'), /absolute/);
  const args = ['image', 'inspect', 'literal;argument'];
  const call = invocation({ wsl: 'Ubuntu' }, args);
  assert.equal(call.exe, 'wsl.exe');
  assert(call.args.includes('--exec'));
  assert.deepEqual(call.args.slice(-3), args);
  assert(!call.args.includes('sh'));
});
test('builds clear all proxy args and never deploy or prune', () => {
  const options = parseArgs(['build', '--target', 'control-server', '--wsl', 'Ubuntu']);
  const { args, tag } = buildArgs(TARGETS[0], options, 'synthetic-revision');
  assert.equal(tag, 'ranxin-buildcheck/control-server:local');
  assert(args.includes('--load'));
  assert(args.includes('cc.ranxin.build.dirty=false'));
  for (const key of PROXY_NAMES) assert(args.includes(`${key}=`));
  for (const forbidden of ['push', 'up', 'prune', 'rm', '--no-cache']) assert(!args.includes(forbidden));
  assert(args.at(-1).endsWith('/ranxin-control'));
  assert(args[args.indexOf('--file') + 1].endsWith('/ranxin-control/server/Dockerfile'));
  assert(!Object.keys(cleanEnv()).some(k => PROXY_NAMES.includes(k)));
});
