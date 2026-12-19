# Tauri + Vue + TypeScript 文件管理查看器

## 工作区版本

2026-12-12 核对远端默认分支 `develop`，导入提交 `1f019147adf226f9f823a410f1c010c0810a8e57` 的 Git 对象。未合入旧目录的本地修改、未跟踪文件、stash 或 Git 元数据。排除了编辑器设置和外部工具技能，原开发约定移至 [上游指南](UPSTREAM-GUIDE.md) 供历史参考。保留程序依赖的 LocaleEmulator DLL 和 LGPL 文本。

在本目录运行 `bun install --frozen-lockfile`、`bun run build` 检查 Web 前端。Vite 插件会重新生成 `src/types/auto-imports*.d.ts`，提交前需核对差异。此命令不打包原生客户端。创建其他客户端请使用 [桌面模板](../desktop-template/README.md)，无需复制本项目的游戏功能和系统权限。

## 初始化项目

### 环境要求

在运行项目之前，请确保已安装以下工具：

1. **Node.js** - 建议使用 LTS 版本
2. **Bun 1.4.x** - 前端包管理器
3. **Rust 和 Cargo** - Tauri 的必需依赖

### 安装 Rust 和 Cargo

如果您的系统中尚未安装 Rust，请按以下步骤安装：

#### Windows

1. **通过 rustup 安装（推荐）：**

   ```powershell
   # 下载并运行 rustup 安装程序
   curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
   ```

2. **或者使用 winget：**

   ```powershell
   winget install Rustlang.Rustup
   ```

3. **验证安装：**
   ```powershell
   cargo --version
   rustc --version
   ```

#### macOS / Linux

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

### 安装项目依赖

```bash
# 安装 Node.js 依赖
bun install --frozen-lockfile

# 安装 Rust 依赖（首次运行时会自动安装）
bun run tauri dev
```

### 开发运行

```bash
# 启动开发服务器
bun run tauri dev

# 构建生产版本
bun run tauri build
```

### 推荐 IDE 配置

- [VS Code](https://code.visualstudio.com/) + [Volar](https://marketplace.visualstudio.com/items?itemName=Vue.volar) + [Tauri](https://marketplace.visualstudio.com/items?itemName=tauri-apps.tauri-vscode) + [rust-analyzer](https://marketplace.visualstudio.com/items?itemName=rust-lang.rust-analyzer)

## 功能特性

- 文件浏览和管理
- 图片预览
- 多语言支持（中文/英文）
- Tauri 原生性能
