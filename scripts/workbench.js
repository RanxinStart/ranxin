#!/usr/bin/env bun
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const STATES = { draft: '草稿', selected: '已选用', archived: '已归档', discarded: '废稿' };
const FOLDERS = ['images', 'html', 'attachments'];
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
function readManifest(wb, id) {
  validId(id);
  const dir = safe(wb, 'projects/' + id);
  const source = fs.readFileSync(safe(dir, 'manifest.json'), 'utf8');
  let manifest;
  try { manifest = JSON.parse(source); } catch { throw new Error(id + ': 无法解析清单'); }
  if (!manifest || manifest.schemaVersion !== 1 || manifest.id !== id || !Array.isArray(manifest.artifacts) || !Array.isArray(manifest.events) || !Object.hasOwn(STATES, manifest.status)) throw new Error(id + ': 无效清单');
  return { dir, manifest };
}
function load(wb, id) {
  const { dir, manifest } = readManifest(wb, id);
  const ids = new Set(), paths = new Set();
  for (const a of manifest.artifacts) {
    if (!/^a-[a-f0-9-]+$/.test(a.id) || ids.has(a.id) || paths.has(a.path) || !Object.hasOwn(STATES, a.status) || !['pending', 'saved'].includes(a.storage)) throw new Error(id + ': 无效或重复产物');
    artifactPath(dir, a.path);
    ids.add(a.id); paths.add(a.path);
  }
  return { dir, manifest };
}
function projectIds(wb) {
  const dir = safe(wb, 'projects');
  return fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.name !== '.gitkeep').map(e => {
    if (!e.isDirectory() || e.isSymbolicLink()) throw new Error('projects 内只能包含任务目录: ' + e.name);
    return validId(e.name);
  }).sort();
}
function projects(wb) {
  return projectIds(wb).map(id => load(wb, id)).sort((a, b) => b.manifest.updatedAt.localeCompare(a.manifest.updatedAt));
}
function projectTitles(wb) {
  return projectIds(wb).map(id => {
    try {
      const dir = safe(wb, 'projects/' + id);
      const { id: manifestId, title } = JSON.parse(fs.readFileSync(safe(dir, 'manifest.json'), 'utf8'));
      return { id, title: manifestId === id && typeof title === 'string' ? title : null };
    } catch {
      // Do not emit parse errors (which can quote manifest data), paths, or fallback content.
      return { id, title: null };
    }
  });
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

function checkWorkflow(dir, id, issues) {
  const file = safe(dir, 'workflow.json');
  if (!fs.existsSync(file)) return;
  let workflow;
  try { workflow = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { issues.push(id + '/workflow.json: 无法解析'); return; }
  if (!workflow || workflow.schemaVersion !== 1 || workflow.projectId !== id || !Array.isArray(workflow.snapshots)) { issues.push(id + '/workflow.json: 无效快照文件'); return; }
  const seen = new Set();
  for (const snapshot of workflow.snapshots) {
    const label = id + '/workflow.json#' + (snapshot && snapshot.id || '?');
    if (!snapshot || !/^s-[a-f0-9-]+$/.test(snapshot.id) || seen.has(snapshot.id)) { issues.push(label + ': 快照 ID 不合法或重复'); continue; }
    seen.add(snapshot.id);
    if (typeof snapshot.title !== 'string' || typeof snapshot.note !== 'string' || Number.isNaN(Date.parse(snapshot.createdAt))) { issues.push(label + ': 标题、备注或时间不合法'); continue; }
    if (!snapshot.project || typeof snapshot.project.title !== 'string' || !Object.hasOwn(STATES, snapshot.project.status)) { issues.push(label + ': 任务信息不合法'); continue; }
    const brief = snapshot.brief;
    if (!brief || typeof brief.content !== 'string' || typeof brief.sha256 !== 'string' || !Number.isInteger(brief.bytes) || brief.bytes !== Buffer.byteLength(brief.content) || crypto.createHash('sha256').update(brief.content).digest('hex') !== brief.sha256) { issues.push(label + ': 任务说明指纹不一致'); continue; }
    if (!Array.isArray(snapshot.artifacts)) { issues.push(label + ': 资源列表不合法'); continue; }
    const artifactIds = new Set(), artifactPaths = new Set();
    for (const item of snapshot.artifacts) {
      if (!item || !/^a-[a-f0-9-]+$/.test(item.id) || artifactIds.has(item.id) || artifactPaths.has(item.path) || !Object.hasOwn(STATES, item.status) || !['pending', 'saved'].includes(item.storage)) { issues.push(label + ': 资源条目不合法或重复'); continue; }
      try { artifactPath(dir, item.path); }
      catch (error) { issues.push(label + '/' + item.path + ': ' + error.message); continue; }
      artifactIds.add(item.id); artifactPaths.add(item.path);
      if (item.sha256 !== undefined && !/^[a-f0-9]{64}$/.test(item.sha256)) issues.push(label + '/' + item.path + ': 指纹不合法');
      if (typeof item.title !== 'string' || (item.note !== undefined && typeof item.note !== 'string') || typeof item.updatedAt !== 'string' || Number.isNaN(Date.parse(item.updatedAt)) || (item.bytes !== undefined && (!Number.isInteger(item.bytes) || item.bytes < 0)) || (item.storage === 'saved' && (typeof item.sha256 !== 'string' || !Number.isInteger(item.bytes)))) issues.push(label + '/' + item.path + ': 资源元数据不合法');
    }
  }
}

function parse(argv) {
  const args = [], opts = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) { args.push(argv[i]); continue; }
    const key = argv[i].slice(2);
    if (!['title', 'note', 'source', 'pending', 'discarded', 'details', 'to'].includes(key) || Object.hasOwn(opts, key)) throw new Error('未知或重复参数: ' + argv[i]);
    if (['pending', 'discarded', 'details'].includes(key)) opts[key] = true;
    else { if (!argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error('参数缺少值: ' + key); opts[key] = argv[++i]; }
  }
  return { args, opts };
}
function artifactIssue(dir, a) {
  const file = artifactPath(dir, a.path);
  if (a.storage === 'pending') return fs.existsSync(file) ? '已有文件但仍待落盘，请重新 add' : null;
  if (!fs.existsSync(file)) return '文件缺失';
  return fingerprint(file).sha256 !== a.sha256 ? '内容变更，请确认后重新 add' : null;
}
function checkArtifact(wb, id, artifactId) {
  if (!/^a-[a-f0-9-]+$/.test(artifactId)) throw new Error('需要 add 返回的产物 ID');
  const { dir, manifest } = readManifest(wb, id);
  const matches = manifest.artifacts.filter(a => a?.id === artifactId);
  const a = matches[0];
  if (matches.length !== 1 || !Object.hasOwn(STATES, a.status) || !['pending', 'saved'].includes(a.storage)) throw new Error('产物 ID 未登记、重复或状态无效');
  const issue = artifactIssue(dir, a);
  if (issue) throw new Error(artifactId + ': ' + issue);
  return a;
}
function check(wb, projectId) {
  const issues = [];
  for (const { dir, manifest: m } of (projectId ? [load(wb, projectId)] : projects(wb))) {
    for (const a of m.artifacts) {
      const issue = artifactIssue(dir, a);
      if (issue) issues.push(m.id + '/' + a.path + ': ' + issue);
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
    checkWorkflow(dir, m.id, issues);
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
  const arity = { new: 2, add: 3, status: 4, 'remove-missing': 3, list: 1, check: 1, backup: 1, help: 1 };
  if (!cmd || cmd === 'help') { console.log('workbench new <任务ID> --title <名称>\nworkbench add <任务ID> <相对路径> [--source <本地源文件>] [--title <名称>] [--note <说明>] [--pending] [--discarded]\nworkbench status <任务ID> <产物ID|project> <draft|selected|archived|discarded>\nworkbench remove-missing <任务ID> <产物ID...>\nworkbench list [--details] | check [<任务ID> <产物ID>]\nworkbench backup --to <工作区之外的新目录绝对路径>'); return; }
  if (!Object.hasOwn(arity, cmd) || (args.length !== arity[cmd] && !(cmd === 'check' && args.length === 3) && !(cmd === 'remove-missing' && args.length > 3))) throw new Error('命令或参数数量错误，运行 help 查看用法');
  const allowed = { new: ['title'], add: ['source', 'title', 'note', 'pending', 'discarded'], status: [], 'remove-missing': [], list: ['details'], check: [], backup: ['to'] };
  if (Object.keys(opts).some(k => !allowed[cmd].includes(k))) throw new Error('该命令不支持所给选项');
  if (cmd === 'new') {
    validId(id);
    const dir = safe(wb, 'projects/' + id);
    if (fs.existsSync(dir)) throw new Error('任务已存在，未覆盖');
    fs.mkdirSync(dir, { recursive: true });
    for (const folder of FOLDERS) { fs.mkdirSync(path.join(dir, folder)); fs.writeFileSync(path.join(dir, folder, '.gitkeep'), ''); }
    const title = opts.title || id;
    fs.writeFileSync(path.join(dir, 'brief.md'), '# ' + title.replace(/[\r\n]/g, ' ') + '\n\n## 需求\n\n待补充本次任务目标、交付形式与用途。\n\n## 当前方向\n\n尚未选定；设计参考按本次任务需要选择。\n\n## 存储与备份\n\n原始图片和 attachments 默认不进入 Git；交付前确认备份。\n');
    fs.writeFileSync(path.join(dir, 'PROJECT-RULES.md'), "# 项目规则\n\n本项目无额外约定，沿用 [工作台项目通用规则](../../PROJECT-RULES.md)。当前需求见 [brief](brief.md)。\n", { flag: 'wx' });
    const manifest = { schemaVersion: 1, id, title, status: 'draft', createdAt: now(), updatedAt: now(), artifacts: [], events: [] };
    event(manifest, 'project-created', {}); writeManifest(dir, manifest);
  } else if (cmd === 'add') {
    const { dir, manifest } = load(wb, id), relative = slash(value), file = artifactPath(dir, relative);
    const existing = manifest.artifacts.find(a => a.path === relative);
    if (opts.discarded && existing) throw new Error('--discarded 只用于首次登记新作品；已有状态不变');
    if (opts.pending && (opts.source || fs.existsSync(file))) throw new Error('待落盘不能指定源文件或指向已有文件');
    if (opts.source) {
      const source = path.resolve(opts.source);
      if (source === file || fs.existsSync(file)) throw new Error('目标已存在，使用新版本文件名；登记现有文件时省略 --source');
      if (/^\.env(?:\.|$)/i.test(path.basename(source))) throw new Error('不允许导入环境凭证');
      if (fs.lstatSync(source).isSymbolicLink() || !fs.statSync(source).isFile()) throw new Error('源必须是普通本地文件');
      fs.mkdirSync(path.dirname(file), { recursive: true }); fs.copyFileSync(source, file, fs.constants.COPYFILE_EXCL);
    }
    if (existing && existing.status !== 'draft' && existing.storage === 'saved' && !opts.pending && fingerprint(file).sha256 !== existing.sha256) throw new Error('已选用/归档/废稿内容发生变化，请保存为新版本，或明确先恢复草稿状态');
    const artifact = { ...existing, id: existing?.id || 'a-' + crypto.randomUUID(), path: relative, title: opts.title || existing?.title || path.basename(relative), note: opts.note ?? existing?.note ?? '', status: existing?.status || (opts.discarded ? 'discarded' : 'draft'), storage: opts.pending ? 'pending' : 'saved', updatedAt: now() };
    if (!opts.pending) Object.assign(artifact, fingerprint(file));
    if (existing) manifest.artifacts[manifest.artifacts.indexOf(existing)] = artifact; else manifest.artifacts.push(artifact);
    event(manifest, 'artifact-registered', { artifactId: artifact.id, path: relative, storage: artifact.storage, status: artifact.status, sha256: artifact.sha256 || null });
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
  } else if (cmd === 'remove-missing') {
    const { dir, manifest } = load(wb, id);
    const ids = args.slice(2);
    if (new Set(ids).size !== ids.length) throw new Error('产物 ID 不能重复');
    const removed = ids.map(artifactId => {
      const artifact = manifest.artifacts.find(a => a.id === artifactId);
      if (!artifact || artifact.storage !== 'saved' || fs.existsSync(artifactPath(dir, artifact.path))) throw new Error('仅可移除已登记且文件缺失的产物: ' + artifactId);
      return artifact;
    });
    manifest.artifacts = manifest.artifacts.filter(a => !ids.includes(a.id));
    for (const artifact of removed) event(manifest, 'artifact-removed-missing', { artifact });
    writeManifest(dir, manifest);
    console.log(id + ' · 已移除缺失产物登记 ' + removed.length + ' 项，历史事件已保留');
  } else if (cmd === 'check') {
    if (id) {
      const a = checkArtifact(wb, id, value);
      console.log(a.id + ' · ' + a.status + ' · ' + (a.storage === 'pending' ? '待落盘（仅确认登记）' : '已核验登记与文件指纹') + ' · ' + a.path);
    } else { check(wb); console.log('工作台检查通过：路径、登记、文件完整性。'); }
    return;
  } else if (cmd === 'backup') { backup(wb, opts.to); return;
  } else if (cmd === 'list') { console.log(JSON.stringify(opts.details ? projects(wb).map(p => p.manifest) : projectTitles(wb), null, 2)); return; }
}
if (require.main === module) { try { run(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; } }
module.exports = { run, safe, check, load, backup };
