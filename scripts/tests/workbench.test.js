const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { run, check, load, backup, safe } = require('../workbench');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ranxin-workbench-'));
  const wb = path.join(root, 'workbench');
  for (const folder of ['projects', 'inbox', 'library']) fs.mkdirSync(path.join(wb, folder), { recursive: true });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cli = (...args) => run(args, root);
  return { root, wb, cli };
}
test('create, register, archive and recover retain file links and independent task state', t => {
  const { root, wb, cli } = fixture(t);
  cli('new', 'home', '--title', '首页');
  assert.throws(() => cli('new', 'home'), /已存在/);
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
});
test('preview-only artifacts cannot be selected and resolve into the same record', t => {
  const { root, wb, cli } = fixture(t);
  cli('new', 'home'); cli('add', 'home', 'images/wait.png', '--pending');
  const a = load(wb, 'home').manifest.artifacts[0];
  assert.throws(() => cli('status', 'home', a.id, 'selected'), /待落盘/);
  assert.throws(() => cli('status', 'home', 'project', 'selected'), /待落盘/);
  assert.doesNotMatch(fs.readFileSync(path.join(wb, 'index.html'), 'utf8'), /href="projects\/home\/images\/wait.png"/);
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
test('unsafe paths, credential files and internal junctions are rejected', t => {
  const { root, wb, cli } = fixture(t); cli('new', 'home');
  assert.throws(() => cli('new', '../escape'), /任务 ID/);
  assert.throws(() => cli('new', 'con'), /保留名/);
  for (const p of ['images/../../manifest.json', 'html/.env', 'C:\escape.png', 'html/a:stream']) assert.throws(() => cli('add', 'home', p, '--pending'));
  const outside = path.join(root, 'outside'); fs.mkdirSync(outside);
  const link = path.join(wb, 'projects/home/html/linked'); fs.symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => cli('add', 'home', 'html/linked/file.html', '--pending'), /符号链接|目录联接/);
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
test('browser markup escapes titles and filenames while supporting local Unicode URLs', t => {
  const { wb, cli } = fixture(t); cli('new', 'home', '--title', '<script>bad()</script>');
  const relative = 'html/中文 #1.html'; fs.writeFileSync(path.join(wb, 'projects/home', relative), '<h1>sample</h1>');
  cli('add', 'home', relative, '--title', '<img src=x onerror=bad()>', '--note', '" & <');
  const html = fs.readFileSync(path.join(wb, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /<script>bad\(\)/); assert.match(html, /&lt;img/);
  assert.match(html, /%E4%B8%AD%E6%96%87%20%231.html/);
  assert.match(html, /rel="noopener noreferrer"/);
  assert.throws(() => cli('render', '--unknown'), /未知/);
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
test('browser filtering combines search, artifact state and saved/pending status', t => {
  const { wb, cli } = fixture(t); cli('new', 'home');
  const html = fs.readFileSync(path.join(wb, 'index.html'), 'utf8');
  const elements = Object.fromEntries(['#search', '#state', '#storage', '#count', '#empty'].map(id => [id, { value: '', addEventListener() {} }]));
  const cards = [
    { dataset: { search: 'home cover', state: 'selected', storage: 'saved' } },
    { dataset: { search: 'home alternative', state: 'draft', storage: 'pending' } }
  ];
  const group = { dataset: { search: 'home', state: 'draft' }, querySelectorAll: () => cards };
  const document = { querySelector: s => s === '.project' ? group : elements[s], querySelectorAll: () => [group] };
  const context = vm.createContext({ document });
  vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], context);
  assert.equal(elements['#count'].textContent, '1 个任务 / 2 份产物');
  elements['#state'].value = 'selected'; vm.runInContext('filter()', context);
  assert.equal(cards[0].hidden, false); assert.equal(cards[1].hidden, true);
  elements['#search'].value = 'alternative'; vm.runInContext('filter()', context);
  assert.equal(group.hidden, true); assert.equal(elements['#empty'].hidden, false);
  elements['#state'].value = ''; elements['#storage'].value = 'pending'; vm.runInContext('filter()', context);
  assert.equal(cards[1].hidden, false); assert.equal(elements['#count'].textContent, '1 个任务 / 1 份产物');
});
