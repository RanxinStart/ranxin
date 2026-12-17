const test = require('node:test');
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { run, check, load, backup, safe } = require('../workbench');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ranxin-workbench-'));
  const wb = path.join(root, 'workbench');
  for (const folder of ['projects', 'inbox', 'library']) fs.mkdirSync(path.join(wb, folder), { recursive: true });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cli = (...args) => run(args, root);
  return { root, wb, cli };
}
function snapshot(id, briefContent, artifacts = []) {
  return {
    id,
    title: '定稿',
    note: '',
    createdAt: new Date().toISOString(),
    project: { title: '首页', status: 'draft' },
    brief: {
      content: briefContent,
      sha256: crypto.createHash('sha256').update(briefContent).digest('hex'),
      bytes: Buffer.byteLength(briefContent)
    },
    artifacts
  };
}
function writeWorkflow(dir, snapshots) {
  fs.writeFileSync(path.join(dir, 'workflow.json'), JSON.stringify({ schemaVersion: 1, projectId: 'home', snapshots }, null, 2));
}
test('create, register, archive and recover retain file links and independent task state', t => {
  const { root, wb, cli } = fixture(t);
  cli('new', 'home', '--title', '首页');
  const projectRulesFile = path.join(wb, 'projects/home/PROJECT-RULES.md');
  assert.match(fs.readFileSync(projectRulesFile, 'utf8'), /\.\.\/\.\.\/PROJECT-RULES\.md/);
  fs.appendFileSync(projectRulesFile, '\n- 局部规则只适用于本任务。\n');
  const projectRules = fs.readFileSync(projectRulesFile, 'utf8');
  assert.throws(() => cli('new', 'home'), /已存在/);
  assert.equal(fs.readFileSync(projectRulesFile, 'utf8'), projectRules);
  const source = path.join(root, 'image.png'); fs.writeFileSync(source, 'image bytes');
  cli('add', 'home', 'images/cover-v1.png', '--source', source);
  let a = load(wb, 'home').manifest.artifacts[0];
  assert.throws(() => cli('add', 'home', a.path, '--source', source), /目标已存在/);
  cli('status', 'home', a.id, 'selected');
  cli('status', 'home', 'project', 'archived');
  assert.equal(load(wb, 'home').manifest.artifacts[0].status, 'selected');
  cli('status', 'home', a.id, 'discarded');
  cli('status', 'home', a.id, 'draft');
  assert.equal(fs.readFileSync(path.join(wb, 'projects/home', a.path), 'utf8'), 'image bytes');
  assert.ok(load(wb, 'home').manifest.events.some(e => e.from === 'discarded' && e.to === 'draft'));
  check(wb);
  assert.equal(fs.existsSync(path.join(wb, 'index.html')), false);
});
test('preview-only artifacts cannot be selected and resolve into the same record', t => {
  const { root, wb, cli } = fixture(t);
  cli('new', 'home'); cli('add', 'home', 'images/wait.png', '--pending');
  const a = load(wb, 'home').manifest.artifacts[0];
  assert.throws(() => cli('status', 'home', a.id, 'selected'), /待落盘/);
  assert.throws(() => cli('status', 'home', 'project', 'selected'), /待落盘/);
  const source = path.join(root, 'out.png'); fs.writeFileSync(source, 'saved');
  cli('add', 'home', a.path, '--source', source);
  const saved = load(wb, 'home').manifest.artifacts;
  assert.equal(saved.length, 1); assert.equal(saved[0].id, a.id); assert.equal(saved[0].storage, 'saved');
});
test('missing, changed and unregistered resources are surfaced before selection', t => {
  const { wb, cli } = fixture(t); cli('new', 'home');
  const file = path.join(wb, 'projects/home/html/index.html'); fs.writeFileSync(file, 'v1');
  assert.throws(() => check(wb), /未登记/);
  cli('add', 'home', 'html/index.html');
  const a = load(wb, 'home').manifest.artifacts[0];
  fs.writeFileSync(file, 'v2');
  assert.throws(() => cli('status', 'home', a.id, 'selected'), /内容变更/);
  cli('add', 'home', a.path); cli('status', 'home', a.id, 'selected');
  fs.writeFileSync(file, 'v3'); assert.throws(() => cli('add', 'home', a.path), /保存为新版本/);
  fs.unlinkSync(file); assert.throws(() => check(wb), /文件缺失/);
});
test('removing confirmed missing records is atomic and retains metadata in history', t => {
  const { wb, cli } = fixture(t); cli('new', 'home');
  const dir = path.join(wb, 'projects/home');
  for (const name of ['gone.png', 'keep.png']) {
    fs.writeFileSync(path.join(dir, 'images', name), name);
    cli('add', 'home', 'images/' + name);
  }
  const [gone, keep] = load(wb, 'home').manifest.artifacts;
  fs.unlinkSync(path.join(dir, gone.path));
  assert.throws(() => cli('remove-missing', 'home', gone.id, keep.id), /仅可移除/);
  assert.equal(load(wb, 'home').manifest.artifacts.length, 2);
  cli('remove-missing', 'home', gone.id);
  const manifest = load(wb, 'home').manifest;
  assert.deepEqual(manifest.artifacts.map(a => a.id), [keep.id]);
  assert.deepEqual(manifest.events.at(-1).artifact, gone);
  assert.equal(manifest.events.at(-1).action, 'artifact-removed-missing');
  check(wb);
});
test('blind discovery and verification do not expose other artifacts or history', t => {
  const { root, wb, cli } = fixture(t);
  const readCli = (...args) => execFileSync(process.execPath, [
    '-e', 'require(' + JSON.stringify(require.resolve('../workbench')) + ').run(' + JSON.stringify(args) + ', ' + JSON.stringify(root) + ')'
  ], { encoding: 'utf8' }).trim();
  cli('new', 'home', '--title', '当前任务');
  cli('new', 'other', '--title', '另一任务');
  const dir = path.join(wb, 'projects/home');
  const other = path.join(wb, 'projects/other');
  fs.writeFileSync(path.join(dir, 'html/old-sample.html'), 'disposable sample');
  fs.writeFileSync(path.join(dir, 'html/new.html'), 'new entry');
  cli('add', 'home', 'html/old-sample.html', '--note', 'hidden note');
  cli('add', 'home', 'html/new.html', '--discarded');
  const [old, fresh] = load(wb, 'home').manifest.artifacts;
  assert.equal(old.status, 'draft');
  assert.equal(fresh.status, 'discarded');
  assert.equal(load(wb, 'home').manifest.status, 'draft');
  assert.throws(() => cli('add', 'home', old.path, '--discarded'), /首次登记/);
  assert.equal(load(wb, 'home').manifest.artifacts[0].status, 'draft');
  const details = JSON.parse(readCli('list', '--details'));
  assert.ok(details.find(e => e.id === 'home').artifacts.some(a => a.note === 'hidden note'));
  fs.writeFileSync(path.join(other, 'manifest.json'), '{"hidden other note"');
  fs.unlinkSync(path.join(dir, 'html/old-sample.html'));
  fs.writeFileSync(path.join(dir, 'workflow.json'), '{bad history');
  assert.deepEqual(JSON.parse(readCli('list')), [
    { id: 'home', title: '当前任务' }, { id: 'other', title: null },
  ]);
  const result = readCli('check', 'home', fresh.id);
  assert.match(result, /discarded · 已核验登记与文件指纹/);
  assert.doesNotMatch(result, /old-sample|hidden note|workflow/);
  assert.throws(() => check(wb, 'home'), /文件缺失/);
  fs.writeFileSync(path.join(dir, fresh.path), 'changed');
  assert.throws(() => cli('check', 'home', fresh.id), /内容变更/);
  assert.throws(() => cli('check', 'home', 'a-123'), /未登记/);
});

