#!/usr/bin/env node
/**
 * Check AI rule budgets and local Markdown link targets without reading .env files.
 * Run from any working directory: node <repo>/scripts/check-ai-rules.js
 */
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const repoRoot = path.resolve(__dirname, '..');
const rootBudget = 12 * 1024;
const localBudget = 8 * 1024;
const chainBudget = 32 * 1024;
const failures = [];

try {
  const files = [...new Set(execFileSync('git', [
    'ls-files', '-z', '--cached', '--others', '--exclude-standard', '--',
    'AGENTS.md', 'AGENTS.override.md', '**/AGENTS.md', '**/AGENTS.override.md',
    'docs/**/*.md',
  ], { cwd: repoRoot, encoding: 'utf8' }).split('\0').filter(file => file && !file.startsWith('docs/rules/history/')))].sort();

  if (!files.includes('AGENTS.md')) failures.push('Missing root AGENTS.md');
  const instructions = new Map();
  let linkCount = 0;
  let maxChain = 0;

  for (const file of files) {
    const absolute = path.join(repoRoot, file);
    if (!fs.existsSync(absolute)) {
      failures.push(file + ': file listed by Git is missing');
      continue;
    }
    const content = fs.readFileSync(absolute, 'utf8');
    if (/^AGENTS(?:\.override)?\.md$/.test(path.basename(file))) {
      const bytes = Buffer.byteLength(content, 'utf8');
      const budget = path.dirname(file) === '.' ? rootBudget : localBudget;
      if (bytes > budget) failures.push(file + ': ' + bytes + ' bytes exceeds ' + budget);
      const directory = path.dirname(file);
      const variants = instructions.get(directory) || {};
      variants[path.basename(file)] = { file, bytes };
      instructions.set(directory, variants);
    }

    // Skip examples in fenced code blocks; this checks inline Markdown link paths.
    const prose = content.replace(/^[ \t]*(\x60{3,}|~{3,})[^\r\n]*\r?\n[\s\S]*?^[ \t]*\1[ \t]*$/gm, '');
    const links = prose.matchAll(/!?\[[^\]\r\n]*\]\((<[^>\r\n]+>|[^\s)]+)(?:\s+"[^"]*")?\)/g);
    for (const match of links) {
      const target = match[1].replace(/^<|>$/g, '');
      if (/^(?:file:|[a-z]:[\\/]|\/)/i.test(target)) {
        failures.push(file + ': non-portable link ' + target);
        continue;
      }
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('#')) continue;
      try {
        const relative = decodeURIComponent(target.split(/[?#]/)[0]);
        if (!relative) continue;
        const resolved = path.resolve(path.dirname(absolute), relative);
        const fromRoot = path.relative(repoRoot, resolved);
        if (fromRoot === '..' || fromRoot.startsWith('..' + path.sep) || path.isAbsolute(fromRoot)) {
          failures.push(file + ': link leaves repository ' + target);
        } else if (!fs.existsSync(resolved)) {
          failures.push(file + ': missing link target ' + target);
        }
        linkCount++;
      } catch (error) {
        failures.push(file + ': invalid link ' + target + ' (' + error.message + ')');
      }
    }
  }

  for (const directory of instructions.keys()) {
    let current = directory;
    let bytes = 0;
    const chain = [];
    while (true) {
      const variants = instructions.get(current);
      const selected = variants && (variants['AGENTS.override.md'] || variants['AGENTS.md']);
      if (selected) {
        bytes += selected.bytes;
        chain.unshift(selected.file);
      }
      if (current === '.') break;
      current = path.dirname(current);
    }
    bytes += Math.max(0, chain.length - 1) * 2;
    maxChain = Math.max(maxChain, bytes);
    if (bytes > chainBudget) failures.push(chain.join(' -> ') + ': combined ' + bytes + ' bytes exceeds ' + chainBudget);
  }

  if (failures.length) {
    for (const failure of failures) console.error('ERROR: ' + failure);
    process.exitCode = 1;
  } else {
    const { check } = require('./rule-docs');
    check(repoRoot);
    console.log('AI rules OK: ' + files.length + ' files, ' + linkCount + ' local link targets, max project chain ' + maxChain + '/' + chainBudget + ' bytes.');
    console.log('Budgets: root ' + rootBudget + ', local ' + localBudget + ' bytes. Link fragments, external URLs and semantic consistency require separate review.');
  }
} catch (error) {
  console.error('AI rules check failed: ' + error.message);
  process.exitCode = 1;
}
