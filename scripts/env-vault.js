#!/usr/bin/env bun
/**
 * Ranxin Dimension - Env Vault
 * --------------------------------------------------------------------------
 * 通用凭证管理工具（跨平台，替代旧版 env.sh）。
 *
 * 功能:
 *   - lock    : 扫描根及微服务目录的 .env 文件，AES-256-GCM 加密为 .env.enc
 *   - unlock  : 扫描所有 .env.enc，解密还原为 .env
 *   - rm      : 删除子目录明文 .env / .env.*（保留根配置及 .env.enc），默认需二次确认
 *
 * 用法（直接调用）:
 *   bun scripts/env-vault.js <lock|unlock> [--dir <子系统>|--root-only] [--password-stdin]
 *   bun scripts/env-vault.js rm [--yes|-y]
 *
 * 推荐根脚本（根目录 package.json）:
 *   bun run env:lock -- --root-only # 仅加密根 .env 为可入库的 .env.enc
 *   bun run env:unlock -- --dir apps/ranxin-tools --password-stdin
 *   bun run env:rm     -- --yes     # 删除所有明文 .env（保留 .env.enc，跳过确认）
 * --------------------------------------------------------------------------
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const ALGORITHM = 'aes-256-gcm';

/** 遍历时跳过的目录名 */
const IGNORED_DIRS = [
  'node_modules', '.git', 'dist', 'target', 'build', 'out',
  '.venv', 'venv', '__pycache__', '.idea', '.vscode', '.trae', '.local'
];

/** 动作中文描述映射 */
const ACTION_LABEL = { lock: '加密', unlock: '解密', rm: '删除明文' };

/**
 * 打印帮助信息。
 */
function printHelp() {
  console.log('============= Ranxin Env Vault =============');
  console.log('用法:');
  console.log('  bun scripts/env-vault.js <lock|unlock> [--dir <子系统>|--root-only] [--password-stdin]');
  console.log('  bun scripts/env-vault.js rm [--yes|-y]');
  console.log('推荐根脚本:');
  console.log('  bun run env:lock              # 从根 .env 读取 ENV_VAULT_PASSWORD');
  console.log('  bun run env:unlock -- --dir apps/ranxin-tools --password-stdin');
  console.log('  bun run env:rm     -- --yes   # 删除所有明文 .env（保留 .env.enc）');
  console.log('说明: lock/unlock 默认包含根 .env；--root-only 仅处理根配置');
  console.log('      --dir 仅处理目标子目录；rm 保留根配置和所有密文');
  console.log('============================================');
}

/**
 * 递归查找符合当前 action 条件的目标文件。
 * @param {string} dir - 起始目录（绝对路径）
 * @param {'lock'|'unlock'|'rm'} action - 当前动作
 * @param {string[]} fileList - 累积结果
 * @returns {string[]} 命中的文件绝对路径列表
 */
function findEnvFiles(dir, action, fileList = [], rootDir = dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    // 跳过符号链接等非目录/非普通文件
    if (!entry.isDirectory() && !entry.isFile()) continue;
    const filePath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      if (!IGNORED_DIRS.includes(entry.name)) {
        findEnvFiles(filePath, action, fileList, rootDir);
      }
      continue;
    }

    const name = entry.name;
    if (!name.startsWith('.env')) continue;
    // 根 .env 可加密入库；清理业务明文时保留部署口令来源。
    if (path.dirname(filePath) === rootDir &&
        (action === 'rm' || name !== (action === 'lock' ? '.env' : '.env.enc'))) continue;

    if (action === 'lock' || action === 'rm') {
      // 明文 .env / .env.* （排除 .enc 结尾）
      if (!name.endsWith('.enc')) fileList.push(filePath);
    } else if (action === 'unlock') {
      // 仅 .env*.enc
      if (name.endsWith('.enc')) fileList.push(filePath);
    }
  }
  return fileList;
}

/**
 * 询问用户确认（readline 包装为 Promise）。
 * @param {string} prompt - 提示文本
 * @returns {Promise<string>} 用户输入
 */
function ask(prompt) {
  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(prompt, answer => {
      rl.close();
      resolve(answer);
    });
  });
}

/**
 * 主流程。
 */