test('first registration may set discarded while pending, and later add keeps it', t => {
  const { wb, cli } = fixture(t);
  cli('new', 'home');
  cli('add', 'home', 'images/cover.png', '--pending', '--discarded');
  const a = load(wb, 'home').manifest.artifacts[0];
  assert.equal(a.status, 'discarded');
  assert.equal(a.storage, 'pending');
  cli('check', 'home', a.id);
  fs.writeFileSync(path.join(wb, 'projects/home/images/cover.png'), 'new output');
  cli('add', 'home', a.path);
  const completed = load(wb, 'home').manifest.artifacts[0];
  assert.equal(completed.id, a.id);
  assert.equal(completed.status, 'discarded');
  assert.equal(completed.storage, 'saved');
  cli('check', 'home', a.id);
});

test('workflow snapshots are validated without treating historical drift as corruption', t => {
  const { wb, cli } = fixture(t); cli('new', 'home');
  const dir = path.join(wb, 'projects/home');
  const artifact = { id: 'a-123e4567-e89b-12d3-a456-426614174000', path: 'images/cover-v1.png', title: '封面', note: '', status: 'draft', storage: 'saved', updatedAt: new Date().toISOString(), sha256: '0'.repeat(64), bytes: 1 };
  writeWorkflow(dir, [snapshot('s-123e4567-e89b-12d3-a456-426614174000', '# 首页\n', [artifact])]);
  check(wb);
  writeWorkflow(dir, [snapshot('s-123e4567-e89b-12d3-a456-426614174000', '# 首页\n', [{ ...artifact, path: 'images/../../manifest.json' }])]);
  assert.throws(() => check(wb), /产物必须放在/);
  const broken = snapshot('s-123e4567-e89b-12d3-a456-426614174000', '# 首页\n');
  broken.brief.sha256 = 'f'.repeat(64);
  writeWorkflow(dir, [broken]);
  assert.throws(() => check(wb), /任务说明指纹不一致/);
  const wrongBytes = snapshot('s-123e4567-e89b-12d3-a456-426614174000', '# 首页\n');
  wrongBytes.brief.bytes++;
  writeWorkflow(dir, [wrongBytes]);
  assert.throws(() => check(wb), /任务说明指纹不一致/);
  writeWorkflow(dir, [snapshot('s-123e4567-e89b-12d3-a456-426614174000', '# 首页\n', [{ ...artifact, bytes: undefined }])]);
  assert.throws(() => check(wb), /资源元数据不合法/);
  fs.writeFileSync(path.join(dir, 'workflow.json'), '{');
  assert.throws(() => check(wb), /无法解析/);
});
test('unsafe paths, credential files and internal junctions are rejected', t => {
  const { root, wb, cli } = fixture(t); cli('new', 'home');
  assert.throws(() => cli('new', '../escape'), /任务 ID/);
  assert.throws(() => cli('new', 'con'), /保留名/);
  for (const p of ['images/../../manifest.json', 'html/.env', 'C:\escape.png', 'html/a:stream']) assert.throws(() => cli('add', 'home', p, '--pending'));
  const outside = path.join(root, 'outside'); fs.mkdirSync(outside);
  const link = path.join(wb, 'projects/home/html/linked'); fs.symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir');
  if (!fs.existsSync(link)) t.diagnostic('当前环境无法解析目录联接，跳过 junction 断言');
  else assert.throws(() => cli('add', 'home', 'html/linked/file.html', '--pending'), /符号链接|目录联接/);
  assert.throws(() => safe(wb, '../outside'), /超出/);
});
test('backup includes ignored media, refuses overwrite and supports restored integrity checks', t => {
  const { root, wb, cli } = fixture(t); cli('new', 'home');
  const file = path.join(wb, 'projects/home/images/raw.png'); fs.writeFileSync(file, 'raw'); cli('add', 'home', 'images/raw.png');
  fs.writeFileSync(path.join(wb, 'library', 'shared.png'), 'shared');
  const dest = path.join(root, 'backup'); backup(wb, dest);
  assert.equal(fs.readFileSync(path.join(dest, 'projects/home/images/raw.png'), 'utf8'), 'raw');
  assert.equal(fs.readFileSync(path.join(dest, 'library/shared.png'), 'utf8'), 'shared');
  check(dest);
  assert.throws(() => backup(wb, dest), /全新目录/);
  assert.throws(() => backup(wb, path.join(wb, 'nested')), /全新目录/);
  fs.writeFileSync(path.join(wb, 'inbox', '.env'), 'never print');
  assert.throws(() => backup(wb, path.join(root, 'blocked')), /凭证/);
  assert.equal(fs.existsSync(path.join(root, 'blocked')), false);
});
test('unknown options and removed render command are rejected', t => {
  const { wb, cli } = fixture(t); cli('new', 'home', '--title', '<script>bad()</script>');
  const relative = 'html/中文 #1.html'; fs.writeFileSync(path.join(wb, 'projects/home', relative), '<h1>sample</h1>');
  cli('add', 'home', relative, '--title', '<img src=x onerror=bad()>', '--note', '" & <');
  assert.throws(() => cli('render', '--unknown'), /未知|命令或参数|不支持/);
  assert.throws(() => cli('status', 'home', 'project', '__proto__'), /无效状态/);
});
test('selection checks the current task without blocking on another unfinished task', t => {
  const { wb, cli } = fixture(t);
  cli('new', 'first'); cli('new', 'second');
  fs.writeFileSync(path.join(wb, 'projects/second/html/unregistered.html'), 'unfinished');
  fs.writeFileSync(path.join(wb, 'projects/first/html/index.html'), 'ready');
  cli('add', 'first', 'html/index.html');
  cli('status', 'first', load(wb, 'first').manifest.artifacts[0].id, 'selected');
  assert.equal(load(wb, 'first').manifest.artifacts[0].status, 'selected');
  assert.throws(() => check(wb), /未登记/);
});
