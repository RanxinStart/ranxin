# 动态脚本代理 (Dynamic)

## 简介
这是一个兜底的脚本执行代理功能。当你执行 `rcli <script>` 且没有匹配到内置命令时，rcli 会尝试将其解析为 `package.json` 中的 npm script 并执行。

## 功能特性
- **快速解析**: 优先向上遍历目录树解析 `package.json` 以获取可用命令，极大提高冷启动速度。
- **降级支持**: 如果未找到，将降级使用 `npm pkg get` 获取。
- **自动 fallback**: 对于常用的运行命令（如 `start`, `dev`, `serve`），如果当前未找到，会自动尝试运行其中存在的替代命令。
- **参数透传**: 支持透传命令行参数给底层的 npm script（遇到参数旗标自动插入 `--` 防止 npm 拦截）。

## 用法示例
```bash
# 执行当前项目 package.json 中的 dev 脚本
rcli dev

# 带参数执行 (会被转换为 npm run build -- --env prod)
rcli build --env prod
```