async function main() {
  const action = process.argv[2];
  const rest = process.argv.slice(3);

  if (!action || action === '-h' || action === '--help' || action === 'help') {
    printHelp();
    process.exit(action ? 0 : 1);
  }

  if (!['lock', 'unlock', 'rm'].includes(action)) {
    console.error('❌ 错误: 动作只能是 lock / unlock / rm');
    printHelp();
    process.exit(1);
  }

  const rootDir = path.resolve(__dirname, '..');
  let scanDir = rootDir;
  let passwordStdin = false;
  let rootOnly = false;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--dir' && rest[i + 1]) {
      scanDir = fs.realpathSync(path.resolve(rootDir, rest[++i]));
      const relative = path.relative(rootDir, scanDir);
      if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative) || !fs.statSync(scanDir).isDirectory()) {
        throw new Error('--dir 必须是仓库内的子目录');
      }
    } else if (rest[i] === '--password-stdin') passwordStdin = true;
    else if (rest[i] === '--root-only' && action !== 'rm') rootOnly = true;
    else if (action === 'rm' && ['--yes', '-y'].includes(rest[i])) continue;
    else throw new Error('不支持该参数；口令只能来自根 .env 或 --password-stdin');
  }
  if (rootOnly && scanDir !== rootDir) throw new Error('--root-only 与 --dir 不可同时使用');

  // rm 分支：无需密码，需确认
  if (action === 'rm') {
    const skipConfirm = rest.includes('--yes') || rest.includes('-y');
    console.log('[Env Vault] 开始扫描工作区... (删除明文)');
    const targets = findEnvFiles(scanDir, 'rm', [], rootDir);

    if (targets.length === 0) {
      console.log('[Env Vault] 没有找到需要处理的文件。');
      process.exit(0);
    }

    console.log(`[Env Vault] 找到 ${targets.length} 个明文 .env 文件:`);
    targets.forEach(f => console.log('  - ' + path.relative(rootDir, f)));

    console.log('\n⚠️  警告: 即将删除以上明文 .env 文件（保留 .env.enc）');
    console.log('    此操作不可恢复，请确认你已经执行过 lock 或已备份。');

    if (!skipConfirm) {
      const answer = await ask('确定继续? [y/N] ');
      if (answer.trim().toLowerCase() !== 'y') {
        console.log('❌ 已取消删除');
        process.exit(0);
      }
    }

    let ok = 0;
    let fail = 0;
    targets.forEach(filePath => {
      try {
        fs.unlinkSync(filePath);
        console.log(`✅ 删除成功: ${path.relative(rootDir, filePath)}`);
        ok++;
      } catch (e) {
        console.error(`❌ 删除失败: ${path.relative(rootDir, filePath)} - ${e.message}`);
        fail++;
      }
    });
    console.log(`\n🎉 执行完毕！成功: ${ok} 个, 失败: ${fail} 个`);
    process.exit(fail > 0 ? 1 : 0);
  }

  // lock / unlock 分支：需要密码
  let password;
  if (passwordStdin) {
    password = fs.readFileSync(0, 'utf8').replace(/\r?\n$/, '');
  } else {
    const configPath = path.join(rootDir, '.env');
    if (fs.existsSync(configPath)) {
      password = require('node:util').parseEnv(fs.readFileSync(configPath, 'utf8')).ENV_VAULT_PASSWORD;
    }
  }
  if (!password) {
    console.error('❌ 错误: 根 .env 缺少 ENV_VAULT_PASSWORD，或标准输入口令为空');
    process.exit(1);
  }

  // 派生出 32 字节的密钥
  const key = crypto.scryptSync(password, 'salt', 32);

  console.log(`[Env Vault] 开始扫描工作区... (${ACTION_LABEL[action]})`);
  const targets = rootOnly
    ? [path.join(rootDir, action === 'lock' ? '.env' : '.env.enc')].filter(fp => fs.existsSync(fp))
    : findEnvFiles(scanDir, action, [], rootDir);

  if (targets.length === 0) {
    console.log('[Env Vault] 没有找到需要处理的文件。');
    process.exit(0);
  }

  let successCount = 0;
  let failCount = 0;
  let skippedCount = 0;       // 内容未变更，跳过加密（仅 lock 使用）

  // 所有已有密文先验证口令，任一失败都在写入前终止，防止误用口令覆盖。
  if (action === 'lock') {
    const existingEnc = targets
      .map(fp => fp + '.enc')
      .filter(fp => fs.existsSync(fp));
    for (const encPath of existingEnc) {
      try {
        const buf = fs.readFileSync(encPath);
        const decipher = crypto.createDecipheriv(ALGORITHM, key, buf.subarray(0, 16));
        decipher.setAuthTag(buf.subarray(16, 32));
        decipher.update(buf.subarray(32));
        decipher.final();
      } catch (e) {
        throw new Error('已有密文口令不一致或文件损坏，未写入任何密文；轮换须单独验证旧口令');
      }
    }
  }

  targets.forEach(filePath => {
    const relativePath = path.relative(rootDir, filePath);

    if (action === 'lock') {
      const encFilePath = filePath + '.enc';
      const encExists = fs.existsSync(encFilePath);
      try {
        const content = fs.readFileSync(filePath);

        // 密码一致且 .env.enc 已存在 → 对比内容是否变更
        if (encExists) {
            const buf = fs.readFileSync(encFilePath);
            const decipher = crypto.createDecipheriv(ALGORITHM, key, buf.subarray(0, 16));
            decipher.setAuthTag(buf.subarray(16, 32));
            const decrypted = Buffer.concat([decipher.update(buf.subarray(32)), decipher.final()]);
            if (decrypted.equals(content)) {
              console.log(`⚪ 内容未变更，跳过: ${relativePath}`);
              skippedCount++;
              return;
            }
            console.log(`📝 内容已变更，更新: ${relativePath}`);
        } else if (!encExists) {
          console.log(`🆕 首次加密: ${relativePath}`);
        }

        const iv = crypto.randomBytes(16);
        const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
        const encrypted = Buffer.concat([cipher.update(content), cipher.final()]);
        const authTag = cipher.getAuthTag();

        // 写入结构: iv(16字节) + authTag(16字节) + 加密内容
        fs.writeFileSync(encFilePath, Buffer.concat([iv, authTag, encrypted]));
        console.log(`✅ 加密成功: ${relativePath} -> ${relativePath}.enc`);
        successCount++;
      } catch (e) {
        console.error(`❌ 加密失败: ${relativePath} - ${e.message}`);
        failCount++;
      }
    } else {
      // unlock：filePath 为 .enc 文件，去掉 .enc 还原原始文件名
      const originalFilePath = filePath.replace(/\.enc$/, '');
      const relativeOriginal = path.relative(rootDir, originalFilePath);
      try {
        const content = fs.readFileSync(filePath);
        const iv = content.subarray(0, 16);
        const authTag = content.subarray(16, 32);
        const encrypted = content.subarray(32);

        const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
        decipher.setAuthTag(authTag);

        const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
        fs.writeFileSync(originalFilePath, decrypted);
        console.log(`✅ 解密成功: ${relativePath} -> ${relativeOriginal}`);
        successCount++;
      } catch (e) {
        console.error(`❌ 解密失败 (密码错误或文件损坏): ${relativePath}`);
        failCount++;
      }
    }
  });

  console.log('\n🎉 执行完毕！');
  if (action === 'lock') {
    console.log(`  - 加密成功: ${successCount} 个`);
    console.log(`  - 内容未变更跳过: ${skippedCount} 个`);
    console.log(`  - 失败: ${failCount} 个`);
    if (failCount > 0) {
      console.log('\n❌ 存在失败项，请检查。');
    } else if (successCount === 0) {
      console.log('\n✅ 所有 .env 内容均未变更，无需提交 .env.enc。');
    } else {
      console.log('\n⚠️  有 .env.enc 已更新，请提交代码。');
    }
  } else {
    console.log(`  - 解密成功: ${successCount} 个, 失败: ${failCount} 个`);
  }
  process.exit(failCount > 0 ? 1 : 0);
}

main().catch(() => {
  console.error('❌ 操作失败：检查参数、口令来源和密文完整性；不覆盖无法验证的密文。');
  process.exit(1);
});
