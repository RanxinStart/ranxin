// 使用 rollup + rollup-plugin-esbuild + rollup-plugin-dts 替换 esbuild 脚本
const { execSync } = require('child_process')
const { removeSync } = require('fs-extra')
const { resolve } = require('path')

try {
  removeSync(resolve(__dirname,'../dist'))
  // 构建 JS
  execSync('rollup -c', { stdio: 'inherit' })
  console.log('Rollup JS 构建完成!')
} catch (e) {
  console.error('构建失败:', e)
  process.exit(1)
}
