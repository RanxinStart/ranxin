// 使用 rollup + rollup-plugin-esbuild + rollup-plugin-dts 替换 esbuild 脚本
const { execSync } = require('child_process')
const { removeSync, ensureDirSync, writeFileSync } = require('fs-extra')
const { resolve } = require('path')
const packageJson = require('../package.json')
const packageDistJson = require('../package.dist.json')
const fs = require('fs')

try {
  removeSync(resolve(__dirname,'../dist'))

  // 合并 package.json
  const mergedPackageJson = {
    ...packageJson,
    ...packageDistJson
  }

  // 写入合并后的 package.json
  ensureDirSync(resolve(__dirname,'../dist'))
  writeFileSync(resolve(__dirname,'../dist/package.json'), JSON.stringify(mergedPackageJson, null, 2))

  // 构建 JS
  execSync('rollup -c', { stdio: 'inherit' })
  console.log('Rollup JS 构建完成!')
} catch (e) {
  console.error('构建失败:', e)
  process.exit(1)
}
