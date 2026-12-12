const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function inventory(root, catalog, status, detailed = false) {
  const errors = [];
  const rows = new Map();
  function add(dir, priority, name) {
    rows.set(dir, { dir, priority, name, changes: 0, ...(detailed ? { files: [] } : {}) });
  }
  add('.', 0, '根配置与共享文件');
  for (const [dir, entry] of Object.entries(catalog)) {
    if (!/^[a-z0-9_-]+$/i.test(dir) || !Array.isArray(entry) ||
        ![0, 1, 2].includes(entry[0]) || typeof entry[1] !== 'string' || !entry[1].trim()) {
      errors.push('登记格式错误 ' + dir);
      continue;
    }
    add(dir, ...entry);
    if (!fs.lstatSync(path.join(root, dir), { throwIfNoEntry: false })?.isDirectory())
      errors.push('目录缺失或为链接 ' + dir);
  }
  for (const child of fs.readdirSync(root, { withFileTypes: true })) {
    if (!child.isDirectory() || child.name.startsWith('.')) continue;
    const dir = child.name;
    if (fs.existsSync(path.join(root, dir, '.git'))) errors.push('发现独立 Git ' + dir);
    if (!rows.has(dir) && !['node_modules', 'target', 'dist', 'build'].includes(dir)) {
      add(dir, 2, '待登记');
      errors.push('未登记目录 ' + dir);
    }
  }
  // --no-renames makes both sides of a cross-project move visible.
  for (const record of status.split('\0').filter(Boolean)) {
    const file = record.slice(3);
    const dir = file.includes('/') ? file.split('/')[0] : '.';
    const row = rows.get(dir) ?? rows.get('.');
    row.changes++;
    if (detailed) row.files.push({ path: file, status: record.slice(0, 2) });
  }
  return { rows: [...rows.values()].sort((a, b) => a.priority - b.priority), errors };
}

if (require.main === module) {
  const root = path.resolve(__dirname, '..');
  const args = process.argv.slice(2);
  const status = execFileSync('git', ['status', '--porcelain=v1', '-z', '--no-renames',
    '--untracked-files=all'], { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  const { rows, errors } = inventory(root, require('../projects.json'), status);
  const visible = args.includes('--changed') ? rows.filter(row => row.changes) : rows;
  if (args.includes('--json')) console.log(JSON.stringify({ rows: visible, errors }, null, 2));
  else {
    console.log('优先级  目录                    变更文件  用途');
    for (const row of visible)
      console.log('P' + row.priority + '      ' + row.dir.padEnd(24) + String(row.changes).padStart(4) + '      ' + row.name);
    if (!visible.length) console.log('工作区干净');
    for (const error of errors) console.error(error);
  }
  if (args.includes('--check') && errors.length) process.exitCode = 1;
}

module.exports = { inventory };
