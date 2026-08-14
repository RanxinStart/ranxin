#!/usr/bin/env node
/**
 * Ranxin Dimension - Env Vault
 * --------------------------------------------------------------------------
 * 通用凭证管理工具（跨平台，替代旧版 env.sh）。
 *
 * 功能:
 *   - lock    : 扫描所有微服务目录的 .env 文件，AES-256-GCM 加密为 .env.enc
 *   - unlock  : 扫描所有 .env.enc，解密还原为 .env
 *   - rm      : 删除所有明文 .env / .env.*（保留 .env.enc），默认需二次确认
 *
 * 用法（直接调用）:
 *   node scripts/env-vault.js <lock|unlock> <密码>
 *   node scripts/env-vault.js rm [--yes|-y]
 *
 * 推荐 npm 脚本（根目录 package.json）:
 *   npm run env:lock   -- <密码>   # 加密所有 .env -> .env.enc
 *   npm run env:unlock -- <密码>   # 解密所有 .env.enc -> .env
 *   npm run env:rm     -- --yes    # 删除所有明文 .env（保留 .env.enc，跳过确认）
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
  '.venv', 'venv', '__pycache__', '.idea', '.vscode', '.trae'
];

/** 动作中文描述映射 */
const ACTION_LABEL = { lock: '加密', unlock: '解密', rm: '删除明文' };

/**
 * 打印帮助信息。
 */
function printHelp() {
  console.log('============= Ranxin Env Vault =============');
  console.log('用法:');
  console.log('  node scripts/env-vault.js <lock|unlock> <密码>');
  console.log('  node scripts/env-vault.js rm [--yes|-y]');
  console.log('推荐 npm 脚本:');
  console.log('  npm run env:lock   -- <密码>   # 加密所有 .env -> .env.enc');
  console.log('  npm run env:unlock -- <密码>   # 解密所有 .env.enc -> .env');
  console.log('  npm run env:rm     -- --yes    # 删除所有明文 .env（保留 .env.enc）');
  console.log('说明: lock/unlock 一键加密/解密所有微服务的 .env 文件');
  console.log('      rm 删除所有明文 .env（保留 .env.enc），默认需二次确认');
  console.log('============================================');
}

/**
 * 递归查找符合当前 action 条件的目标文件。
 * @param {string} dir - 起始目录（绝对路径）
 * @param {'lock'|'unlock'|'rm'} action - 当前动作
 * @param {string[]} fileList - 累积结果
 * @returns {string[]} 命中的文件绝对路径列表
 */
function findEnvFiles(dir, action, fileList = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    // 跳过符号链接等非目录/非普通文件
    if (!entry.isDirectory() && !entry.isFile()) continue;
    const filePath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      if (!IGNORED_DIRS.includes(entry.name)) {
        findEnvFiles(filePath, action, fileList);
      }
      continue;
    }

    const name = entry.name;
    if (!name.startsWith('.env')) continue;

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

  // rm 分支：无需密码，需确认
  if (action === 'rm') {
    const skipConfirm = rest.includes('--yes') || rest.includes('-y');
    console.log('[Env Vault] 开始扫描工作区... (删除明文)');
    const targets = findEnvFiles(rootDir, 'rm');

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
  const password = rest[0];
  if (!password) {
    console.error(`❌ 错误: ${action} 需要提供密码`);
    console.error(`示例: npm run env:${action} -- <密码>`);
    process.exit(1);
  }

  // 派生出 32 字节的密钥
  const key = crypto.scryptSync(password, 'salt', 32);

  console.log(`[Env Vault] 开始扫描工作区... (${ACTION_LABEL[action]})`);
  const targets = findEnvFiles(rootDir, action);

  if (targets.length === 0) {
    console.log('[Env Vault] 没有找到需要处理的文件。');
    process.exit(0);
  }

  let successCount = 0;
  let failCount = 0;
  let skippedCount = 0;       // 内容未变更，跳过加密（仅 lock 使用）

  // lock 专用：全局探测密码一致性（所有 .env.enc 通常共用同一密码）
  // - 用首个已存在的 .env.enc 尝试用本次密码解密
  // - 解密成功 → 密码一致，后续逐文件对比内容是否变更
  // - 解密失败 → 密码不一致，只警告一次，所有文件直接覆盖（不对比内容）
  let passwordSame = true;
  if (action === 'lock') {
    const firstEnc = targets
      .map(fp => fp + '.enc')
      .find(fp => fs.existsSync(fp));
    if (firstEnc) {
      try {
        const buf = fs.readFileSync(firstEnc);
        const decipher = crypto.createDecipheriv(ALGORITHM, key, buf.subarray(0, 16));
        decipher.setAuthTag(buf.subarray(16, 32));
        decipher.update(buf.subarray(32));
        decipher.final();
      } catch (e) {
        passwordSame = false;
        console.warn('\n⚠️  警告: 本次密码与已有 .env.enc 不一致！');
        console.warn('    旧 .env.enc 将被新密码覆盖，旧版本无法用新密码解密。');
        console.warn('    如需保留旧密码，请立即停止并使用旧密码重新执行。\n');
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
        if (passwordSame && encExists) {
          try {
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
          } catch (e) {
            // 单文件解密失败（即使全局密码一致），按变更处理
            console.warn(`⚠️  旧 .env.enc 解密失败，将覆盖: ${relativePath}`);
          }
        } else if (!encExists) {
          console.log(`🆕 首次加密: ${relativePath}`);
        } else {
          // passwordSame === false：密码不一致分支，全局已警告
          console.log(`🔁 密码变更，覆盖: ${relativePath}`);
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

main().catch(e => {
  console.error('❌ 未预期的错误:', e);
  process.exit(1);
});
