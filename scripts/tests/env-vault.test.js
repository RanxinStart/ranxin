const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ranxin-vault-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'scripts'));
  fs.copyFileSync(path.join(__dirname, '../env-vault.js'), path.join(root, 'scripts/env-vault.js'));
  for (const dir of ['one', 'two']) {
    fs.mkdirSync(path.join(root, dir));
    fs.writeFileSync(path.join(root, dir, '.env'), 'FIXTURE=synthetic-only\n');
  }
  fs.writeFileSync(path.join(root, '.env'), 'ENV_VAULT_PASSWORD=synthetic-test-only\n');
  const run = (args, input) => spawnSync(process.execPath, [path.join(root, 'scripts/env-vault.js'), ...args], { encoding: 'utf8', input });
  return { root, run, read: file => fs.readFileSync(path.join(root, file)), exists: file => fs.existsSync(path.join(root, file)) };
}

test('global lock/unlock includes root backup; rm preserves root and scoped unlock stays local', { timeout: 30000 }, t => {
  const f = fixture(t), rootConfig = f.read('.env');
  assert.equal(f.run(['lock']).status, 0);
  assert.equal(f.exists('.env.enc'), true);
  assert.equal(f.run(['rm', '--yes']).status, 0);
  assert.deepEqual(f.read('.env'), rootConfig);
  assert.equal(f.exists('one/.env'), false);
  assert.equal(f.run(['unlock', '--dir', 'one', '--password-stdin'], 'synthetic-test-only\n').status, 0);
  assert.equal(f.exists('two/.env'), false);
  assert.equal(f.run(['unlock']).status, 0);
  assert.deepEqual(f.read('.env'), rootConfig);
  assert.equal(f.read('two/.env').toString(), 'FIXTURE=synthetic-only\n');
});

test('root-only backup bootstraps a missing config via stdin without touching business files', { timeout: 30000 }, t => {
  const f = fixture(t), original = f.read('.env');
  assert.equal(f.run(['lock', '--root-only']).status, 0);
  assert.equal(f.exists('one/.env.enc'), false);
  const encrypted = f.read('.env.enc');
  assert.equal(f.run(['lock', '--root-only']).status, 0);
  assert.deepEqual(f.read('.env.enc'), encrypted);
  fs.unlinkSync(path.join(f.root, '.env'));
  assert.notEqual(f.run(['unlock', '--root-only']).status, 0);
  assert.notEqual(f.run(['unlock', '--root-only', '--password-stdin'], 'wrong-key').status, 0);
  assert.equal(f.exists('.env'), false);
  assert.equal(f.run(['unlock', '--root-only', '--password-stdin'], 'synthetic-test-only\n').status, 0);
  assert.deepEqual(f.read('.env'), original);
  assert.equal(f.exists('one/.env.enc'), false);
  assert.notEqual(f.run(['lock', '--root-only', '--dir', 'one']).status, 0);
});

test('wrong password cannot overwrite any existing ciphertext or expose the secret', t => {
  const f = fixture(t);
  assert.equal(f.run(['lock']).status, 0);
  const before = ['one/.env.enc', 'two/.env.enc'].map(f.read);
  const result = f.run(['lock', '--password-stdin'], 'incorrect-synthetic-key');
  assert.notEqual(result.status, 0);
  assert.doesNotMatch(result.stdout + result.stderr, /incorrect-synthetic-key/);
  assert.deepEqual(['one/.env.enc', 'two/.env.enc'].map(f.read), before);
});

test('preflight checks every ciphertext, including corruption after a valid first file', t => {
  const f = fixture(t);
  assert.equal(f.run(['lock']).status, 0);
  const before = f.read('one/.env.enc');
  fs.writeFileSync(path.join(f.root, 'one/.env'), 'FIXTURE=changed\n');
  fs.writeFileSync(path.join(f.root, 'two/.env.enc'), 'broken');
  assert.notEqual(f.run(['lock']).status, 0);
  assert.deepEqual(f.read('one/.env.enc'), before);
});

test('scoped lock skips other services and repeat lock keeps identical ciphertext', t => {
  const f = fixture(t);
  assert.equal(f.run(['lock', '--dir', 'one']).status, 0);
  const before = f.read('one/.env.enc');
  assert.equal(f.exists('two/.env.enc'), false);
  assert.equal(f.run(['lock', '--dir', 'one']).status, 0);
  assert.deepEqual(f.read('one/.env.enc'), before);
});

test('missing password, positional passwords and escaping scopes fail without outputting values', t => {
  const f = fixture(t);
  fs.unlinkSync(path.join(f.root, '.env'));
  assert.notEqual(f.run(['lock']).status, 0);
  const positional = f.run(['lock', 'synthetic-positional-secret']);
  assert.notEqual(positional.status, 0);
  assert.doesNotMatch(positional.stdout + positional.stderr, /synthetic-positional-secret/);
  assert.notEqual(f.run(['lock', '--dir', '..']).status, 0);
  assert.equal(f.exists('one/.env.enc'), false);
});
