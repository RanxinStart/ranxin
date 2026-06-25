const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ALGORITHM = 'aes-256-gcm';
const password = process.argv[3];
const action = process.argv[2]; // 'lock' 或 'unlock'

if (!password || (action !== 'lock' && action !== 'unlock')) {
  console.log('============= Ranxin Env Vault =============');
  console.log('用法: node scripts/env-vault.js <lock|unlock> <你的密码>');
  console.log('描述: 扫描所有微服务目录中的 .env 文件，并进行 AES-256-GCM 加密或解密');
  console.log('============================================');
  process.exit(1);
}

// 派生出 32 字节的密钥
const key = crypto.scryptSync(password, 'salt', 32);

// 忽略遍历的目录
const IGNORED_DIRS = [
  'node_modules', '.git', 'dist', 'target', 'build', 'out', 
  '.venv', 'venv', '__pycache__', '.idea', '.vscode', '.trae'
];

// 递归查找所有的 .env 文件
function findEnvFiles(dir, fileList = []) {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);

    if (stat.isDirectory()) {
      if (!IGNORED_DIRS.includes(file)) {
        findEnvFiles(filePath, fileList);
      }
    } else {
      if (action === 'lock') {
        // 匹配 .env 或 .env.xxx (但排除 .enc 结尾的)
        if (file.startsWith('.env') && !file.endsWith('.enc')) {
          fileList.push(filePath);
        }
      } else if (action === 'unlock') {
        // 解密时只找 .env*.enc 结尾的文件
        if (file.startsWith('.env') && file.endsWith('.enc')) {
          fileList.push(filePath);
        }
      }
    }
  }
  return fileList;
}

console.log(`[Env Vault] 开始扫描工作区... (${action === 'lock' ? '加密' : '解密'})`);
const rootDir = path.resolve(__dirname, '..');
const targetFiles = findEnvFiles(rootDir);

if (targetFiles.length === 0) {
  console.log('[Env Vault] 没有找到需要处理的文件。');
  process.exit(0);
}

let successCount = 0;
let failCount = 0;

targetFiles.forEach(filePath => {
  const fileExt = path.extname(filePath);
  const relativePath = path.relative(rootDir, filePath);

  if (action === 'lock') {
    const encFilePath = filePath + '.enc';
    try {
      const content = fs.readFileSync(filePath);
      const iv = crypto.randomBytes(16);
      const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
      const encrypted = Buffer.concat([cipher.update(content), cipher.final()]);
      const authTag = cipher.getAuthTag();
      
      // 写入结构: iv(16字节) + authTag(16字节) + 加密内容
      fs.writeFileSync(encFilePath, Buffer.concat([iv, authTag, encrypted]));
      console.log(`✅ 加密成功: ${relativePath} -> ${relativePath}.enc`);
      successCount++;
    } catch (e) {
      console.error(`❌ 加密失败: ${relativePath}`, e.message);
      failCount++;
    }
  } 
  else if (action === 'unlock') {
    // filePath 现在是 .enc 文件，我们需要去掉 .enc 得到原始文件名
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

console.log(`\n🎉 执行完毕！成功: ${successCount} 个, 失败: ${failCount} 个`);
