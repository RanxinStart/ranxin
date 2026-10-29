#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const STATES = { draft: '草稿', selected: '已选用', archived: '已归档', discarded: '废稿' };
const FOLDERS = ['images', 'html', 'attachments'];
const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slash = value => value.replace(/\\/g, '/');
const now = () => new Date().toISOString();
function inside(base, target) {
  const rel = path.relative(base, target);
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
}
function safe(base, relative) {
  if (!relative || path.isAbsolute(relative) || /^[a-z]:/i.test(relative) || relative.includes('\0') || relative.includes(':')) throw new Error('需要工作区内的相对路径');
  const target = path.resolve(base, relative);
  if (!inside(base, target)) throw new Error('路径超出工作区');
  let cursor = target;
  while (!fs.existsSync(cursor)) cursor = path.dirname(cursor);
  if (!inside(fs.realpathSync(base), fs.realpathSync(cursor))) throw new Error('符号链接超出工作区');
  // Reject even internal junctions: copies and backups must not follow aliases.
  for (let p = target; p !== base; p = path.dirname(p)) {
    if (fs.existsSync(p) && fs.lstatSync(p).isSymbolicLink()) throw new Error('工作区不接受符号链接或目录联接');
  }
  return target;
}
function atomic(file, data) {
  const temp = file + '.' + crypto.randomUUID() + '.tmp';
  try { fs.writeFileSync(temp, data, { flag: 'wx' }); fs.renameSync(temp, file); }
  finally { if (fs.existsSync(temp)) fs.unlinkSync(temp); }
}
function writeManifest(dir, manifest) {
  manifest.updatedAt = now();
  atomic(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
}
function validId(id) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id || '') || /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(id)) throw new Error('任务 ID 使用小写英文、数字和短横线，不能使用系统保留名');
  return id;
}
function load(wb, id) {
  validId(id);
  const dir = safe(wb, 'projects/' + id);
  const manifest = JSON.parse(fs.readFileSync(safe(dir, 'manifest.json'), 'utf8'));
  if (manifest.schemaVersion !== 1 || manifest.id !== id || !Array.isArray(manifest.artifacts) || !Array.isArray(manifest.events) || !Object.hasOwn(STATES, manifest.status)) throw new Error(id + ': 无效清单');
  const ids = new Set(), paths = new Set();
  for (const a of manifest.artifacts) {
    if (!/^a-[a-f0-9-]+$/.test(a.id) || ids.has(a.id) || paths.has(a.path) || !Object.hasOwn(STATES, a.status) || !['pending', 'saved'].includes(a.storage)) throw new Error(id + ': 无效或重复产物');
    artifactPath(dir, a.path);
    ids.add(a.id); paths.add(a.path);
  }
  return { dir, manifest };
}
function projects(wb) {
  const dir = safe(wb, 'projects');
  return fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.name !== '.gitkeep').map(e => {
    if (!e.isDirectory() || e.isSymbolicLink()) throw new Error('projects 内只能包含任务目录: ' + e.name);
    return load(wb, e.name);
  }).sort((a, b) => b.manifest.updatedAt.localeCompare(a.manifest.updatedAt));
}
function artifactPath(dir, relative) {
  const normalized = slash(relative || '');
  if (!FOLDERS.some(folder => normalized.startsWith(folder + '/')) || normalized.split('/').some(p => p === '..' || p === '.' || !p)) throw new Error('产物必须放在 images/、html/ 或 attachments/ 内');
  if (normalized.split('/').some(p => /^\.env(?:\.|$)/i.test(p))) throw new Error('工作台不收录环境凭证');
  return safe(dir, normalized);
}
function fingerprint(file) {
  if (!fs.statSync(file).isFile()) throw new Error('产物必须是文件');
  return { sha256: crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'), bytes: fs.statSync(file).size };
}
function event(manifest, action, detail) { manifest.events.push({ at: now(), action, ...detail }); }
function href(relative) { return slash(relative).split('/').map(encodeURIComponent).join('/'); }

function render(wb) {
  const all = projects(wb);
  const rows = all.map(({ manifest: m }) => {
    const base = 'projects/' + m.id + '/';
    const cards = m.artifacts.map(a => {
      const pending = a.storage === 'pending';
      const file = base + a.path;
      const image = !pending && /\.(png|jpe?g|gif|webp|avif)$/i.test(a.path);
      const preview = image ? '<img loading="lazy" src="' + href(file) + '" alt="' + esc(a.title) + '">' : '<div class="file-icon">' + (pending ? '…' : /\.html?$/i.test(a.path) ? '&lt;/&gt;' : '↗') + '</div>';
      return '<article class="artifact" data-state="' + a.status + '" data-storage="' + a.storage + '" data-search="' + esc([m.title, m.id, a.title, a.path, a.note || ''].join(' ').toLowerCase()) + '"><div class="preview">' + preview + '</div><div class="detail"><span class="tag">' + STATES[a.status] + (pending ? ' · 待落盘' : '') + '</span><h3>' + esc(a.title) + '</h3><p>' + esc(a.note || a.path) + '</p>' + (pending ? '<span>取得文件后登记完成</span>' : '<a target="_blank" rel="noopener noreferrer" href="' + href(file) + '">打开文件 ↗</a>') + '<small>' + esc(a.id) + '</small></div></article>';
    }).join('');
    return '<section class="project" data-state="' + m.status + '" data-search="' + esc((m.title + ' ' + m.id).toLowerCase()) + '"><header><div><small>' + esc(m.id) + '</small><h2>' + esc(m.title) + '</h2></div><div><span class="tag">任务 · ' + STATES[m.status] + '</span> <a href="' + href(base + 'brief.md') + '">任务说明 ↗</a></div></header><div class="grid">' + cards + '</div>' + (!cards ? '<p class="empty-project">任务已创建，等待第一份作品。</p>' : '') + '</section>';
  }).join('');
  const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ranxin · 工作台</title><style>
:root{color-scheme:light;--ink:#172b27;--paper:#f4f3ed;--line:#d6ddd5;--green:#205b47}*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.65 system-ui,"Microsoft YaHei",sans-serif}main{max-width:1200px;margin:auto;padding:48px 28px}a{color:var(--green);text-underline-offset:4px}a:focus-visible,button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #c57328;outline-offset:3px}.mast{border-top:5px solid var(--ink);padding-top:16px;display:flex;justify-content:space-between;align-items:flex-end;gap:24px}.mast small{letter-spacing:.2em}h1{font-size:clamp(40px,7vw,80px);line-height:1.1;letter-spacing:-.05em;margin:16px 0}p{margin:8px 0}.mast p{max-width:440px;color:#52645c}.toolbar{display:flex;gap:12px;flex-wrap:wrap;margin:36px 0 16px}input,select{font:inherit;padding:11px 14px;background:white;border:1px solid #a2b3a6;border-radius:4px}input{width:min(440px,100%)}label{display:flex;align-items:center;gap:8px}.toolbar label:first-child{flex:1;min-width:220px}.toolbar input{width:100%}#count{color:#52645c}.project{margin:32px 0 48px}.project>header{display:flex;justify-content:space-between;align-items:center;gap:16px;border-bottom:1px solid var(--ink);padding-bottom:12px;margin-bottom:20px}h2{margin:0;font-size:27px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:20px}.artifact{background:#fff;border:1px solid var(--line);overflow:hidden}.preview{height:180px;background:#e5e9df;display:grid;place-items:center}.preview img{width:100%;height:100%;object-fit:contain}.file-icon{font:48px ui-monospace,monospace;color:#55735a}.detail{padding:18px}.detail h3{margin:10px 0 6px;font-size:20px}.detail p{font-size:14px;color:#52645c;overflow-wrap:anywhere}.detail small{display:block;font:11px ui-monospace,monospace;margin-top:16px;overflow-wrap:anywhere}.tag{font-size:12px;background:#e9efe5;padding:4px 8px;border-radius:3px}#empty,.empty-project{padding:30px;border:1px dashed #a2b3a6}code{background:#e5e9df;padding:3px 6px;overflow-wrap:anywhere}footer{border-top:1px solid var(--line);padding-top:20px;color:#52645c;font-size:14px}[hidden]{display:none!important}@media(max-width:650px){main{padding:24px 18px}.mast,.project>header{display:block}.toolbar{display:block}.toolbar label{margin:10px 0}.mast p{margin-top:20px}.project>header>div+div{margin-top:10px}}
</style></head><body><main><div class="mast"><div><small>RANXIN / PERSONAL WORKBENCH</small><h1>把想法，留在这里。</h1></div><p>图片、页面与还没定稿的尝试。按任务收好，也给下一次灵感留下入口。</p></div><div class="toolbar"><label>搜索 <input id="search" type="search" placeholder="任务、作品、路径或说明"></label><label>状态 <select id="state"><option value="">全部状态</option>${Object.entries(STATES).map(([k,v]) => '<option value="'+k+'">'+v+'</option>').join('')}</select></label><label>文件 <select id="storage"><option value="">全部</option><option value="saved">已落盘</option><option value="pending">待落盘</option></select></label></div><p id="count" aria-live="polite"></p>${rows}<div id="empty"${all.length ? ' hidden' : ''}><h2>从第一项创作开始</h2><p>在项目根目录运行：</p><p><code>npm run workbench -- new personal-home --title "个人主页探索"</code></p><p>然后告诉 AI：为这个任务生成图片或制作 HTML，它会按工作台规则保存并登记。</p></div><footer><p>这是本地只读目录。状态修改通过对话或命令完成；修改后自动刷新生成文件，重新载入此页即可。</p><a href="README.md">使用与备份说明</a> · <a href="../docs/rules/html/workbench-local.html">工作台规则与流程图</a> · <a href="library/">素材库</a><p>生成时间：${esc(new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false }))}（北京时间）</p></footer></main><script>
const search=document.querySelector('#search'),state=document.querySelector('#state'),storage=document.querySelector('#storage');
function filter(){let count=0,groups=0;const q=search.value.trim().toLowerCase();document.querySelectorAll('.project').forEach(p=>{let visible=0;const cards=[...p.querySelectorAll('.artifact')];cards.forEach(a=>{a.hidden=!(a.dataset.search.includes(q)&&(!state.value||a.dataset.state===state.value)&&(!storage.value||a.dataset.storage===storage.value));if(!a.hidden)visible++});p.hidden=cards.length?!visible:!(p.dataset.search.includes(q)&&(!state.value||p.dataset.state===state.value)&&!storage.value);count+=visible;if(!p.hidden)groups++});document.querySelector('#count').textContent=groups+' 个任务 / '+count+' 份产物';const empty=document.querySelector('#empty');empty.hidden=!!groups;if(!groups&&document.querySelector('.project'))empty.innerHTML='<h2>没有符合条件的作品</h2><p>试试其他关键词或状态。</p>'} [search,state,storage].forEach(e=>e.addEventListener('input',filter));filter();
</script></body></html>\n`;
  atomic(path.join(wb, 'index.html'), html);
  return all;
}

function parse(argv) {
  const args = [], opts = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) { args.push(argv[i]); continue; }
    const key = argv[i].slice(2);
    if (!['title', 'note', 'source', 'pending', 'to'].includes(key) || Object.hasOwn(opts, key)) throw new Error('未知或重复参数: ' + argv[i]);
    if (key === 'pending') opts[key] = true;
    else { if (!argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error('参数缺少值: ' + key); opts[key] = argv[++i]; }
  }
  return { args, opts };
}
function check(wb, projectId) {
  const issues = [];
  for (const { dir, manifest: m } of (projectId ? [load(wb, projectId)] : projects(wb))) {
    for (const a of m.artifacts) {
      const file = artifactPath(dir, a.path);
      if (a.storage === 'pending') { if (fs.existsSync(file)) issues.push(m.id + '/' + a.path + ': 已有文件但仍待落盘，请重新 add'); continue; }
      if (!fs.existsSync(file)) issues.push(m.id + '/' + a.path + ': 文件缺失');
      else if (fingerprint(file).sha256 !== a.sha256) issues.push(m.id + '/' + a.path + ': 内容变更，请确认后重新 add');
    }
    const registered = new Set(m.artifacts.map(a => a.path));
    function walk(rel) {
      for (const e of fs.readdirSync(safe(dir, rel), { withFileTypes: true })) {
        const next = rel + '/' + e.name;
        const file = artifactPath(dir, next);
        if (e.isDirectory()) walk(next);
        else if (e.name !== '.gitkeep' && !registered.has(slash(path.relative(dir, file)))) issues.push(m.id + '/' + next + ': 未登记');
      }
    }
    for (const folder of FOLDERS) walk(folder);
  }
  if (issues.length) throw new Error(issues.join('\n'));
}
function backup(wb, destination) {
  if (!destination || !path.isAbsolute(destination)) throw new Error('备份 --to 需要工作区之外的绝对路径（新目录）');
  const dest = path.resolve(destination);
  let parent = dest;
  while (!fs.existsSync(parent)) parent = path.dirname(parent);
  if (inside(wb, dest) || inside(wb, fs.realpathSync(parent)) || fs.existsSync(dest)) throw new Error('备份目标必须是工作区之外的全新目录');
  // Validate the complete tree before creating anything. Never back up aliases or credentials.
  const files = [];
  function walk(dir, rel = '') {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (/^\.env(?:\.|$)/i.test(e.name)) throw new Error('备份中发现环境凭证文件，已停止');
      const next = path.join(rel, e.name), file = safe(wb, next);
      if (e.isDirectory()) walk(file, next);
      else if (e.isFile()) files.push(next);
      else throw new Error('无法备份特殊文件: ' + next);
    }
  }
  walk(wb);
  fs.mkdirSync(dest, { recursive: true });
  for (const rel of files) { const to = path.join(dest, rel); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(path.join(wb, rel), to, fs.constants.COPYFILE_EXCL); }
  console.log('备份完成（含被 Git 忽略的素材）: ' + dest);
}
function run(argv, root = path.resolve(__dirname, '..')) {
  const wb = path.join(root, 'workbench');
  if (!fs.existsSync(wb)) throw new Error('缺少 workbench 目录');
  const { args, opts } = parse(argv), [cmd, id, value, state] = args;
  const arity = { new: 2, add: 3, status: 4, list: 1, render: 1, check: 1, backup: 1, help: 1 };
  if (!cmd || cmd === 'help') { console.log('workbench new <任务ID> --title <名称>\nworkbench add <任务ID> <相对路径> [--source <本地源文件>] [--title <名称>] [--note <说明>] [--pending]\nworkbench status <任务ID> <产物ID|project> <draft|selected|archived|discarded>\nworkbench list | render | check\nworkbench backup --to <工作区之外的新目录绝对路径>'); return; }
  if (!Object.hasOwn(arity, cmd) || args.length !== arity[cmd]) throw new Error('命令或参数数量错误，运行 help 查看用法');
  const allowed = { new: ['title'], add: ['source', 'title', 'note', 'pending'], status: [], list: [], render: [], check: [], backup: ['to'] };
  if (Object.keys(opts).some(k => !allowed[cmd].includes(k))) throw new Error('该命令不支持所给选项');
  if (cmd === 'new') {
    validId(id);
    const dir = safe(wb, 'projects/' + id);
    if (fs.existsSync(dir)) throw new Error('任务已存在，未覆盖');
    fs.mkdirSync(dir, { recursive: true });
    for (const folder of FOLDERS) { fs.mkdirSync(path.join(dir, folder)); fs.writeFileSync(path.join(dir, folder, '.gitkeep'), ''); }
    const title = opts.title || id;
    fs.writeFileSync(path.join(dir, 'brief.md'), '# ' + title.replace(/[\r\n]/g, ' ') + '\n\n## 需求\n\n待补充本次任务目标、交付形式与用途。\n\n## 当前方向\n\n尚未选定；设计参考按本次任务需要选择。\n\n## 存储与备份\n\n原始图片和 attachments 默认不进入 Git；交付前确认备份。\n');
    const manifest = { schemaVersion: 1, id, title, status: 'draft', createdAt: now(), updatedAt: now(), artifacts: [], events: [] };
    event(manifest, 'project-created', {}); writeManifest(dir, manifest);
  } else if (cmd === 'add') {
    const { dir, manifest } = load(wb, id), relative = slash(value), file = artifactPath(dir, relative);
    if (opts.pending && (opts.source || fs.existsSync(file))) throw new Error('待落盘不能指定源文件或指向已有文件');
    if (opts.source) {
      const source = path.resolve(opts.source);
      if (source === file || fs.existsSync(file)) throw new Error('目标已存在，使用新版本文件名；登记现有文件时省略 --source');
      if (/^\.env(?:\.|$)/i.test(path.basename(source))) throw new Error('不允许导入环境凭证');
      if (fs.lstatSync(source).isSymbolicLink() || !fs.statSync(source).isFile()) throw new Error('源必须是普通本地文件');
      fs.mkdirSync(path.dirname(file), { recursive: true }); fs.copyFileSync(source, file, fs.constants.COPYFILE_EXCL);
    }
    const existing = manifest.artifacts.find(a => a.path === relative);
    if (existing && existing.status !== 'draft' && existing.storage === 'saved' && !opts.pending && fingerprint(file).sha256 !== existing.sha256) throw new Error('已选用/归档/废稿内容发生变化，请保存为新版本，或明确先恢复草稿状态');
    const artifact = { ...existing, id: existing?.id || 'a-' + crypto.randomUUID(), path: relative, title: opts.title || existing?.title || path.basename(relative), note: opts.note ?? existing?.note ?? '', status: existing?.status || 'draft', storage: opts.pending ? 'pending' : 'saved', updatedAt: now() };
    if (!opts.pending) Object.assign(artifact, fingerprint(file));
    if (existing) manifest.artifacts[manifest.artifacts.indexOf(existing)] = artifact; else manifest.artifacts.push(artifact);
    event(manifest, 'artifact-registered', { artifactId: artifact.id, path: relative, storage: artifact.storage, sha256: artifact.sha256 || null });
    writeManifest(dir, manifest); console.log(artifact.id + ' · ' + artifact.storage + ' · ' + relative);
  } else if (cmd === 'status') {
    if (!Object.hasOwn(STATES, state)) throw new Error('无效状态');
    const { dir, manifest } = load(wb, id);
    const target = value === 'project' ? manifest : manifest.artifacts.find(a => a.id === value);
    if (!target) throw new Error('找不到产物 ID');
    if (state === 'selected' && (target.storage === 'pending' || (value === 'project' && manifest.artifacts.some(a => a.storage === 'pending')))) throw new Error('待落盘产物不能标记已选用');
    if (state === 'selected') check(wb, id);
    event(manifest, 'status-changed', { target: value, from: target.status, to: state });
    target.status = state; target.updatedAt = now(); writeManifest(dir, manifest);
  } else if (cmd === 'check') { check(wb); console.log('工作台检查通过：路径、登记、文件完整性。'); return;
  } else if (cmd === 'backup') { backup(wb, opts.to); return;
  } else if (cmd === 'list') { console.log(JSON.stringify(projects(wb).map(p => p.manifest), null, 2)); return; }
  render(wb);
  console.log('工作台已更新: ' + path.join(wb, 'index.html'));
}
if (require.main === module) { try { run(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; } }
module.exports = { run, safe, render, check, load, backup };
