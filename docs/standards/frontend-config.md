# 前端配置基线与核对

新建及明确迁移的 Vue 前端使用本页的配置。普通功能开发先核对当前项目和本页，沿用生效配置。公共配置只在工具链升级、明确迁移或证实存在配置缺陷时变更，变更时说明原因、受影响项目和验证结果。存量差异按 [前端技术规范](../preferences/frontend.md) 处理。

| 文件 | 跨项目统一 | 允许按项目调整 |
|---|---|---|
| `package.json`、`bun.lock` | 检查脚本、基线工具版本、以 `bun install --frozen-lockfile` 安装 | 项目名、业务依赖与部署脚本，新增依赖查 [白名单](dependency-allowlist.md) |
| `biome.json` | 解析器、格式、规则严重度、生成物排除 | 有依据的额外生成目录，避免排除业务文件 |
| `tsconfig*.json` | 严格选项、项目引用、增量缓存、`@/` 别名 | 测试或构建配置入口，按真实文件补充 `include` |
| `vite.config.ts`、`src/style.css` | Vue 插件、Tailwind v4、Rolldown 和 `@/` | 项目主题值、开发代理及明确要求的构建选项 |
| `.gitattributes`、`.gitignore` | 文本 LF、二进制保留字节、忽略构建和增量产物 | 明确登记的字节保留例外、其他项目生成物 |

## Bun 脚本与版本

在前端目录维护以下字段，提交同一次依赖变更生成的 `bun.lock`。基线使用 Bun 1.4.x（容器构建阶段统一使用 `oven/bun:1.4.4-slim`），开发环境、CI 和容器构建保持一致。Vite 选用含原生 Rolldown 的稳定版，其他依赖按 [固定技术栈](../preferences/frontend.md#固定技术栈) 与锁文件核对。下列三个工具用精确版本，升级时一起验证兼容性。

各前端目录以 `bunfig.toml` 维护安装源和脚本运行时，不再保留仅配置 registry 的 `.npmrc`；`run.bun = true` 确保脚本始终由 Bun 执行：

```toml
[install]
registry = "https://registry.npmmirror.com/"

[run]
bun = true
```

Docker 构建的依赖层同时复制 `package.json`、`bun.lock` 和 `bunfig.toml`，再执行冻结安装；不能只在复制源码后才带入安装源配置。

仓库根目录与本地工作台另设顶层 `env = false`，禁用 Bun 自动加载环境文件；凭证工具仍按授权显式读取根配置。Vite 的前端环境文件加载规则保持不变。

`package.json` 字段参考：

```json
{
  "type": "module",
  "packageManager": "bun@1.4.4",
  "engines": { "bun": ">=1.4.0" },
  "scripts": {
    "dev": "vite",
    "lint": "biome check .",
    "typecheck": "vue-tsc --build",
    "check": "biome check . && vue-tsc --build",
    "build": "vite build",
    "preview": "vite preview"
  },
  "devDependencies": {
    "@biomejs/biome": "2.6.4",
    "typescript": "6.0.3",
    "vue-tsc": "3.3.14"
  }
}
```

## Biome

`biome.json`：

```json
{
  "$schema": "./node_modules/@biomejs/biome/configuration_schema.json",
  "files": {
    "includes": [
      "**",
      "!!**/dist",
      "!!**/coverage",
      "!!**/.cache",
      "!**/*.tsbuildinfo",
      "!**/bun.lock"
    ]
  },
  "vcs": { "enabled": true, "clientKind": "git", "useIgnoreFile": true },
  "formatter": {
    "enabled": true,
    "indentStyle": "space",
    "indentWidth": 2,
    "lineEnding": "lf",
    "lineWidth": 100
  },
  "javascript": {
    "formatter": { "quoteStyle": "double", "semicolons": "always", "trailingCommas": "all" }
  },
  "linter": {
    "enabled": true,
    "rules": {
      "preset": "recommended",
      "suspicious": { "noExplicitAny": "error", "noTsIgnore": "error" },
      "nursery": { "useTailwindSortedClasses": "off" }
    }
  },
  "assist": { "enabled": true, "actions": { "source": { "organizeImports": "on" } } },
  "html": { "experimentalFullSupportEnabled": true, "formatter": { "enabled": true } },
  "css": { "parser": { "tailwindDirectives": true } }
}
```

SFC 与 Tailwind 解析都必须开启。Biome 2.6.4 还需要显式启用 `html.formatter.enabled` 才会格式化完整 `.vue` 文件。用含 `<template>`、`<script setup lang="ts">`、`<style scoped>` 的 `.vue` 文件和含 `@theme` 的入口 CSS 验证覆盖。迁移时先将含嵌套引号的复杂模板表达式移入脚本，再运行格式化、`bun run check` 和构建。Control 实测格式化会使部分内联表达式的引号与 HTML 属性边界冲突，`<pre>` 内插值也可能被误报为未使用，需结合模板和 `vue-tsc` 输出核对。显式 `any` 与 `@ts-ignore` 必须使自检失败。格式规则只由 Biome 管理，禁止另外启用 Tailwind 类名排序器。`vue-tsc` 检查类型和隐式 `any`，目录分层、例外用途与弹窗生命周期按各领域规则评审。 [Biome 配置参考](https://biomejs.dev/reference/configuration/)

## TypeScript

`tsconfig.json` 只做项目入口：

```json
{
  "files": [],
  "references": [{ "path": "./tsconfig.app.json" }, { "path": "./tsconfig.tools.json" }]
}
```

`tsconfig.base.json` 统一编译与检查选项：

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "verbatimModuleSyntax": true,
    "forceConsistentCasingInFileNames": true,
    "isolatedModules": true,
    "noEmit": true,
    "skipLibCheck": true,
    "incremental": true
  }
}
```

`tsconfig.app.json` 检查浏览器端源码：

```json
{
  "extends": "./tsconfig.base.json",
  "compilerOptions": {
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "types": ["vite/client"],
    "paths": { "@/*": ["./src/*"] },
    "tsBuildInfoFile": "./.cache/tsbuildinfo/app.tsbuildinfo"
  },
  "include": ["env.d.ts", "src/**/*.ts", "src/**/*.vue"]
}
```

`tsconfig.tools.json` 检查构建侧配置：

```json
{
  "extends": "./tsconfig.base.json",
  "compilerOptions": {
    "lib": ["ES2022"],
    "types": ["node"],
    "tsBuildInfoFile": "./.cache/tsbuildinfo/tools.tsbuildinfo"
  },
  "include": ["vite.config.ts"]
}
```

`tsconfig.tools.json` 只负责 Vite 等构建工具配置，与浏览器代码分开检查；使用 `ESNext` / `Bundler` 模块设置。构建配置保留 `@types/node` 以覆盖 Bun 支持的 `node:*` 兼容 API 和 Vite 依赖的类型声明，这不是安装或运行 Node 的要求。`node_modules` 同样是 Bun 使用的依赖目录，不能按名称误删；新增需要检查的工具配置时显式纳入相应子项目。`skipLibCheck: true` 跳过 `.d.ts` 文件内部检查，应用代码和使用这些声明的调用处仍由 `vue-tsc` 检查。它是固定基线，第三方声明兼容问题须按依赖单独验证并记录，不能借调整全局开关掩盖应用代码的诊断。发布共享类型或排查第三方声明时可在独立验证中检查声明。 [TypeScript 配置参考](https://www.typescriptlang.org/tsconfig/)

## Vite 与样式入口

`vite.config.ts`：

```ts
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
});
```

`src/style.css` 示例中的令牌值由项目决定，应用入口导入样式文件：

```css
@import "tailwindcss";

@theme {
  --color-brand: #067;
}
```

只将可公开配置暴露给客户端。`VITE_*`、经 `define` 注入的值及其他打入前端构建产物的值都按公开数据处理。密钥、内部凭证和签名材料留在服务端，开发代理需要的内部地址在构建侧读取。环境文件仍按 [凭证规范](secrets-management.md) 管理。 [Vite 环境变量](https://vite.dev/guide/env-and-mode#env-variables)

## Git 与忽略规则

根 `.gitattributes` 的通用文本规则写在例外之前。Ranxin 的加密文件和规则产物有现行字节保留约定，应用 LF 默认值时同时保留这些例外和原有属性。对 `docs/rules/**` 同时解除 `eol`，避免它继承全局值。以下是这些条目的参考片段：

```gitattributes
* text=auto eol=lf
.env*.enc binary !eol
docs/rules/** -text !eol
```

前端目录 `.gitignore` 参考，项目现有环境文件与凭证忽略规则继续按凭证规范管理：

```gitignore
node_modules/
dist/
coverage/
.cache/tsbuildinfo/
*.tsbuildinfo
```

Git 属性决定项目的换行规则。单个前端先迁移时，可在其目录用 `.gitattributes` 定向声明 `* text=auto eol=lf`，同时核对继承的例外规则。已有工作区出现 CRLF 或混合换行时，先核对受影响文件，再在明确范围内规范化。 [Git 属性文档](https://git-scm.com/docs/gitattributes)

## 配置核对清单

1. 从目标前端目录比较各配置与本页。核对工具精确版本、脚本值、有效的 TS 选项和 Vite 别名。可用 `bun pm ls` 核对 `@biomejs/biome`、`typescript`、`vue-tsc` 版本，并用 `bunx vue-tsc --showConfig -p tsconfig.app.json` 检查有效配置，构建侧同样核对 `tsconfig.tools.json`。
2. 运行 `git check-attr text eol -- src/main.ts`、`git ls-files --eol -- src/main.ts` 和 `git check-ignore -- .cache/tsbuildinfo/app.tsbuildinfo`。预期业务文本为 LF，构建信息被忽略。根属性有变更时再定向核对加密文件与规则产物的例外。
3. 在干净检出运行 `bun install --frozen-lockfile`、`bun run check`、`bun run build`。验证 `.vue`、Tailwind CSS、`@/` 别名和每个子项目的增量文件。校验基线改动时，用隔离样例确认显式 `any` 和 `@ts-ignore` 会返回失败，并确认正例通过。
4. 日常任务按 [分层自检](../preferences/frontend.md#初始化和自检) 执行。需要改变固定值时记录原因、验证结果与适用项目，再同步维护本页。
